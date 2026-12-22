import { findPlacement } from '../take6.js';

function waiting(G, ctx, id) {
  if (ctx.phase !== 'play' || G.ended) return false;
  if (G.mustChooseColumn) return G.mustChooseColumn.playerID === id;
  const player = G.players[id];
  return player?.hand.length && player.pickedCard === null;
}

export const take6Bot = {
  getActor: (G, ctx, ids) => ids.find(id => waiting(G, ctx, id)) ?? null,

  enumerate(G, ctx, id) {
    if (!waiting(G, ctx, id)) return [];
    if (G.mustChooseColumn) return G.rows.map((_, i) => ({ move: 'chooseColumn', args: [i] }));
    return G.players[id].hand.map((_, i) => ({ move: 'pickCard', args: [i] }));
  },

  strategy(G, id) {
    const costs = G.rows.map(row => row.reduce((sum, c) => sum + c.bulls, 0));
    if (G.mustChooseColumn) return ([i]) => -costs[i];
    return ([i]) => {
      const card = G.players[id].hand[i];
      const { mustChoose, columnIndex, overflows } = findPlacement(card.number, G.rows);
      if (mustChoose) return -Math.min(...costs);
      if (overflows) return -costs[columnIndex];
      // 间隔越小，越不容易被其他玩家抢先填满这一列。
      const row = G.rows[columnIndex];
      const gap = card.number - row.at(-1).number - 1;
      const risk = Math.min(1, gap * (G.playOrder.length - 1) / (104 * (5 - row.length)));
      return -risk * costs[columnIndex] + card.bulls * 0.01;
    };
  },
};
