import { inquisitorStrategy } from './blood-bound-inquisitor.js';
import { inferTable } from './blood-bound-inference.js';
import { bloodView, choices, curseCount, level, printedClues } from '../blood-bound.js';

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
    const rival = clan === 'rose' ? 'beast' : 'rose';
    const predictions = inferTable(G, id);
    const table = {};
    for (const i of G.ids) {
      const p = G.players[i];
      const e = predictions[i];
      const ally = e[clan];
      const enemy = e[rival];
      const allyChief = e[clan + 'Chief'];
      const enemyChief = e[rival + 'Chief'];
      const rank = p.card?.rank ?? level(p) ?? p.evidence?.rank;
      table[i] = {
        ally, enemy, allyChief, enemyChief, rank, order:e.order,
        chief:e.roseChief + e.beastChief,
        wounds:p.tokens.length,
        shielded:G.ids.some(j => G.players[j].shield === i),
        uncertainty:1 - e.rose ** 2 - e.beast ** 2 - e.order ** 2,
      };
    }
    if (clan === 'order') return inquisitorStrategy(G, id, predictions, table);
    const self = table[id];
    const threatened = G.attack && table[G.attack.target];
    const attacker = G.attack && table[G.attack.from];

    // Demand stronger evidence while there is time to probe. When our own
    // chief is exposed, waiting for certainty may give away the last hit.
    const danger = G.ids.reduce((risk, i) => {
      const t = table[i];
      return risk + (t.shielded ? 0 : t.allyChief * (t.wounds === 3 ? 1 : t.wounds === 2 ? .4 : 0));
    }, 0);
    const captureThreshold = .76 - .24 * danger;

    // Compare the exposed Elder after this wound to the possible successors.
    // Infer again with reversed precedence instead of assuming the highest
    // visible rank inherits. A face-down curse is a risk, never a certainty.
    let successors;
    function transferGain() {
      successors ??= inferTable({ ...G, players:{ ...G.players, [id]:{ ...me, quill:true } } }, id);
      function risk(i) {
        const t = table[i];
        const wounds = t.wounds + (i === id && G.step !== 'skill' ? 1 : 0);
        const exposed = i === id || t.rank != null;
        const physical = [0, 1, 3, 9][wounds] + (exposed ? 1 : 0) + (G.players[i].fan ? 1 : 0);
        // Only one of the distributed curses is real. Fewer decoys raise the risk.
        const curseRisk = G.players[i].curse ? 12 / curseCount(G.ids.length) : 0;
        return physical * (t.shielded ? .1 : 1) + curseRisk;
      }
      return risk(id) - G.ids.reduce((sum, i) => sum + successors[i][clan + 'Chief'] * risk(i), 0);
    }

    function damage(target, action) {
      const t = table[target];
      const amount = action === 'strike' ? 2 : 1;
      if (t.wounds + amount >= 4) {
        // A wrong capture ends the game against us, including a friendly
        // capture or taking the Inquisitor. Never trade this for mere damage.
        return 150 * (t.enemyChief - captureThreshold) - 10 * t.order;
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
      if (t.ally < .7) return -9 + 4 * t.ally;
      const safe = t.ally - t.allyChief;
      return 2 * t.ally + 1.5 * safe + 2 * self.allyChief * self.wounds
        - t.allyChief * t.wounds - 4 * (G.passes || 0);
    }

    // The Alchemist keeps the dagger. Forced damage cannot activate a skill,
    // whereas healing can return a rank and make a second activation possible.
    function alchemy(target) {
      const t = table[target];
      const p = G.players[target];
      const rank = level(p);
      const canReset = rank !== undefined && !(p.quill || p.shield);
      const heal = t.wounds && t.ally >= .65
        ? t.ally * (1 + t.wounds + (canReset ? 1.5 : 0)) + 6 * t.allyChief
          - 5 * t.enemy - 6 * t.enemyChief - 4 * t.order
        : -1;
      // A fourth wound ends the game even when it comes from a skill.
      let harm = -1;
      if (!t.shielded && t.wounds === 3) {
        harm = damage(target, 'harm');
      } else if (!t.shielded && t.enemy >= (t.wounds === 2 ? .7 : .8)) {
        const denySkill = t.wounds === 2 && rank === undefined;
        const stripShield = t.wounds === 2 && p.shield;
        harm = t.enemy * (2 + (denySkill || stripShield ? 3 : 0))
          + (4 + t.wounds) * t.enemyChief - 5 * t.ally - 8 * t.allyChief - 6 * t.order;
      }
      return { heal, harm };
    }

    function alchemistOffer() {
      const { heal, harm } = alchemy(G.attack.target);
      const t = threatened;
      if (t.wounds === 3) {
        // Intercept a likely defeat, but let an enemy's mistaken capture stand.
        if (harm > 0) return 10;
        const loss = attacker.ally * (1 - t.enemyChief) + attacker.enemy * (t.allyChief + t.order);
        const win = attacker.ally * t.enemyChief + attacker.enemy * (1 - t.allyChief - t.order);
        return 10 * (loss - win);
      }
      // Blocking an ordinary hit just to reproduce it wastes a one-use skill.
      // At two wounds a forced third can suppress a skill or break a shield,
      // leaving the dagger in our hands for a follow-up attack.
      const rescue = 5 * t.allyChief + Math.max(0, heal);
      const ambush = t.wounds === 2 ? Math.max(0, harm) : 0;
      const cost = 2.5 + self.wounds * .9 + self.allyChief * (4 + 3 * self.wounds);
      return Math.max(rescue, ambush) - cost;
    }

    function volunteer() {
      if (self.rank === 4) return alchemistOffer();
      if (self.rank === 1 && !me.quill && threatened.wounds < 3) return -1;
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
      return protect - cost - 3 * threatened.enemy - 2 * threatened.order;
    }

    function wantsHelp() {
      // A non-chief can win by allowing the opposing clan to make a wrong capture.
      if (self.wounds === 3) return 8 * (self.allyChief + attacker.ally - .5);
      // A safe handover is preferable to forcing a teammate to reveal.
      if (self.rank === 1 && !me.quill && level(me) === undefined && transferGain() > 1) return -1;
      if (self.wounds >= 2 || (self.wounds === 1 && self.allyChief > .5)) return 2;
      return self.allyChief > .8 && self.rank !== 1 ? 1 : -1;
    }

    // Use the same assessment when deciding whether to reveal and when
    // picking a target. Chief odds already include hidden ranks and both quills.
    function equipmentScore(action, target) {
      const t = table[target];
      const p = G.players[target];
      const offensive = action === 'fan';
      const side = offensive ? rival : clan;
      const affinity = offensive ? t.enemy : t.ally;
      const wrongSide = offensive ? t.ally : t.enemy;
      const chief = offensive ? t.enemyChief : t.allyChief;
      // Among fallback targets prefer small ranks normally, large ranks only
      // in deals where THIS target's clan has reversed succession.
      const reversed = predictions[target][side + 'Quill'];
      const high = t.rank == null ? .5 : (t.rank - 1) / 8;
      const priority = (affinity - reversed) * (1 - high) + reversed * high;
      const base = 12 * chief + 2 * priority + affinity - 5 * wrongSide - 5 * t.order;
      // A quill holder is a publicly retired chief, even after healing.
      if (p.quill) return -1;
      if (action === 'shield') {
        return base + chief * (2 * t.wounds + (p.fan ? 2 : 0)) + .4 * affinity * t.wounds;
      }
      if (action === 'fan') {
        // A shield prevents attacks entirely until its Guardian loses the sword.
        return (base + chief * t.wounds * 2) * (t.shielded ? .2 : 1);
      }
      // A staff can only conceal a remaining coloured token. Roles with
      // two printed question marks gain nothing from it.
      const spent = p.tokens.filter(token => typeof token === 'string');
      const colours = spent.filter(token => token !== 'unknown').length;
      if (spent.length >= 2 || (t.rank != null &&
          printedClues(t.rank, side).filter(token => token === side).length <= colours)) return -1;
      return base * (colours || p.evidence?.[side] ? .35 : 1);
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
            return equipmentScore(skill, target) > 0 && t.allyChief > .6 &&
              (t.wounds >= (second ? 1 : 2) || G.players[target].fan);
          case 'quill': return (second || !!me.curse) && transferGain() > 0;
          case 'peek': return second && !G.players[target].card && t.uncertainty > .25;
          case 'staff':
            return second && (t.ally > .75 || t.allyChief > .6) && equipmentScore(skill, target) > 0;
          case 'fan':
            return !t.shielded && t.enemyChief > .5 && t.wounds >= (second ? 1 : 3)
              && equipmentScore(skill, target) > 0;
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
        case 'revenge': return damage(target, action);
        case 'harm':
        case 'heal': return alchemy(target)[action];
        case 'ask': return wantsHelp();
        case 'offer': return volunteer();
        case 'accept': {
          if (wantsHelp() <= 0) return -1;
          const trust = 5 * t.ally - 3 * t.enemy - 2 * t.order;
          const cost = t.allyChief * (2 + t.wounds);
          // A known Alchemist can either heal us or inflict the very same hit.
          const potion = t.rank === 4 ? (self.wounds ? 3 * t.ally : 0) - 5 * t.enemy : 0;
          return (self.wounds === 3 ? 8 : 1) + trust - cost + potion;
        }
        case 'rank': return revealRank() ? 3 : -1;
        case 'rose':
        case 'beast': return .5;
        case 'unknown': return 1;
        case 'return': return typeof me.tokens[target] === 'number' ? 2 : 1;
        case 'peek': return G.players[target].card ? -1 : 5 * t.uncertainty + 2 * t.chief + (t.rank == null ? 1 : 0);
        case 'shield':
        case 'fan':
        case 'staff': return equipmentScore(action, target);
        case 'quill': return transferGain() > 0 ? 2 : -1;
        default: return 0; // take, decline or skip
      }
    };
  },
};
