import { readyBots } from './lobby.js';

/**
 * 亡命神抽：依据 docs/rules/dead-mans-draw.md 实现的抽牌冒险。
 *
 * - 战利品牌共 60 张，10 种花色各 6 张（美人鱼 4–9，其余 2–7）。
 * - 每种花色最小的一张组成 10 张弃牌堆，其余 50 张洗混作为抽牌堆。
 * - 回合内逐张翻入甲板区；花色重复立刻爆牌，且重复牌的技能不发动。
 * - 未爆牌必须结算花色技能；技能带进来的牌同样先查重。之后可继续翻牌，
 *   或把整排甲板区收进宝库。
 * - 抽牌堆抽完后，抽走最后一张的玩家结算完本回合，全员按宝库每种花色的
 *   最高点数计分；同分比宝库张数，仍相同则并列获胜。
 */

export const SUITS = {
  anchor: { name: '船锚', text: '爆牌时仍可保住船锚左侧已翻开的牌', color: '#a9c2ff' },
  hook: { name: '钩索', text: '从自己宝库任选一堆，把顶牌移入甲板区', color: '#c3b2ff' },
  cannon: { name: '火炮', text: '任选一名对手宝库的一堆，弃掉它的顶牌', color: '#ffb08d' },
  key: { name: '钥匙', text: '与宝箱一起收走时触发宝箱奖励', color: '#ffd98a' },
  chest: { name: '宝箱', text: '与钥匙同行收走时，从弃牌堆补等量奖励牌入库', color: '#e9b877' },
  map: { name: '地图', text: '洗混弃牌堆并翻开最多 3 张，必须选 1 张移入甲板区', color: '#8fd9a6' },
  oracle: { name: '先知', text: '公开牌堆顶：可翻入甲板区，或盖回原位并收牌', color: '#d8b8ff' },
  sword: { name: '长剑', text: '夺取自己宝库缺少的花色，从对手宝库取顶牌移入甲板区', color: '#cfdcee' },
  kraken: { name: '海怪', text: '收牌前必须再让至少 2 张牌进入甲板区', color: '#8edaff' },
  mermaid: { name: '美人鱼', text: '没有主动技能，点数高于其他花色', color: '#ffb0d6' },
};
export const SUIT_KEYS = Object.keys(SUITS);

export const CARD_VALUES = Object.fromEntries(SUIT_KEYS.map(suit => [
  suit, suit === 'mermaid' ? [4, 5, 6, 7, 8, 9] : [2, 3, 4, 5, 6, 7],
]));

const card = (suit, value) => ({ id: `${suit}-${value}`, suit, value });

/** 10 张正面弃牌堆 + 50 张抽牌堆。 */
export function dealPiles(random) {
  const discard = [];
  const deck = [];
  for (const suit of SUIT_KEYS) {
    const [first, ...rest] = CARD_VALUES[suit];
    discard.push(card(suit, first));
    for (const value of rest) deck.push(card(suit, value));
  }
  return { deck: random.Shuffle(deck), discard: random.Shuffle(discard) };
}

export function freshState() {
  return {
    lobby: { ready: {}, started: false },
    players: {},
    playOrder: [],
    deck: [],
    discard: [],
    play: [],
    entered: 0,       // 本回合进入甲板区的牌数（含技能带进来的牌）
    krakenNeed: 0,    // 海怪要求：entered 达到该值才能收牌
    pending: null,    // 等待玩家选择的技能
    notes: [],        // 本航次技能造成的公开影响（如火炮弃牌）
    log: [],          // 每次航次的结果，供航海日志展示
    results: null,
  };
}

/** 宝库某花色堆顶（堆内按点数升序，堆顶即最大点数）。 */
export function vaultTop(vault, suit) {
  const pile = vault[suit];
  return pile?.length ? pile[pile.length - 1] : null;
}

/** 宝库总分：每种花色只计堆顶最大点数。 */
export function vaultScore(vault) {
  return SUIT_KEYS.reduce((sum, suit) => sum + (vaultTop(vault, suit)?.value ?? 0), 0);
}

