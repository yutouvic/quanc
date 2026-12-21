/**
 * src/server.js
 * boardgame.io 游戏服务器。
 *
 * - 注册 GAMES 中的游戏
 * - 提供大厅 API（创建/加入对局等）
 * - 通过 WebSocket 与客户端实时同步
 * - 同时托管 public/ 目录下的前端静态资源
 */

import { fileURLToPath } from 'node:url';
import { PassThrough } from 'node:stream';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import serve from 'koa-static';
import { Server } from 'boardgame.io/dist/cjs/server.js';
import { GAMES } from './games.js';
import { isValidPlayerName, nicknameConflict, PLAYER_NAME_ERROR } from './player-name.js';
import { RoomLifecycle } from './room-lifecycle.js';
import { attachAI, hasBot, randomBotName } from './bots.js';
import { BotRunner } from './server-bots.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const PORT = process.env.PORT || 8000;

/** 已发放的对局 ID，避免 4 位数字撞号。 */
const usedMatchIDs = new Set();

/** 生成 4 位纯数字对局 ID（允许前导零，避开在用房间号）。 */
function generateMatchID() {
  let id;
  do {
    id = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  } while (usedMatchIDs.has(id));
  usedMatchIDs.add(id);
  return id;
}

// 给每个游戏附加 ai.enumerate（BotRunner 和 boardgame.io LocalMaster 约定读取）
const wrappedGames = GAMES.map((g) => ({ ...g, game: attachAI(g.game) }));

const server = Server({
  games: wrappedGames.map((g) => g.game),
  uuid: generateMatchID,
  // 玩家凭证仍使用高强度随机串，不随对局 ID 简化
  generateCredentials: () => crypto.randomUUID(),
  // 允许任意来源（开发环境；生产环境请收紧为具体域名）
  origins: ['*'],
  apiOrigins: ['*'],
});

const rooms = new RoomLifecycle(server, usedMatchIDs);
const bots = new BotRunner(server, wrappedGames);
const addClient = server.transport.addClient.bind(server.transport);
server.transport.addClient = (client, game) => {
  addClient(client, game);
  bots.connect(client.matchID, game.name);
  rooms.cancel(client.matchID, client.playerID);
};
const removeClient = server.transport.removeClient.bind(server.transport);
server.transport.removeClient = socketID => {
  const client = server.transport.clientInfo.get(socketID);
  removeClient(socketID);
  if (!client) return;
  bots.disconnect(client.matchID);
  if (client.playerID != null) rooms.watch(client.matchID, client.playerID, client.credentials);
};

// 命名空间事件校验：boardgame.io 的对局数据库按 matchID 全局共享，重启后
// 4 位随机 ID 可能被另一款游戏复用。若客户端用旧 matchID 自动重连到错误
// 游戏的命名空间，sync 会拉到结构不匹配的 G，导致该游戏的 playerView 抛错。
// 同步和操作都必须进入所属游戏的命名空间。
for (const { game } of GAMES) {
  const nsp = server.app._io.of(game.name);
  nsp.on('connection', (socket) => {
    socket.use(async (packet, next) => {
      const [event, action] = packet;
      const updating = event === 'update';
      if (event !== 'sync' && !updating) return next();
      // 这些游戏的回合、阶段和结算只能由服务端 move 推进。
      if (updating && ['splendor', 'dead_mans_draw', 'blood_bound', 'blades_rose'].includes(game.name) &&
          (action?.type !== 'MAKE_MOVE' || action.payload?.playerID !== packet[4])) return;
      const matchID = updating ? packet[3] : packet[1];
      try {
        const { metadata } = await server.db.fetch(matchID, { metadata: true });
        if (!metadata || rooms.closing.has(matchID)) {
          socket.emit('roomClosed', matchID, { message: '房间已关闭，请重新创建或加入房间。' });
          return;
        }
        if (metadata.gameName !== game.name) {
          return;
        }
      } catch {
        if (updating) return;
      }
      next();
    });
  });
}

