import { presagesResolutionPreview } from '../presages.js';

export function presagesStrategy(G, id) {
  const { pending, field, players, playOrder } = G;
  const hand = players[id].hand;
  const ally = pid => G.teamOf[pid] === G.teamOf[id];
  const side = pid => ally(pid) ? 1 : -1;
  const strength = card => card.number + (card.number === 13 ? 15 : 0);
  const left = playOrder.filter(pid => !G.playedSet[pid] && pid !== id);
  const at = cardId => field.findIndex(e => e.card.id === cardId);

  // 从结算后的手牌数量估计小队胜负。其他玩家只使用公开张数。
  function evaluate(board, mine, played = []) {
    const { winningCardId, discardedIds } = presagesResolutionPreview(board);
    const counts = Object.fromEntries(playOrder.map(pid => [pid, players[pid].hand.length]));
    counts[id] = mine.length;
    for (const pid of played) counts[pid]--;
    const kept = [...mine];
    let score = 0;
    for (const { card, owner } of board) {
      if (card.id === winningCardId) score += side(owner) * 2;
      if (!discardedIds.includes(card.id)) {
        counts[owner]++;
        if (owner === id) kept.push(card);
      }
    }
    const luck = board.find(e => e.card.number === 13 && discardedIds.includes(e.card.id));
    if (luck && counts[luck.owner] && (luck.owner !== id || kept.some(c => c.number !== 12))) {
      if (--counts[luck.owner] === 0) return side(luck.owner) * 200;
    }
    const finalists = playOrder.filter(pid => counts[pid] <= 1);
    if (finalists.length) {
      const teams = new Set(finalists.map(side));
      if (teams.size === 1) score += side(finalists[0]) * 100;
      else if (finalists.includes(id)) score += (Math.max(0, ...kept.map(c => c.number)) - 18) * 3;
    }
    for (const pid of playOrder) score += side(pid) * 24 / Math.max(1, counts[pid]);
    return score + Math.max(0, ...kept.map(c => c.number)) * 0.035;
  }

  function exchange(i, j, anger) {
    const board = field.slice();
    const replacement = { ...board[j], card: hand[i] };
    if (anger) {
      board.splice(j, 1);
      board.push(replacement);
    } else board[j] = replacement;
    return evaluate(board, hand.map((c, k) => k === i ? field[j].card : c))
      + (strength(field[j].card) - strength(hand[i])) / 20;
  }

  return ([i, target]) => {
    switch (pending?.type) {
      case 'law': {
        const lowWins = field.some(e => e.card.number === 14);
        const opponents = left.reduce((sum, pid) => sum - side(pid), 0);
        return (i === 'lower') !== lowWins ? opponents : -opponents;
      }
      case 'envy': {
        const j = at(pending.envyCardId);
        const board = field.slice();
        board[i] = { ...field[i], owner: field[j].owner };
        board[j] = { ...field[j], owner: field[i].owner };
        return evaluate(board, hand);
      }
      case 'betrayalHand':
        return Math.max(...field.map((e, j) => e.card.id === pending.betrayalCardId ? -Infinity : exchange(i, j, false)));
      case 'betrayalField':
        return exchange(hand.findIndex(c => c.id === pending.handCardId), i, false);
      case 'angerTarget': {
        const preview = presagesResolutionPreview(field);
        const losingCard = field.some(e => e.owner === i && preview.discardedIds.includes(e.card.id));
        return (losingCard ? -side(i) : side(i)) / (players[i].hand.length + 1);
      }
      case 'angerField': return Math.max(...hand.map((_, k) => exchange(k, i, true)));
      case 'angerHand': return exchange(i, at(pending.fieldCardId), true);
      case 'secretTarget':
      case 'absoluteTarget': return -side(i) * 10 - players[i].hand.length;
      case 'secretViewer': return i === id ? 1 : 0;
      case 'secretReveal': return side(pending.viewerId) * strength(hand[i]);
      case 'absoluteMine':
      case 'absoluteTheirs':
      case 'luck': return hand.length === 2 ? -hand[i].number : -strength(hand[i]);
      default: {
        const card = hand[i];
        const mine = hand.filter(c => c !== card);
        const owner = pending?.dreamOwner || target || id;
        const board = [...field, { card, owner }];
        if (target) {
          // 梦的回应尚未知，用中间点数估计对方交换出牌后的归属。
          board.push({ owner: id, card: { id: 'unknown', number: 18, colors: [] } });
          return evaluate(board, mine, [target]);
        }
        let value = evaluate(board, mine);
        if (card.number === 23 && field.length) {
          value = Math.max(...field.map((entry, j) => {
            const swapped = board.slice();
            swapped[j] = { ...entry, owner };
            swapped[field.length] = { card, owner: entry.owner };
            return evaluate(swapped, mine);
          }));
        }
        // 尚有人未出牌时，高牌（镜子下为低牌）更可能保住先手。
        const mirror = board.some(e => e.card.number === 14);
        return value + left.length * side(owner) * (mirror ? 18 - card.number : card.number - 18) / 45;
      }
    }
  };
}
