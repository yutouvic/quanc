import { readyBots } from './lobby.js';

import { createSecondWindEngine } from './magical-athlete-second-wind.js';
import { ALL_RACERS, RACER_BY_ID, TRACK_BY_ID, TRACK_SEQUENCES, TWIST_CARDS } from './magical-athlete-data.js';

const INVALID = 'INVALID_MOVE';
const FINISH = 30;
const MEDALS = [[3, 1], [4, 2], [4, 2], [5, 3]];
const TRACKS = TRACK_BY_ID;
const PRE_RACE = new Set(['egg', 'twin', 'mastermind', 'sisyphus']);
const DICE = [1, 2, 3, 4, 5, 6];
let resolvingAbility = null;

function freshLobby() {
  return { hostID: '0', lobby: { ready: {} }, config: { doubleRacers: false, edition: 'g1_only' }, log: [] };
}

function log(G, message, racerId = null, animation = null, category = null, change = null) {
  G.logSequence = (G.logSequence ?? 0) + 1;
  // 技能和移动可共用一条战报。记录当时的角色，换人或换场后仍能正确回放。
  const source = category === 'skill' && racerId ? racer(G.race, racerId) : null;
  G.log.push({ message, racerId, category, sequence: G.logSequence,
    ...(source ? { skill: { source: source.racerId, raceIndex: G.race.index, change } } : {}),
    ...(animation ? { animation: { ...animation, raceIndex: G.race.index } } : {}) });
  if (G.log.length > 100) G.log.shift();
}

function addRacePoints(G, inst, amount, reason) {
  G.race.bonuses[inst.playerID] += amount;
  const change = amount >= 0 ? `获得 ${amount}` : `失去 ${-amount}`;
  log(G, `${racerName(inst.racerId)}因${reason}${change} 分，本场额外积分 ${G.race.bonuses[inst.playerID]} 分。`, inst.racerId, null, 'score');
}

const racerName = id => RACER_BY_ID[typeof id === 'object' ? id.racerId : id]?.nameCn ?? String(id);
const racer = (race, id) => race.instances.find(inst => inst.instanceId === id);
const active = race => race.instances.filter(inst => inst.alive);
const task = (type, fields = {}) => ({ type, ...fields });
const travel = (id, distance, warp = false) => task('travel', { id, distance, warp });
const effect = (id, message, ...actions) => task('effect', { id, message, actions });
const changedEffect = (id, change, message, ...actions) => ({ ...effect(id, message, ...actions), change });
const idOf = inst => inst.instanceId;

function rotate(order, first) {
  const index = order.indexOf(first);
  return [...order.slice(index), ...order.slice(0, index)];
}

function rollForStarter(order, random) {
  let tied = order;
  while (tied.length > 1) {
    const rolls = tied.map(id => ({ id, roll: random.D6() }));
    const highest = Math.max(...rolls.map(entry => entry.roll));
    tied = rolls.filter(entry => entry.roll === highest).map(entry => entry.id);
  }
  return tied[0];
}

function revealDraft(G) {
  const draft = G.draft;
  const first = G.playOrder[(G.playOrder.indexOf(draft.starter) + draft.round) % G.playOrder.length];
  const order = rotate(G.playOrder, first);
  draft.order = [...order, ...order.slice().reverse()];
  draft.pick = 0;
  draft.pool = G.deck.splice(0, draft.order.length);
}

function startRace(G, index, starter) {
  G.race = {
    index,
    trackId: (TRACK_SEQUENCES.find(item => item.id === G.config?.edition) ?? TRACK_SEQUENCES[0]).tracks[index],
    twistDeck: TWIST_CARDS.map(card => card.id),
    twistTriggered: false,
    trackEffects: {},
    pigs: [],
    starter,
    step: 'lineup',
    lineups: {},
    instances: [],
    bonuses: Object.fromEntries(G.playOrder.map(id => [id, 0])),
    gold: null,
    silver: null,
    firstEliminated: null,
    pending: null,
    queue: [],
  };
  log(G, `第 ${index + 1} 场 · ${TRACKS[G.race.trackId].nameCn}，请选择上场选手。`);
}

function enqueue(race, ...actions) {
  race.queue.unshift(...actions);
}

function choice(race, id, label, options, action, skip = true) {
  const inst = racer(race, id);
  race.pending = {
    playerID: inst.playerID,
    label,
    options: skip ? [...options, { value: null, label: '跳过' }] : options,
    action: resolvingAbility?.id === id ? { ...action, ability: resolvingAbility.ability } : action,
  };
}

const racerOption = inst => ({ value: inst.instanceId, label: racerName(inst.racerId) });
const cardOption = id => ({ value: id, label: racerName(id), racerId: id });
const option = (value, label) => ({ value, label });

function seatOrder(G) {
  const { race } = G;
  const actor = racer(race, race.turn?.id);
  const seats = rotate(G.playOrder, actor?.playerID ?? race.starter);
  return seats.flatMap(pid => active(race).filter(inst => inst.playerID === pid))
    .sort((a, b) => Number(idOf(b) === race.turn?.id) - Number(idOf(a) === race.turn?.id));
}

function copyOptions(race, inst) {
  const field = active(race).filter(other => other.pos < FINISH);
  const leader = Math.max(...field.map(other => other.pos));
  return field.filter(other => other.pos === leader && other !== inst && !isCopycat(other));
}

function isCopycat(inst) {
  return (inst.copied ?? inst.racerId) === 'copycat';
}

function rawSkill(race, inst) {
  const base = inst.copied ?? inst.racerId;
  if (base !== 'copycat') return base;
  const leaders = copyOptions(race, inst);
  const target = leaders.length === 1 ? leaders[0] : leaders.find(other => idOf(other) === inst.copyTarget);
  const copied = target?.copied ?? target?.racerId;
  // 模仿猫跳过赛前获得能力的效果。
  return copied === 'egg' || copied === 'twin' ? null : copied;
}

function skill(race, inst) {
  if (active(race).some(other => other !== inst && other.pos < inst.pos && (rawSkill(race, other) === 'null' || other.grafts?.includes('null')))) return null;
  return resolvingAbility?.id === inst.instanceId ? resolvingAbility.ability : rawSkill(race, inst);
}