/** 读取请求体原始内容（本中间件先于路由级 koa-body 执行，需自行消费流）。 */
function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// 房间加入拦截：
// 1. 对局必须属于当前游戏名称（boardgame.io 的 matchID 在各游戏间共享数据库，
//    重启后 4 位随机 ID 可能被其他游戏复用，跨游戏同步会让 playerView 拿到
//    结构不匹配的 G 而崩溃）；
// 2. 开局后禁止新玩家加入（房间固定 5 个座位，未开局前可随时加入空座位）；
// 3. 同一房间内玩家昵称不能重名。
// 必须在 server.run() 注册大厅路由前插入到中间件栈最前面，
// 否则已匹配 /join 的路由不会继续调用后续中间件。
server.app.middleware.unshift(async (ctx, next) => {
  const match = /^\/games\/([^/]+)\/([^/]+)\/join$/.exec(ctx.path);
  if (ctx.method === 'POST' && match) {
    const gameName = decodeURIComponent(match[1]);
    const matchID = decodeURIComponent(match[2]);
    await (async () => {
      const { state, metadata } = await server.db.fetch(matchID, {
        state: true,
        metadata: true,
      });
      // 跨游戏复用 ID：拒绝加入，避免客户端连接到错误游戏的命名空间
      if (metadata && metadata.gameName && metadata.gameName !== gameName) {
        ctx.status = 403;
        ctx.body = '对局不存在或不属于当前游戏，请确认对局 ID';
        return;
      }
      if (state?.G?.lobby?.started) {
        ctx.status = 403;
        ctx.body = '游戏已开始，无法加入';
        return;
      }
      // 先消费请求体做重名校验（此时 koa-body 尚未运行）
      let raw = Buffer.alloc(0);
      let body = {};
      try {
        raw = await readRawBody(ctx.req);
        body = JSON.parse(raw.toString('utf8') || '{}');
      } catch {
        body = {}; // 解析失败交由下游 koa-body 处理
      }
      const playerName = typeof body.playerName === 'string' ? body.playerName.trim() : '';
      if (!isValidPlayerName(playerName)) {
        ctx.status = 400;
        ctx.body = PLAYER_NAME_ERROR;
        return;
      }
      const conflict = nicknameConflict(playerName, metadata?.players ?? {});
      if (conflict) {
        ctx.status = 403;
        ctx.body = conflict;
        return;
      }
      // 校验通过：把已消费的请求体重放为新的流，供下游 koa-body 正常解析
      // （koa-body 从 ctx.req 读流并依赖 headers 判断类型，需一并保留）
      const replay = new PassThrough();
      const normalizedBody = Buffer.from(JSON.stringify({ ...body, playerName }));
      replay.headers = { ...ctx.req.headers, 'content-length': String(normalizedBody.length) };
      replay.end(normalizedBody);
      ctx.req = replay;
      await next();
    })();
    return;
  }
  await next();
});

/** 房主将另一名玩家移出等待大厅；调用方已在对应房间队列内串行执行。 */
async function handleKick(ctx, gameName, matchID, metadata) {
  if (!metadata || metadata.gameName !== gameName) {
    ctx.status = 404;
    ctx.body = '房间不存在';
    return;
  }
  const { state } = await server.db.fetch(matchID, { state: true });
  if (!state) {
    ctx.status = 404;
    ctx.body = '房间不存在';
    return;
  }

  let body;
  try {
    const raw = await readRawBody(ctx.req);
    body = JSON.parse(raw.toString('utf8') || '{}');
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    ctx.status = 400;
    ctx.body = '请求格式错误';
    return;
  }

  const lobby = state.G && state.G.lobby;
  if (!state.ctx || state.ctx.phase !== 'lobby' || !lobby || lobby.started) {
    ctx.status = 403;
    ctx.body = '游戏已开始，无法踢出玩家';
    return;
  }
  const requesterID = String(body.playerID ?? '');
  const hostID = String(state.G.hostID ?? '0');
  if (requesterID !== hostID) {
    ctx.status = 403;
    ctx.body = '仅房主可以踢出玩家';
    return;
  }
  const host = metadata.players && metadata.players[requesterID];
  if (!host || !host.name || host.credentials !== body.credentials) {
    ctx.status = 403;
    ctx.body = '房主身份验证失败';
    return;
  }

  const targetID = String(body.targetPlayerID ?? '');
  if (targetID === hostID) {
    ctx.status = 400;
    ctx.body = '房主不能踢出自己';
    return;
  }
  const target = metadata.players && metadata.players[targetID];
  if (!target || !target.name) {
    ctx.status = 400;
    ctx.body = '目标玩家不在房间中';
    return;
  }

  delete target.name;
  delete target.credentials;
  delete target.isBot;
  await server.db.setMetadata(matchID, metadata);
  server.app._io.of(gameName).to(matchID).emit('playerKicked', matchID, {
    playerID: targetID,
    message: '你已被房主踢出房间。',
  });
  ctx.status = 200;
  ctx.body = {};
}

