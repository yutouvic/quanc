/**
 * src/server-bots.js
 * 服务端 Bot 执行引擎。
 *
 * 工作方式：
 * - server.js 启动时创建 BotRunner(server, games) 实例
 * - 首个客户端连接时订阅房间更新，重连时主动检查是否有待执行的机器人动作
 * - 每次状态更新（pubSub MATCH-{matchID} 的 update 消息）→ 短暂延迟 → 检查是否有 bot 应行动
 * - 有：bot.play(完整state, playerID) 得到 action → reducer 应用 → 写 db → publish 广播
 *   （publish 会再次触发本流程，bot 之间自然串行推进）
 *
 * 可靠性设计：
 * 1. bot 动作与客户端 move 共用 transport.getMatchQueue 串行队列，避免并发状态错乱。
 * 2. 若 bot 首选动作被 reducer 判定非法（状态未变化），自动遍历其余枚举动作尝试，
 *    只要枚举中存在至少一个合法动作，游戏就不会因 bot 卡死。
 */

import { CreateGameReducer, ProcessGameConfig } from 'boardgame.io/dist/esm/internal.js';
import { BloodBoundClock } from './server-blood-bound.js';
import { hasBot, createBot, getBotActor } from './bots.js';

const channelId = (matchID) => `MATCH-${matchID}`;
const BOT_ACTION_DELAY_MS = 1000;

export class BotRunner {
  constructor(server, games) {
    this.server = server;
    // games: GAMES 条目数组（{ game, ... }），game 已由 attachAI() 处理
    this.games = new Map(games.map((g) => [g.game.name, g.game]));
    if (this.games.has('blood_bound')) this.bloodClock = new BloodBoundClock(server, this.games.get('blood_bound'));
    this.bots = new Map();       // matchID → Map(playerID → Bot 实例)
    this.timers = new Map();     // matchID → 待触发的 setTimeout id
    this.subscribed = new Set(); // 已订阅 pubSub 的 matchID
  }

  // boardgame.io 在最后一个客户端离开时会 unsubscribeAll。
  // 订阅跟随连接生命周期，重连时即使没有新动作也要继续上次的回合。
  connect(matchID, gameName) {
    if (!hasBot(gameName)) return;
    if (!this.subscribed.has(matchID)) {
      this.subscribed.add(matchID);
      this.server.transport.pubSub.subscribe(channelId(matchID), payload => {
        if (payload?.type !== 'update') return;
        if (gameName === 'blood_bound') {
          const { G } = payload.args[1];
          this.bloodClock.sync(matchID, G);
          if (G.step === 'respond') return;
        }
        this.scheduleBotTurn(matchID);
      });
    }
    if (!this.timers.has(matchID)) this.scheduleBotTurn(matchID);
  }

  disconnect(matchID) {
    if (this.server.transport.roomInfo.has(matchID)) return;
    this.subscribed.delete(matchID);
    this.bots.delete(matchID);
    clearTimeout(this.timers.get(matchID));
    this.timers.delete(matchID);
  }

  scheduleBotTurn(matchID, after = 0) {
    if (!this.subscribed.has(matchID)) return;
    // 每次状态变化都留出完整的观察时间，包括同一机器人连续行动。
    clearTimeout(this.timers.get(matchID));
    const timer = setTimeout(() => {
      this._triggerBotTurn(matchID, timer).catch(error => console.error('[BotRunner] bot turn error:', error));
    }, BOT_ACTION_DELAY_MS + Math.max(0, after - Date.now()));
    this.timers.set(matchID, timer);
  }

  async _triggerBotTurn(matchID, timer) {
    // 在同一个队列中读取最新座位和状态，避免错用断线前的机器人名单。
    await this.server.transport.getMatchQueue(matchID).add(async () => {
      // 排队期间若有新操作或房间已断开，旧任务失效。
      if (this.timers.get(matchID) !== timer) return;
      this.timers.delete(matchID);
      const { metadata, state: curState } = await this.server.db.fetch(matchID, {
        metadata: true, state: true,
      });
      if (!curState || !metadata || curState.ctx.phase === 'lobby'
        || curState.G?.ended || curState.ctx.gameover !== undefined) return;
      const game = this.games.get(metadata.gameName);
      if (!game) return;
      if (metadata.gameName === 'blood_bound' && curState.G.attack?.landsAt > Date.now() && curState.G.step !== 'respond') {
        return this.scheduleBotTurn(matchID, curState.G.attack.landsAt);
      }
      if (metadata.gameName === 'blood_bound' && curState.G.step === 'respond') {
        this.bloodClock.sync(matchID, curState.G);
        return;
      }
      const botPlayerIDs = Object.entries(metadata.players || {})
        .filter(([, p]) => p?.name && p.isBot)
        .map(([id]) => id);
      if (!botPlayerIDs.length) return;
      const freshBotPlayer = getBotActor(metadata.gameName, curState, botPlayerIDs);
      if (freshBotPlayer === null) return;

      let bot = this.bots.get(matchID)?.get(freshBotPlayer);
      if (!bot) {
        bot = createBot(game);
        if (!bot) return;
        if (!this.bots.has(matchID)) this.bots.set(matchID, new Map());
        this.bots.get(matchID).set(freshBotPlayer, bot);
      }

      // bot.play 需要完整 state（含 G/ctx，非 playerView）
      let bestAction;
      try {
        ({ action: bestAction } = await bot.play(curState, freshBotPlayer));
      } catch (e) {
        console.error('[BotRunner] bot.play error:', e); // 继续尝试合法候选动作
      }

      const wrappedGame = ProcessGameConfig(game);
      const reducer = CreateGameReducer({ game: wrappedGame });

      // 尝试应用动作；非法则回退遍历其余枚举动作，保证不卡死
      const triedKeys = new Set();
      const candidates = [];
      if (bestAction) {
        candidates.push(bestAction);
        triedKeys.add(JSON.stringify(bestAction.payload));
      }
      try {
        for (const alt of bot.enumerate(curState.G, curState.ctx, freshBotPlayer)) {
          if (!alt) continue;
          const key = JSON.stringify(alt.payload ?? alt);
          if (!triedKeys.has(key)) { triedKeys.add(key); candidates.push(alt); }
        }
      } catch (e) {
        console.error('[BotRunner] bot re-enumerate error:', e);
      }

      for (const action of candidates) {
        try {
          const newState = reducer(curState, action);
          if (newState === curState || newState?._stateID === curState?._stateID) continue; // 非法动作
          await this.server.db.setState(matchID, newState);
          this.server.transport.pubSub.publish(channelId(matchID), {
            type: 'update', args: [matchID, newState],
          });
          return; // 成功应用，等下一次 update 触发后续 bot 行动
        } catch (e) {
          console.error('[BotRunner] dispatch error:', action?.payload?.type, e);
        }
      }
      const pendDesc = curState.G?.pending?.type ?? curState.G?.race?.pending?.label ?? '-';
      console.warn(`[BotRunner] bot 无法找到合法动作，跳过 match=${matchID} player=${freshBotPlayer} phase=${curState.ctx.phase} step=${curState.G?.step ?? '-'} pending=${pendDesc}`);
    });
  }
}