function abilities(race, inst) {
  const base = rawSkill(race, inst);
  if (active(race).some(other => other !== inst && other.pos < inst.pos && (rawSkill(race, other) === 'null' || other.grafts?.includes('null')))) return [];
  const acquired = (inst.grafts ?? []).map(ability => ability === 'copycat'
    ? rawSkill(race, { ...inst, copied: 'copycat', grafts: [] }) : ability);
  return [...new Set([base, ...acquired].filter(Boolean))];
}

function revealLineups(G) {
  const { race } = G;
  race.instances = rotate(G.playOrder, race.starter).flatMap(pid => race.lineups[pid].map(racerId => {
    G.players[pid].used.push(racerId);
    return { instanceId: racerId, playerID: pid, racerId, pos: 0, alive: true, tripped: false };
  }));
  secondWind.addReturningRacers(G);
  secondWind.orderStepdads(G);
  race.lineups = {};
  race.step = 'preparation';
  enqueue(race, ...race.instances.map(inst => task('prepare', { id: idOf(inst) })), task('openRace'));
}

function roundOrder(G, pid) {
  const { race } = G;
  race.seat = pid;
  race.remaining = active(race).filter(inst => inst.playerID === pid).map(idOf);
}

function nextSeat(G) {
  const { race } = G;
  const field = active(race);
  const next = rotate(G.playOrder, race.seat).slice(1).find(pid => field.some(inst => inst.playerID === pid));
  roundOrder(G, next ?? race.seat);
}

function nextTurn(G, extra) {
  const { race } = G;
  race.turn = null;
  race.remaining = race.remaining.filter(id => racer(race, id).alive);
  if (!race.remaining.length) nextSeat(G);

  // 船长插入下一次行动，随后继续尚未完成的正常轮转。
  const scheduled = race.extraTurns ?? [];
  if (extra) scheduled.unshift(extra);
  race.extraTurns = scheduled.filter(id => racer(race, id)?.alive);
  const skipper = racer(race, race.skipper)?.alive ? race.skipper : null;
  const id = skipper ?? race.extraTurns.shift();
  race.skipper = null;
  race.turnPlayer = id ? racer(race, id).playerID : race.seat;
  race.turnOptions = id ? [id] : race.remaining.slice();
  race.forced = Boolean(id && !skipper);
}

function award(G, inst, medal) {
  const { race } = G;
  race[medal] = idOf(inst);
  inst.alive = false;
  inst.place = medal;
  log(G, `${racerName(inst.racerId)}获得${medal === 'gold' ? '金牌' : '银牌'}。`, inst.racerId);
}

function crossFinish(G, inst) {
  const { race } = G;
  if (race.gold) {
    award(G, inst, 'silver');
    return;
  }
  if (secondWind.finish(G, inst)) return;
  secondWind.championBonus(G, inst);
  award(G, inst, 'gold');
  const winner = racer(race, race.gold);
  const prophet = seatOrder(G).find(other => other.championGuess === idOf(winner));
  if (prophet) {
    log(G, `${racerName(prophet.racerId)}预测冠军成功，立即获得银牌并结束比赛。`, prophet.racerId, null, 'skill');
    award(G, prophet, 'silver');
  } else if (!race.silver && G.playOrder.length === 2) {
    const other = race.instances.filter(candidate => candidate.playerID !== winner.playerID)
      .sort((a, b) => Number(b.alive) - Number(a.alive) || b.pos - a.pos)[0];
    if (other) award(G, other, 'silver');
  }
}

function settle(G, events) {
  const { race } = G;
  secondWind.afterRace(G);
  const [goldPoints, silverPoints] = MEDALS[race.index];
  const gold = racer(race, race.gold);
  const silver = racer(race, race.silver);
  for (const pid of G.playOrder) G.totalScores[pid] += race.bonuses[pid];
  for (const [inst, points, medal] of [[gold, goldPoints, '金牌'], [silver, silverPoints, '银牌']]) {
    if (!inst) continue;
    G.totalScores[inst.playerID] += points;
    log(G, `${racerName(inst.racerId)}获得${medal}积分 +${points}，玩家 ${Number(inst.playerID) + 1} 累计 ${G.totalScores[inst.playerID]} 分。`, inst.racerId, null, 'score');
  }
  G.history.push({ trackId: race.trackId, gold: gold?.racerId ?? null, silver: silver?.racerId ?? null,
    championSkill: gold?.finishSkill ?? null });
  log(G, `第 ${race.index + 1} 场比赛结束。`);
  if (race.index + 1 === MEDALS.length) {
    const highest = Math.max(...Object.values(G.totalScores));
    G.results = { winnerIds: G.playOrder.filter(pid => G.totalScores[pid] === highest) };
    race.queue = [];
    events.setPhase('post');
    return;
  }
  const last = active(race).sort((a, b) => a.pos - b.pos)[0];
  startRace(G, race.index + 1, race.firstEliminated ?? last?.playerID ?? silver?.playerID ?? race.starter);
}

