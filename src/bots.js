/**
 * src/bots.js
 * 服务端 AI 机器人模块。
 *
 * 提供：
 * - 每个游戏的 enumerate(G, ctx, playerID)：枚举当前玩家在该状态下的合法 move 及参数
 *   （返回 { move, args } 格式，boardgame.io Bot 基类会包装为 MAKE_MOVE action，
 *    即 { type: 'MAKE_MOVE', payload: { type, args, playerID } }）
 * - 每个游戏的 getActor(G, ctx, botIDs)：判断当前应由哪个 bot 行动
 *   （多数游戏用 ctx.currentPlayer；Presages/胡闹运动会使用自定义状态指针）
 * - 统一挑选策略评分最高的合法动作，同分时使用 Bot 的随机种子
 */

import { choices as roseChoices, blade, roseView } from './blades-rose.js';
import { red7Actions, red7Strategy } from './bots/red7.js';
import { regicideActions, regicideStrategy } from './bots/regicide.js';
import { take6Bot } from './bots/take6.js';
import { bloodBot } from './bots/blood-bound.js';
import { actions as deadMansDrawActions } from './dead-mans-draw.js';
import { deadMansDrawStrategy } from './bots/dead-mans-draw.js';
import { randomInt } from 'node:crypto';
import { Bot } from 'boardgame.io/dist/esm/ai.js';
import { GEMS, RESERVE_LIMIT, paymentQuote, eligibleNobles, canTakeGems } from './splendor.js';
import { courtisansStrategy } from './bots/courtisans.js';
import { presagesStrategy } from './bots/presages.js';
import { athleteStrategy } from './bots/athlete.js';
import { splendorStrategy, returnsFor } from './bots/splendor.js';

class StrategyBot extends Bot {
  constructor(entry, seed) {
    super({ enumerate: entry.enumerate, seed });
    this.strategy = entry.strategy;
  }

  async play({ G, ctx }, id) {
    const moves = this.enumerate(G, ctx, id);
    if (moves.length < 2) return { action: moves[0] ?? null };
    const score = this.strategy(G, id, () => this.random());
    const best = [];
    let high = -Infinity;
    for (const move of moves) {
      const value = score(move.payload.args, move.payload.type);
      if (value > high) {
        high = value;
        best.length = 0;
      }
      if (value === high) best.push(move);
    }
    return { action: this.random(best.length ? best : moves) };
  }
}

function enumerateCourtisans(G, ctx, playerID) {
  if (ctx.phase !== 'play' || G.ended) return [];
  if (playerID !== ctx.currentPlayer) return [];

  const me = G.players[playerID];
  if (!me) return [];
  const actions = [];

  // 1) 有待结算刺客：必须先 resolveAssassin（null = 不发动）
  if (G.pendingAssassin) {
    actions.push({ move: 'resolveAssassin', args: [null] });
    const pending = G.pendingAssassin;
    let area = null;
    if (pending.location.kind === 'territory') area = G.players[pending.location.owner]?.territory || [];
    else if (pending.location.kind === 'table') area = G.table[pending.location.zone] || [];
    if (area) {
      for (let i = 0; i < area.length; i++) {
        const card = area[i];
        if (card.id === pending.assassinCardId || card.type === 'guard') continue;
        actions.push({ move: 'resolveAssassin', args: [i] });
      }
    }
    return actions;
  }

  // 2) 出牌：三个去向各限一次
  const used = G.turnUsed || { own: false, opponent: false, table: false };
  for (let handIndex = 0; handIndex < me.hand.length; handIndex++) {
    if (!used.own) actions.push({ move: 'playCard', args: [handIndex, 'own', null] });
    if (!used.opponent) {
      for (const oppID of Object.keys(G.players)) {
        if (oppID === playerID) continue;
        actions.push({ move: 'playCard', args: [handIndex, 'opponent', oppID] });
      }
    }
    if (!used.table) {
      actions.push({ move: 'playCard', args: [handIndex, 'table', 'favored'] });
      actions.push({ move: 'playCard', args: [handIndex, 'table', 'disfavored'] });
    }
  }

  // 3) 全部打出后手动结束回合
  if (G.turnPlayCount >= G.turnDrawCount && me.hand.length === 0) {
    actions.push({ move: 'endTurn', args: [] });
  }
  return actions;
}

