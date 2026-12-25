import { curseCount, printedClues } from '../blood-bound.js';

// Use only the Inquisitor's own view. Each pair weight includes the probability
// that the proposed true-curse recipient is still a chief.
export function inquisitorStrategy(G, id, predictions, table) {
  const me = G.players[id];
  const others = G.ids.filter(i => i !== id);
  const cursed = others.find(i => G.players[i].curse === 'true');
  // A quill can invalidate the true curse. Only being captured can then win.
  const seekCapture = cursed && table[cursed].chief === 0;
  const urgency = others.some(i => table[i].wounds === 3 && !table[i].shielded);
  const urgentChief = others.some(i => table[i].wounds >= 2 && !table[i].shielded && table[i].chief >= .7);
  const readyToCurse = urgency || urgentChief || (me.tokens.length > 0 &&
    others.some(i => table[i].chief >= .85));

  function exposure(i) {
    const t = table[i];
    if (t.shielded) return .05;
    return [0, .15, .5, 1][t.wounds] + (G.players[i].fan ? .15 : 0);
  }

  function curseValue(i) {
    // Prefer the chief who can survive while the opposing chief falls.
    const pairs = predictions[i].opposingChief;
    const vulnerableRival = others.reduce((sum, j) => sum + pairs[j] * exposure(j), 0);
    return table[i].chief * (2 - exposure(i)) + vulnerableRival;
  }

  // The neighbour knows our printed hint. Keep the same cover even after
  // healing: returned tokens remain public evidence.
  const hint = me.card.hint;
  const cover = ['rose','beast'].find(c => me.tokens.includes(c) || me.evidence?.[c]) || hint;
  function bluff(action) {
    if (action !== 'unknown' && action !== cover) return -1;
    if (me.staff) return 1;
    // Count roles that still fit both the opening hint and the proposed clues.
    // A Jester shows the opposite hint but can only reveal question marks.
    const shown = [...me.tokens, action];
    const count = symbol => Math.max(me.evidence?.[symbol] || 0, shown.filter(t => t === symbol).length);
    const colours = count(cover);
    const unknowns = count('unknown');
    let plausible = 0;
    for (let rank = 1; rank <= 9; rank++) {
      const side = rank === 3 ? (hint === 'rose' ? 'beast' : 'rose') : hint;
      const slots = printedClues(rank, side);
      if (colours > slots.filter(t => t === cover).length ||
          unknowns > slots.filter(t => t === 'unknown').length) continue;
      // Another player may already have shown this rank in the same clan.
      const occupied = others.reduce((sum,i) =>
        table[i].rank === rank ? sum + predictions[i][side] : sum, 0);
      plausible += Math.max(0, 1 - occupied);
    }
    // Establish the printed colour first, then prefer a mixed pair when
    // equally plausible. If no cover is left, avoid contradictory colours.
    const preferred = me.tokens.includes(cover) ? 'unknown' : cover;
    return 1 + plausible + (action === preferred ? .5 : 0);
  }

  return ([choice]) => {
    const [action, target] = choice.split(':');
    const t = table[target];
    switch (action) {
      case 'rank':
        // Forced wounds cannot trigger a curse. Otherwise avoid losing the
        // chance to distribute it to a later forced reveal or capture.
        return G.damage.attack && !cursed && readyToCurse ? 12 : -1;
      case 'rose':
      case 'beast':
      case 'unknown': return bluff(action);
      case 'offer': {
        const victim = table[G.attack.target];
        // Blocking forces a rank reveal. Save it for an actual capture threat.
        return !cursed && (victim.wounds === 3 || (victim.wounds === 2 && victim.chief >= .4)
          || (urgency && me.tokens.length > 0)) ? 1 : -1;
      }
      case 'ask':
      case 'accept': return -1; // Getting captured is an independent win.
      case 'curse': {
        if (!me.picks.length) return curseValue(target);
        const remaining = curseCount(G.ids.length) - me.picks.length;
        const opposite = predictions[me.picks[0]].opposingChief[target];
        // With only one decoy, favour the opposing chief. With more, spread
        // plausible decoys between clans to obscure the true recipient.
        if (me.picks.length === 1) return t.chief + (remaining === 1 ? 1 : .5) * opposite;
        const balance = me.picks.reduce((sum, i) => sum + predictions[i].rose - predictions[i].beast, 0);
        const e = predictions[target];
        return t.chief - .4 * Math.abs(balance + e.rose - e.beast);
      }
      case 'attack': {
        const probe = 2 * t.uncertainty + (t.rank == null ? 1 : 0);
        if (!cursed) {
          const apparentAlly = predictions[target][cover];
          return probe - (t.wounds === 2 ? 2 : 0) - apparentAlly;
        }
        if (seekCapture) {
          // Provoke an unrevealed Berserker's retaliation without pushing
          // another chief into capture range. A healed rank may be shown again.
          const canReveal = !G.players[target].tokens.some(token => typeof token === 'number');
          const bait = canReveal && t.rank === 7 ? 8 : canReveal && t.rank == null ? 2 : 0;
          return bait - t.chief * (1 + t.wounds) - (t.wounds === 2 ? 2 : 0);
        }
        if (target === cursed) return -20;
        const pair = predictions[cursed].opposingChief[target];
        return pair * (8 + 3 * t.wounds) + probe * .3;
      }
      case 'pass': {
        if (G.passes >= 2) return -200;
        if (!cursed || seekCapture) return -1;
        // Only hand off a finishing blow to the likely winning clan.
        const c = predictions[cursed];
        const e = predictions[target];
        const support = target === cursed ? table[cursed].chief
          : c.roseChief * e.rose + c.beastChief * e.beast;
        const finish = others.reduce((n,i) => n + (i !== target && table[i].wounds === 3 &&
          !table[i].shielded ? c.opposingChief[i] : 0), 0);
        return 14 * finish * support - 2 - 3 * (G.passes || 0);
      }
      default: return 0;
    }
  };
}