// 所有移动都经由同一队列，玩家作选择或重新连接时可从原处继续结算。
function planTravel(G, job, inst) {
  const { race } = G;
  if (!job.warp && !job.distance) return;
  const from = inst.pos;
  const field = seatOrder(G);
  const occupied = new Set(field.filter(other => other !== inst).map(other => other.pos));
  let to = job.warp ? job.distance : from + job.distance;
  let jumped = 0;
  if (!job.warp && abilities(race, inst).includes('leaptoad')) {
    const direction = Math.sign(job.distance);
    for (let pos = from + direction; pos > 0 && pos < FINISH; pos += direction) {
      if (direction * (to - pos) < 0) break;
      if (occupied.has(pos)) { to += direction; jumped++; }
    }
  }

  const landed = { ...job, type: 'land', from, to, followers: [], movers: [idOf(inst)] };
  if (!job.warp && to > FINISH) {
    const judges = field.filter(other => other !== inst && abilities(race, other).includes('stickler'));
    if (judges.length) {
      enqueue(race, ...judges.map(other => effect(idOf(other), '较真狂取消了超出终点的移动。')));
      return;
    }
  }
  landed.to = Math.max(0, Math.min(FINISH, to));
  if (landed.to === from) return;
  const babies = field.filter(other => other !== inst && abilities(race, other).includes('huge_baby'));
  const blocks = [];
  while (landed.to > 0) {
    const blocker = babies.find(other => other.pos === landed.to);
    if (!blocker) break;
    landed.to--;
    blocks.push(effect(idOf(blocker), '巨婴把选手放到了身后一格。'));
  }
  landed.passingTo = blocks.length ? landed.to : to;
  landed.blocks = blocks;
  if (landed.to !== from) {
    landed.followers = field.filter(other => other !== inst && other.pos === from && abilities(race, other).includes('suckerfish')).map(idOf);
  }
  // 跳跳蛙真的跳过了选手才算“能力生效”，排在落地结算之后触发（蹭蹭怪等监听型能力）。
  enqueue(race, task('follow', { landing: landed }),
    ...(jumped ? [effect(idOf(inst), '跳跳蛙跳过了途中的选手。')] : []));
}

function land(G, job) {
  const { race } = G;
  const inst = racer(race, job.id);
  if (!inst?.alive) return;
  const field = seatOrder(G);
  const moves = [];
  for (const id of job.movers) {
    const mover = racer(race, id);
    if (!mover?.alive || mover.pos !== job.from || mover.pos === job.to) continue;
    const passed = job.warp ? [] : field.filter(other => other !== mover && other.pos > job.from && other.pos < job.passingTo).map(idOf);
    moves.push(task('arrival', { id, from: job.from, to: job.to, passed, ability: skill(race, mover) ?? null, warp: job.warp, primary: job.primary, skipSame: job.skipSame ?? false, spiralVisited: job.spiralVisited ?? [] }));
  }
  for (const move of moves) {
    racer(race, move.id).pos = move.to;
    log(G, `${racerName(racer(race, move.id))}${move.warp ? '传送' : '移动'} ${move.from} → ${move.to}。`, move.id, { type: 'move', moves: [{ id: move.id, from: move.from, to: move.to, warp: move.warp }] });
  }
  const twist = secondWind.crossing(G, job, moves);
  enqueue(race, ...twist, ...babyPushes(G, moves), ...moves, ...job.blocks);
}

function babyPushes(G, moves) {
  const { race } = G;
  const field = seatOrder(G);
  return moves.flatMap(({ id }) => {
    const baby = racer(race, id);
    if (baby.pos === 0 || baby.pos === FINISH || !abilities(race, baby).includes('huge_baby')) return [];
    const pushes = field.filter(other => other !== baby && other.pos === baby.pos)
      .map(other => travel(idOf(other), baby.pos - 1, true));
    return pushes.length ? [effect(id, '巨婴腾出了自己的格子。', ...pushes)] : [];
  });
}

function arrival(G, job, inst) {
  const { race } = G;
  if (inst.pos !== job.to) return;
  if (secondWind.arrival(G, job, inst)) return;
  const cell = job.to === FINISH ? { type: 'finish' } : TRACKS[race.trackId].cells[race.reversed ? FINISH - job.to : job.to];
  if (cell?.type === 'finish') {
    inst.finishSkill = job.ability ?? inst.racerId;
    crossFinish(G, inst);
    return;
  }
  if (cell?.type === 'star') {
    log(G, `${racerName(racer(race, job.id))}停在第 ${job.to} 格，触发星星。`, job.id, null, 'terrain');
    addRacePoints(G, inst, 1, '星星格');
  }
  if (cell?.type === 'rock') {
    inst.tripped = true;
    log(G, `${racerName(racer(race, job.id))}停在第 ${job.to} 格，触发石头并被绊倒。`, job.id, null, 'terrain');
  }
  const arrow = cell?.type === 'arrow';
  const reactions = { ...job, type: 'react', passingOnly: arrow };
  // 箭头另起一段。原落点的经过事件仍会结算。
  if (arrow) {
    log(G, `${racerName(racer(race, job.id))}停在第 ${job.to} 格，触发地形，额外${cell.dir === 'f' ? '前进' : '后退'} ${cell.n} 格。`, job.id, null, 'terrain');
    enqueue(race, travel(job.id, cell.dir === 'f' ? cell.n : -cell.n), reactions);
  } else enqueue(race, reactions);
}

function react(G, job, mover) {
  const { race } = G;
  const same = job.passingOnly || job.skipSame || mover.pos !== job.to ? [] : active(race).filter(other => other !== mover && other.pos === mover.pos);
  const actions = secondWind.reactions(G, job, mover, same);
  for (const inst of seatOrder(G)) {
    const id = idOf(inst);
    const ownMove = id === job.id;
    const partners = ownMove ? same : same.includes(inst) ? [mover] : [];
    const atSame = partners.length > 0;
    for (const ability of abilities(race, inst)) {
      switch (ability) {
        case 'banana':
          if (job.passed.includes(id)) actions.push(effect(id, `${racerName(racer(race, job.id))}被香蕉绊倒。`, task('trip', { id: job.id })));
          break;
        case 'centaur':
          if (ownMove && job.passed.length) actions.push(effect(id, '半人马让被超越的选手后退 2 格。', ...job.passed.map(target => travel(target, -2))));
          break;
        case 'baba_yaga':
          if (atSame) actions.push(effect(id, '芭芭雅嘎绊倒了同格选手。', ...partners.map(other => task('trip', { id: idOf(other) }))));
          break;
        case 'duelist':
          if (atSame) actions.push(task('duelPrompt', { id, targets: partners.map(idOf), pos: mover.pos }));
          break;
        case 'mouth':
          if (ownMove && same.length === 1) actions.push(effect(id, `大嘴淘汰了${racerName(idOf(same[0]))}。`, task('eliminate', { id: idOf(same[0]) })));
          break;
        case 'romantic':
          if (same.length === 1) actions.push(effect(id, '浪漫主义者向前移动 2 格。', travel(id, 2)));
          break;
      }
    }
  }
  enqueue(race, ...actions);
}

