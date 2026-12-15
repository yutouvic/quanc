import { GEMS, TOKENS, TOKEN_LIMIT, WIN_PRESTIGE, bonusesOf, paymentQuote, tokenCount } from '../splendor.js';

// 超限最多三枚，枚举不重复的归还组合。
export function returnsFor(tokens) {
  const result = [];
  const counts = Object.fromEntries(TOKENS.map(c => [c, 0]));
  function visit(start, excess) {
    if (excess <= 0) {
      result.push({ ...counts });
      return;
    }
    for (let i = start; i < TOKENS.length; i++) {
      const c = TOKENS[i];
      if (counts[c] >= tokens[c]) continue;
      counts[c]++;
      visit(i, excess - 1);
      counts[c]--;
    }
  }
  visit(0, tokenCount(tokens) - TOKEN_LIMIT);
  return result;
}

const prestige = p => [...p.purchased, ...p.nobles].reduce((s, c) => s + c.points, 0);
const distance = (bonus, noble) => GEMS.reduce((s, c) => s + Math.max(0, noble.cost[c] - bonus[c]), 0);

export function splendorStrategy(G, id) {
  const me = G.players[id];
  const rivals = Object.values(G.players).filter(p => p !== me);
  const bonuses = bonusesOf(me);
  const points = prestige(me);
  const market = G.market.flat();
  const cards = [...market, ...me.reserved.map(e => e.card)].filter(Boolean);
  const contest = noble => Math.max(...rivals.map(p => 1 / (1 + distance(bonusesOf(p), noble))));
  const plans = cards.map(card => {
    const next = { ...bonuses, [card.bonus]: bonuses[card.bonus] + 1 };
    const { cost } = paymentQuote(me, card, bonuses);
    const price = Object.values(cost).reduce((a, b) => a + b, 0);
    const gain = card.points + Math.max(0, ...G.nobles.map(n => distance(next, n) ? 0 : n.points));
    const progress = G.nobles.reduce((s, n) => s + (n.cost[card.bonus] > bonuses[card.bonus]
      ? 3 / (1 + distance(next, n)) : 0), 0);
    const demand = cards.filter(c => c.cost[card.bonus] > bonuses[card.bonus]).length;
    const value = 6 + gain * 5 + progress + demand * 0.18 - price * 0.45;
    const threat = market.includes(card) && rivals.some(p => {
      if (!paymentQuote(p, card).affordable) return false;
      const b = bonusesOf(p);
      b[card.bonus]++;
      const noble = G.nobles.find(n => !distance(b, n));
      return prestige(p) + card.points + (noble?.points ?? 0) >= WIN_PRESTIGE;
    });
    return { card, cost, gain, value, threat };
  });

  // 比较退还后仍能推进的目标，主目标优先，次目标提供市场被截走时的备选。
  function potential(tokens, returned) {
    let first = 0, second = 0;
    const gold = tokens.gold - (returned?.gold ?? 0);
    for (const { cost, value, gain } of plans) {
      let missing = -gold;
      for (const c of GEMS) missing += Math.max(0, cost[c] - tokens[c] + (returned?.[c] ?? 0));
      const score = (value + (points + gain >= WIN_PRESTIGE ? 10 : 0)) / (1 + Math.max(0, missing) * 0.8);
      if (score > first) { second = first; first = score; }
      else second = Math.max(second, score);
    }
    return first + second * 0.25 + gold * 0.45;
  }
  const before = potential(me.tokens);
  function improve(colors) {
    const tokens = { ...me.tokens };
    for (const c of colors) tokens[c]++;
    const after = Math.max(...returnsFor(tokens).map(r => potential(tokens, r)));
    return after - before + 0.22 * (Math.min(TOKEN_LIMIT, tokenCount(tokens)) - tokenCount(me.tokens));
  }

  return (args, type) => {
    if (type === 'claimNoble') return contest(G.nobles.find(n => n.id === args[0]));
    if (type === 'returnTokens') return potential(me.tokens, args[0]);
    const plan = plans.find(p => p.card.id === args[3]);
    if (type === 'buyCard') {
      const { value, gain } = plan;
      if (G.finalRound || points + gain >= WIN_PRESTIGE) return gain ? 100 + gain * 10 : -1;
      return value + (args[0] === 'market' && plan.threat ? 45 : 0);
    }
    if (type === 'takeGems') return improve(args[0]);
    if (type === 'reserveCard') {
      const gold = G.bank.gold ? improve(['gold']) : 0;
      if (!plan) return gold - 2;
      const { value, threat, card } = plan;
      if (threat && paymentQuote(me, card, bonuses).affordable) return -1;
      return gold + (threat ? 35 : 0) + value * 0.055 - 1.2 - me.reserved.length * 0.4;
    }
    return 0;
  };
}
