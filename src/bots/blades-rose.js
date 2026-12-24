import { blade, choices, roseView } from '../blades-rose.js';

const count = (items, test) => items.filter(test).length;
const bud = card => card === '司教' || card === '信者';

// A revealed special card must belong to a participant. A second double
// blade has the same owner. Never match shuffled positions to seat order.
function readTable(G, id) {
  const me = G.players[id];
  const seats = G.ids.filter(i => i !== id);
  const awake = seats.some(i => G.players[i].recognized);
  const remaining = { 暗刃:1, 巨刃:G.roleCounts.巨刃 ?? 0, 双刃:2 };
  const known = new Map();
  const spent = new Set();
  const heldBack = new Set();
  let doubleCandidates;
  for (const clue of me.clues ?? []) {
    const match = clue.match(/· (\d+)号手中有(.+)$/);
    if (match && match[2] !== '信者' && match[2] !== '幽魂') known.set(String(Number(match[1])-1),match[2]);
  }
  for (const round of G.history) {
    // A voluntary pass followed by a play is a signal, not proof of a role.
    if (round.round === G.round - 1) {
      for (const action of round.actions ?? []) {
        if (!action.played && !action.tags.some(tag => tag === '无牌' || tag.startsWith('跟随'))) heldBack.add(action.id);
      }
    }
    for (const {card,id:source} of round.revealed) {
      if (card === '幽魂' || card === '信者') continue;
      if (blade(card)) remaining[card]--;
      const possible = source != null ? [source] : round.participants;
      if (card === '双刃') doubleCandidates = possible;
      if (possible.length === 1) {
        known.set(possible[0],card);
        if (card !== '双刃') spent.add(possible[0]);
      }
    }
  }

  // Estimate how much of each unspent blade could still be at each seat.
  // The hidden blade is outside the waking circle, even after crystal 9.
  const threats = Object.fromEntries(seats.map(i => [i,0]));
  for (const role of ['暗刃','巨刃','双刃']) {
    const left = remaining[role] - count(me.hand,c => c === role) - Number(G.plays[id] === role);
    if (left <= 0) continue;
    const candidates = seats.filter(i => {
      const p = G.players[i];
      if (spent.has(i) || (!p.count && !G.plays[i])) return false;
      if (role === '双刃' && doubleCandidates && !doubleCandidates.includes(i)) return false;
      if (known.has(i)) return known.get(i) === role;
      if (p.investigated || (awake && Boolean(p.recognized) !== (role !== '暗刃'))) return false;
      return true;
    });
    const fixed = candidates.filter(i => known.has(i));
    const pool = fixed.length && role !== '巨刃' ? fixed : candidates;
    for (const i of pool) threats[i] += left / pool.length;
  }
  return { seats, threats, known, heldBack };
}

function actionFacts(G, id, table) {
  const {seats, threats, known, heldBack} = table;
  const played = seats.filter(i => G.plays[i]);
  const forced = i => G.forced.includes(i) || G.randomSeat === i ||
    (G.pair.includes(i) && G.pair.some(j => G.order.indexOf(j) < G.order.indexOf(i)));
  const pending = seats.filter(i => !(i in G.plays) && G.players[i].count);
  // Passing removes a threat for this round. A compelled play carries
  // less evidence of an intentional ambush than a voluntary one.
  const exposure = played.reduce((sum,i) => {
    const changed = G.players[i].recognized && heldBack.has(i);
    return sum + threats[i]*(forced(i) ? .55 : changed ? 1.35 : 1);
  },0);
  const future = pending.reduce((sum,i) => sum + threats[i]*(forced(i) ? .65 : .38),0);
  const target = played.some(i => G.players[i].recognized && !forced(i) && !blade(known.get(i)));
  const vulnerable = played.some(i => G.players[i].investigated || known.get(i) === '白蔷薇');
  return {played, pending, exposure, future, target, vulnerable};
}