function prepare(G, inst) {
  const { race } = G;
  const id = idOf(inst);
  if (secondWind.prepare(G, inst)) return;
  switch (inst.copied ?? inst.racerId) {
    case 'egg': {
      const offers = G.deck.splice(0, 3);
      if (!offers.length) {
        log(G, `${racerName(inst)}抽牌时牌堆已空，本场无法获得新能力。`, id, null, 'skill');
        break;
      }
      choice(race, id, '蛋 · 选择要获得的能力', offers.map(cardOption), task('borrow', { id }), false);
      break;
    }
    case 'twin': {
      const champions = [...new Set(G.history.map(result => result.championSkill).filter(Boolean))];
      if (champions.length) choice(race, id, '双胞胎 · 选择往届冠军的能力', champions.map(cardOption), task('borrow', { id }));
      break;
    }
    case 'mastermind':
      choice(race, id, '神秘妙算 · 预测本场冠军', active(race).filter(other => other !== inst).map(racerOption),
        task('guess', { id, key: 'championGuess' }), false);
      break;
    case 'sisyphus':
      enqueue(race, effect(id, '西西弗斯获得 4 分。', task('sisyphusPoints', { id, amount: 4 })));
      break;
  }
}

function beforeRoll(G, inst) {
  enqueue(G.race, ...abilities(G.race, inst).map(ability => task('beforeAbility', { id: idOf(inst), ability })),
    task('chooseRoll', { id: idOf(inst) }));
}

function beforeAbility(G, inst) {
  const { race } = G;
  const id = idOf(inst);
  const field = seatOrder(G);
  const ability = skill(race, inst);
  const others = field.filter(other => other !== inst);
  switch (ability) {
    case 'genius':
      if (inst.fixedRoll != null) break;
      choice(race, id, '天才 · 预测本次主动移动的骰面', DICE.map(die => option(die, String(die))), task('predictDie', { id }));
      break;
    case 'cheerleader':
      choice(race, id, '啦啦队长 · 让末位选手移动 2 格，然后自己移动 1 格？',
        [option(true, '发动技能')], task('cheer', { id }));
      break;
    case 'hypnotist':
      if (others.length) choice(race, id, '催眠师 · 将一名选手传送到你的格子', others.map(racerOption), task('hypnotize', { id }));
      break;
    case 'third_wheel': {
      const cells = [...new Set(field.map(other => other.pos))].filter(pos => field.filter(other => other.pos === pos).length === 2);
      if (cells.length) choice(race, id, '电灯泡 · 选择一个恰有两名选手的格子', cells.map(pos => option(pos, `第 ${pos} 格`)), task('thirdWheel', { id }));
      break;
    }
    case 'lovable_loser':
      if (others.length && others.every(other => other.pos > inst.pos)) {
        enqueue(race, effect(id, '可爱的失败者独占末位，获得 1 分。', task('gainPoint', { id })));
      }
      break;
    case 'party_animal': {
      const pulls = others.map(other => travel(idOf(other), Math.sign(inst.pos - other.pos)));
      race.turn.party = true;
      enqueue(race, effect(id, '派对动物把其他选手拉近一格。', ...pulls));
      break;
    }
  }
}

function dieReactions(G, inst, roll) {
  const { race } = G;
  const id = idOf(inst);
  const actions = [];
  for (const other of seatOrder(G)) {
    const source = idOf(other);
    for (const ability of abilities(race, other)) {
      if (roll === 1 && ability === 'inchworm' && other !== inst) {
        actions.push(effect(source, `小蠕虫前进 1 格，${racerName(inst)}跳过主动移动。`, task('skipPrimary'), travel(source, 1)));
      }
      if (roll === 6 && ability === 'lackey' && other !== inst) {
        actions.push(effect(source, '随儿前进 2 格。', travel(source, 2)));
      }
      if (other === inst && ability === 'genius' && race.turn.dieGuess === roll) {
        actions.push(effect(id, '天才猜中了骰面，获得一个额外回合。', task('extraTurn', { id })));
      }
    }
  }
  return roll === 1 ? [...actions, ...skipReactions(G)] : actions;
}

function skipReactions(G) {
  const { race } = G;
  return seatOrder(G).filter(inst => abilities(race, inst).includes('skipper')).map(inst =>
    effect(idOf(inst), '船长成为下一位行动者。', task('skipper', { id: idOf(inst) })));
}

function primary(G, inst, base, rocket) {
  const { race } = G;
  if (race.turn.skip) return;
  let distance = secondWind.baseDistance(G, inst, base);
  const signed = distance < 0 ? -1 : 1;
  distance = Math.abs(distance);
  const id = idOf(inst);
  const notices = [];
  for (const source of seatOrder(G)) {
    for (const ability of abilities(race, source)) {
      let modifier = secondWind.modifier(G, inst, source, ability);
      if (source === inst && ability === 'blimp' && race.turn.blimp) modifier = race.turn.blimp;
      if (source === inst && ability === 'hare') modifier = 2;
      if (ability === 'coach' && source.pos === inst.pos) modifier = 1;
      if (ability === 'gunk' && source !== inst) modifier = -1;
      if (modifier) {
        distance += modifier;
        const change = { delta: modifier, target: inst.racerId, ability };
        const extra = ability === 'null' ? '，并使其技能失效' : '';
        notices.push(changedEffect(idOf(source), change,
          `${racerName(source)}使${racerName(inst)}的主动移动 ${modifier > 0 ? '+' : ''}${modifier}${extra}。`));
      }
    }
  }
  if (race.turn.party) {
    const bonus = active(race).filter(other => other !== inst && other.pos === inst.pos).length;
    distance += bonus;
    log(G, `${racerName(racer(race, id) ?? id)}的派对技能结算：${bonus} 名选手同格，主动移动 +${bonus}。`, id, null, 'skill', bonus ? { delta: bonus } : null);
  }
  distance = secondWind.trackDistance(G, inst, Math.max(0, distance));
  if (secondWind.forbiddenMove(G, inst, distance)) return;
  enqueue(race, ...notices, { ...travel(id, signed * distance), primary: true }, ...(rocket ? [task('trip', { id })] : []));
}

