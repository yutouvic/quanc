import { readyBots } from './lobby.js';

export const spells = [
  '', '指定一人必须出牌', '明牌揭示，保留出牌者', '右邻随机出牌', '左邻随机出牌',
  '选两人，后者跟随先行动者出牌或跳过', '可选择最后行动', '赐予一人一张幽魂',
  '两侧邻座必须出牌', '暗刃得知白蔷薇和司教所在的两个座位，不区分角色', '行动结束后可指定一人换牌',
  '私看一人随机一张手牌', '指定一人必须出牌',
];
const targets = { 5:[3,4], 6:[4,4], 7:[4,6], 8:[5,6], 9:[5,7], 10:[6,7] };
const circle = ['白蔷薇','司教','巨刃','双刃'];
export const blade = card => ['巨刃','双刃','暗刃'].includes(card);
const bud = card => card === '司教' || card === '信者';
const fresh = () => ({ lobby:{ ready:{}, started:false }, ids:[], players:{}, messages:[] });
export const seat = id => Number(id) + 1 + '号';
function start({ G, playerID, ctx, random, events }) {
  const ids = ctx.playOrder.filter(id => G.lobby.ready[id]);
  const n = ids.length;
  if (playerID !== (G.hostID ?? '0') || !ids.includes(playerID) || !targets[n]) return 'INVALID_MOVE';
  const roles = ['白蔷薇','司教','暗刃','双刃', ...Array(Math.floor((n-5)/2)).fill('巨刃')];
  while (roles.length < n) roles.push('信者');
  const deck = random.Shuffle(roles);
  const crystals = random.Shuffle(Array.from({length:12}, (_,i) => i+1));
  G.ids = ids;
  for (const [i,id] of ids.entries()) {
    const role = deck[i];
    G.players[id] = { role, crystal:crystals[i], used:false, clues:[],
      hand:[role, role === '双刃' ? role : '幽魂', '信者'] };
  }
  G.startedAt = Date.now();
  G.lobby.started = true;
  Object.assign(G, { actor:null, coin:null, step:'claim', coinClaims:{}, goals:targets[n],
    round:1, saved:0, killed:0, alive:false, plays:{}, history:[], crystals:[] });
  events.endPhase();
}

export function roseView({ G, playerID }) {
  if (!G.lobby.started) return G;
  const me = G.players[playerID];
  const players = {};
  const plays = {};
  for (const id of G.ids) {
    const p = G.players[id];
    const own = id === playerID;
    const pub = players[id] = { used:p.used };
    if (!G.results) pub.count = p.hand.length;
    if (own || G.results) pub.role = p.role;
    else if (circle.includes(me?.role) && circle.includes(p.role)) pub.recognized = true;
    else if (me?.role === '暗刃' && G.crystals.includes(9) && ['白蔷薇','司教'].includes(p.role)) {
      pub.investigated = true;
    }
    if (own || p.used) pub.crystal = p.crystal;
    if (own && !G.results) pub.hand = p.hand;
    if (own) pub.clues = p.clues;
    if (id in G.plays) plays[id] = own ? G.plays[id] : Boolean(G.plays[id]);
  }
  const roleCounts = {};
  for (const id of G.ids) {
    const role = G.players[id].role;
    roleCounts[role] = (roleCounts[role] ?? 0) + 1;
  }
  return { ...G, players, plays, roleCounts };
}

const available = G => G.ids.filter(id => G.players[id].hand?.length ?? G.players[id].count);
const replaceable = G => available(G).filter(id => G.plays[id]);
function follow(G, id) {
  const other = G.pair?.find(i => i !== id);
  if (G.pair?.includes(id) && other in G.plays) return Boolean(G.plays[other]);
}

export function choices(G, id) {
  if (G.ended || !G.players[id]) return [];
  if (G.step === 'claim') return id in G.coinClaims ? [] : ['claim','decline'];
  if (id !== G.actor) return [];
  switch (G.step) {
    case 'coin': return G.ids.filter(i => !G.players[i].used);
    case 'spell':
      if (G.spell === 6) return ['first','last'];
      if (G.spell === 7) return G.ids;
      return available(G).filter(i => !G.pair.includes(i));
    case 'swap': return [...replaceable(G),'skip'];
    case 'replace': return [...new Set(G.players[id].hand)];
    case 'play': {
      if (id === G.randomSeat) return ['random'];
      const cards = [...new Set(G.players[id].hand)];
      if (G.forced.includes(id) || follow(G,id)) return cards;
      return [...cards,'pass'];
    }
    default: return [];
  }
}