/** 房主添加 AI 机器人。机器人占据一个空座位，自动准备，游戏中由 BotRunner 代为行动。 */
async function handleAddBot(ctx, gameName, matchID, metadata) {
  if (!metadata || metadata.gameName !== gameName) {
    ctx.status = 404;
    ctx.body = '房间不存在';
    return;
  }
  if (!hasBot(gameName)) {
    ctx.status = 400;
    ctx.body = '此游戏暂不支持 AI 机器人';
    return;
  }
  const { state } = await server.db.fetch(matchID, { state: true });
  if (!state) {
    ctx.status = 404;
    ctx.body = '房间不存在';
    return;
  }
  if (state.G?.lobby?.started || state.ctx.phase !== 'lobby') {
    ctx.status = 403;
    ctx.body = '游戏已开始，无法添加机器人';
    return;
  }

  // 校验请求：房主身份
  let body;
  try {
    const raw = await readRawBody(ctx.req);
    body = JSON.parse(raw.toString('utf8') || '{}');
  } catch {
    body = {};
  }
  const requesterID = String(body.playerID ?? '');
  const hostID = String(state.G?.hostID ?? '0');
  if (requesterID !== hostID) {
    ctx.status = 403;
    ctx.body = '仅房主可以添加机器人';
    return;
  }
  const host = metadata.players?.[requesterID];
  if (!host || !host.name || host.credentials !== body.credentials) {
    ctx.status = 403;
    ctx.body = '房主身份验证失败';
    return;
  }

  // 找一个空座位（metadata.players 数组中没有 name 的项）
  const gameConf = wrappedGames.find((g) => g.game.name === gameName);
  const maxPlayers = gameConf?.game?.maxPlayers ?? 5;
  let nextSeat = -1;
  for (let i = 0; i < maxPlayers; i++) {
    const seat = metadata.players?.[String(i)];
    if (!seat || !seat.name) { nextSeat = i; break; }
  }
  if (nextSeat < 0) {
    ctx.status = 403;
    ctx.body = '房间已满，无法添加更多机器人';
    return;
  }

  const botName = randomBotName(metadata.players);
  if (!botName) {
    ctx.status = 409;
    ctx.body = '房间内已无可用的机器人昵称';
    return;
  }
  const botCredentials = crypto.randomUUID();
  const botID = String(nextSeat);

  metadata.players[botID] = {
    id: nextSeat,
    name: botName,
    credentials: botCredentials,
    isBot: true,
  };
  await server.db.setMetadata(matchID, metadata);

  // 成员变更后的 rooms.refresh 统一同步机器人座位和准备状态。
  ctx.status = 200;
  ctx.body = { playerID: botID, name: botName, isBot: true };
}

// 成员变更与游戏 move 共用房间队列，成功后统一更新房主、准备状态和连接。
server.app.middleware.unshift(async (ctx, next) => {
  const match = /^\/games\/([^/]+)\/([^/]+)\/(join|leave|kick|addBot)$/.exec(ctx.path);
  if (ctx.method !== 'POST' || !match) return next();
  const gameName = decodeURIComponent(match[1]);
  const matchID = decodeURIComponent(match[2]);
  const action = match[3];
  await rooms.enqueue(matchID, async () => {
    const { metadata } = await server.db.fetch(matchID, { metadata: true });
    if (metadata && metadata.gameName !== gameName) {
      ctx.status = 404;
      ctx.body = '房间不存在';
      return;
    }
    if (action === 'kick') await handleKick(ctx, gameName, matchID, metadata);
    else if (action === 'addBot') await handleAddBot(ctx, gameName, matchID, metadata);
    else await next();
    if (ctx.status === 200) await rooms.refresh(matchID, gameName);
  });
});

// 查询对局元数据拦截：对局必须属于 URL 中的游戏名称。
// 刷新恢复会话时会先 GET /games/:name/:id 校验座位，若该 matchID 已被其他游戏
// 复用（重启后随机 ID 会重新发放），必须返回 404 让客户端清除会话，
// 否则客户端会用错误的游戏命名空间连接，playerView 拿到不匹配的 G 后崩溃。
server.app.middleware.unshift(async (ctx, next) => {
  const match = /^\/games\/([^/]+)\/([^/]+)$/.exec(ctx.path);
  if (ctx.method === 'GET' && match) {
    const gameName = decodeURIComponent(match[1]);
    const matchID = decodeURIComponent(match[2]);
    const { metadata } = await server.db.fetch(matchID, { metadata: true });
    if (metadata && metadata.gameName && metadata.gameName !== gameName) {
      ctx.status = 404;
      ctx.body = '对局不存在';
      return;
    }
  }
  await next();
});

// 托管前端静态资源（public/）
server.app.use(async (ctx, next) => {
  const match = /^\/rooms\/(\d{4})$/.exec(ctx.path);
  if (ctx.method === 'GET' && match) {
    const { metadata } = await server.db.fetch(match[1], { metadata: true });
    if (!metadata || !GAMES.some(g => g.game.name === metadata.gameName)) {
      ctx.status = 404;
      ctx.body = '房间不存在，请检查对局 ID';
      return;
    }
    ctx.body = { gameName: metadata.gameName };
    return;
  }
  await next();
});

server.app.use(serve(PUBLIC_DIR));

// SPA 回退：未匹配到静态文件时返回 index.html
server.app.use(async (ctx, next) => {
  // 仅对 GET 且非 API 路径回退到 index.html
  if (
    ctx.method === 'GET' &&
    !ctx.path.startsWith('/games/') &&
    !ctx.path.startsWith('/rooms/')
  ) {
    ctx.type = 'html';
    ctx.body = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'));
    return;
  }
  await next();
});

const { appServer } = await server.run({ port: PORT });
console.log(`\n  游戏合集服务器已启动:`);
console.log(`  - 客户端:  http://localhost:${PORT}`);
console.log(`  - 游戏库（${GAMES.length} 个游戏）:`);
for (const g of GAMES) {
  console.log(`    · ${g.title}  http://localhost:${PORT}/games/${g.game.name}`);
}
console.log(`\n  按 Ctrl+C 停止服务器。\n`);

// 优雅关闭
const shutdown = async () => {
  rooms.dispose();
  console.log('\n正在关闭服务器...');
  server.kill({ appServer });
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