function playTask(G, job, random) {
  const previous = resolvingAbility;
  resolvingAbility = job.ability ? { id: job.id, ability: job.ability } : null;
  try { executeTask(G, job, random); } finally { resolvingAbility = previous; }
}

function executeTask(G, job, random) {
  const { race } = G;
  const inst = racer(race, job.id);
  if (job.id && !inst?.alive && !job.allowInactive) return;
  if (secondWind.playTask(G, job, random)) return;
  const id = job.id;
  switch (job.type) {
    case 'prepare':
      prepare(G, inst);
      break;
    case 'openRace':
      race.step = 'running';
      roundOrder(G, race.starter);
      race.turnPlayer = race.starter;
      race.turnOptions = race.remaining.slice();
      break;
    case 'startTurn':
      enqueue(race, ...abilities(race, inst).map(ability => task('turnAbility', { id, ability })), task('beforeRoll', { id }));
      break;
    case 'turnAbility': {
      const ability = skill(race, inst);
      const others = active(race).filter(other => other !== inst);
      if (ability === 'blimp') race.turn.blimp = inst.pos < TRACKS[race.trackId].lane2 ? 3 : -1;
      if (ability === 'hare' && others.length && others.every(other => other.pos < inst.pos)) {
        race.turn.skip = true;
        enqueue(race, effect(id, '野兔独占领先，跳过主动移动。'));
      }
      secondWind.startTurn(G, inst);
      break;
    }
    case 'beforeAbility':
      beforeAbility(G, inst);
      break;
    case 'beforeRoll':
      if (inst.tripped && abilities(race, inst).includes('penguin')) {
        race.turn.penguin = true;
        inst.tripped = false;
        beforeRoll(G, inst);
      } else if (inst.tripped) {
        inst.tripped = false;
        log(G, `${racerName(racer(race, id) ?? id)}被绊倒，跳过主动移动。`, id);
      } else if (!race.turn.skip) beforeRoll(G, inst);
      break;
    case 'chooseRoll': {
      if (!job.ability) {
        const methods = abilities(race, inst).filter(ability => ['legs', 'flip_flop', 'mole', 'cheatah', 'mr_dice_guy'].includes(ability));
        if (methods.length > 1) {
          choice(race, id, '选择本次主动移动使用的能力', methods.map(ability => option(ability, racerName(ability))), task('movementMethod', { id }), false);
          break;
        }
        if (methods.length === 1) { enqueue(race, task('chooseRoll', { id, ability: methods[0] })); break; }
      }
      const ability = skill(race, inst);
      if (secondWind.chooseRoll(G, inst)) break;
      if (ability === 'legs') {
        choice(race, id, '大长腿 · 选择主动移动方式', [option(false, '掷骰'), option(true, '直接移动 5 格')],
          task('legs', { id }), false);
      } else if (ability === 'flip_flop') {
        const others = seatOrder(G).filter(other => other !== inst);
        choice(race, id, '人字拖 · 选择交换对象，或照常掷骰', [option(null, '掷骰'), ...others.map(racerOption)],
          task('flip', { id }), false);
      } else enqueue(race, task('roll', { id }));
      break;
    }
    case 'roll':
      secondWind.requestRoll(G, inst, 'main', task('rolledMain', { id }));
      break;
    case 'rolledMain':
      race.turn.roll = job.value;
      race.turn.rolledFaces = [job.value];
      enqueue(race, task('rerollPrompt', { id }));
      break;
    case 'rerollPrompt': {
      if (secondWind.criticPrompt(G, inst)) break;
      const magician = abilities(race, inst).includes('magician') && race.turn.magicRerolls < 2;
      const dealer = !race.turn.dealerReroll && seatOrder(G).some(other => abilities(race, other).includes('dicemonger'));
      if (!magician && !dealer) {
        enqueue(race, task('resolveDie', { id }));
        break;
      }
      const options = [option(null, '保留骰面')];
      if (magician) options.push(option('magician', `魔术师重掷（剩 ${2 - race.turn.magicRerolls} 次）`));
      if (dealer) options.push(option('dicemonger', '使用骰贩子的重掷'));
      choice(race, id, `当前骰面 ${race.turn.roll}`, options, task('reroll', { id }), false);
      break;
    }
    case 'auxMainDie':
      race.turn.roll = job.value;
      enqueue(race, task('g2Die', { id }), ...dieReactions(G, inst, job.value));
      break;
    case 'resolveDie':
      enqueue(race, task('g2Die', { id }), ...dieReactions(G, inst, race.turn.roll), task('modifyDie', { id }));
      break;
    case 'modifyDie':
      race.turn.primaryBase = race.turn.roll;
      enqueue(race, ...abilities(race, inst).map(ability => task('modifyAbility', { id, ability })), task('finalPrimary', { id }));
      break;
    case 'setPrimaryBase':
      race.turn.primaryBase = job.base;
      break;
    case 'finalPrimary':
      if (!race.turn.skip) enqueue(race, task('primary', { id, base: race.turn.primaryBase, rocket: race.turn.rocket }));
      break;
    case 'modifyAbility': {
      if (race.turn.skip) break;
      const roll = race.turn.roll;
      const ability = skill(race, inst);
      if (secondWind.modifyDie(G, inst)) break;
      if (ability === 'alchemist' && roll <= 2) {
        choice(race, id, `炼金术士 · 当前骰面 ${roll}`, [option(false, `使用 ${roll} 格`), option(true, '改为 4 格')],
          task('alchemist', { id }), false);
      } else if (ability === 'rocket_scientist') {
        choice(race, id, `火箭科学家 · 当前骰面 ${roll}`, [option(false, '正常移动'), option(true, '翻倍，移动后绊倒')],
          task('rocket', { id }), false);
      } else if (ability === 'sisyphus' && roll === 6) {
        enqueue(race, effect(id, '西西弗斯传送回起点并失去 1 分。',
          task('sisyphusPoints', { id, amount: -1 }), travel(id, 0, true)), task('setPrimaryBase', { id, base: roll }));
      }
      break;
    }
    case 'primary':
      primary(G, inst, job.base, job.rocket);
      break;
    case 'travel':
      planTravel(G, job, inst);
      break;
    case 'follow': {
      const { landing } = job;
      const mover = racer(race, landing.id);
      if (!mover.alive || mover.pos !== landing.from) break;
      const partner = racer(race, landing.other);
      const target = landing.followers.shift();
      if (!target) {
        enqueue(race, landing);
        break;
      }
      const follower = racer(race, target);
      const followOther = partner?.alive && partner.pos === landing.to && follower.pos === landing.to;
      if (!follower.alive || (!followOther && follower.pos !== landing.from)) {
        enqueue(race, job);
        break;
      }
      const leader = followOther ? landing.other : landing.id;
      const destination = followOther ? landing.from : landing.to;
      choice(race, target, `吸盘鱼 · 跟随${racerName(leader)}到第 ${destination} 格？`,
        [option(true, '跟随')], task('followDecision', { landing, target }));
      break;
    }
    case 'land':
      land(G, job);
      break;
    case 'swap':
      swap(G, inst, racer(race, job.target));
      break;
    case 'arrival':
      arrival(G, job, inst);
      break;
    case 'react':
      react(G, job, inst);
      break;
    case 'duelPrompt': {
      const targets = job.targets.map(target => racer(race, target)).filter(other => other.alive && other.pos === inst.pos);
      if (inst.pos === job.pos && targets.length) {
        choice(race, id, '决斗者 · 选择决斗对象', targets.map(racerOption), task('duel', { id }));
      }
      break;
    }
    case 'effect':
      log(G, job.message, id, null, 'skill', job.change);
      enqueue(race, ...job.actions, task('scooch', { source: id }));
      break;
    case 'scooch':
      enqueue(race, ...seatOrder(G).filter(other => idOf(other) !== job.source && abilities(race, other).includes('scoocher'))
        .map(other => effect(idOf(other), '蹭蹭怪向前移动 1 格。', travel(idOf(other), 1))));
      break;
    case 'sisyphusPoints': {
      const balance = inst.sisyphusPoints ?? 0;
      inst.sisyphusPoints = Math.max(0, balance + job.amount);
      addRacePoints(G, inst, inst.sisyphusPoints - balance, '西西弗斯技能');
      break;
    }
    case 'gainPoint':
      addRacePoints(G, inst, 1, '可爱的失败者技能');
      break;
    case 'skipPrimary':
      race.turn.skip = true;
      break;
    case 'skipper':
      race.skipper = id;
      break;
    case 'extraTurn':
      race.turn.extra = id;
      break;
    case 'trip':
      inst.tripped = true;
      log(G, `${racerName(racer(race, id) ?? id)}被技能绊倒，下次主动移动跳过。`, id, null, 'status');
      break;
    case 'eliminate':
      race.firstEliminated ??= inst.playerID;
      inst.alive = false;
      log(G, `${racerName(racer(race, id) ?? id)}被淘汰，退出本场比赛。`, id, null, 'status');
      break;
    case 'endTurn': {
      const actor = racer(race, race.turn.id);
      if (Math.abs(actor.pos - race.turn.from) <= 1) {
        enqueue(race, ...seatOrder(G).filter(other => abilities(race, other).includes('heckler'))
          .map(other => effect(idOf(other), '起哄者向前移动 2 格。', travel(idOf(other), 2))));
      }
      secondWind.endTurn(G, actor);
      race.queue.push(task('nextTurn'));
      break;
    }
    case 'nextTurn':
      nextTurn(G, race.turn.extra);
      break;
  }
}

