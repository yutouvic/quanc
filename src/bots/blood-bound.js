import { inferTable } from './blood-bound-inference.js';
import { bloodView, choices, level } from '../blood-bound.js';

export const bloodBot = {
  getActor(G, ctx, bots) {
    if (ctx.phase !== 'play' || G.ended) return null;
    if (G.step === 'respond') {
      return G.attack.waiting.find(id => bots.includes(id)) ?? null;
    }
    return bots.find(id => choices(G, id).length) ?? null;
  },
  enumerate: (G, ctx, id) => ctx.phase === 'play'
    ? choices(G, id).map(choice => G.step === 'respond'
      ? { move:'respond', args:[choice, G.attack.deadline] }
      : { move:'choose', args:[choice] }) : [],
  strategy(state, id) {
    const G = bloodView({ G:state, playerID:id });
    const me = G.players[id];
    const clan = me.card.clan;
    const neutral = clan === 'order';
    const rival = clan === 'rose' ? 'beast' : 'rose';
    const predictions = inferTable(G, id);
    const table = {};
    for (const i of G.ids) {
      const p = G.players[i];
      const e = predictions[i];
      const ally = neutral ? 0 : e[clan];
      const enemy = neutral ? 0 : e[rival];
      const allyChief = neutral ? 0 : e[clan + 'Chief'];
      const enemyChief = neutral ? 0 : e[rival + 'Chief'];
      const rank = p.card?.rank ?? level(p) ?? p.evidence?.rank;
      table[i] = {
        ally, enemy, allyChief, enemyChief, rank, order:e.order,
        chief:e.roseChief + e.beastChief,
        wounds:p.tokens.length,
        uncertainty:1 - e.rose ** 2 - e.beast ** 2 - e.order ** 2,
      };
    }
    const self = table[id];
    const threatened = G.attack && table[G.attack.target];
    const attacker = G.attack && table[G.attack.from];

    // Demand stronger evidence while there is time to probe. When our own
    // chief is exposed, waiting for certainty may give away the last hit.
    const danger = G.ids.reduce((risk, i) => {
      const t = table[i];
      const shielded = G.ids.some(j => G.players[j].shield === i);
      return risk + (shielded ? 0 : t.allyChief * (t.wounds === 3 ? 1 : t.wounds === 2 ? .4 : 0));
    }, 0);
    const captureThreshold = .76 - .24 * danger;

    function damage(target, action) {
      const t = table[target];
      const amount = action === 'strike' ? 2 : 1;
      if (t.wounds + amount >= 4) {
        // A wrong capture ends the game against us, including a friendly
        // capture or taking the Inquisitor. Never trade this for mere damage.
        return 150 * (t.enemyChief - captureThreshold) - 10 * t.order;
      }
      if (neutral) {
        // The Inquisitor wants a wounded rival chief and a surviving cursed chief.
        const cursed = G.ids.find(i => G.players[i].curse === 'true');
        if (!cursed) return 3 * t.uncertainty + (t.rank == null ? 2 : 0);
        const c = predictions[cursed];
        const e = predictions[target];
        return 8 * (c.beast * e.roseChief + c.rose * e.beastChief) - (target === cursed ? 10 : 0);
      }
      const probe = 3 * t.uncertainty + (t.rank == null ? 1 : 0);
      const pressure = (10 + 2 * t.wounds) * t.enemyChief + 3 * t.enemy;
      const friendlyRisk = 5 * t.ally + 10 * t.allyChief + 6 * t.order;
      // Attacking hands over the dagger. Avoid exposing a wounded chief to a counterattack.
      const retaliation = action === 'attack' ? t.enemy * self.allyChief * self.wounds * 1.5 : 0;
      return probe + pressure - friendlyRisk - retaliation;
    }

    function pass(target) {
      const t = table[target];
      // Rotate to a trusted ally who has a different private hint. Do not
      // bounce the dagger back and forth indefinitely when the table is solved.
      if (G.passes >= 2) return -200;
      if (neutral) return -2;
      if (t.ally < .7) return -9 + 4 * t.ally;
      const safe = t.ally - t.allyChief;
      return 2 * t.ally + 1.5 * safe + 2 * self.allyChief * self.wounds
        - t.allyChief * t.wounds - 4 * (G.passes || 0);
    }

    function volunteer() {
      // Intervening lets the Inquisitor distribute curses before a fatal blow.
      if (neutral) return G.ids.some(i => G.players[i].curse) ? -1 : 1;
      if (threatened.wounds === 3) {
        // A friendly attacker about to capture the wrong person also needs saving.
        const wrongHit = attacker.ally * (1 - threatened.enemyChief);
        const lostChief = attacker.enemy * threatened.allyChief;
        const win = attacker.ally * threatened.enemyChief
          + attacker.enemy * (1 - threatened.allyChief - threatened.order);
        return 9 * (wrongHit + lostChief + attacker.enemy * threatened.order - win)
          - self.allyChief * (2 + self.wounds);
      }
      const protect = 7 * threatened.allyChief + threatened.ally * (1 + threatened.wounds);
      const cost = 1.9 + self.allyChief * (3 + self.wounds) + self.wounds * .65;
      const heal = self.rank === 4 && threatened.wounds ? 3 * threatened.ally : 0;
      return protect + heal - cost - 3 * threatened.enemy - 2 * threatened.order;
    }

    function wantsHelp() {
      if (neutral) return -1;
      // A non-chief can win by allowing the opposing clan to make a wrong capture.
      if (self.wounds === 3) return 8 * (self.allyChief + attacker.ally - .5);
      if (self.wounds >= 2 || (self.wounds === 1 && self.allyChief > .5)) return 2;
      return self.allyChief > .8 && self.rank !== 1 ? 1 : -1;
    }

    function revealRank() {
      // Concealing rank keeps intervention available. Forced damage cannot
      // trigger skills, and a mandatory rank is already the only legal move.
      if (!G.damage.attack) return false;
      const wounded = { ...me, tokens:[...me.tokens, self.rank] };
      const after = { ...G, step:'skill', players:{ ...G.players, [id]:wounded } };
      const second = self.wounds >= 1;
      return choices(after, id).some(move => {
        const [skill, target] = move.split(':');
        const t = table[target];
        switch (skill) {
          case 'strike':
          case 'force':
          case 'revenge':
            if (t.wounds + (skill === 'strike' ? 2 : 1) >= 4) {
              return t.enemyChief > captureThreshold;
            }
            return second && t.enemy > .75 && damage(target, skill) > 4;
          case 'shield':
            return t.allyChief > .6 && t.wounds >= (second ? 1 : 2);
          case 'quill': return second;
          case 'peek': return second && !G.players[target].card && t.uncertainty > .25;
          case 'staff': return second && t.ally > .75 && t.wounds < 2;
          case 'fan': return second && t.enemyChief > .5 && t.wounds >= 2;
          case 'curse': return second || (t.chief > .8 && t.wounds < 2);
          default: return false;
        }
      });
    }

    return ([choice]) => {
      const [action, target] = choice.split(':');
      const t = table[target];
      switch (action) {
        case 'pass': return pass(target);
        case 'attack':
        case 'strike':
        case 'force':
        case 'harm':
        case 'revenge': return damage(target, action);
        case 'ask': return wantsHelp();
        case 'offer': return volunteer();
        case 'accept': {
          if (wantsHelp() <= 0) return -1;
          const trust = 5 * t.ally - 3 * t.enemy - 2 * t.order;
          const cost = t.allyChief * (2 + t.wounds);
          return (self.wounds === 3 ? 8 : 1) + trust - cost + (t.rank === 4 ? 2 : 0);
        }
        case 'rank': return revealRank() ? 3 : -1;
        case 'rose':
        case 'beast': return neutral ? 1.2 : .5;
        case 'unknown': return 1;
        case 'return': return typeof me.tokens[target] === 'number' ? 2 : 1;
        case 'peek': return G.players[target].card ? -1 : 5 * t.uncertainty + 2 * t.chief + (t.rank == null ? 1 : 0);
        case 'curse': return me.picks.length ? 1 - t.chief : t.chief * (4 - t.wounds);
        case 'heal':
        case 'shield': return 8 * t.allyChief + t.ally * (3 + t.wounds) - 4 * t.enemy - 3 * t.order;
        case 'fan': return 6 * t.enemyChief + t.enemy - 3 * t.ally;
        case 'staff': return 3 * t.allyChief + t.ally - t.enemy;
        case 'quill': return 2;
        default: return 0; // take, decline or skip
      }
    };
  },
};
