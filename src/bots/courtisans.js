import { CourtisansGame, computeScores, computeTaskResults } from '../courtisans.js';

// 每个区域只出一次，固定区域顺序即可遍历所有分配，避免重复搜索出牌顺序。
export function courtisansStrategy(G, id) {
  const view = CourtisansGame.playerView({ G, playerID: id });
  const me = view.players[id];
  const others = Object.keys(view.players).filter(pid => pid !== id);
  const zones = [
    [['own', null, me.territory]],
    others.map(pid => ['opponent', pid, view.players[pid].territory]),
    Object.entries(view.table).map(([side, cards]) => ['table', side, cards]),
  ].filter(options => !G.turnUsed[options[0][0]]);

  function evaluate() {
    const { scores, fates } = computeScores(view);
    const rival = others.map(pid => scores[pid]);
    const lead = scores[id] + computeTaskResults(view)[id].score - Math.max(...rival);
    if (!view.deck) return lead;
    // 前期还要考虑得宠优势是否稳固、领地任务进度和其他对手。
    let value = lead - 0.25 * rival.reduce((a, b) => a + b, 0) / rival.length;
    const type = me.tasks?.territory?.match(/^\d+-(.+)$/)?.[1];
    for (const card of me.territory) {
      const fate = fates[card.family];
      if (fate) value += 0.08 * Math.min(3, fate.favored - fate.disfavored) * (card.weight ?? 1);
      if (card.type === type) value += 0.45;
    }
    return value;
  }

  // 只修改 playerView 新建的区域数组，每个分支结束后恢复。
  function remove(area, index, next) {
    if (index === null) return next();
    const [card] = area.splice(index, 1);
    const value = next();
    area.splice(index, 0, card);
    return value;
  }

  function place(card, area, rest, remaining) {
    area.push(card);
    const next = () => search(rest, remaining);
    let best = next();
    if (card.type === 'assassin') {
      const seen = new Set();
      for (let i = 0; i < area.length - 1; i++) {
        const target = area[i];
        const key = target.type + '/' + target.family;
        if (target.type === 'guard' || seen.has(key)) continue;
        seen.add(key);
        best = Math.max(best, remove(area, i, next));
      }
    }
    area.pop();
    return best;
  }

  function search(hand, remaining) {
    if (!hand.length) return evaluate();
    const [options, ...rest] = remaining;
    let best = -Infinity;
    for (const [, , area] of options) {
      hand.forEach((card, i) => {
        best = Math.max(best, place(card, area, hand.filter(c => c !== card), rest));
      });
    }
    return best;
  }

  return ([i, dest, target]) => {
    if (G.pendingAssassin) {
      const loc = G.pendingAssassin.location;
      const area = loc.kind === 'table' ? view.table[loc.zone] : view.players[loc.owner].territory;
      return remove(area, i, () => search(me.hand, zones));
    }
    const option = zones[0].find(([d, t]) => d === dest && t === target);
    if (!option) return -Infinity;
    return place(me.hand[i], option[2], me.hand.filter((_, j) => j !== i), zones.slice(1));
  };
}