/** 宝库张数（同分时的第二判据）。 */
export function vaultCount(vault) {
  return SUIT_KEYS.reduce((n, suit) => n + (vault[suit]?.length ?? 0), 0);
}

/** 现在收牌能让自己宝库提升多少分。 */
export function collectValue(G, playerID) {
  const vault = G.players[playerID]?.vault ?? {};
  const tops = Object.fromEntries(SUIT_KEYS.map(suit => [suit, vaultTop(vault, suit)?.value ?? 0]));
  for (const c of G.play) tops[c.suit] = Math.max(tops[c.suit], c.value);
  return SUIT_KEYS.reduce((sum, suit) => sum + tops[suit] - (vaultTop(vault, suit)?.value ?? 0), 0);
}

/** 没有待结算技能与海怪限制时能否收牌。 */
export function collectAllowed(G) {
  if (!G.play.length) return false;
  return G.krakenNeed <= G.entered || (G.deck?.length ?? G.deckCount) === 0;
}

export function canCollect(G) {
  return !G.results && !G.pending && collectAllowed(G);
}

function placeInVault(vault, c) {
  const pile = vault[c.suit] ?? (vault[c.suit] = []);
  pile.push(c);
  pile.sort((a, b) => a.value - b.value);
}

function finish(G) {
  const score = id => vaultScore(G.players[id].vault);
  const count = id => vaultCount(G.players[id].vault);
  const ranking = [...G.playOrder].sort((a, b) => score(b) - score(a) || count(b) - count(a));
  const best = ranking[0];
  G.results = {
    ranking,
    winners: ranking.filter(id => score(id) === score(best) && count(id) === count(best)),
  };
}

function endTurn(state, entry) {
  const { G, playerID, events } = state;
  G.log.push({ playerID, notes: G.notes, ...entry });
  G.pending = null;
  G.play = [];
  G.entered = 0;
  G.krakenNeed = 0;
  G.notes = [];
  if (G.deck.length === 0) {
    finish(G);
    return;
  }
  events.endTurn();
}

/** 爆牌：船锚左侧的牌入库，船锚及其后的牌全部弃掉。 */
function bust(state) {
  const { G } = state;
  const anchorAt = G.play.findIndex(c => c.suit === 'anchor');
  const lost = G.play.splice(anchorAt < 0 ? 0 : anchorAt);
  doCollect(state, lost);
}

function cannonTargets(G, playerID) {
  const options = [];
  for (const pid of G.playOrder) {
    if (pid === playerID) continue;
    for (const suit of SUIT_KEYS) {
      if (G.players[pid]?.vault?.[suit]?.length) options.push({ playerID: pid, suit });
    }
  }
  return options;
}

function swordTargets(G, playerID) {
  const mine = G.players[playerID].vault;
  const options = [];
  for (const suit of SUIT_KEYS) {
    if (mine[suit]?.length) continue;
    for (const pid of G.playOrder) {
      if (pid !== playerID && G.players[pid]?.vault?.[suit]?.length) {
        options.push({ playerID: pid, suit });
        break;
      }
    }
  }
  return options;
}

/** 新牌进入甲板区后的查重与技能开启。 */
function openAbility(state, c) {
  const { G, playerID } = state;
  switch (c.suit) {
    case 'anchor':
    case 'key':
    case 'chest':
    case 'mermaid':
      return;
    case 'kraken':
      G.krakenNeed = Math.max(G.krakenNeed, G.entered + 2);
      return;
    case 'hook': {
      const suits = SUIT_KEYS.filter(suit => G.players[playerID].vault[suit]?.length);
      if (suits.length) G.pending = { type: 'hook', playerID, suits };
      return;
    }
    case 'cannon': {
      const options = cannonTargets(G, playerID);
      if (options.length) G.pending = { type: 'cannon', playerID, options };
      return;
    }
    case 'map': {
      if (!G.discard.length) return;
      const pool = state.random.Shuffle(G.discard.slice());
      const revealed = pool.slice(0, 3);
      G.discard = pool.slice(3);
      G.pending = { type: 'map', playerID, revealed };
      return;
    }
    case 'oracle': {
      if (G.deck.length) G.pending = { type: 'oracle', playerID, card: { ...G.deck[0] } };
      return;
    }
    case 'sword': {
      const options = swordTargets(G, playerID);
      if (options.length) G.pending = { type: 'sword', playerID, options };
      return;
    }
    default:
  }
}

