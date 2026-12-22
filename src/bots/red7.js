import { Red7Game, computeWinningIds } from '../red7.js';

export function red7Actions(G, id) {
  const me = G.players[id];
  if (!me || me.eliminated) return [];
  if (G.pending?.type === 'action1') {
    return G.playOrder.filter(pid => pid !== id && !G.players[pid].eliminated)
      .flatMap(pid => G.players[pid].palette.map((_, i) => ({ move: 'resolveAction1', args: [pid, i] })));
  }
  if (G.pending?.type === 'action7') {
    return me.palette.flatMap((card, i) => card.id === G.pending.cardId
      ? [] : [{ move: 'resolveAction7', args: [i] }]);
  }

  const actions = [];
  me.hand.forEach((card, i) => {
    if (card === unknown) return;
    if (!G.turnPlayed || G.mustPlay) actions.push({ move: 'playCard', args: [i] });
    if (!G.turnDiscarded && !G.mustPlay) actions.push({ move: 'discardToCanvas', args: [i] });
  });
  if (!G.mustPlay) actions.push({ move: 'endTurn', args: [] });
  return actions;
}

// 只模拟本回合。未知摸牌计入手牌收益，实际摸到后再重新决策。
const unknown = { colorName: '?', number: 0 };

export function red7Strategy(G, id) {
  const view = Red7Game.playerView({ G, playerID: id });
  const start = { ...view, deck: Array(view.deck).fill(unknown), turnSnapshot: {} };
  const context = { ctx: { phase: 'play', currentPlayer: id }, playerID: id };

  function score(state, move, args) {
    if (move === 'endTurn') {
      const { hand, palette } = state.players[id];
      if (!computeWinningIds(state).includes(id)) return hand.includes(unknown) ? -50 : -100;
      return hand.length * 10 + palette.length * 2 + palette.reduce((sum, c) => sum + c.number, 0) / 10;
    }

    // 复用规则引擎结算特殊牌。仅复制本次操作可能修改的区域。
    const players = { ...state.players };
    const target = move === 'resolveAction1' ? args[0] : id;
    const player = players[target];
    players[target] = { ...player, palette: [...player.palette] };
    if (target === id) players[id].hand = [...player.hand];
    const next = { ...state, players, deck: [...state.deck], canvas: [], log: [] };
    Red7Game.moves[move].move({ ...context, G: next }, ...args);
    const options = red7Actions(next, id);
    if (!options.length) return -50; // 打出 5 后只能继续打未知摸牌
    return Math.max(...options.map(action => score(next, action.move, action.args))) - 0.01;
  }
  return (args, move) => score(start, move, args);
}
