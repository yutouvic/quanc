import { TRACK_BY_ID } from '../magical-athlete-data.js';

const dice = [1, 2, 3, 4, 5, 6];

// 以普通骰的平均步数为基准。被动触发频率随人数变化，跨场能力单独估值。
function rating(skill, size, round, points) {
  switch (skill) {
    case 'legs': return 5;
    case 'magician': return 4.67;
    case 'alchemist': return 4.33;
    case 're_runner': return 3.5 + (3 - round) * 1.5;
    case 'speed_demon': return 3.5 + Math.min(3, points * 0.65);
    case 'lackey': return 3.5 + (size - 1) / 3;
    case 'scoocher': return 3.5 + size * 0.55;
    case 'overtaker': return 3.5 + size * 0.4;
    case 'sisyphus':
    case 'streaker':
    case 'nepo_baby': return 5.6;
    case 'stepdad':
    case 'kingtripper':
    case 'hypnotist':
    case 'gunk':
    case 'mole':
    case 'hog_knight':
    case 'cheatah': return 4.6;
    case 'twin': return round ? 4.8 : 3.5;
    default: return 3.5;
  }
}

export function athleteStrategy(G, id, random) {
  const { race, racersPerRace, playOrder } = G;
  const size = racersPerRace * playOrder.length;
  const rate = skill => rating(skill, size, race?.index ?? 0, G.totalScores[id]);
  if (G.draft) return ([skill]) => rate(skill) + (skill === 'speed_demon' ? 2 : 0);
  if (race.step === 'lineup') {
    return ([, ids]) => ids.reduce((sum, skill) => {
      // 首场奖牌较低，优先上跨场、独立得分角色，把稳定冲线手留给后场。
      const medal = race.index === 0 ? -0.35 : 1;
      if (skill === 're_runner' || skill === 'sisyphus') return sum + rate(skill);
      if (skill === 'speed_demon' && race.index < 2) return sum - 3;
      if (skill === 'twin' && !G.history.length) return sum - 4;
      if (skill === 'stepdad' && ids.length > 1) return sum + 5;
      const terrain = ['wild_wilds', 'whirly_world'].includes(race.trackId)
        && ['magician', 'legs', 'alchemist', 'mole'].includes(skill);
      return sum + (rate(skill) - 3.5) * medal + (terrain ? 1 : 0);
    }, 0);
  }

  const active = race.instances.filter(r => r.alive);
  const find = key => active.find(r => r.instanceId === key);
  const action = race.pending?.action;
  const actor = find(action?.id ?? action?.target);
  const pos = actor?.pos ?? 0;
  const roll = race.turn?.roll;
  const enemy = r => r.playerID !== id;
  const exact = active.some(r => r !== actor && r.racerId === 'stickler');
  function landing(to) {
    if (to > 30 && exact) return 0;
    if (to >= 30) return 30;
    const cell = TRACK_BY_ID[race.trackId].cells[race.reversed ? 30 - to : to];
    const advance = to - pos;
    switch (cell?.type) {
      case 'arrow': return advance + (cell.dir === 'f' ? cell.n : -cell.n);
      case 'spiral': return (race.reversed ? 30 - cell.pair : cell.pair) - pos;
      case 'star': return advance + 5;
      case 'rock': return advance - 3.5;
      default: return advance;
    }
  }
  const move = steps => landing(pos + steps);
  const average = () => dice.reduce((s, d) => s + move(d), 0) / 6;
  return ([v], type) => {
    const target = find(v);
    if (type === 'moveRacer') {
      const priority = target.pos + (target.tripped ? -5 : 0) + rate(target.racerId);
      return race.curseSkips ? -priority : priority;
    }
    switch (action.type) {
      case 'guess':
      case 'soulmateTarget':
      case 'copy':
      case 'understudyTarget': return rate(target.copied ?? target.racerId) + target.pos / 5;
      case 'movementMethod':
      case 'borrow': return v === null ? 0 : rate(v);
      case 'swapMeetReplace': return target ? rate(action.card) - rate(target.racerId) : 0;
      case 'switchTarget': return target ? target.pos - pos + rate(target.racerId) - rate(actor.racerId) : 0;
      case 'predictDie': return v === null ? -1 : random();
      case 'cheatahNumber':
      case 'cheatahAnswer': return v + random() * 4;
      case 'legs': return v ? move(5) : average();
      case 'moleMove': return v ? move(6) : average();
      case 'sixResult': return move(v);
      case 'reroll': return v === null ? move(roll) : average() - (v === 'dicemonger' ? 0.4 : 0);
      case 'criticDecision': return v ? (roll - 3.5) * (enemy(find(action.target)) ? 1 : -1) : 0;
      case 'alchemist': return move(v ? 4 : roll);
      case 'rocket': {
        const n = race.turn.primaryBase;
        return v ? move(n * 2) - 3.5 : move(n);
      }
      case 'showDecision': {
        const total = race.turn.showTotal;
        return v ? dice.reduce((s, d) => s + (d > roll ? move(total + d) : 0), 0) / 6 : move(total);
      }
      case 'flip': return target ? (enemy(target) ? target.pos - pos : -1) : average();
      case 'hypnotize': return target ? (target.pos - pos) * (enemy(target) ? 1 : -1) : 0;
      case 'thirdWheel': return v === null ? 0 : landing(v);
      case 'magicWarp':
      case 'divaTarget': return landing(target.pos) + (enemy(target) ? 1 : -1);
      case 'tailWarp': return target ? landing(target.pos - 1) : 0;
      case 'soulmateWarp': return v ? landing(find(actor.soulmate)?.pos ?? pos) : 0;
      case 'followDecision': {
        const { from, to } = action.landing;
        return v ? landing(pos === from ? to : from) : 0;
      }
      case 'tripLeader': return target ? (enemy(target) && !target.tripped ? 1 : -1) : 0;
      case 'krakenDecision': return v ? active.filter(enemy).reduce((s, r) => s + r.pos - pos + 2, 0) - size : 0;
      case 'cheer': return v ? 1 : 0;
      case 'duel': return target ? (enemy(target) ? 1 : 2) : 0;
      case 'nemesisDecision': return v ? 1 : 0;
      default: return 0;
    }
  };
}