function enterPlay(state, c) {
  const { G } = state;
  G.play.push(c);
  G.entered++;
  if (G.play.filter(other => other.suit === c.suit).length > 1) {
    bust(state);
    return;
  }
  openAbility(state, c);
}

/** 钥匙和宝箱本身也计入奖励基数。客户端只知道弃牌堆张数。 */
export function chestBonusCount(G) {
  if (!G.play.some(c => c.suit === 'key') || !G.play.some(c => c.suit === 'chest')) return 0;
  return Math.min(G.play.length, G.discard?.length ?? G.discardCount);
}

function doCollect(state, lost = []) {
  const { G, playerID } = state;
  const count = chestBonusCount(G);
  const cards = G.play.splice(0);
  const vault = G.players[playerID].vault;
  for (const c of cards) placeInVault(vault, c);
  let bonus = [];
  if (count) {
    const pool = state.random.Shuffle(G.discard.slice());
    bonus = pool.slice(0, count);
    G.discard = pool.slice(count);
    for (const c of bonus) placeInVault(vault, c);
  }
  // 先结算受保护的牌，避免本次爆牌弃掉的牌被抽回。
  if (lost.length) G.discard.push(...lost);
  endTurn(state, {
    bust: lost.length > 0, saved: cards, lost, collected: cards.length,
    bonus: bonus.length, bonusCards: bonus, cards: [...cards, ...lost],
  });
}

function start({ G, ctx, random, playerID, events }) {
  const ids = ctx.playOrder.filter(id => G.lobby.ready[id]);
  if (playerID !== (G.hostID ?? '0') || !ids.includes(playerID) || ids.length < 2) return 'INVALID_MOVE';
  const first = random.Die(ids.length) - 1;
  G.playOrder = [...ids.slice(first), ...ids.slice(0, first)];
  G.players = Object.fromEntries(ids.map(id => [id, { vault: {} }]));
  const piles = dealPiles(random);
  G.deck = piles.deck;
  G.discard = piles.discard;
  G.lobby.started = true;
  events.endPhase();
}

function onTurn(move) {
  return { client: false, move: (state, ...args) => {
    const { G, ctx, playerID } = state;
    if (G.results || !G.lobby.started || !G.players[playerID] || ctx.currentPlayer !== playerID) {
      return 'INVALID_MOVE';
    }
    return move(state, ...args);
  } };
}

/** 机器人枚举：与真人共用同一套合法动作。 */
export function actions(G, id) {
  if (G.results || !G.lobby.started || !G.players[id]) return [];
  const me = G.players[id];
  if (G.pending) {
    const pending = G.pending;
    if (pending.playerID !== id) return [];
    switch (pending.type) {
      case 'hook':
        return pending.suits.filter(suit => me.vault[suit]?.length)
          .map(suit => ({ move: 'resolveHook', args: [suit] }));
      case 'cannon':
        return pending.options.map(o => ({ move: 'resolveCannon', args: [o.playerID, o.suit] }));
      case 'sword':
        return pending.options.map(o => ({ move: 'resolveSword', args: [o.playerID, o.suit] }));
      case 'map':
        return pending.revealed.map((c, index) => ({ move: 'resolveMap', args: [index] }));
      case 'oracle': {
        const moves = [];
        if (G.deck.length) moves.push({ move: 'resolveOracle', args: ['draw'] });
        if (collectAllowed(G)) moves.push({ move: 'resolveOracle', args: ['keep'] });
        return moves;
      }
      default:
        return [];
    }
  }
  const moves = [];
  if (G.deck.length) moves.push({ move: 'drawCard', args: [] });
  if (canCollect(G)) moves.push({ move: 'collect', args: [] });
  return moves;
}

