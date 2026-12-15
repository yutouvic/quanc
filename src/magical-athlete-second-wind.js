import { RACER_BY_ID, TWIST_CARDS, TRACK_BY_ID } from './magical-athlete-data.js';

const PREPARATION = new Set(['egg', 'twin', 'mastermind', 'sisyphus', 'nepo_baby', 'soulmate', 'understudy', 'hog_knight']);
const FINISH = 30;
const DICE = [1, 2, 3, 4, 5, 6];

// All effects resume through the core queue, including decisions made by opponents.
export function createSecondWindEngine(api) {
  const { task, travel, effect, changedEffect, enqueue, choice, option, racerOption, cardOption, name, racer, active,
    seatOrder, skill, rawSkill, abilities, log, addRacePoints, skipReactions } = api;
  const idOf = inst => inst.instanceId;
  const has = (G, inst, ability) => abilities(G.race, inst).includes(ability);
  const label = (G, id) => name(racer(G.race, id)?.racerId ?? id);
  const first = (field, last = false) => {
    const position = (last ? Math.min : Math.max)(...field.map(inst => inst.pos));
    return field.filter(inst => inst.pos === position);
  };
  const points = (G, inst) => (G.totalScores[inst.playerID] ?? 0) + (G.race.bonuses[inst.playerID] ?? 0);
  const say = (G, inst, message, change = null, category = 'skill') => {
    log(G, `${name(inst.racerId)}${message}`, idOf(inst), null, category, change);
    if (G.race.step === 'running' && inst.alive) enqueue(G.race, task('scooch', { source: idOf(inst) }));
  };
  const chooseTarget = (G, inst, title, targets, action, optional = true) => {
    if (targets.length) choice(G.race, idOf(inst), title, targets.map(racerOption), { ...action, id: idOf(inst) }, optional);
  };

  function requestRoll(G, inst, kind, next) {
    enqueue(G.race, task('rollDie', { id: idOf(inst), kind, next: { ...next, allowInactive: kind === 'curse' }, allowInactive: kind === 'curse' }));
  }

  function addReturningRacers(G) {
    const { race } = G;
    const extra = [ ...(G.returningRacers ?? []), ...(G.timeImpRacers ?? []).filter(item => item.raceIndex === race.index) ];
    for (const entry of extra) {
      if (race.instances.some(inst => inst.racerId === entry.racerId)) continue;
      race.instances.push({ ...entry, instanceId: entry.racerId, pos: 0, alive: true, tripped: false, additional: true });
    }
    G.timeImpRacers = (G.timeImpRacers ?? []).filter(item => item.raceIndex > race.index);
  }

  function orderStepdads(G) {
    const { race } = G;
    race.instances.sort((a, b) => Number(rawSkill(race, b) === 'stepdad') - Number(rawSkill(race, a) === 'stepdad'));
  }

  function leftNeighbor(G, inst) {
    if (inst.stepchild && racer(G.race, inst.stepchild)?.alive) return racer(G.race, inst.stepchild);
    const seats = G.playOrder;
    const own = active(G.race).filter(other => other.playerID === inst.playerID);
    const index = own.indexOf(inst);
    if (index + 1 < own.length) return own[index + 1];
    for (let offset = 1; offset <= seats.length; offset++) {
      const pid = seats[(seats.indexOf(inst.playerID) + offset) % seats.length];
      const others = active(G.race).filter(other => other.playerID === pid);
      if (others.length) return others[0];
    }
    return null;
  }

  function prepare(G, inst) {
    const { race } = G;
    const id = idOf(inst);
    const ability = skill(race, inst);
    switch (ability) {
      case 'stepdad':
        inst.stepchild = leftNeighbor(G, inst)?.instanceId ?? null;
        return true;
      case 'nepo_baby':
        inst.pos = TRACK_BY_ID[race.trackId].lane1;
        say(G, inst, `赛前放置在第一弯道，第 ${inst.pos} 格。`);
        return true;
      case 'hog_knight':
        race.pigs ??= [];
        if (!race.pigs.some(pig => pig.source === id)) race.pigs.push({ source: id, holder: id });
        say(G, inst, '骑上野猪，获得主动移动 +2。');
        return true;
      case 'soulmate':
        chooseTarget(G, inst, '灵魂伴侣 · 选择本场目标', active(race).filter(other => other.playerID !== inst.playerID), task('soulmateTarget'), false);
        return true;
      case 'understudy': {
        const targets = active(race).filter(other => other !== inst && !['understudy', 're_runner'].includes(rawSkill(race, other)));
        chooseTarget(G, inst, '替补 · 选择要复制的参赛选手', targets, task('understudyTarget'), false);
        return true;
      }
      default:
        return false;
    }
  }

  function startTurn(G, inst) {
    const { race } = G;
    const id = idOf(inst);
    const ability = skill(race, inst);
    const others = active(race).filter(other => other !== inst);
    switch (ability) {
      case 'diva': {
        const last = Math.min(...active(race).map(other => other.pos));
        const targets = first(others, inst.pos !== last);
        chooseTarget(G, inst, '天后 · 选择交换位置的选手', targets, task('divaTarget'), false);
        break;
      }
      case 'kingtripper':
        chooseTarget(G, inst, '绊王者 · 选择当前领先者', first(active(race)), task('tripLeader'));
        break;
      case 'kraken':
        if (!inst.krakenUsed) choice(race, id, '触手怪 · 每场限一次，传送并绊倒所有其他选手？', [option(true, '发动')], task('krakenDecision', { id }));
        break;
      case 'soulmate': {
        const partner = racer(race, inst.soulmate);
        if (partner?.alive && Math.abs(partner.pos - inst.pos) <= 5) {
          enqueue(race, effect(id, '灵魂伴侣回合开始，传送到目标位置。', travel(id, partner.pos, true)));
        }
        break;
      }
      case 'tail': {
        const ahead = others.filter(other => other.pos > inst.pos);
        if (ahead.length) chooseTarget(G, inst, '小尾巴 · 传送到前方最近选手身后', first(ahead, true), task('tailWarp'));
        break;
      }
      case 'speed_demon':
        if (others.length && others.every(other => inst.pos - other.pos >= 4)) {
          enqueue(race, effect(id, '飙车狂领先至少 4 格，被淘汰。', task('eliminate', { id })));
        }
        break;
      case 'spoilsport': {
        const opponents = race.instances.filter(other => other !== inst && (other.alive || other.place));
        if (opponents.length && opponents.every(other => other.pos - inst.pos >= 5)) {
          addRacePoints(G, inst, 3, '玩不起终止比赛');
          race.ended = true;
          say(G, inst, '终止比赛并获得 3 分，已冲线的奖牌保留。');
        }
        break;
      }
    }
  }

  function chooseRoll(G, inst) {
    const { race } = G;
    const id = idOf(inst);
    const ability = skill(race, inst);
    if (inst.fixedRoll != null) {
      enqueue(race, task('primary', { id, base: inst.fixedRoll }));
      return true;
    }
    if (ability === 'mole' && active(race).every(other => other === inst || Math.abs(other.pos - inst.pos) > 1)) {
      choice(race, id, '鼹鼠 · 选择主动移动方式', [option(true, '直接移动 6 格')], task('moleMove', { id }));
      return true;
    }
    if (ability === 'cheatah') {
      choice(race, id, '骗小豹 · 秘密选择骰面', DICE.map(value => option(value, String(value))), task('cheatahNumber', { id }), false);
      return true;
    }
    if (ability === 'mr_dice_guy') {
      enqueue(race, task('sixDice', { id, values: [] }));
      return true;
    }
    return false;
  }

  function criticPrompt(G, inst) {
    const { race } = G;
    race.turn.critics ??= [];
    const critic = seatOrder(G).find(other => other !== inst && has(G, other, 'critic')
      && other.pos < inst.pos && !race.turn.critics.includes(idOf(other)));
    if (!critic) return false;
    race.turn.critics.push(idOf(critic));
    choice(race, idOf(critic), `评论家 · 让${name(inst.racerId)}重掷 ${race.turn.roll}？`, [option(true, '要求重掷')], task('criticDecision', { id: idOf(critic), target: idOf(inst) }));
    return true;
  }

  function dieActions(G, inst) {
    const { race } = G;
    const id = idOf(inst);
    const value = race.turn.roll;
    const actions = [];
    for (const ability of abilities(race, inst)) {
      if (ability === 'icarus' && value === 6) actions.push(effect(id, '伊卡洛斯掷出 6，被淘汰。', task('eliminate', { id })));
      if (ability === 'bite_mark' && value <= 2 && !inst.monster) actions.push(effect(id, '咬痕变身为怪物，超越会淘汰其他选手。', task('transform', { id })));
      if (ability === 'mush' && value <= 2) actions.push(task('mushDraw', { id }));
      if (ability === 'magical_athlete' && value === 4) actions.push(effect(id, '魔法运动员掷出 4，获得额外回合。', task('extraTurn', { id })));
    }
    for (const nemesis of seatOrder(G).filter(other => other !== inst && has(G, other, 'nemesis'))) {
      actions.push(task('nemesisPrompt', { id: idOf(nemesis), value }));
    }
    return actions;
  }

  function modifyDie(G, inst) {
    const { race } = G;
    if (skill(race, inst) === 'magical_athlete' && [2, 3, 5].includes(race.turn.roll)) {
      const id = idOf(inst);
      race.turn.skip = true;
      if (race.turn.roll === 2) enqueue(race, task('magicGather', { id }));
      if (race.turn.roll === 3) chooseTarget(G, inst, '魔法运动员 · 传送到一名选手并绊倒该格所有其他选手', active(race).filter(other => other !== inst), task('magicWarp'), false);
      if (race.turn.roll === 5) enqueue(race, effect(id, '魔法运动员让所有领先者后退 5 格。', ...first(active(race)).map(other => travel(idOf(other), -5))));
      return true;
    }
    if (skill(race, inst) !== 'show_off') return false;
    race.turn.showTotal ??= race.turn.roll;
    choice(race, idOf(inst), `炫技者 · 已累计 ${race.turn.showTotal}，上次 ${race.turn.roll}`, [option(true, '继续掷骰')], task('showDecision', { id: idOf(inst) }));
    return true;
  }

  function baseDistance(G, inst, base) {
    const { race } = G;
    if (race.turn.penguin) { base *= 2; say(G, inst, '绊倒期间将主动移动骰面翻倍。', { value: base }); }
    if (has(G, inst, 'magical_athlete') && race.turn.roll === 1) { base = 7; say(G, inst, '掷出 1，将主动移动改为 7 格。', { value: base }); }
    if (has(G, inst, 'blunderdog')) {
      const last = Math.min(...active(race).map(other => other.pos));
      base = inst.pos === last ? base * 3 : -base;
      say(G, inst, inst.pos === last ? '处于末位，主动移动骰面翻三倍。' : '未处于末位，主动移动方向反转。', { value: base });
    }
    const rolledThree = (race.turn.rolledFaces ?? [race.turn.roll]).includes(3);
    if (rolledThree) {
      const saboteurs = seatOrder(G).filter(other => other !== inst && has(G, other, 'le_saboteur'));
      for (const source of saboteurs) {
        base = -base;
        say(G, source, `使${name(inst)}的主动移动方向反转。`, { value: base, target: inst.racerId });
      }
    }
    return base;
  }

  function modifier(G, inst, source, selectedAbility) {
    const { race } = G;
    const ability = selectedAbility ?? skill(race, source);
    if (source === inst) {
      if (ability === 'gloth') return -1;
      if (ability === 'icarus') return 3;
      if (ability === 'speed_demon') return points(G, inst);
      if (ability === 'overtaker') return active(race).filter(other => other.pos > inst.pos).length;
    }
    if (source.pos < inst.pos && ability === 'null') return -1;
    if (ability === 'stepdad' && leftNeighbor(G, source) === inst) return 2;
    return 0;
  }

  function trackDistance(G, inst, distance) {
    const { race } = G;
    const effects = race.trackEffects ?? {};
    const pigBonus = (race.pigs ?? []).filter(pig => pig.holder === idOf(inst) && racer(race, pig.holder)?.alive).length * 2;
    if (pigBonus) say(G, inst, `乘坐野猪，主动移动 +${pigBonus}。`, { delta: pigBonus });
    return inst.fixedRoll ?? (distance + (effects.conveyor ? 3 : 0) + pigBonus);
  }

  function forbiddenMove(G, inst, distance) {
    if (!G.race.trackEffects?.noRunning || distance < 6) return false;
    enqueue(G.race, task('eliminate', { id: idOf(inst) }));
    log(G, `${name(inst.racerId)}主动移动达到 ${distance} 格，触发禁止奔跑而被淘汰。`, idOf(inst), null, 'terrain');
    return true;
  }

  function reactions(G, job, mover, same) {
    const { race } = G;
    const actions = [];
    for (const inst of seatOrder(G)) {
      const id = idOf(inst);
      for (const ability of abilities(race, inst)) {
        const own = id === job.id;
        const passed = job.passed.includes(id);
        if (ability === 'penguin' && passed) actions.push(effect(id, '企鹅被超越后绊倒。', task('trip', { id })));
        if (ability === 'bite_mark' && inst.monster && own && job.passed.length) {
          actions.push(effect(id, '怪物咬痕淘汰了被超越的选手。', ...job.passed.map(target => task('eliminate', { id: target }))));
        }
        if (ability === 'streaker' && own && job.passed.length) actions.push(effect(id, '裸奔蕉本次移动超越了选手，获得 1 分。', task('g2Point', { id, amount: 1, reason: '裸奔蕉超越' })));
        if (ability === 'magical_athlete' && own && job.primary && race.turn.roll === 6 && job.passed.length) {
          actions.push(effect(id, '魔法运动员绊倒了被超越的选手。', ...job.passed.map(target => task('trip', { id: target }))));
        }
        if (ability === 'hotel' && inst !== mover && same.includes(inst)) actions.push(task('hotelPayment', { id: job.id, hotel: id }));
      }
    }
    return actions;
  }

  function arrival(G, job, inst) {
    const { race } = G;
    if (job.primary && race.trackEffects?.noRunning && Math.abs(job.to - job.from) >= 6) {
      enqueue(race, task('eliminate', { id: idOf(inst) }));
      log(G, `${name(inst.racerId)}触发禁止奔跑，在落点结算前被淘汰。`, idOf(inst), null, 'terrain');
      return true;
    }
    for (const pig of race.pigs ?? []) {
      const holder = racer(race, pig.holder);
      if (holder?.alive && holder !== inst && inst.pos === holder.pos) {
        pig.holder = idOf(inst);
        say(G, inst, '接过野猪，获得主动移动 +2。');
      }
    }
    const effectState = race.trackEffects ?? {};
    if (effectState.pinata?.[inst.pos]) {
      const amount = effectState.pinata[inst.pos];
      delete effectState.pinata[inst.pos];
      addRacePoints(G, inst, amount, '皮纳塔积分格');
    }
    if (effectState.bonkbug && inst.pos >= 28 && inst.pos <= 29) {
      log(G, `${name(inst.racerId)}触发蹦虫，后退 5 格。`, idOf(inst), null, 'terrain');
      enqueue(race, travel(idOf(inst), -5));
      return true;
    }
    const cell = TRACK_BY_ID[race.trackId].cells[race.reversed ? FINISH - inst.pos : inst.pos];
    if (cell?.type !== 'spiral') return false;
    const visited = job.spiralVisited ?? [];
    if (visited.includes(cell.group)) return false;
    const destination = race.reversed ? FINISH - cell.pair : cell.pair;
    log(G, `${name(inst.racerId)}触发螺旋 ${cell.group}，传送到第 ${destination} 格。`, idOf(inst), null, 'terrain');
    enqueue(race, { ...travel(idOf(inst), destination, true), spiralVisited: [...visited, cell.group] },
      { ...job, type: 'react', passingOnly: true });
    return true;
  }

  function endTurn(G, inst) {
    const { race } = G;
    const id = idOf(inst);
    const actions = (race.turn.nemesisMoves ?? []).map(move => travel(move.id, move.value));
    for (const ability of inst.alive ? abilities(race, inst) : []) {
      if (ability === 'hopfrog' && active(race).some(other => other !== inst && other.pos === inst.pos + 1)) {
        actions.push(effect(id, '跃蛙停在另一名选手身后 1 格，获得额外回合。', task('extraTurn', { id })));
      }
      if (ability === 'the_hose') actions.push(task('hoseRoll', { id }));
      if (ability === 'switcharoo') actions.push(task('switchPrompt', { id }));
    }
    if (race.trackEffects?.curseWands) actions.push(task('curseRoll', { id }));
    if (race.trackEffects?.monsterPos !== undefined) actions.push(task('monsterStep'));
    enqueue(race, ...actions);
  }

  function championBonus(G, winner) {
    for (const inst of seatOrder(G)) {
      if (has(G, inst, 'stepdad') && leftNeighbor(G, inst) === winner) {
        log(G, `${name(inst)}支持的${name(winner)}夺冠，获得 3 分。`, idOf(inst), null, 'skill');
        addRacePoints(G, inst, 3, '后爹支持的选手夺冠');
      }
    }
  }

  function finish(G, inst) {
    const { race } = G;
    if (race.gold || race.firstFinishIntercepted) return false;
    const substitute = seatOrder(G).find(other => has(G, other, 'doppelgangster'));
    if (!substitute) return false;
    race.firstFinishIntercepted = true;
    const inherited = inst.finishSkill ?? rawSkill(race, inst);
    inst.alive = false;
    race.firstEliminated ??= inst.playerID;
    log(G, `${name(inst.racerId)}作为首个冲线者被黑帮替身淘汰，未获得奖牌。`, idOf(substitute), null, 'skill');
    if (substitute !== inst) {
      borrowAbility(G, substitute, inherited);
      substitute.noPostRace = true;
      delete substitute.krakenUsed;
    }
    return true;
  }

  function afterRace(G) {
    const { race } = G;
    G.returningRacers ??= [];
    for (const inst of race.instances) {
      const ability = rawSkill(race, inst);
      if ((ability === 'gloth' || inst.grafts?.includes('gloth')) && !inst.place && inst.pos <= TRACK_BY_ID[race.trackId].lane2) {
        log(G, `${name(inst)}未超过第二弯道，获得 3 分。`, idOf(inst), null, 'skill');
        addRacePoints(G, inst, 3, '树懒赛后技能');
      }
      if (ability === 're_runner' && !inst.noPostRace && !G.returningRacers.some(entry => entry.racerId === inst.racerId)) {
        G.returningRacers.push({ racerId: inst.racerId, playerID: inst.playerID });
        say(G, inst, '解锁重播，作为额外选手参加剩余赛事。');
      }
    }
  }

  function crossing(G, job, moves) {
    const { race } = G;
    if (race.trackId !== 'twisty_twirl' || race.twistTriggered || !job.primary) return [];
    const trigger = moves.find(move => move.from < 14 && move.to >= 14);
    if (!trigger) return [];
    race.twistTriggered = true;
    return [task('drawTwist', { trigger: trigger.id })];
  }

  function drawCard(G) {
    return G.deck?.shift() ?? null;
  }

  function borrowAbility(G, inst, ability, graft = false) {
    if (!ability) return;
    graft ||= rawSkill(G.race, inst) === 'mush';
    if (graft) {
      if (PREPARATION.has(ability) || ability === 're_runner') {
        say(G, inst, `抽到${name(ability)}，其赛前或赛后能力无法在本次缝合中使用。`);
        return;
      }
      inst.grafts ??= [];
      if (!inst.grafts.includes(ability)) inst.grafts.push(ability);
    } else inst.copied = ability;
    delete inst.copyTarget;
    say(G, inst, `获得${name(ability)}的能力。`);
    if (ability === 'hog_knight') prepare(G, inst);
  }

  function payHotel(G, inst, hotel) {
    if (!hotel?.alive || hotel.pos !== inst.pos || skill(G.race, hotel) !== 'hotel') return;
    if (points(G, inst) > 0) {
      log(G, `${name(hotel)}向${name(inst)}收取 1 分。`, idOf(hotel), null, 'skill');
      addRacePoints(G, inst, -1, '旅馆收费');
      addRacePoints(G, hotel, 1, '旅馆收款');
    } else enqueue(G.race, effect(idOf(hotel), `${name(inst.racerId)}付不起旅馆费用，被绊倒。`, task('trip', { id: idOf(inst) })));
  }

  function exchangeControl(G, inst, target) {
    if (!target?.alive || target === inst || Math.abs(target.pos - inst.pos) > 1) return;
    const oldPlayer = inst.playerID;
    const newPlayer = target.playerID;
    if (oldPlayer !== newPlayer) {
      for (const [owner, outgoing, incoming] of [[oldPlayer, inst, target], [newPlayer, target, inst]]) {
        const player = G.players[owner];
        player.team = player.team.filter(id => id !== outgoing.racerId);
        if (!player.team.includes(incoming.racerId)) player.team.push(incoming.racerId);
        player.used = player.used.filter(id => id !== outgoing.racerId);
        if (!player.used.includes(incoming.racerId)) player.used.push(incoming.racerId);
      }
      [inst.playerID, target.playerID] = [newPlayer, oldPlayer];
      for (const entry of [...(G.returningRacers ?? []), ...(G.timeImpRacers ?? [])]) {
        if (entry.racerId === inst.racerId) entry.playerID = inst.playerID;
        if (entry.racerId === target.racerId) entry.playerID = target.playerID;
      }
      G.race.remaining = G.race.remaining.filter(id => racer(G.race, id).playerID === G.race.seat);
    }
    say(G, inst, `与${name(target.racerId)}交换操控权，棋子留在原位。`);
  }

  function replaceRacer(G, inst, card) {
    const old = inst.racerId;
    const player = G.players[inst.playerID];
    player.team = player.team.map(id => id === old ? card : id);
    player.used = player.used.map(id => id === old ? card : id);
    inst.racerId = card;
    delete inst.copied;
    delete inst.monster;
    delete inst.copyTarget;
    delete inst.grafts;
    say(G, inst, `通过旧货集市替换了${name(old)}。`, null, 'terrain');
  }

  function mirror(G) {
    const { race } = G;
    race.reversed = !race.reversed;
    for (const inst of race.instances) inst.pos = FINISH - inst.pos;
    // Positions are stored as progress toward the current finish. Preserve physical squares.
    for (const job of race.queue) {
      if (job.type === 'arrival' || job.type === 'react') {
        job.from = FINISH - job.from;
        job.to = FINISH - job.to;
      }
    }
    if (race.turn) race.turn.from = FINISH - race.turn.from;
    const effects = race.trackEffects ?? {};
    if (effects.monsterPos !== undefined) effects.monsterPos = FINISH - effects.monsterPos;
    if (effects.pinata) effects.pinata = Object.fromEntries(Object.entries(effects.pinata).map(([pos, points]) => [FINISH - Number(pos), points]));
    log(G, '镜像世界使起终点互换，所有选手改向相反方向前进。', null, null, 'terrain');
  }

  function twist(G, card, trigger) {
    const { race } = G;
    const field = seatOrder(G);
    const effects = race.trackEffects ??= {};
    switch (card) {
      case 'roast_chicken':
        enqueue(race, ...first(field, true).map(inst => travel(idOf(inst), 7)));
        break;
      case 'mirror_world':
        mirror(G);
        break;
      case 'conveyor_belt':
        effects.conveyor = true;
        enqueue(race, ...field.map(inst => travel(idOf(inst), 1, true)));
        break;
      case 'no_running':
        effects.noRunning = true;
        break;
      case 'bonkbug':
        effects.bonkbug = true;
        enqueue(race, ...field.filter(inst => inst.pos >= 28 && inst.pos <= 29).map(inst => travel(idOf(inst), -5)));
        break;
      case 'randomness_ceased':
        enqueue(race, ...field.map(inst => task('fixedRoll', { id: idOf(inst) })));
        break;
      case 'pinata_leak':
        effects.pinata = {};
        for (let pos = 16; pos < FINISH; pos++) {
          if (!field.some(inst => inst.pos === pos)) effects.pinata[pos] = 1;
        }
        break;
      case 'curse_wands':
        effects.curseWands = true;
        break;
      case 'alchemy_breach':
        effects.monsterPos = 0;
        break;
      case 'fans_demand_chaos':
        enqueue(race, task('drawTwist', { trigger }), task('drawTwist', { trigger }));
        break;
      case 'swap_meet':
        enqueue(race, ...G.playOrder.map(pid => task('swapMeetOffer', { playerID: pid })));
        race.twistDeck.push(card);
        race.shuffleTwists = true;
        break;
      case 'season_finale': {
        const finalists = race.instances.filter(inst => inst.alive || inst.place);
        const leaders = [...finalists].sort((a, b) => b.pos - a.pos).slice(0, 2);
        race.gold = null;
        race.silver = null;
        for (const inst of finalists) {
          if (!leaders.includes(inst)) {
            race.firstEliminated ??= inst.playerID;
            inst.alive = false;
            log(G, `${name(inst)}在季终决赛清场中退出比赛。`, idOf(inst), null, 'terrain');
          } else {
            inst.pos = 15;
            inst.alive = true;
            delete inst.place;
            inst.tripped = false;
          }
        }
        for (const job of race.queue) {
          if (job.type === 'arrival') job.to = racer(race, job.id)?.pos ?? job.to;
        }
        break;
      }
      case 'time_imp': {
        const inst = racer(race, trigger);
        if (inst?.alive) {
          G.timeImpRacers ??= [];
          G.timeImpRacers.push({ racerId: inst.racerId, playerID: inst.playerID, raceIndex: race.index + 1 });
          enqueue(race, task('eliminate', { id: trigger }));
        }
        break;
      }
    }
  }

  function playTask(G, job, random) {
    const { race } = G;
    const inst = racer(race, job.id);
    const id = job.id;
    switch (job.type) {
      case 'magicGather': {
        const targets = first(active(race), true).filter(other => other !== inst);
        const jobs = targets.map(other => ({ ...travel(idOf(other), inst.pos, true), skipSame: false }));
        enqueue(race, effect(id, '魔法运动员将所有末位选手传送到自己格子。', ...jobs));
        return true;
      }
      case 'magicTrip':
        enqueue(race, ...active(race).filter(other => other !== inst && other.pos === inst.pos).map(other => task('trip', { id: idOf(other) })));
        return true;
      case 'krakenWarp': {
        const moves = active(race).filter(other => other !== inst).map(other => ({ id: idOf(other), from: other.pos, to: inst.pos, warp: true }));
        for (const move of moves) { const other = racer(race, move.id); other.pos = move.to; other.tripped = true; }
        log(G, '触手怪将所有其他选手同时传送到自己格子并绊倒。', id, { type: 'move', moves }, 'skill');
        enqueue(race, ...moves.map(move => task('arrival', { ...move, passed: [], skipSame: true, spiralVisited: [], ability: rawSkill(race, racer(race, move.id)) })));
        return true;
      }
      case 'rollDie': {
        const stunner = seatOrder(G).find(other => other !== inst && has(G, other, 'stunner') && Math.abs(other.pos - inst.pos) <= 1);
        const value = stunner ? 1 : random.D6();
        if (stunner) say(G, stunner, `令${name(inst.racerId)}的骰面固定为 1。`, { value: 1, target: inst.racerId, die: true });
        log(G, `${name(inst.racerId)}掷出 ${value}。`, id, { type: 'roll', id, value });
        const poopers = seatOrder(G).filter(other => has(G, other, 'party_pooper'));
        if (value === 6 && poopers.length) {
          enqueue(race, ...poopers.map(other => effect(idOf(other), '派对扫兴鬼要求重掷 6 并前进 1 格。', travel(idOf(other), 1))), job);
        } else {
          const triggers = !['main', 'six', 'show'].includes(job.kind) && value === 1 ? skipReactions(G) : [];
          enqueue(race, ...triggers, ...(['six', 'show'].includes(job.kind) ? [task('auxMainDie', { id, value })] : []), { ...job.next, value });
        }
        return true;
      }
      case 'g2Die':
        enqueue(race, ...dieActions(G, inst));
        return true;
      case 'transform':
        inst.monster = true;
        return true;
      case 'mushDraw': {
        const card = drawCard(G);
        if (card) borrowAbility(G, inst, card, true);
        return true;
      }
      case 'nemesisPrompt':
        choice(race, id, `复仇女神 · 跟掷骰子，目标点数 ${job.value}`, [option(true, '跟掷')], task('nemesisDecision', { id, value: job.value }));
        return true;
      case 'nemesisRolled':
        if (job.value === job.target) {
          race.turn.nemesisMoves ??= [];
          race.turn.nemesisMoves.push({ id, value: job.value });
          say(G, inst, `跟掷点数相同，当前选手移动后前进 ${job.value} 格。`);
        }
        return true;
      case 'sixDice':
        if (job.values.length < 6) requestRoll(G, inst, 'six', task('collectDie', { id, values: job.values }));
        else {
          const counts = DICE.map(value => ({ value, count: job.values.filter(die => die === value).length }));
          const max = Math.max(...counts.map(entry => entry.count));
          const options = counts.filter(entry => entry.count > 1).map(entry => option(entry.value, `${entry.value}（${entry.count} 次）`));
          say(G, inst, `掷出六枚骰子 ${job.values.join('、')}。`, options.length === 1 ? { value: options[0].value } : null);
          race.turn.rolledFaces = job.values;
          if (max < 2) say(G, inst, '六枚骰子没有重复，本次不移动。', { value: 0 });
          else if (options.length === 1) enqueue(race, task('primary', { id, base: options[0].value }));
          else choice(race, id, '骰子先生 · 选择任意重复出现的骰面', options, task('sixResult', { id }), false);
        }
        return true;
      case 'collectDie':
        enqueue(race, task('sixDice', { id, values: [...job.values, job.value] }));
        return true;
      case 'cheatahGuess': {
        const seats = G.playOrder;
        const right = seats[(seats.indexOf(inst.playerID) + seats.length - 1) % seats.length];
        choice(race, id, '骗小豹 · 等待右手边玩家猜点数', DICE.map(value => option(value, String(value))), task('cheatahAnswer', { id }), false);
        race.pending.playerID = right;
        return true;
      }
      case 'showRolled': {
        if (job.value <= job.previous) {
          say(G, inst, `掷出 ${job.value} 不大于上次 ${job.previous}，本次不移动。`, { value: 0 });
          race.turn.skip = true;
        } else {
          race.turn.roll = job.value;
          race.turn.rolledFaces ??= [];
          race.turn.rolledFaces.push(job.value);
          race.turn.showTotal += job.value;
          log(G, `${name(inst)}追加 ${job.value} 点，累计 ${race.turn.showTotal} 格。`, id, null, 'skill', { delta: job.value });
          modifyDie(G, inst);
        }
        return true;
      }
      case 'hotelPayment':
        payHotel(G, inst, racer(race, job.hotel));
        return true;
      case 'g2Point':
        addRacePoints(G, inst, job.amount, job.reason);
        return true;
      case 'hoseRoll':
        requestRoll(G, inst, 'hose', task('hoseResult', { id }));
        return true;
      case 'hoseResult': {
        const targets = active(race).filter(other => other !== inst && other.pos > inst.pos && other.pos <= inst.pos + job.value);
        enqueue(race, effect(id, `水管掷出 ${job.value}，绊倒范围内的前方选手。`, ...targets.map(other => task('trip', { id: idOf(other) }))));
        return true;
      }
      case 'switchPrompt':
        chooseTarget(G, inst, '狸猫换太子 · 选择交换操控权的选手', active(race).filter(other => other !== inst && Math.abs(other.pos - inst.pos) <= 1), task('switchTarget'));
        return true;
      case 'curseRoll':
        requestRoll(G, inst, 'curse', task('curseResult', { id }));
        return true;
      case 'curseResult':
        race.curseSkips = (race.curseSkips ?? 0) + job.value;
        log(G, `诅咒法杖跳过接下来的 ${job.value} 名选手。`, null, null, 'terrain');
        return true;
      case 'monsterStep': {
        const previous = race.trackEffects.monsterPos;
        const pos = race.trackEffects.monsterPos = Math.min(FINISH, previous + 1);
        log(G, `炼金怪物移动到第 ${pos} 格。`, null, null, 'terrain');
        enqueue(race, ...active(race).filter(other => other.pos < pos).map(other => task('eliminate', { id: idOf(other) })));
        return true;
      }
      case 'fixedRoll':
        requestRoll(G, inst, 'fixed', task('fixedResult', { id }));
        return true;
      case 'fixedResult':
        inst.fixedRoll = job.value;
        log(G, `${name(inst.racerId)}后续主动移动固定为 ${job.value}。`, id, null, 'terrain');
        return true;
      case 'drawTwist': {
        if (!race.twistDeck?.length) return true;
        if (!race.twistShuffled || race.shuffleTwists) {
          race.twistDeck = random.Shuffle(race.twistDeck);
          race.twistShuffled = true;
          race.shuffleTwists = false;
        }
        const cardId = race.twistDeck.shift();
        const card = TWIST_CARDS.find(card => card.id === cardId);
        race.twistCards ??= [];
        race.twistCards.push(cardId);
        log(G, `扭扭卡「${card.nameCn}」：${card.description}`, null, null, 'terrain');
        twist(G, cardId, job.trigger);
        return true;
      }
      case 'swapMeetOffer': {
        const candidates = active(race).filter(other => other.playerID === job.playerID);
        const card = drawCard(G);
        if (card && candidates.length) {
          const actor = candidates[0];
          choice(race, idOf(actor), `旧货集市 · 用${name(card)}替换一名选手？`, candidates.map(racerOption), task('swapMeetReplace', { id: idOf(actor), card }));
        }
        return true;
      }
      case 'duelFirst':
        requestRoll(G, racer(race, job.target), 'duel', task('duelSecond', { id, target: job.target, ownValue: job.value }));
        return true;
      case 'duelSecond': {
        const winner = job.ownValue >= job.value ? id : job.target;
        enqueue(race, effect(id, `决斗 ${job.ownValue} 比 ${job.value}，${label(G, winner)}获胜。`, travel(winner, 2)));
        return true;
      }
      default:
        return false;
    }
  }

  function resolveChoice(G, pending, value) {
    const { race } = G;
    const { action } = pending;
    const id = action.id;
    const inst = racer(race, id);
    switch (action.type) {
      case 'krakenDecision':
        if (value) { inst.krakenUsed = true; enqueue(race, task('krakenWarp', { id })); }
        return true;
      case 'magicWarp':
        enqueue(race, effect(id, '魔法运动员发动传送并绊倒同格选手。', travel(id, racer(race, value).pos, true), task('magicTrip', { id })));
        return true;
      case 'soulmateTarget':
        inst.soulmate = value;
        say(G, inst, `选定${label(G, value)}为灵魂伴侣。`);
        return true;
      case 'understudyTarget': {
        const copied = rawSkill(race, racer(race, value));
        borrowAbility(G, inst, copied);
        inst.noPostRace = true;
        if (PREPARATION.has(copied) && copied !== 'hog_knight') enqueue(race, task('prepare', { id }));
        return true;
      }
      case 'divaTarget':
        enqueue(race, effect(id, `天后与${label(G, value)}交换位置。`, task('swap', { id, target: value })));
        return true;
      case 'tripLeader':
        if (value !== null) enqueue(race, effect(id, `绊王者绊倒领先的${label(G, value)}。`, task('trip', { id: value })));
        return true;
      case 'soulmateWarp':
        if (value && racer(race, inst.soulmate)?.alive) enqueue(race, effect(id, '灵魂伴侣传送到目标位置。', travel(id, racer(race, inst.soulmate).pos, true)));
        return true;
      case 'tailWarp':
        if (value !== null) enqueue(race, effect(id, '小尾巴传送到前方最近选手身后。', travel(id, Math.max(0, racer(race, value).pos - 1), true)));
        return true;
      case 'moleMove':
        enqueue(race, value ? changedEffect(id, { value: 6 }, '鼹鼠直接移动 6 格。', task('primary', { id, base: 6 })) : task('roll', { id }));
        return true;
      case 'cheatahNumber':
        race.turn.cheatah = value;
        enqueue(race, task('cheatahGuess', { id }));
        return true;
      case 'cheatahAnswer': {
        const secret = race.turn.cheatah;
        delete race.turn.cheatah;
        say(G, inst, `选择 ${secret}，右手边玩家猜 ${value}，${secret === value ? '猜中，本次不移动' : '未猜中'}。`, { value: secret === value ? 0 : secret });
        if (secret !== value) enqueue(race, task('primary', { id, base: secret }));
        return true;
      }
      case 'sixResult':
        log(G, `${name(inst)}选择重复骰面 ${value} 作为移动值。`, id, null, 'skill', { value });
        enqueue(race, task('primary', { id, base: value }));
        return true;
      case 'criticDecision':
        if (value) enqueue(race, effect(id, `评论家要求${label(G, action.target)}重新掷骰。`, task('roll', { id: action.target })));
        else enqueue(race, task('rerollPrompt', { id: action.target }));
        return true;
      case 'nemesisDecision':
        if (value) requestRoll(G, inst, 'nemesis', task('nemesisRolled', { id, target: action.value }));
        return true;
      case 'showDecision':
        if (value) requestRoll(G, inst, 'show', task('showRolled', { id, previous: race.turn.roll }));
        else enqueue(race, task('setPrimaryBase', { id, base: race.turn.showTotal }));
        return true;
      case 'switchTarget':
        if (value !== null) exchangeControl(G, inst, racer(race, value));
        return true;
      case 'swapMeetReplace':
        if (value !== null) replaceRacer(G, racer(race, value), action.card);
        return true;
      default:
        return false;
    }
  }

  return { prepare, startTurn, chooseRoll, criticPrompt, requestRoll, modifyDie, baseDistance,
    modifier, trackDistance, forbiddenMove, reactions, arrival, endTurn, championBonus,
    finish, afterRace, crossing, playTask, resolveChoice, addReturningRacers, orderStepdads };
}
