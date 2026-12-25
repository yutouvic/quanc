import { clanSize, level, printedClues } from '../blood-bound.js';

// A public clue is a constraint, not a declaration of loyalty. Even an
// apparently coloured token may belong to the Inquisitor in an odd game.
function compatible(p, hint, clan, rank) {
  if (p.card && (p.card.clan !== clan || p.card.rank !== rank)) return false;
  const shown = level(p) ?? p.evidence?.rank;
  if (shown !== undefined && shown !== rank) return false;
  if ((p.quill && rank !== 1) || (p.shield && rank !== 6)) return false;
  if (!rank) return !p.curse;
  if (hint && (hint === clan) === (rank === 3)) return false;
  const slots = printedClues(rank, clan);
  for (const symbol of ['rose','beast','unknown']) {
    const visible = symbol === 'unknown' && p.staff ? 0 : p.tokens.filter(t => t === symbol).length;
    if (Math.max(visible, p.evidence?.[symbol] || 0) > slots.filter(t => t === symbol).length) return false;
  }
  return true;
}

// A bit represents a position in ids, not a room seat number. For each possible
// clan membership count all assignments of distinct ranks, grouped by chief.
// Visiting ranks in precedence order means the first card assigned is chief.
function clanDeals(seats, clan, sizes, quota, quills) {
  const eligible = Array.from({ length:9 }, (_, r) => seats.reduce((mask, { p, hint }, i) =>
    compatible(p, hint, clan, r + 1) ? mask | (1 << i) : mask, 0));
  const possible = eligible.reduce((a,b) => a | b, 0);
  const deals = new Map();
  function enumerate(order, reversed) {
    const memo = new Int32Array(9 * sizes.length).fill(-1);
    function ways(mask, next) {
      if (!mask) return 1;
      if (sizes[mask] > 9 - next) return 0;
      const key = next * sizes.length + mask;
      if (memo[key] >= 0) return memo[key];
      // The rank may have been left in the box, or assigned to one eligible seat.
      let count = ways(mask, next + 1);
      for (let bits = mask & order[next]; bits; bits &= bits - 1) {
        count += ways(mask ^ (bits & -bits), next + 1);
      }
      memo[key] = count;
      return count;
    }
    for (let mask = possible; mask; mask = (mask - 1) & possible) {
      if (sizes[mask] !== quota || Boolean(mask & quills) !== reversed) continue;
      const chiefs = new Int32Array(seats.length);
      let count = 0;
      for (let r = 0; r <= 9 - quota; r++) {
        for (let bits = mask & order[r]; bits; bits &= bits - 1) {
          const bit = bits & -bits;
          const n = ways(mask ^ bit, r + 1);
          chiefs[31 - Math.clz32(bit)] += n;
          count += n;
        }
      }
      if (count) deals.set(mask, { count, chiefs });
    }
  }
  enumerate(eligible, false);
  if (possible & quills) enumerate([...eligible].reverse(), true);
  return deals;
}

// Input must be the bot's bloodView. Weight compatible deals equally, without
// presuming a player's reasons for choosing one available clue over another.
export function inferTable(view, id) {
  const { ids, players } = view;
  const me = players[id];
  const seats = ids.map(i => ({ p:players[i], hint:i === me.left ? me.hint : null }));
  const sizes = new Uint8Array(1 << ids.length);
  for (let mask = 1; mask < sizes.length; mask++) sizes[mask] = 1 + sizes[mask & (mask - 1)];
  const all = sizes.length - 1;
  const quota = clanSize(ids.length);
  const quills = seats.reduce((mask, { p }, i) => p.quill ? mask | (1 << i) : mask, 0);
  const roses = clanDeals(seats, 'rose', sizes, quota, quills);
  const beasts = clanDeals(seats, 'beast', sizes, quota, quills);
  const orders = ids.length % 2 ? seats.flatMap(({ p, hint }, i) =>
    compatible(p, hint, 'order', 0) ? [{ bit:1 << i, weight:hint ? .5 : 1 }] : []) : [{ bit:0, weight:1 }];
  const estimates = ids.map(() => ({ rose:0, beast:0, order:0, roseChief:0, beastChief:0, roseQuill:0, beastQuill:0 }));
  // Only the Inquisitor needs the joint probability of two opposing chiefs.
  // Multiplying their marginal probabilities could pair two members of the same clan.
  const pairs = me.card.clan === 'order' ? ids.map(() => new Float64Array(ids.length)) : null;
  let total = 0;
  for (const { bit, weight } of orders) {
    for (const [mask, rose] of roses) {
      if (mask & bit) continue;
      const beastMask = all ^ mask ^ bit;
      const beast = beasts.get(beastMask);
      if (!beast) continue;
      const mass = weight * rose.count * beast.count;
      total += mass;
      if (pairs) {
        rose.chiefs.forEach((r, i) => {
          if (!r) return;
          beast.chiefs.forEach((b, j) => {
            pairs[i][j] += weight * r * b;
            pairs[j][i] += weight * r * b;
          });
        });
      }
      estimates.forEach((e, i) => {
        const seat = 1 << i;
        if (seat === bit) e.order += mass;
        else if (seat & mask) {
          e.rose += mass;
          // Joint probability: this seat belongs to this clan AND its Elder
          // has used the quill. An uncoloured Elder can belong to either side.
          if (mask & quills) e.roseQuill += mass;
          e.roseChief += weight * rose.chiefs[i] * beast.count;
        } else {
          e.beast += mass;
          if (beastMask & quills) e.beastQuill += mass;
          e.beastChief += weight * beast.chiefs[i] * rose.count;
        }
      });
    }
  }
  if (!total) throw new Error('No deal matches the visible Blood Bound clues');
  return Object.fromEntries(ids.map((i,k) => {
    const e = estimates[k];
    for (const key in e) e[key] /= total;
    if (pairs) e.opposingChief = Object.fromEntries(ids.map((j,l) => [j, pairs[k][l] / total]));
    return [i,e];
  }));
}
