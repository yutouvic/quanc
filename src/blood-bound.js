import { readyBots } from './lobby.js';

export const ATTACK_MS = 2_000;
export const RESPONSE_MS = 10_000;
export const roles = ['审判者','长老','刺客','弄臣','炼金术士','灵媒','守护者','狂战士','法师','交际花'];
export const clans = { rose: '玫瑰', beast: '野兽', order: '秘密结社', unknown: '未知' };
const rival = clan => clan === 'rose' ? 'beast' : 'rose';
const fresh = () => ({ lobby: { ready: {}, started: false }, ids: [], players: {}, log: [], turn: 1 });
const seat = id => Number(id) + 1 + '号';
const log = (G, line) => {
  G.log.unshift(line);
  if (G.log.length > 100) G.log.pop();
};
// 最近动作标记：座位头像上实时显示（attack/attacked/pass/block/offer/request）
const mark = (G, id, action) => {
  (G.marks ??= {})[id] = action;
};
// 伤害结算、短匕易主后清空全部状态，避免上一回合的标记残留
const clearMarks = G => { G.marks = {}; };
export const level = p => p.tokens.find(t => typeof t === 'number');
const guarded = (G, id) => G.ids.some(i => G.players[i].shield === id);

export function clanSize(count) {
  return Math.floor(count / 2);
}

// One true curse plus 1, 2 or 3 decoys, based on occupied seats.
export function curseCount(playerCount) {
  return ({ 7:2, 9:3, 11:4 })[playerCount] ?? 0;
}

export function printedClues(rank, clan) {
  if ([1, 5, 6].includes(rank)) return [clan, clan];
  if ([2, 3, 4].includes(rank)) return ['unknown', 'unknown'];
  return [clan, 'unknown'];
}

// Keep duplicate slots here. Only the action list merges identical choices.
export function clueSlots(p) {
  const { rank, clan } = p.card;
  const kinds = rank ? printedClues(rank, clan) : ['wild','wild'];
  const slots = kinds.map(kind => ({ kind, spent:false }));
  for (const t of p.tokens) {
    if (typeof t !== 'string') continue;
    const slot = slots.find(s => !s.spent && s.kind === t) || slots.find(s => !s.spent);
    if (slot) Object.assign(slot, { kind:t, spent:true });
  }
  // A staff changes only the unrevealed clues.
  if (p.staff) for (const slot of slots) if (!slot.spent) slot.kind = 'unknown';
  return slots;
}

export function remainingClues(p) {
  return clueSlots(p).filter(s => !s.spent).map(s => s.kind);
}

function start({ G, playerID, ctx, random, events }) {
  const ids = ctx.playOrder.filter(id => G.lobby.ready[id]).sort((a,b) => Number(a) - Number(b));
  if (playerID !== (G.hostID ?? '0') || !ids.includes(playerID) || ids.length < 6) return 'INVALID_MOVE';
  const cards = [];
  const ranks = [1,2,3,4,5,6,7,8,9];
  const rose = random.Shuffle(ranks);
  const beast = random.Shuffle(ranks);
  for (let i = 0; i < clanSize(ids.length); i++) {
    for (const [clan, rank] of [['rose', rose[i]], ['beast', beast[i]]]) {
      cards.push({ clan, rank, hint: rank === 3 ? rival(clan) : clan });
    }
  }
  if (ids.length % 2) cards.push({ clan: 'order', rank: 0, hint: random.Die(2) === 1 ? 'rose' : 'beast' });
  const deck = random.Shuffle(cards);
  // 全桌按房间座号顺时针排列，下一位即面向桌心时的左邻。
  G.ids = ids;
  G.players = Object.fromEntries(ids.map((id, i) => [id, {
    card: deck[i], tokens: [], seen: [], left: ids[(i + 1) % ids.length],
  }]));
  G.dagger = ids[random.Die(ids.length) - 1];
  G.marksHolder = G.dagger;
  G.step = 'act';
  G.startedAt = Date.now();
  G.lobby.started = true;
  log(G, seat(G.dagger) + '取得首把短匕');
  events.endPhase();
}