// Shared by seat badges and public action records. Never use private roles or clues here.
export function actionStatus(G, id) {
  if (G.randomSeat === id) return '随机';
  if (G.forced?.includes(id)) return '必出';
  if (G.pair?.includes(id)) {
    const first = G.order.find(player => G.pair.includes(player));
    return id === first ? '同行' : '跟随' + (Number(first) + 1);
  }
  switch (G.spell) {
    case 6: return id === G.owner && G.order.at(-1) === id ? '最后' : '';
    case 7: return id === G.spellTarget ? '赐予' : '';
    case 9: return id === G.owner ? '调查' : '';
    case 10: return G.step === 'replace' && id === G.actor ? '换牌' : '';
    case 11: return id === G.spellTarget ? '被窥' : '';
    default: return '';
  }
}

function recordAction(G, id, played, extra = []) {
  const tags = [...extra];
  const status = actionStatus(G,id);
  if (status && status !== '同行' && status !== '调查') tags.push(status);
  (G.actions ??= []).push({id, played, tags});
}

function settle(G, random) {
  const entries = G.order.filter(i => G.plays[i]).map(i => ({ id:i, card:G.plays[i] }));
  const revealed = G.spell === 2 ? entries : random.Shuffle(entries.map(({card}) => ({card})));
  const cards = revealed.map(r => r.card);
  const hit = cards.some(blade);
  const rose = cards.includes('白蔷薇');
  const count = cards.filter(bud).length;
  // Keep public participation separate from shuffled cards for later deduction.
  const participants = entries.map(entry => entry.id);
  G.history.unshift({ round:G.round, spell:G.spell, from:G.from, owner:G.owner, usage:G.usage, participants, actions:G.actions ?? [], revealed });
  G.plays = {};
  const win = (winner, reason) => {
    G.results = { winner, reason };
    G.ended = true;
    G.step = 'end';
    G.actor = null;
  };
  if (rose && hit) return win('血刃','击杀白蔷薇');
  if (rose) G.alive = true;
  if (hit) G.killed += count;
  else G.saved += count;
  if (G.alive && G.saved >= G.goals[0]) return win('白蔷薇','白蔷薇存活且献祭达标');
  if (G.killed >= G.goals[1]) return win('血刃','至少击杀' + G.goals[1] + '朵花蕾');
  if (G.round === G.ids.length) {
    // 仅在末轮手牌判定中，白蔷薇也属于花蕾。
    const hasBuds = G.ids.some(i => !blade(G.players[i].role) &&
      G.players[i].hand.some(card => card === '白蔷薇' || bud(card)));
    if (hasBuds) return win('血刃','轮次耗尽后，白蔷薇阵营手牌中仍有花蕾');
    return win('白蔷薇','水晶耗尽，白方已打完角色牌');
  }
  G.round++;
  G.step = 'coin';
  G.actor = G.coin;
  G.spell = null;
  G.spellTarget = null;
  G.forced = [];
  G.pair = [];
  G.randomSeat = null;
}

// Empty hands and a linked pass have no decision to make.
function advance(G, random) {
  G.step = 'play';
  for (const i of G.order) {
    if (i in G.plays) continue;
    if (G.players[i].hand.length && follow(G,i) !== false) {
      G.actor = i;
      return;
    }
    recordAction(G,i,false,G.players[i].hand.length ? [] : ['无牌']);
    G.plays[i] = null;
  }
  if (G.spell === 10 && replaceable(G).length) {
    G.step = 'swap';
    G.actor = G.owner;
    return;
  }
  settle(G, random);
}