export const DeadMansDrawGame = {
  name: 'dead_mans_draw', minPlayers: 2, maxPlayers: 4, disableUndo: true, setup: freshState,
  phases: {
    lobby: {
      start: true, next: 'play', turn: { activePlayers: { all: 'waiting' } },
      moves: {
        lobbyReady: ({ G, playerID }) => { G.lobby.ready[playerID] = true; },
        startGame: { client: false, move: start },
      },
    },
    play: {
      turn: {
        order: {
          playOrder: ({ G }) => G.playOrder,
          first: () => 0,
          next: ({ ctx }) => (ctx.playOrderPos + 1) % ctx.playOrder.length,
        },
        activePlayers: { all: 'seated' },
      },
      moves: {
        drawCard: onTurn(state => {
          const { G } = state;
          if (G.pending || !G.deck.length) return 'INVALID_MOVE';
          enterPlay(state, G.deck.shift());
        }),
        collect: onTurn(state => {
          if (!canCollect(state.G)) return 'INVALID_MOVE';
          doCollect(state);
        }),
        resolveHook: onTurn((state, suit) => {
          const { G, playerID } = state;
          const pending = G.pending;
          if (pending?.type !== 'hook' || pending.playerID !== playerID || !pending.suits.includes(suit)) {
            return 'INVALID_MOVE';
          }
          const pile = G.players[playerID].vault[suit];
          if (!pile?.length) return 'INVALID_MOVE';
          const c = pile.pop();
          G.pending = null;
          enterPlay(state, c);
        }),
        resolveCannon: onTurn((state, targetID, suit) => {
          const { G, playerID } = state;
          const pending = G.pending;
          if (pending?.type !== 'cannon' || pending.playerID !== playerID
            || !pending.options.some(o => o.playerID === targetID && o.suit === suit)) {
            return 'INVALID_MOVE';
          }
          const pile = G.players[targetID]?.vault?.[suit];
          if (!pile?.length) return 'INVALID_MOVE';
          const c = pile.pop();
          G.discard.push(c);
          G.notes.push({ kind: 'cannon', playerID: targetID, suit, value: c.value });
          G.pending = null;
        }),
        resolveMap: onTurn((state, index) => {
          const { G, playerID } = state;
          const pending = G.pending;
          if (pending?.type !== 'map' || pending.playerID !== playerID) return 'INVALID_MOVE';
          if (!Number.isInteger(index) || index < 0 || index >= pending.revealed.length) return 'INVALID_MOVE';
          const [chosen] = pending.revealed.splice(index, 1);
          G.discard.push(...pending.revealed);
          G.pending = null;
          enterPlay(state, chosen);
        }),
        resolveOracle: onTurn((state, choice) => {
          const { G, playerID } = state;
          const pending = G.pending;
          if (pending?.type !== 'oracle' || pending.playerID !== playerID) return 'INVALID_MOVE';
          if (choice === 'draw') {
            if (!G.deck.length) return 'INVALID_MOVE';
            const c = G.deck.shift();
            G.pending = null;
            enterPlay(state, c);
            return;
          }
          if (choice !== 'keep' || !collectAllowed(G)) return 'INVALID_MOVE';
          G.pending = null;
          doCollect(state);
        }),
        resolveSword: onTurn((state, targetID, suit) => {
          const { G, playerID } = state;
          const pending = G.pending;
          if (pending?.type !== 'sword' || pending.playerID !== playerID
            || !pending.options.some(o => o.playerID === targetID && o.suit === suit)) {
            return 'INVALID_MOVE';
          }
          const pile = G.players[targetID]?.vault?.[suit];
          if (!pile?.length) return 'INVALID_MOVE';
          const c = pile.pop();
          G.pending = null;
          enterPlay(state, c);
        }),
        backToLobby: { client: false, move: ({ G, events, playerID, random }) => {
          const hostID = G.hostID ?? '0';
          if (!G.results && playerID !== hostID) return 'INVALID_MOVE';
          const next = freshState();
          readyBots(next.lobby, G.lobby.botIDs);
          events.setPhase('lobby');
          return { ...next, hostID };
        } },
      },
    },
  },

  // 抽牌堆与弃牌堆只公开张数；宝库与甲板区仍是公开信息。
  playerView: ({ G }) => {
    const { deck, discard, players, ...publicState } = G;
    return {
      ...publicState,
      deckCount: deck.length,
      discardCount: discard.length,
      players,
    };
  },
};