// Only expose the viewer's private deductions. Secret choices are also redacted in the move log.
export function bloodView({ G, playerID }) {
  if (!G.lobby.started) return G;
  const me = G.players[playerID];
  const players = {};
  for (const id of G.ids) {
    const { card, seen, picks, curse, left, ...pub } = G.players[id];
    players[id] = pub;
    if (curse) pub.curse = G.results || me?.card.rank === 0 ? curse : 'hidden';
    if (G.results || id === playerID || me?.seen.includes(id)) pub.card = card;
    if (id === playerID) Object.assign(pub, { seen, left, hint: G.players[left].card.hint, picks: picks || [] });
  }
  if (!G.attack) return { ...G, players };
  const now = Date.now();
  const attack = { ...G.attack, spinMs:Math.max(0, (G.attack.landsAt || 0) - now) };
  if (G.step === 'respond') {
    delete attack.offers;
    delete attack.requested;
    attack.remainingMs = Math.max(0, attack.deadline - now);
  }
  return { ...G, players, attack };
}

function capture(G, victim, source) {
  const clan = id => G.players[id].card.clan;
  const chiefs = {};
  for (const side of ['rose','beast']) {
    const members = G.ids.filter(id => clan(id) === side);
    members.sort((a,b) => G.players[a].card.rank - G.players[b].card.rank);
    chiefs[side] = members.some(id => G.players[id].quill) ? members.at(-1) : members[0];
  }
  const hit = chiefs[rival(clan(source))] === victim;
  let winner = hit ? clan(source) : rival(clan(source));
  let reason = hit ? '捕获敌方现任族长' : '误捕，另一氏族获胜';
  if (clan(victim) === 'order') {
    winner = 'order';
    reason = '审判者被捕，独自获胜';
  } else if (G.players[chiefs[winner]].curse === 'true') {
    winner = 'order';
    reason = '胜方族长身负真诅咒，审判者夺胜';
  }
  G.results = { chiefs, victim, source, winner, reason, winners: G.ids.filter(i => clan(i) === winner) };
  G.ended = true;
  G.step = 'end';
  log(G, seat(source) + '捕获了' + seat(victim));
}

function finish(G) {
  // 短匕易主即代表本回合结束：清空所有人的状态标记
  if (G.marksHolder !== G.dagger) clearMarks(G);
  G.marksHolder = G.dagger;
  G.turn++;
  G.step = 'act';
  G.attack = null;
  G.damage = null;
}

// Forced damage never opens another intervention or skill window.
function wound(G, id, source, count = 1, forceRank = false, attack = false) {
  if (G.players[id].tokens.length === 3) return capture(G, id, source);
  G.damage = { id, source, count, forceRank, attack };
  G.step = 'reveal';
}

function reveal(G, id, token) {
  const p = G.players[id];
  const d = G.damage;
  p.tokens.push(token);
  // Healing returns a token, but observers remember the rank and the greatest
  // number of each printed symbol seen together. Staff-made '?' gives no evidence.
  const evidence = p.evidence ??= {};
  if (typeof token === 'number') evidence.rank = token;
  else if (!p.staff) {
    const count = p.tokens.filter(t => t === token).length;
    evidence[token] = Math.max(evidence[token] || 0, count);
  }
  log(G, seat(id) + '亮出' + (typeof token === 'number' ? roles[token] : clans[token]) + ' · ' + p.tokens.length + '伤');
  if (p.tokens.length === 3 && p.shield) {
    log(G, seat(p.shield) + '失去盾牌');
    delete p.shield;
  }
  if (d.count > 1) return wound(G, id, d.source, d.count - 1);
  if (d.attack && typeof token === 'number') {
    G.step = 'skill';
    if (skillOptions(G, id).length) return;
  }
  finish(G);
}