/** 律法约束下手牌是否可出（无合法牌时任意牌可出）。 */
function presagesLawAllows(G, playerID, card) {
  if (!G.law) return true;
  const hand = G.players[playerID]?.hand;
  if (!Array.isArray(hand)) return true;
  const meets = (c) => (G.law.mode === 'lower' ? c.number < 15 : c.number > 15);
  if (!hand.some(meets)) return true;
  return meets(card);
}

function enumeratePresages(G, ctx, playerID) {
  if (ctx.phase !== 'play' || G.ended) return [];
  const me = G.players[playerID];
  if (!me) return [];
  const actions = [];

  if (G.pending && G.pending.playerID !== playerID) return [];
  if (G.finalCompare?.confirmed[playerID] || G.turnConfirm?.[playerID]) return [];
  // 最终比牌确认（全体参与）
  if (G.finalCompare && !G.finalCompare.confirmed[playerID]) {
    actions.push({ move: 'confirmFinalCompare', args: [] });
    return actions;
  }
  // 回合结束确认（全体参与）
  if (G.turnConfirm && !G.turnConfirm[playerID]) {
    actions.push({ move: 'confirmTurnEnd', args: [] });
    return actions;
  }
  // pending 效果结算
  const pending = G.pending;
  if (pending && pending.playerID === playerID) {
    switch (pending.type) {
      case 'law':
        actions.push({ move: 'resolveLaw', args: ['lower'] });
        actions.push({ move: 'resolveLaw', args: ['higher'] });
        break;
      case 'dream':
        for (let i = 0; i < me.hand.length; i++) {
          if (presagesLawAllows(G, playerID, me.hand[i])) actions.push({ move: 'resolveDream', args: [i] });
        }
        break;
      case 'envy':
        for (let i = 0; i < G.field.length; i++) {
          if (G.field[i].card.id !== pending.envyCardId) actions.push({ move: 'resolveEnvy', args: [i] });
        }
        break;
      case 'secretTarget':
        for (const id of Object.keys(G.players)) {
          if (G.players[id]?.hand.length > 0) actions.push({ move: 'resolveSecretTarget', args: [id] });
        }
        break;
      case 'secretViewer':
        for (const id of Object.keys(G.players)) actions.push({ move: 'resolveSecretViewer', args: [id] });
        break;
      case 'secretReveal':
        for (let i = 0; i < me.hand.length; i++) actions.push({ move: 'resolveSecretReveal', args: [i] });
        break;
      case 'angerTarget':
        for (const id of Object.keys(G.players)) {
          if (id !== playerID && G.field.some((e) => e.owner === id)) {
            actions.push({ move: 'resolveAngerTarget', args: [id] });
          }
        }
        break;
      case 'angerField':
        for (let i = 0; i < G.field.length; i++) {
          if (G.field[i].owner === playerID) actions.push({ move: 'resolveAngerField', args: [i] });
        }
        break;
      case 'angerHand':
        for (let i = 0; i < me.hand.length; i++) actions.push({ move: 'resolveAngerHand', args: [i] });
        break;
      case 'betrayalHand':
        for (let i = 0; i < me.hand.length; i++) actions.push({ move: 'resolveBetrayalHand', args: [i] });
        break;
      case 'betrayalField':
        for (let i = 0; i < G.field.length; i++) {
          if (G.field[i].card.id !== pending.betrayalCardId) actions.push({ move: 'resolveBetrayalField', args: [i] });
        }
        break;
      case 'absoluteTarget':
        for (const id of Object.keys(G.players)) {
          if (id !== playerID && G.players[id]?.hand.length > 0 && me.hand.length > 0) {
            actions.push({ move: 'resolveAbsoluteTarget', args: [id] });
          }
        }
        break;
      case 'absoluteMine':
        for (let i = 0; i < me.hand.length; i++) actions.push({ move: 'resolveAbsoluteMine', args: [i] });
        break;
      case 'absoluteTheirs':
        for (let i = 0; i < me.hand.length; i++) actions.push({ move: 'resolveAbsoluteTheirs', args: [i] });
        break;
      case 'luck':
        for (let i = 0; i < me.hand.length; i++) {
          if (me.hand[i].number !== 12) actions.push({ move: 'resolveLuck', args: [i] });
        }
        break;
      default:
        break;
    }
    return actions;
  }

  // 正常出牌：仅 playStage 本人
  if (playerID === G.playStage && me.hand.length > 0) {
    for (let i = 0; i < me.hand.length; i++) {
      if (presagesLawAllows(G, playerID, me.hand[i])) {
        actions.push({ move: 'playCard', args: [i, ''] });
        if (me.hand[i].number === 21) {
          for (const pid of G.playOrder) {
            if (pid !== playerID && !G.playedSet[pid]) actions.push({ move: 'playCard', args: [i, pid] });
          }
        }
      }
    }
  }
  return actions;
}

