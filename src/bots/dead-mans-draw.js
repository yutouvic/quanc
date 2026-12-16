import { collectValue, vaultScore, vaultTop } from '../dead-mans-draw.js';

const inPlay = (G, suit) => G.play.some(c => c.suit === suit);

/** 下一张牌与出牌区花色重复的概率。 */
function bustChance(G) {
  if (!G.deck.length) return 0;
  return G.deck.filter(c => inPlay(G, c.suit)).length / G.deck.length;
}

/**
 * 亡命神抽 AI：
 * - 风险越高、已积累的收牌价值越大，越倾向收牌。
 * - 技能选择优先避开与出牌区重复的花色（会立刻爆牌），再比较牌面点数。
 */
export function deadMansDrawStrategy(G, id) {
  const me = G.players[id]?.vault ?? {};
  return (args, type) => {
    if (type === 'collect') return collectValue(G, id) * 2 + G.play.length;
    if (type === 'drawCard') {
      const risk = bustChance(G);
      return 12 + (1 - risk) * 10 - collectValue(G, id) * 0.6 - risk * 24;
    }
    if (type === 'resolveHook') {
      const top = vaultTop(me, args[0]);
      if (!top) return -999;
      return inPlay(G, top.suit) ? -100 - top.value : 10 + top.value;
    }
    if (type === 'resolveSword') {
      const top = vaultTop(G.players[args[0]]?.vault ?? {}, args[1]);
      if (!top) return -999;
      return inPlay(G, top.suit) ? -100 - top.value : 10 + top.value * 1.2;
    }
    if (type === 'resolveMap') {
      const c = G.pending?.revealed?.[args[0]];
      if (!c) return -999;
      return inPlay(G, c.suit) ? -100 - c.value : 10 + c.value;
    }
    if (type === 'resolveCannon') {
      const target = G.players[args[0]];
      const top = vaultTop(target?.vault ?? {}, args[1]);
      if (!top) return -999;
      const leader = Math.max(...G.playOrder.map(pid => vaultScore(G.players[pid].vault)));
      return top.value * 2 + (vaultScore(target.vault) >= leader ? 3 : 0);
    }
    if (type === 'resolveOracle') {
      const c = G.pending?.card;
      if (args[0] === 'draw') {
        if (c && inPlay(G, c.suit)) return -100 - c.value;
        return 12 + (c?.value ?? 0);
      }
      return collectValue(G, id) * 2 + (G.deck.length === 0 ? 100 : 0);
    }
    return 0;
  };
}