function playScores(G,id,table,random) {
  const me = G.players[id];
  const {played,pending,exposure,future,target,vulnerable} = actionFacts(G,id,table);
  // During a swap the original card returns to the hand; include it in the deadline.
  const hand = G.plays[id] ? [...me.hand,G.plays[id]] : me.hand;
  const rounds = G.ids.length - G.round + 1;
  const open = G.spell === 2;
  const noise = random();
  if (blade(me.role)) {
    const blades = count(hand,blade);
    const closing = G.killed + played.length >= G.goals[1];
    const crowd = played.length >= 2;
    const ambush = vulnerable || target || crowd || closing;
    const strike = (rounds <= blades && played.length + pending.length > 0) ||
      (played.length && (ambush || noise < .35));
    // Keep a lone blade for a real target. An early phantom can draw out
    // other players without spending the attack or donating a bud.
    const decoy = !open && pending.length >= 2 && noise < .42;
    return card => {
      if (blade(card)) return strike ? 9 : played.length ? 3 : 1;
      if (card === 'pass') return 5;
      if (card === '幽魂') return decoy ? 6 : 4;
      if (bud(card)) return !blades && exposure >= .75 && played.length >= 2 ? 7 : 0;
      return 0;
    };
  }

  const valuable = count(hand,c => c !== '幽魂');
  const urgent = valuable >= rounds;
  const risk = exposure + future;
  const safe = risk === 0;
  const danger = exposure >= .55 || risk >= 1.15;
  const rose = hand.includes('白蔷薇');
  const winWithBud = G.alive && G.saved + 1 >= G.goals[0];
  const losingBud = G.killed + 1 >= G.goals[1];
  // Bluff before potential attackers, not after they have already acted.
  // Preserve the last phantom for forced turns when a free pass suffices.
  const bait = !open && future > .25 && exposure < .55 &&
    (rose || hand.length > valuable+1 || noise < .38);
  return card => {
    if (card === 'pass') return urgent ? -2 : 4;
    if (card === '幽魂') return urgent ? -3 : bait ? 6 : 3;
    if (card === '白蔷薇') {
      if (safe || rounds === 1) return 10;
      if (urgent) return risk < .5 ? 9 : 5;
      return risk < .45 && noise < .8 ? 8 : 1;
    }
    if (bud(card)) {
      if (safe || urgent || winWithBud && !danger) return 8;
      if (danger || losingBud && risk > .45) return 2;
      return risk < .6 || noise < .38 ? 7 : 2;
    }
    return 0;
  };
}

function strategy(state,id,random=Math.random) {
  const G = roseView({G:state,playerID:id});
  const me = G.players[id];
  if (G.step === 'claim') return ([v]) => v === 'claim' ? ([6,10,11].includes(me.crystal) ? 1 : .35) : random();
  const table = readTable(G,id);
  if (G.step === 'play' || G.step === 'replace') {
    const score = playScores(G,id,table,random);
    return ([card]) => score(card);
  }
  if (G.step === 'swap') {
    const score = playScores(G,id,table,random);
    const improve = G.plays[id] && me.hand.some(card => score(card) > score(G.plays[id]));
    return ([v]) => v === 'skip' ? 1 : v === id && improve ? 2 : 0;
  }
  return ([v]) => {
    if (G.step === 'spell' && G.spell === 6) return v === 'last' ? 1 : 0;
    const p = G.players[v];
    if (G.step === 'coin') {
      // Giving the coin to the next seat puts us last in clockwise order.
      if (v === G.ids[(G.ids.indexOf(id)+1)%G.ids.length] && me.count) return 2;
      return random();
    }
    if (G.spell === 7) return v === id && me.count ? 2 : random();
    if (G.spell === 11) return v === id ? -1 : Number(!!p.recognized) + random();
    if (blade(me.role)) return v === id ? -1 : Number(!!(p.investigated || p.recognized)) + random();
    return v === id ? -1 : (table.threats[v] || 0) + random()*.25;
  };
}

export const roseBot = {
  enumerate: (G,ctx,id) => choices(G,id).map(value => ({move:'choose',args:[value]})),
  getActor: (G,ctx,ids) => ctx.phase !== 'play' ? null : G.step === 'claim'
    ? ids.find(id => choices(G,id).length) ?? null : ids.includes(G.actor) ? G.actor : null,
  strategy,
};
