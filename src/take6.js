import { readyBots } from './lobby.js';

/**
 * src/take6.js
 * 《谁是牛头王》（Take 6!）游戏核心逻辑（boardgame.io Game 对象）。
 *
 * 规则概要：
 * - 104 张数字牌（1-104），每张印有不同数量的「牛头」（扣分）。
 * - 每人发 10 张手牌，桌面 4 列牌阵各 1 张起始牌。
 * - 每回合所有玩家秘密选 1 张手牌，同时亮出；按数字从小到大依次接龙。
 * - 接龙规则：此牌必须接在「大于该列尾牌且差值最小」的列；每列最多 5 张。
 * - 若某列已有 5 张，你的牌又必须接在这一列 → 你收走该列前 5 张牌，自己的牌作新起点。
 * - 若你的牌比全部 4 列尾牌都小 → 你可任选一列收走全部牌，自己的牌留在原位作新起点。
 * - 10 张手牌打完为一轮；累计牛头 ≥ 66 的玩家触发游戏结束（累计最少者获胜）。
 *
 * 牛头计算：
 *   - 11 的倍数：5 个牛头
 *   - 个位数为 5 且非 11 的倍数：2 个牛头
 *   - 个位数为 0 且非 11 的倍数：3 个牛头
 *   - 其他：1 个牛头
 *   - 55 号（同时满足 11 的倍数和个位 5）：5 + 2 = 7 个牛头
 */

// boardgame.io 用于标记非法操作的常量（本地定义，避免服务端额外打包依赖）
const INVALID_MOVE = 'INVALID_MOVE';

/** 玩家展示编号：内部 playerID 为 0 基，界面与日志统一从 1 开始显示。 */
export function pLabel(id) {
  return Number(id) + 1;
}

/** 计算某数字牌的牛头数量（优先级取最高，互斥）。
 *
 * 优先级（从高到低，取第一个匹配）：
 *   1. 55 号专属     → 7 个
 *   2. 11 的倍数     → 5 个
 *   3. 10 的倍数     → 3 个
 *   4. 5 的倍数      → 2 个
 *   5. 其他          → 1 个
 */
export function bullsOf(number) {
  if (number === 55) return 7;
  if (number % 11 === 0) return 5;
  if (number % 10 === 0) return 3;
  if (number % 5 === 0) return 2;
  return 1;
}

/** 创建一副 104 张牌（每张带 number、bulls、id）。 */
function createDeck() {
  const deck = [];
  for (let n = 1; n <= 104; n++) {
    deck.push({ id: `t6-${n}`, number: n, bulls: bullsOf(n) });
  }
  return deck;
}