function enumerateMagicalAthlete(G, ctx, playerID) {
  const actions = [];
  if (G.ended || G.results) return actions;

  if (ctx.phase === 'draft' && G.draft) {
    const draft = G.draft;
    if (String(draft.order[draft.pick]) === playerID) {
      for (const id of draft.pool) actions.push({ move: 'pickRacer', args: [id] });
    }
    return actions;
  }

  if (ctx.phase === 'race' && G.race) {
    const race = G.race;
    // 上场选人
    if (race.step === 'lineup' && !race.lineups[playerID]) {
      const player = G.players[playerID];
      if (player) {
        const available = (player.team || []).filter((id) => !(player.used || []).includes(id));
        const size = G.racersPerRace || 2;
        const combos = (arr, k) => {
          if (k === 1) return arr.map((x) => [x]);
          const out = [];
          for (let i = 0; i < arr.length; i++) {
            for (const rest of combos(arr.slice(i + 1), k - 1)) out.push([arr[i], ...rest]);
          }
          return out;
        };
        for (const combo of combos(available, size)) {
          actions.push({ move: 'selectRacers', args: [race.index, combo] });
        }
      }
      return actions;
    }
    // 技能选择
    if (race.pending && race.pending.playerID === playerID) {
      for (const opt of race.pending.options || []) {
        actions.push({ move: 'chooseAbility', args: [opt.value] });
      }
      return actions;
    }
    // 移动选手
    if (race.step === 'running' && !race.pending && !race.turn
      && String(race.turnPlayer) === playerID) {
      for (const id of race.turnOptions || []) actions.push({ move: 'moveRacer', args: [id] });
    }
  }
  return actions;
}