function activate(G, id, random) {
  const p = G.players[id];
  G.from = G.coin;
  G.owner = G.coin = G.actor = id;
  p.used = true;
  G.spell = p.crystal;
  G.spellTarget = null;
  G.crystals.push(G.spell);
  G.usage = '';
  G.actions = [];
  const idx = G.ids.indexOf(id);
  G.order = [...G.ids.slice(idx), ...G.ids.slice(0,idx)];
  G.pair = [];
  G.forced = [];
  G.randomSeat = null;
  const left = G.order[1], right = G.order.at(-1);
  const n = available(G).length;
  if ([6,7].includes(G.spell) || ([1,11,12].includes(G.spell) && n) || (G.spell === 5 && n >= 2)) {
    G.step = 'spell';
    return;
  }
  if ([3,4].includes(G.spell)) G.randomSeat = G.spell === 3 ? right : left;
  if (G.spell === 8) G.forced = [left,right];
  if (G.randomSeat) G.usage = seat(G.randomSeat) + (G.players[G.randomSeat].hand.length ? '随机出牌' : '无牌，跳过效果');
  if (G.spell === 8) G.usage = '邻座为' + G.forced.map(seat).join('、');
  advance(G,random);
}

function choose({ G, playerID:id, random }, value) {
  if (!choices(G,id).includes(value)) return 'INVALID_MOVE';
  const p = G.players[id];
  if (G.step === 'claim') {
    G.coinClaims[id] = value === 'claim';
    if (!G.ids.every(i => i in G.coinClaims)) return;
    const applicants = G.ids.filter(i => G.coinClaims[i]);
    const candidates = applicants.length ? applicants : G.ids;
    const first = candidates.length === 1 ? candidates[0] : candidates[random.Die(candidates.length)-1];
    return activate(G,first,random);
  }
  if (G.step === 'coin') return activate(G,value,random);
  if (G.step === 'spell') {
    const target = G.players[value];
    if (G.spell === 6) {
      if (value === 'last') G.order.push(G.order.shift());
      G.usage = value === 'last' ? '选择最后行动' : '选择首先行动';
    } else {
      G.usage = G.usage ? G.usage + '、' + seat(value) : '指定了' + seat(value);
      switch (G.spell) {
        case 5:
          G.pair.push(value);
          if (G.pair.length === 1) return;
          break;
        case 7:
          G.spellTarget = value;
          target.hand.push('幽魂');
          break;
        case 11:
          G.spellTarget = value;
          p.clues.push('第' + G.round + '轮 · ' + seat(value) + '手中有' + target.hand[random.Die(target.hand.length)-1]);
          break;
        default: G.forced.push(value);
      }
    }
    return advance(G,random);
  }
  if (G.step === 'swap') {
    if (value === 'skip') {
      G.usage = '放弃换牌';
      return settle(G,random);
    }
    G.actor = value;
    G.step = 'replace';
    G.usage = '指定' + seat(value) + '换牌';
    return;
  }
  const card = value === 'pass' ? null : p.hand.splice(value === 'random' ? random.Die(p.hand.length)-1 : p.hand.indexOf(value),1)[0];
  if (G.step === 'replace') {
    p.hand.push(G.plays[id]);
    G.plays[id] = card;
    recordAction(G,id,true);
    return settle(G,random);
  }
  recordAction(G,id,Boolean(card));
  G.plays[id] = card;
  advance(G,random);
}

export const BladesRoseGame = {
  name:'blades_rose', minPlayers:5, maxPlayers:10, disableUndo:true, setup:fresh, playerView:roseView,
  phases:{
    lobby:{ start:true, next:'play', turn:{activePlayers:{all:'waiting'}}, moves:{
      lobbyReady:({G,playerID}) => { G.lobby.ready[playerID] = true; },
      startGame:{client:false, move:start},
    }},
    play:{ turn:{activePlayers:{all:'seated'}}, moves:{
      choose:{client:false, redact:true, move:choose},
      speak:{client:false, move:({G,playerID}, message) => {
        if (!G.ids.includes(playerID) || G.ended || typeof message !== 'string' || !message.trim() || message.length > 100) return 'INVALID_MOVE';
        const messages = G.messages ??= [];
        messages.unshift(seat(playerID) + '说：“' + message.trim() + '”');
        if (messages.length > 100) messages.pop();
      }},
      backToLobby:{client:false, move:({G,playerID,events}) => {
        const hostID = G.hostID ?? '0';
        if (!G.results && playerID !== hostID) return 'INVALID_MOVE';
        const next = fresh();
        readyBots(next.lobby,G.lobby.botIDs);
        events.setPhase('lobby');
        return {...next,hostID};
      }},
    }},
  },
};