function swap(G, inst, other) {
  const { race } = G;
  if (!other?.alive || inst.pos === other.pos) return;
  enqueue(race, task('follow', {
    landing: { type: 'swapLand', id: idOf(inst), other: idOf(other), from: inst.pos, to: other.pos,
      followers: seatOrder(G).filter(fish => fish !== inst && fish !== other && abilities(race, fish).includes('suckerfish')
        && (fish.pos === inst.pos || fish.pos === other.pos)).map(idOf), movers: [] },
  }));
}

function swapLand(G, job) {
  const { race } = G;
  const first = racer(race, job.id);
  const second = racer(race, job.other);
  if (!first.alive || !second.alive || first.pos !== job.from || second.pos !== job.to) return;
  const followers = job.movers.map(id => racer(race, id)).filter(inst =>
    inst.alive && (inst.pos === job.from || inst.pos === job.to));
  const movers = [first, second, ...followers];
  const moves = movers.map(inst => {
    const to = inst.pos === job.from ? job.to : job.from;
    return task('arrival', { id: idOf(inst), from: inst.pos, to, warp: true, passed: [], ability: skill(race, inst) ?? null });
  });
  for (const move of moves) racer(race, move.id).pos = move.to;
  log(G, `${racerName(racer(race, job.id))}与${racerName(job.other)}交换了位置。`, job.id, { type: 'move', moves: moves.map(({ id, from, to }) => ({ id, from, to, warp: true })) });
  enqueue(race, ...babyPushes(G, moves), ...moves);
}

function resolveChoice(G, pending, value, random) {
  const previous = resolvingAbility;
  resolvingAbility = pending.action.ability ? { id: pending.action.id, ability: pending.action.ability } : null;
  try { applyChoice(G, pending, value, random); } finally { resolvingAbility = previous; }
}