function enumerateSplendor(G, ctx, playerID) {
  if (ctx.phase !== 'play' || G.results || G.step === 'finished') return [];
  if (playerID !== ctx.currentPlayer) return [];
  const me = G.players[playerID];
  if (!me) return [];
  const actions = [];
  const step = G.step;

  // confirm：结束回合
  if (step === 'confirm') return [{ move: 'endTurn', args: [] }];

  if (step === 'return') {
    return returnsFor(me.tokens).map(counts => ({ move: 'returnTokens', args: [counts] }));
  }

  // noble：认领贵族（eligibleNobles > 1 时才进入该 step）
  if (step === 'noble') {
    for (const noble of eligibleNobles(me, G.nobles)) {
      actions.push({ move: 'claimNoble', args: [noble.id] });
    }
    return actions;
  }

  // ---- action ----
  const available = GEMS.filter(c => G.bank[c] > 0);
  function take(colors) {
    if (canTakeGems(G.bank, colors)) actions.push({ move: 'takeGems', args: [colors] });
  }
  if (available.length <= 3) take(available);
  else {
    available.forEach((a, i) => {
      for (let j = i + 1; j < available.length; j++) {
        for (const c of available.slice(j + 1)) take([a, available[j], c]);
      }
    });
  }
  for (const c of available) take([c, c]);

  // 预留卡：市场各卡 + 牌库顶
  if ((me.reserved || []).length < RESERVE_LIMIT) {
    for (let tier = 0; tier < 3; tier++) {
      const row = G.market?.[tier] || [];
      for (let slot = 0; slot < row.length; slot++) {
        const card = row[slot];
        if (card?.id) actions.push({ move: 'reserveCard', args: ['market', tier, slot, card.id] });
      }
      if ((G.decks?.[tier] || []).length > 0) {
        actions.push({ move: 'reserveCard', args: ['deck', tier, -1, ''] });
      }
    }
  }

  // 购买：市场 + 已预留（goldByColor 传 undefined 让服务端按 minimumGold 结算）
  for (let tier = 0; tier < 3; tier++) {
    const row = G.market?.[tier] || [];
    for (let slot = 0; slot < row.length; slot++) {
      const card = row[slot];
      if (card?.id && paymentQuote(me, card).affordable) {
        actions.push({ move: 'buyCard', args: ['market', tier, slot, card.id, undefined] });
      }
    }
  }
  (me.reserved || []).forEach((entry) => {
    if (entry?.card?.id && paymentQuote(me, entry.card).affordable) {
      actions.push({ move: 'buyCard', args: ['reserved', -1, -1, entry.card.id, undefined] });
    }
  });

  // 无任何可行动作时 passTurn（有动作时 passTurn 是非法的）
  if (actions.length === 0) actions.push({ move: 'passTurn', args: [] });
  return actions;
}

function turnBot(actions, strategy) {
  const active = (G, ctx) => ctx.phase === 'play' && !G.ended;
  return {
    enumerate: (G, ctx, id) => active(G, ctx) && ctx.currentPlayer === id ? actions(G, id) : [],
    getActor: (G, ctx, ids) => active(G, ctx) && ids.includes(ctx.currentPlayer) ? ctx.currentPlayer : null,
    strategy,
  };
}