/** 洗牌（使用 boardgame.io 提供的 random API）。 */
function shuffleDeck(deck, random) {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random.Number() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/**
 * 给定一张牌和当前 4 列尾牌，找出接龙所需的列（最接近且大于的差值最小）。
 * 若此牌大于全部 4 列尾牌 → 返回 { valid: true, columnIndex, overflows: false }
 * 若此牌小于全部 4 列尾牌 → 返回 { valid: false, columnIndex: null, overflows: false, mustChoose: true }
 * 若目标列已经有 5 张 → overflows: true
 *
 * @param {number} number 要打出的牌的数字
 * @param {Array<Array>} rows 4 列（每列是一个卡牌数组）
 */
export function findPlacement(number, rows) {
  const tails = rows.map((col) => (col.length > 0 ? col[col.length - 1].number : -Infinity));
  const diffs = tails.map((t) => (number > t ? number - t : Infinity));
  const minDiff = Math.min(...diffs);
  if (minDiff === Infinity) {
    // 此牌比所有列尾都小 → 必须选一列收走
    return { valid: false, mustChoose: true };
  }
  // 找第一个最小差值的列（若有并列，取最左列，boardgame.io 内部使用）
  let col = 0;
  for (let i = 0; i < diffs.length; i++) {
    if (diffs[i] === minDiff) {
      col = i;
      break;
    }
  }
  const overflows = rows[col].length >= 5;
  return { valid: true, columnIndex: col, overflows };
}

/** 构建全新的大厅初始状态。 */
function freshTake6G(ctx, logLine) {
  const G = {
    deck: [],           // 剩余牌堆（服务端）
    rows: [[], [], [], []], // 4 列牌阵
    players: {},        // { playerID: { hand: [], totalBulls: number, pickedCard: number | null } }
    playOrder: [],      // 玩家座位顺序
    roundNumber: 1,     // 当前轮次（一轮 = 打完全部手牌）
    // 回合内状态（同时出牌阶段）
    reveal: null,       // 亮牌后公开的牌、起始牌阵与落牌顺序
    // 多轮累计
    roundHistory: [],   // 每轮结算记录 [{ roundNumber, scores: { playerID: bulls } }]
    // 待玩家抉择（选一列收走）
    mustChooseColumn: null, // { playerID: string, cardIndex: number }
    results: null,      // 最终结算
    lobby: { ready: {}, started: false },
    ended: false,
    log: [logLine],
  };
  for (let i = 0; i < ctx.numPlayers; i++) {
    G.players[String(i)] = { hand: [], totalBulls: 0, pickedCard: null };
  }
  return G;
}

/** 检查是否所有玩家都已选牌（本回合同时出牌）。 */
function allPicked(G) {
  return G.playOrder.every((id) => G.players[id].pickedCard !== null);
}

/** 所有人出牌后，记录客户端播放动画所需的牌与起始牌阵。 */
function startReveal(G) {
  const cards = G.playOrder
    .filter(id => G.players[id].pickedCard !== null)
    .map((playerID) => {
      const { hand, pickedCard } = G.players[playerID];
      return { playerID, card: { ...hand[pickedCard] } };
    })
    .sort((a, b) => a.card.number - b.card.number);
  G.reveal = {
    id: (G.reveal?.id ?? 0) + 1,
    roundNumber: G.roundNumber,
    rows: G.rows.map(row => row.map(card => ({ ...card }))),
    cards,
    placements: [],
  };
  G.log.push(`本回合 ${cards.length} 名玩家同时出牌：${cards.map(({ playerID, card }) => `${pLabel(playerID)}号:${card.number}`).join('、')}。`);
}

function placeCard(G, pick, columnIndex, takeColumn) {
  const { playerID, card } = pick;
  const player = G.players[playerID];
  const column = G.rows[columnIndex];
  if (takeColumn) {
    const takenBulls = column.reduce((sum, entry) => sum + entry.bulls, 0);
    player.totalBulls += takenBulls;
    G.rows[columnIndex] = [{ ...card }];
    G.log.push(`玩家 ${pLabel(playerID)} 收走第 ${columnIndex + 1} 列，获得 ${takenBulls} 个牛头，并以 ${card.number} 号牌开列。`);
  } else {
    column.push({ ...card });
    G.log.push(`玩家 ${pLabel(playerID)} 将 ${card.number} 接到第 ${columnIndex + 1} 列。`);
  }
  G.reveal.placements.push({ columnIndex, takeColumn });
  player.hand.splice(player.pickedCard, 1);
  player.pickedCard = null;
}

/** 按亮牌顺序结算，必要时暂停等待玩家选列。 */
function resolveRound(G, random) {
  const { cards, placements } = G.reveal;
  for (const pick of cards.slice(placements.length)) {
    const placement = findPlacement(pick.card.number, G.rows);
    if (placement.mustChoose) {
      G.mustChooseColumn = { playerID: pick.playerID, cardIndex: G.players[pick.playerID].pickedCard };
      return;
    }
    placeCard(G, pick, placement.columnIndex, placement.overflows);
  }

  if (G.playOrder.every(id => G.players[id].hand.length === 0)) {
    endRound(G, random);
  }
}

/**
 * 一轮结束：记录本轮结算、检查是否有人累计 ≥ 66 → 游戏结束；
 * 否则重新发牌、重设牌阵起始，开始下一轮。
 */
function endRound(G, random) {
  const roundScores = {};
  for (const id of G.playOrder) {
    roundScores[id] = G.players[id].totalBulls;
  }
  G.roundHistory.push({ roundNumber: G.roundNumber, scores: roundScores });
  G.log.push(`第 ${G.roundNumber} 轮结束。累计牛头：${G.playOrder.map((id) => `${pLabel(id)}号:${roundScores[id]}`).join('、')}。`);

  // 游戏结束判定：任何玩家累计达到或超过 66 个牛头
  const someoneOver66 = G.playOrder.some((id) => G.players[id].totalBulls >= 66);
  if (someoneOver66) {
    // 最终获胜者：牛头最少的玩家（并列都获胜）
    let minBulls = Infinity;
    let winners = [];
    for (const id of G.playOrder) {
      const b = G.players[id].totalBulls;
      if (b < minBulls) {
        minBulls = b;
        winners = [id];
      } else if (b === minBulls) {
        winners.push(id);
      }
    }
    G.results = {
      winners,
      scores: roundScores,
      minBulls,
      roundNumber: G.roundNumber,
      reason: `玩家累计牛头达到/超过 66，游戏结束。`,
    };
    G.ended = true;
    G.log.push(`🎉 游戏结束！获胜者：${winners.map((w) => `玩家 ${pLabel(w)}`).join('、')}（累计 ${minBulls} 个牛头，最少者获胜）。`);
    // 保持 play 阶段，让所有座位仍可从结算界面返回大厅。
    return;
  }

  // 否则开始下一轮：重新洗牌、发牌、设列阵
  G.roundNumber += 1;
  const freshDeck = shuffleDeck(createDeck(), random);
  let top = 0;
  for (const id of G.playOrder) {
    G.players[id].hand = freshDeck.slice(top, top + 10);
    top += 10;
    G.players[id].pickedCard = null;
  }
  G.deck = freshDeck.slice(top + 4); // 剩余的
  // 4 张起始牌
  G.rows = [
    [freshDeck[top]],
    [freshDeck[top + 1]],
    [freshDeck[top + 2]],
    [freshDeck[top + 3]],
  ];
  G.log.push(`开始第 ${G.roundNumber} 轮，重新发牌，新起始列阵：${G.rows.map((c, i) => `第 ${i + 1} 列:${c[0].number}`).join('、')}。`);
}

/**
 * boardgame.io Game 定义。
 */
export const Take6Game = {
  name: 'take6',
  minPlayers: 2,
  maxPlayers: 10,

  setup: ({ ctx }) => {
    return freshTake6G(ctx, '房间已创建：最多 10 人，至少 2 人即可开局，等待玩家加入。');
  },

  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: {
        activePlayers: { all: 'waiting' },
      },
      moves: {
        /** 玩家进入房间后自动标记已准备。 */
        lobbyReady: ({ G, playerID }) => {
          if (!G.lobby) return INVALID_MOVE;
          G.lobby.ready[playerID] = true;
          return undefined;
        },

        /** 房主开局：裁空座位、洗牌发牌、设列阵起始。 */
        startGame: {
          client: false,
          move: ({ G, ctx, playerID, events, random }) => {
            if (!G.lobby || G.lobby.started) return INVALID_MOVE;
            if (playerID !== (G.hostID ?? '0')) return INVALID_MOVE;
            const participants = Object.keys(G.lobby.ready).sort(
              (a, b) => Number(a) - Number(b),
            );
            const count = participants.length;
            if (count < 2 || count > ctx.numPlayers) return INVALID_MOVE;

            for (const id of Object.keys(G.players)) {
              if (!G.lobby.ready[id]) delete G.players[id];
            }
            G.playOrder = participants;

            // 发牌：每人 10 张 + 4 张起始列阵 + 剩余为牌堆
            const full = shuffleDeck(createDeck(), random);
            let top = 0;
            for (const id of participants) {
              G.players[id].hand = full.slice(top, top + 10);
              top += 10;
              G.players[id].pickedCard = null;
              G.players[id].totalBulls = 0;
            }
            G.rows = [
              [full[top]],
              [full[top + 1]],
              [full[top + 2]],
              [full[top + 3]],
            ];
            top += 4;
            G.deck = full.slice(top);

            G.roundNumber = 1;
            G.roundHistory = [];
            G.reveal = null;
            G.mustChooseColumn = null;
            G.results = null;
            G.ended = false;

            G.lobby.started = true;
            G.log.push(`已有 ${count} 名玩家就位，游戏开始！每人发 10 张手牌。起始列阵：${G.rows.map((c, i) => `第 ${i + 1} 列:${c[0].number}`).join('、')}。`);
            events.endPhase();
            return undefined;
          },
        },
      },
    },

    play: {
      turn: {
        // 每回合（同时出牌回合）开始时重置 pickedCard
        onBegin: ({ G }) => {
          if (G.ended || G.mustChooseColumn) return;
          if (!allPicked(G)) {
            // 新回合开始：若上一回合已清空，重新等待选牌；否则玩家继续选
          }
        },
        order: {
          playOrder: ({ G }) => G.playOrder,
          first: () => 0,
          next: ({ ctx }) => (ctx.playOrderPos + 1) % ctx.playOrder.length,
        },
        // 所有玩家都处于 active：选牌 move 内部自行校验
        activePlayers: { all: 'play' },
      },
    },
  },

  moves: {
    /**
     * 选择本回合要打出的手牌（同时出牌）。
     * 所有玩家都选完后自动触发结算接龙。
     */
    pickCard: {
      client: false,
      move: ({ G, ctx, playerID, random }, cardIndex) => {
        if (ctx.phase !== 'play') return INVALID_MOVE;
        if (G.ended) return INVALID_MOVE;
        if (G.mustChooseColumn) return INVALID_MOVE; // 有人需要选列收牌时，其他人不能选牌

        const p = G.players[playerID];
        if (!p || !Array.isArray(p.hand) || p.hand.length === 0) return INVALID_MOVE;
        if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= p.hand.length) {
          return INVALID_MOVE;
        }
        p.pickedCard = cardIndex;
        G.log.push(`玩家 ${pLabel(playerID)} 已出牌。`);

        if (allPicked(G)) {
          startReveal(G);
          resolveRound(G, random);
        }
        return undefined;
      },
    },

    /**
     * 当你的牌比所有列尾都小时，必须任选一列收走全部牌。
     * 此 move 处理收牌 + 放置自己的牌，然后继续本回合剩余牌的接龙。
     */
    chooseColumn: {
      client: false,
      move: ({ G, ctx, playerID, random }, columnIndex) => {
        if (ctx.phase !== 'play') return INVALID_MOVE;
        if (G.ended) return INVALID_MOVE;
        if (!G.mustChooseColumn || G.mustChooseColumn.playerID !== playerID) return INVALID_MOVE;
        if (!Number.isInteger(columnIndex) || columnIndex < 0 || columnIndex >= G.rows.length) {
          return INVALID_MOVE;
        }

        // 升级前已暂停选列的对局可能还没有亮牌记录。
        if (!G.reveal) startReveal(G);
        const pick = G.reveal.cards[G.reveal.placements.length];
        placeCard(G, pick, columnIndex, true);
        G.mustChooseColumn = null;
        resolveRound(G, random);
        return undefined;
      },
    },

    /**
     * 返回房间大厅 / 结束后开始新一局。
     */
    backToLobby: ({ G, ctx, playerID, events }) => {
      if (!G.lobby || !G.lobby.started) return INVALID_MOVE;
      if (!G.ended && playerID !== (G.hostID ?? '0')) return INVALID_MOVE;
      const hostID = G.hostID ?? '0';
      const endedByHost = !G.ended;
      const fresh = freshTake6G(ctx, endedByHost
        ? '房主已结束本局，房间已重置，可开始新一局。'
        : '本局已结束，房间已重置，可开始新一局。');
      readyBots(fresh.lobby, G.lobby.botIDs);
      for (const k of Object.keys(G)) delete G[k];
      Object.assign(G, fresh);
      G.hostID = hostID;
      events.setPhase('lobby');
      return undefined;
    },
  },

  /**
   * 玩家视角：他人手牌仅显示张数；其他玩家的 pickedCard 不暴露（显示为 null 或已选状态标记）。
   * 注：由于是同步出牌，在所有人选完之前，pickedCard 对其他玩家不可见；仅当 mustChooseColumn 时，
   * 需要其他玩家知道「某玩家需要选列」。playerView 中隐藏 pickedCard 细节。
   */
  playerView: ({ G, playerID }) => {
    const players = {};
    for (const id of Object.keys(G.players)) {
      const p = G.players[id];
      // 自己的 pickedCard 必须可见（否则无法显示已选状态）；他人的 pickedCard 仅显示「是否已选」，不能泄露选了哪张
      players[id] = {
        hand: id === playerID ? p.hand : p.hand.length,
        totalBulls: p.totalBulls,
        // pickedCard 自己看得到具体索引，其他人只看到是否已选
        pickedCard: id === playerID ? p.pickedCard : (p.pickedCard !== null),
      };
    }
    return {
      ...G,
      deck: [],
      players,
    };
  },
};

export default Take6Game;
