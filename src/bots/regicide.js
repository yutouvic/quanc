import { canPlayCards, rgDiscardValue } from '../regicide.js';

const total = cards => cards.reduce((sum, c) => sum + rgDiscardValue(c), 0);

export function regicideActions(G, id) {
  const { hand } = G.players[id];
  if (G.pending?.type === 'chooseNext') {
    return G.playOrder.map(target => ({ move: 'chooseNext', args: [target] }));
  }
  const amount = G.pending?.amount;
  if (amount === 0) return [{ move: 'resolveDamage', args: [[]] }];
  if (amount > total(hand)) return [{ move: 'surrenderDamage', args: [] }];

  // 最多 7 张手牌，可完整遍历攻击和承伤组合。
  const actions = [];
  for (let mask = 1; mask < 2 ** hand.length; mask++) {
    const indices = hand.map((_, i) => i).filter(i => mask & (1 << i));
    const cards = indices.map(i => hand[i]);
    if (G.pending) {
      if (total(cards) >= amount) actions.push({ move: 'resolveDamage', args: [indices] });
    } else if (cards.length === 1 && cards[0].isJoker) {
      actions.push({ move: 'playJoker', args: indices });
    } else if (canPlayCards(cards)) {
      actions.push({ move: 'playCards', args: [indices] });
    }
  }
  if (!G.pending && G.lastAction !== 'yield') actions.push({ move: 'yieldTurn', args: [] });
  return actions;
}

export function regicideStrategy(G, id) {
  const { hand } = G.players[id];
  const attack = Math.max(0, G.enemy.attack - G.shield);
  const space = G.playOrder.reduce((n, pid) => n + G.handLimit - G.players[pid].hand.length, 0);
  const beforeMe = G.playOrder.filter(pid => pid !== id && G.players[pid].hand.length < G.handLimit).length;
  return ([arg], move) => {
    if (move === 'chooseNext') return G.players[arg].hand.length;
    if (move === 'playJoker') return G.jokerUsed ? -10 : 4;
    if (move === 'yieldTurn') return total(hand) >= attack ? -20 : -200;
    const cards = arg.map(i => hand[i]);
    const value = total(cards);
    if (move === 'resolveDamage') {
      const useful = cards.filter(c => c.rank === 'A' || c.suit === 'diamond').length;
      return -value - 3 * cards.length - 4 * useful;
    }

    const active = suit => (G.jokerUsed || G.enemy.suit !== suit) && cards.some(c => c.suit === suit);
    const damage = value * (active('club') ? 2 : 1);
    const shield = active('spade') ? Math.min(attack, value) : 0;
    const heal = active('heart') ? Math.min(value, G.discard.length) : 0;
    const draw = active('diamond') ? Math.min(value, G.tavern.length + heal, space + cards.length) : 0;
    const benefit = draw * 3 + heal - cards.length * 4;
    if (damage >= G.enemy.hp) {
      return 60 + benefit + (damage === G.enemy.hp ? 12 : G.enemy.hp - damage);
    }
    // 手牌不足以承伤时，只在方块可能补到自己时冒险。
    const short = total(hand) - value < attack - shield;
    if (short && draw <= beforeMe) return -100;
    return benefit + damage + shield * 2 - attack - (short ? 8 : 0);
  };
}