const BOTS = {
  red7: turnBot(red7Actions, red7Strategy),
  regicide: turnBot(regicideActions, regicideStrategy),
  take6: take6Bot,
  blades_rose: {
    enumerate: (G, ctx, id) => roseChoices(G, id).map(value => ({ move:'choose', args:[value] })),
    getActor: (G, ctx, ids) => ctx.phase !== 'play' ? null : G.step === 'claim'
      ? ids.find(id => roseChoices(G,id).length) ?? null : ids.includes(G.actor) ? G.actor : null,
    strategy: (state, id, random) => {
      const G = roseView({ G:state, playerID:id });
      const red = blade(G.players[id].role);
      const played = G.ids.filter(i => i !== id && G.plays[i]);
      const danger = played.some(i => G.players[i].recognized);
      const ambush = played.some(i => G.players[i].investigated || G.players[i].recognized);
      return ([value]) => {
        if (G.step !== 'play' && G.step !== 'replace') return random();
        if (blade(value)) return ambush || played.length >= 2 ? 5 : random() * 2;
        if (value === 'pass') return G.round === G.ids.length ? -1 : 1;
        if (value === '幽魂') return danger || red ? 1.4 : 0;
        if (red) return danger ? 3 : 0;
        if (danger && G.round < G.ids.length) return 0;
        if (value === '白蔷薇') return G.alive || G.round === G.ids.length || G.order.at(-1) === id ? 4 : random()*3;
        return 2;
      };
    },
  },
  blood_bound: bloodBot,
  courtisans: {
    enumerate: enumerateCourtisans,
    strategy: courtisansStrategy,
    // 回合制：currentPlayer 即行动者
    getActor: (G, ctx, botIDs) => (botIDs.includes(ctx.currentPlayer) ? ctx.currentPlayer : null),
  },
  presages: {
    enumerate: enumeratePresages,
    strategy: presagesStrategy,
    // 自定义指针：pending.playerID / turnConfirm / finalCompare / playStage
    getActor: (G, _ctx, botIDs) => {
      if (G.ended) return null;
      if (G.pending) return botIDs.includes(G.pending.playerID) ? G.pending.playerID : null;
      if (G.turnConfirm) {
        const waiting = botIDs.find((id) => !G.turnConfirm[id]);
        if (waiting) return waiting;
      }
      if (G.finalCompare) {
        const waiting = botIDs.find((id) => !G.finalCompare.confirmed[id]);
        if (waiting) return waiting;
      }
      if (G.playStage && botIDs.includes(G.playStage)) return G.playStage;
      return null;
    },
  },
  magical_athlete: {
    enumerate: enumerateMagicalAthlete,
    strategy: athleteStrategy,
    // 自定义指针：draft.pick / lineup / race.pending / race.turnPlayer
    getActor: (G, ctx, botIDs) => {
      if (G.ended || G.results) return null;
      if (ctx.phase === 'draft' && G.draft) {
        const pid = String(G.draft.order[G.draft.pick] ?? '');
        return botIDs.includes(pid) ? pid : null;
      }
      if (ctx.phase === 'race' && G.race) {
        const race = G.race;
        if (race.step === 'lineup') {
          const waiting = botIDs.find((id) => !race.lineups[id] && G.players[id]);
          if (waiting) return waiting;
        }
        if (race.pending && botIDs.includes(race.pending.playerID)) return race.pending.playerID;
        if (race.step === 'running' && !race.pending && !race.turn
          && botIDs.includes(String(race.turnPlayer))) return String(race.turnPlayer);
      }
      return null;
    },
  },
  dead_mans_draw: {
    enumerate: (G, ctx, id) => ctx.phase === 'play' && ctx.currentPlayer === id ? deadMansDrawActions(G, id) : [],
    strategy: deadMansDrawStrategy,
    getActor: (G, ctx, botIDs) => ctx.phase === 'play' && !G.results && botIDs.includes(ctx.currentPlayer)
      ? ctx.currentPlayer : null,
  },
  splendor: {
    enumerate: enumerateSplendor,
    strategy: splendorStrategy,
    getActor: (G, ctx, botIDs) => {
      if (G.results || G.step === 'finished') return null;
      return botIDs.includes(ctx.currentPlayer) ? ctx.currentPlayer : null;
    },
  },
};

export function hasBot(gameName) {
  return !!BOTS[gameName];
}

/** 把 ai 相关信息挂在 game 上（供后续扩展 / 调试）。 */
export function attachAI(game) {
  const entry = BOTS[game.name];
  if (!entry) return game;
  return { ...game, ai: { enumerate: entry.enumerate } };
}

/** 创建 Bot 实例（seed 可选；不传则用 Math.random）。 */
export function createBot(game, seed) {
  const entry = BOTS[game.name];
  if (!entry) return null;
  return new StrategyBot(entry, seed);
}

/** 判断该状态下应由哪个 bot 行动；无则返回 null。 */
export function getBotActor(gameName, state, botIDs) {
  const entry = BOTS[gameName];
  if (!entry) return null;
  return entry.getActor(state.G, state.ctx, botIDs);
}

const BOT_NAMES = Array.from('BCDEFGHIJKLMNOPQRSTUVWXYZ', letter => `哆啦${letter}梦`);

export function randomBotName(players) {
  const taken = new Set(Object.values(players).map(player => player?.name));
  const available = BOT_NAMES.filter(name => !taken.has(name));
  return available.length ? available[randomInt(available.length)] : null;
}