function applyChoice(G, pending, value, random) {
  const { race } = G;
  const { action } = pending;
  const id = action.id;
  const inst = racer(race, id);
  if (secondWind.resolveChoice(G, pending, value, random)) return;
  switch (action.type) {
    case 'movementMethod':
      enqueue(race, task('chooseRoll', { id, ability: value }));
      break;
    case 'copy':
      inst.copyTarget = value;
      log(G, `${racerName(racer(race, id) ?? id)}选择复制领先选手${racerName(value)}的能力。`, id, null, 'skill');
      break;
    case 'borrow':
      if (value !== null) {
        inst.copied = value;
        const actions = PRE_RACE.has(value) && value !== 'twin' && value !== 'egg' ? [task('prepare', { id })] : [];
        enqueue(race, effect(id, `${racerName(racer(race, id) ?? id)}获得了${racerName(value)}的能力。`, ...actions));
      }
      break;
    case 'predictDie':
      race.turn.dieGuess = value;
      if (value !== null) enqueue(race, effect(id, `${racerName(racer(race, id) ?? id)}预测本次主动移动掷出 ${value}。`));
      break;
    case 'guess':
      inst[action.key] = value;
      enqueue(race, effect(id, `${racerName(racer(race, id) ?? id)}完成了赛前预测。`));
      break;
    case 'legs':
      enqueue(race, value ? changedEffect(id, { value: 5 }, '大长腿直接移动 5 格。', task('primary', { id, base: 5 })) : task('roll', { id }));
      break;
    case 'flip':
      enqueue(race, value === null ? task('roll', { id }) : effect(id, `人字拖与${racerName(racer(race, value))}交换位置。`, task('swap', { id, target: value })));
      break;
    case 'cheer':
      if (value) {
        const field = seatOrder(G);
        const last = Math.min(...field.map(other => other.pos));
        const pushes = field.filter(other => other.pos === last).map(other => travel(idOf(other), 2));
        enqueue(race, effect(id, '啦啦队长让末位选手前进 2 格，随后自己前进 1 格。', ...pushes, travel(id, 1)));
      }
      break;
    case 'hypnotize':
      if (value !== null) enqueue(race, effect(id, `催眠师将${racerName(racer(race, value))}传送到自己所在格。`, travel(value, inst.pos, true)));
      break;
    case 'thirdWheel':
      if (value !== null) enqueue(race, effect(id, '电灯泡传送到同格选手身边。', travel(id, value, true)));
      break;
    case 'reroll': {
      if (value === null) {
        enqueue(race, task('resolveDie', { id }));
        break;
      }
      if (value === 'magician') race.turn.magicRerolls++;
      if (value === 'dicemonger') race.turn.dealerReroll = true;
      const reactions = seatOrder(G).filter(other => abilities(race, other).includes('dicemonger')).map(other =>
        effect(idOf(other), other === inst ? '骰贩子重新掷骰。' : '骰贩子因其他选手重掷而前进 1 格。', ...(other === inst ? [] : [travel(idOf(other), 1)])));
      if (value === 'magician') reactions.unshift(effect(id, '魔术师选择重掷。'));
      enqueue(race, ...reactions, task('roll', { id }));
      break;
    }
    case 'alchemist':
      enqueue(race, value ? changedEffect(id, { value: 4 }, '炼金术士把移动距离改为 4 格。', task('setPrimaryBase', { id, base: 4 }))
        : task('setPrimaryBase', { id, base: race.turn.roll }));
      break;
    case 'rocket':
      race.turn.rocket = Boolean(value);
      enqueue(race, value ? changedEffect(id, { value: race.turn.primaryBase * 2 }, '火箭科学家将移动值翻倍，移动后绊倒。', task('setPrimaryBase', { id, base: race.turn.primaryBase * 2 }))
        : task('setPrimaryBase', { id, base: race.turn.primaryBase }));
      break;
    case 'followDecision':
      if (value) {
        action.landing.movers.push(action.target);
        enqueue(race, effect(action.target, '吸盘鱼跟随了同格选手。'), task('follow', { landing: action.landing }));
      } else enqueue(race, task('follow', { landing: action.landing }));
      break;
    case 'duel':
      if (value !== null) secondWind.requestRoll(G, inst, 'duel', task('duelFirst', { id, target: value }));
      break;
  }
}

function refreshCopycats(G) {
  const { race } = G;
  for (const inst of seatOrder(G).filter(inst => isCopycat(inst) || inst.grafts?.includes('copycat'))) {
    const leaders = copyOptions(race, inst);
    if (leaders.length < 2 || leaders.some(other => idOf(other) === inst.copyTarget)) continue;
    choice(race, idOf(inst), '模仿猫 · 选择一名并列领先者', leaders.map(racerOption), task('copy', { id: idOf(inst) }), false);
    return true;
  }
  return false;
}

function carryTrail(race, before, trail) {
  // 新任务是当前事件的子事件。并排的事件各自保留自己的链。
  for (let i = 0; i < race.queue.length - before; i++) race.queue[i].trail = trail;
  if (race.pending) race.pending.trail = trail;
}

function drain(G, random, events) {
  const { race } = G;
  while (!race.pending) {
    if (race.ended || race.silver || (race.step === 'running' && !active(race).length)) {
      settle(G, events);
      return;
    }
    if (race.step === 'running' && refreshCopycats(G)) return;
    if (!race.queue.length) return;
    const { trail = [], ...job } = race.queue.shift();
    const snapshot = race.instances.map(inst => [inst.pos, inst.alive, inst.tripped, inst.copied, inst.copyTarget, inst.monster, inst.playerID, inst.grafts]);
    const signature = JSON.stringify([job, snapshot, race.turn, race.twistDeck, race.trackEffects, race.pigs]);
    if (trail.includes(signature)) {
      log(G, '重复的能力连锁到此结束。');
      continue;
    }
    const before = race.queue.length;
    if (job.type === 'swapLand') swapLand(G, job);
    else playTask(G, job, random);
    carryTrail(race, before, [...trail, signature]);
  }
}

const secondWind = createSecondWindEngine({ task, travel, effect, changedEffect, enqueue, choice, option, racerOption, cardOption,
  name: racerName, racer, active, seatOrder, skill, rawSkill, abilities, log, addRacePoints, skipReactions });

const serverMove = move => ({ client: false, move });

function backToLobby({ G, playerID, events }) {
  if (!G.results && playerID !== G.hostID) return INVALID;
  const fresh = freshLobby();
  fresh.hostID = G.hostID;
  readyBots(fresh.lobby, G.lobby.botIDs);
  for (const key of Object.keys(G)) delete G[key];
  Object.assign(G, fresh);
  events.setPhase('lobby');
}

const sharedTurn = { activePlayers: { all: null } };