function skillOptions(G, id) {
  const p = G.players[id];
  const others = G.ids.filter(i => i !== id);
  const targets = (action, filter = () => true) => others.filter(filter).map(i => action + ':' + i);
  const target = G.attack.target;
  const available = i => !guarded(G, i);
  switch (p.card.rank) {
    case 0: return G.ids.some(i => G.players[i].curse) ? [] : targets('curse', i => !p.picks?.includes(i));
    case 1: return p.quill ? [] : ['quill'];
    case 2: return targets('strike', available);
    case 3: return targets('peek', i => !p.picks?.includes(i));
    case 4: return target === id ? [] : [
      ...(available(target) ? ['harm:' + target] : []),
      ...(G.players[target].tokens.length ? ['heal:' + target] : []),
    ];
    case 5: return targets('force', available);
    case 6: return p.tokens.length < 3 && !p.shield ? targets('shield', available) : [];
    case 7: return available(G.attack.from) ? ['revenge:' + G.attack.from] : [];
    case 8: return targets('staff', i => !G.players[i].staff);
    case 9: return targets('fan', i => !G.players[i].fan);
  }
}

// The server, client and bot share this legal action list. Only the acting card is needed.
export function choices(G, id) {
  const p = G.players[id];
  if (!p || G.ended) return [];
  const a = G.attack;
  switch (G.step) {
    case 'act': return G.dagger !== id ? [] : G.ids.filter(i => i !== id).flatMap(i => [
      ...(!guarded(G, i) && (p.card.rank !== 0 || G.players[i].tokens.length < 3) ? ['attack:' + i] : []),
      'pass:' + i,
    ]);
    case 'respond':
      if (!a.waiting.includes(id)) return [];
      return a.target === id ? ['ask','take'] : ['offer','decline'];
    case 'offers': return id === a.target ? [...a.offers.map(i => 'accept:' + i), 'take'] : [];
    case 'reveal': {
      if (id !== G.damage.id) return [];
      const rank = level(p) === undefined ? ['rank'] : [];
      if (rank.length && G.damage.forceRank) return rank;
      const slots = remainingClues(p);
      return [...rank, ...new Set(slots.includes('wild') ? ['rose','beast','unknown'] : slots)];
    }
    case 'heal': return id === a.target ? p.tokens.map((_, i) => 'return:' + i) : [];
    case 'skill': return id === G.dagger ? [...skillOptions(G, id), ...(p.picks?.length ? [] : ['skip'])] : [];
    default: return [];
  }
}

function take(G, id) {
  G.dagger = id;
  wound(G, id, G.attack.from, 1, id !== G.attack.target, true);
}

function useSkill(G, id, action, target) {
  const p = G.players[id];
  const other = G.players[target];
  if (action === 'peek' || action === 'curse') {
    (p.picks ??= []).push(target);
    const total = action === 'peek' ? 2 : curseCount(G.ids.length);
    if (p.picks.length < total) return;
    if (action === 'peek') p.seen = [...new Set([...p.seen, ...p.picks])];
    else p.picks.forEach((i,k) => { G.players[i].curse = k === 0 ? 'true' : 'false'; });
    delete p.picks;
    log(G, seat(id) + (action === 'peek' ? '秘密查看了两张角色卡' : '分发了' + total + '枚诅咒（1 真、' + (total - 1) + ' 假）'));
    return finish(G);
  }
  log(G, seat(id) + '发动' + roles[p.card.rank] + '技能' + (target ? ' → ' + seat(target) : ''));
  switch (action) {
    case 'quill': p.quill = true; break;
    case 'strike':
    case 'force':
      mark(G, id, 'attack');
      mark(G, target, 'attacked');
      G.dagger = target;
      return wound(G, target, id, action === 'strike' ? 2 : 1, action === 'force');
    case 'revenge':
    case 'harm': return wound(G, target, id);
    case 'heal': G.step = 'heal'; return;
    case 'shield': p.shield = target; break;
    case 'staff': other.staff = p.staff = true; break;
    case 'fan': other.fan = true; break;
  }
  finish(G);
}

function closeResponses(G) {
  const a = G.attack;
  a.waiting = [];
  if (!a.requested || !a.offers.length) {
    a.offers = [];
    return take(G, a.target);
  }
  G.step = 'offers';
  a.offers.sort((x,y) => Number(x) - Number(y));
  log(G, seat(a.target) + '请求挡刀，' + a.offers.map(seat).join('、') + '愿意挡刀');
}