export const MagicalAthleteGame = {
  name: 'magical_athlete',
  minPlayers: 2,
  maxPlayers: 6,
  disableUndo: true,
  events: { endTurn: false, endPhase: false, setPhase: false, endGame: false, setActivePlayers: false, setStage: false, endStage: false, pass: false },
  setup: freshLobby,
  phases: {
    lobby: {
      start: true,
      turn: sharedTurn,
      moves: {
        lobbyReady: { ignoreStaleStateID: true, move: ({ G, playerID }) => { G.lobby.ready[playerID] = true; } },
        setConfig: ({ G, playerID }, doubleRacers) => {
          if (playerID !== G.hostID || typeof doubleRacers !== 'boolean') return INVALID;
          G.config.doubleRacers = doubleRacers;
        },
        setEdition: ({ G, playerID }, edition) => {
          if (playerID !== G.hostID || !TRACK_SEQUENCES.some(item => item.id === edition)) return INVALID;
          G.config.edition = edition;
        },
        startGame: serverMove(({ G, playerID, random, events }) => {
          const order = Object.keys(G.lobby.ready).sort((a, b) => Number(a) - Number(b));
          if (playerID !== G.hostID || !order.includes(playerID) || order.length < 2 || order.length > 6) return INVALID;
          G.playOrder = order;
          G.racersPerRace = order.length === 2 || (order.length === 3 && G.config.doubleRacers) ? 2 : 1;
          G.teamSize = MEDALS.length * G.racersPerRace;
          const edition = G.config.edition ?? 'g1_only';
          G.enabledGenerations = edition === 'mixed' ? ['g1', 'g2'] : [edition === 'g2_only' ? 'g2' : 'g1'];
          G.deck = random.Shuffle(ALL_RACERS.filter(card => G.enabledGenerations.includes(card.generation)).map(card => card.id));
          G.returningRacers = [];
          G.timeImpRacers = [];
          G.players = Object.fromEntries(order.map(pid => [pid, { team: [], used: [] }]));
          G.totalScores = Object.fromEntries(order.map(pid => [pid, 0]));
          G.history = [];
          G.draft = { starter: rollForStarter(order, random), round: 0, rounds: G.teamSize / 2 };
          revealDraft(G);
          events.setPhase('draft');
        }),
      },
    },
    draft: {
      turn: sharedTurn,
      moves: {
        pickRacer: serverMove(({ G, playerID, random, events }, id) => {
          const draft = G.draft;
          if (playerID !== draft.order[draft.pick] || !draft.pool.includes(id)) return INVALID;
          draft.pool.splice(draft.pool.indexOf(id), 1);
          G.players[playerID].team.push(id);
          log(G, `玩家 ${Number(playerID) + 1} 选了${racerName(id)}。`);
          if (++draft.pick < draft.order.length) return;
          if (++draft.round < draft.rounds) revealDraft(G);
          else {
            delete G.draft;
            startRace(G, 0, rollForStarter(G.playOrder, random));
            events.setPhase('race');
          }
        }),
        backToLobby,
      },
    },
    race: {
      turn: sharedTurn,
      moves: {
        selectRacers: {
          client: false, redact: true, ignoreStaleStateID: true,
          move: ({ G, playerID, random, events }, raceIndex, ids) => {
            const { race } = G;
            const player = G.players[playerID];
            if (race.index !== raceIndex || race.step !== 'lineup' || !player || race.lineups[playerID]) return INVALID;
            if (!Array.isArray(ids) || ids.length !== G.racersPerRace || new Set(ids).size !== ids.length
              || !ids.every(id => player.team.includes(id) && !player.used.includes(id))) return INVALID;
            race.lineups[playerID] = ids.slice();
            if (G.playOrder.every(pid => race.lineups[pid])) {
              revealLineups(G);
              drain(G, random, events);
            }
          },
        },
        moveRacer: serverMove(({ G, playerID, random, events }, id) => {
          const { race } = G;
          if (race.step !== 'running' || race.pending || race.turn || race.turnPlayer !== playerID || !race.turnOptions.includes(id)) return INVALID;
          if (playerID === race.seat && !race.forced) race.remaining = race.remaining.filter(other => other !== id);
          if (race.curseSkips > 0) {
            race.curseSkips--;
            log(G, `${racerName(racer(race, id))}被诅咒法杖跳过行动。`, id, null, 'terrain');
            nextTurn(G);
            return;
          }
          race.turn = { id, from: racer(race, id).pos, magicRerolls: 0 };
          race.turnOptions = [];
          enqueue(race, task('startTurn', { id }), task('endTurn'));
          drain(G, random, events);
        }),
        chooseAbility: {
          client: false, redact: true,
          move: ({ G, playerID, random, events }, value) => {
            const { race } = G;
            const pending = race.pending;
            if (pending?.playerID !== playerID || !pending.options.some(entry => entry.value === value)) return INVALID;
            race.pending = null;
            const before = race.queue.length;
            resolveChoice(G, pending, value, random);
            carryTrail(race, before, pending.trail ?? []);
            drain(G, random, events);
          },
        },
        backToLobby,
      },
    },
    post: { turn: sharedTurn, moves: { backToLobby } },
  },
  playerView: ({ G, playerID }) => {
    const { deck, race, ...view } = G;
    if (!race) return view;
    const { queue, pending, lineups, twistDeck, turn, ...publicRace } = race;
    return { ...view, race: {
      ...publicRace,
      turn: turn ? { id: turn.id, from: turn.from, roll: turn.roll ?? null } : null,
      lineups: Object.fromEntries(Object.entries(lineups).map(([pid, ids]) => [pid, pid === playerID ? ids : true])),
      instances: race.instances.map(({ dieGuess, championGuess, ...inst }) => ({
        ...inst, effectiveSkill: skill(race, inst) ?? null, effectiveSkills: abilities(race, inst), ...(inst.playerID === playerID ? { dieGuess: dieGuess ?? null, championGuess: championGuess ?? null } : {}),
      })),
      pending: pending && { playerID: pending.playerID,
        ...(pending.playerID === playerID ? { label: pending.label, options: pending.options } : {}) },
    } };
  },
};