// Concurrent replies may carry the same boardgame.io state ID. Bind each one
// to this attack instead, and only accept one reply per eligible player.
function respond({ G, playerID }, choice, deadline) {
  const a = G.attack;
  if (G.step !== 'respond' || a.deadline !== deadline) return 'INVALID_MOVE';
  if (Date.now() >= deadline) return closeResponses(G);
  if (!choices(G, playerID).includes(choice)) return 'INVALID_MOVE';
  a.waiting = a.waiting.filter(i => i !== playerID);
  if (choice === 'ask') { a.requested = true; mark(G, a.target, 'request'); }
  if (choice === 'offer') { a.offers.push(playerID); mark(G, playerID, 'offer'); }
  if (!a.waiting.length) closeResponses(G);
}

function play({ G, playerID: id }, choice) {
  if (G.step === 'respond' || !choices(G, id).includes(choice)) return 'INVALID_MOVE';
  const [action, target] = choice.split(':');
  switch (action) {
    case 'pass':
      G.passes = (G.passes || 0) + 1;
      G.dagger = target;
      log(G, seat(id) + '传匕给' + seat(target));
      finish(G);
      // 清空上一回合状态后，仅保留本次传刀标记
      mark(G, id, 'pass');
      return;
    case 'attack': {
      G.passes = 0;
      log(G, seat(id) + '攻击' + seat(target));
      mark(G, id, 'attack');
      mark(G, target, 'attacked');
      const waiting = G.ids.filter(i => i !== target && i !== id && level(G.players[i]) === undefined);
      G.attack = { from:id, target, landsAt:Date.now() + ATTACK_MS, waiting:[], offers:[], requested:false };
      if (G.players[target].fan || !waiting.length) return take(G, target);
      G.attack.waiting = [target, ...waiting];
      G.attack.deadline = G.attack.landsAt + RESPONSE_MS;
      G.step = 'respond';
      return;
    }
    case 'take': return take(G, id);
    case 'accept':
      log(G, seat(target) + '为' + seat(id) + '挡刀');
      mark(G, target, 'block');
      return take(G, target);
    case 'rank': return reveal(G, id, G.players[id].card.rank);
    case 'unknown':
    case 'rose':
    case 'beast': return reveal(G, id, action);
    case 'return':
      G.players[id].tokens.splice(Number(target), 1);
      log(G, seat(id) + '回复了 1 点伤害');
      return finish(G);
    case 'skip': return finish(G);
    default: return useSkill(G, id, action, target);
  }
}

export const BloodBoundGame = {
  name: 'blood_bound', minPlayers: 6, maxPlayers: 12, disableUndo: true, setup: fresh, playerView: bloodView,
  phases: {
    lobby: {
      start: true, next: 'play', turn: { activePlayers: { all: 'waiting' } },
      moves: {
        lobbyReady: ({ G, playerID }) => { G.lobby.ready[playerID] = true; },
        startGame: { client: false, move: start },
      },
    },
    play: {
      turn: { activePlayers: { all: 'seated' } },
      moves: {
        respond: { client:false, redact:true, ignoreStaleStateID:true, move:respond },
        choose: { client: false, redact: true, move: play },
        speak: { client: false, move: ({ G, playerID }, message) => {
          if (!G.ids.includes(playerID) || G.ended || typeof message !== 'string' || !message.trim() || message.length > 100) return 'INVALID_MOVE';
          log(G, seat(playerID) + '说：“' + message.trim() + '”');
        } },
        backToLobby: { client: false, move: ({ G, events, playerID }) => {
          const hostID = G.hostID ?? '0';
          if (!G.results && playerID !== hostID) return 'INVALID_MOVE';
          const next = fresh();
          readyBots(next.lobby, G.lobby.botIDs);
          events.setPhase('lobby');
          return { ...next, hostID };
        } },
      },
    },
  },
};
