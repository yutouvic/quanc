import { ATTACK_MS, RESPONSE_MS, roles, clans, level, choices, clanSize, curseCount, clueSlots } from './blood-bound.js';

const skills = [
  '先发 1 枚真咒，再将假咒分给其他人，每人限 1 枚。你被捕或胜方族长持有真咒时独胜。不能攻击三伤者。',
  '拿羽笔，本族改由等级数字最大者担任族长。',
  '令一人受两伤，并把短匕交给对方。',
  '秘密查看两人身份。你的邻座线索显示敌族。',
  '仅挡刀时可用。让被保护者受一伤或回复一伤，收回等级后能再次发动技能。',
  '令一人受一伤，优先亮等级，并把短匕交给对方。',
  '持剑并给一人盾牌。持盾者免受攻击与强制伤害，仍可挡刀。你满三伤时盾剑失效。',
  '令刚攻击你的人受一伤。',
  '给自己和一人法杖。持杖者的从属线索只能亮未知。',
  '给一人扇子。持扇者被攻击时不能请求挡刀。',
];
function skillDescription(rank, count) {
  if (rank !== 0) return skills[rank];
  const total = curseCount(count);
  const quota = total ? '本局 ' + count + ' 人，假咒 ' + (total - 1) + ' 枚。'
    : '仅奇数局出场。7、9、11 人局分别有 1、2、3 枚假咒。';
  return quota + skills[0];
}

const labels = {
  attack:'攻击', pass:'传匕', take:'不接受，自己承伤', accept:'选择挡刀者',
  rank:'亮等级', unknown:'亮未知', rose:'亮玫瑰', beast:'亮野兽',
  skip:'放弃技能', peek:'窥视', shield:'授盾', staff:'授杖', fan:'赠扇', curse:'诅咒',
  force:'逼问', revenge:'反击', harm:'伤害', heal:'治疗', strike:'刺杀', quill:'拿取羽笔', return:'收回',
};
const token = t => typeof t === 'number' ? (t || '✝') + ' ' + roles[t] : clans[t];
const identity = p => p.card.rank ? clans[p.card.clan] + ' · ' + token(p.card.rank) : '✝ 审判者';
const no = id => Number(id) + 1 + '号';

// 自定义阵营标记（本地记录，仅自己可见）与最近动作状态（来自服务端 G.marks）
const STATUS_LABEL = {
  attack:'攻击', attacked:'被攻击', pass:'传刀',
  block:'挡刀', offer:'申请挡刀', request:'请求挡刀',
};

function equipment(G, id) {
  const p = G.players[id];
  const sword = G.ids.find(i => G.players[i].shield === id);
  return [
    p.quill && ['羽笔', '本族改由角色编号最大的玩家担任族长。'],
    p.shield && ['剑', '保护' + no(p.shield) + '：持盾者免受攻击和技能强制伤害，仍可主动挡刀。持剑者受到第3点伤害时，剑盾一同失效。'],
    sword && ['盾', '由' + no(sword) + '的剑保护：你免受攻击和技能强制伤害，仍可主动挡刀。持剑者受到第3点伤害时，剑盾一同失效。'],
    p.fan && ['扇', '你被攻击时，不能请求他人挡刀，由你自己承受伤害。'],
    p.staff && ['法杖', '揭示从属线索时只能亮出未知（?）代币；亮等级不受影响。'],
    p.curse && [({hidden:'诅咒', true:'真咒', false:'假咒'})[p.curse], '诅咒卡'],
  ].filter(Boolean);
}

// 使用独立弹窗，座位更新时仍可阅读；关闭后恢复到原标签的焦点。
function showBuffEffect(label, effect, owner, trigger, el) {
  document.getElementById('bb-buff-dialog')?.close();
  const dialog = el('dialog', {
    id:'bb-buff-dialog', class:'bb-buff-dialog', 'aria-labelledby':'bb-buff-title',
    'aria-describedby':'bb-buff-effect',
    onClick: event => { if (event.target === dialog) dialog.close(); },
    onClose: () => { dialog.remove(); if (trigger.isConnected) trigger.focus(); },
  }, [
    el('small', { text:owner }),
    el('h2', { id:'bb-buff-title', text:label + ' · 效果' }),
    el('p', { id:'bb-buff-effect', text:effect }),
    el('button', { type:'button', text:'知道了', onClick: () => dialog.close() }),
  ]);
  document.body.append(dialog);
  dialog.showModal();
}

// Keep the hand outside the orbit so chat and votes do not restart its rotation.
function animateAttack(table, G, positions, el) {
  const a = G.attack;
  const key = a ? [G.startedAt, G.turn, a.from, a.target].join('-') : '';
  if (table.dataset.attack === key) return;
  table.dataset.attack = key;
  table.querySelector('.bb-hand')?.remove();
  table.classList.remove('bb-spinning');
  if (!a) return;

  const bearing = id => {
    const [x,y] = positions[id];
    return Math.atan2(y - 50, x - 50) * 180 / Math.PI;
  };
  const start = bearing(a.from);
  const end = start + 360 + (bearing(a.target) - start + 360) % 360;
  const rotate = deg => 'rotate(' + deg + 'deg)';
  const hand = el('img', { class:'bb-hand', src:'assets/blood-bound/knife.svg',
    alt:'匕首指向' + no(a.target), style:'transform:' + rotate(end) });
  table.append(hand);
  if (!a.spinMs || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  table.classList.add('bb-spinning');
  const motion = hand.animate([{ transform:rotate(start) }, { transform:rotate(end) }],
    { duration:ATTACK_MS, easing:'cubic-bezier(.36,.04,.15,1)' });
  motion.currentTime = Math.max(0, ATTACK_MS - a.spinMs);
  motion.onfinish = () => {
    if (hand.parentNode === table) table.classList.remove('bb-spinning');
  };
}

function roleClues(rank, el, clanIcon) {
  const slots = clueSlots({ card:{ rank, clan:'own' }, tokens:[] });
  return el('div', { class:'bb-role-clues', role:'group', 'aria-label':'可亮出的两枚标记' },
    slots.map(({ kind }) => {
      if (kind === 'own') {
        return el('span', { class:'own', title:'玫瑰族亮玫瑰，野兽族亮野兽' }, [
          el('i', { 'aria-hidden':'true' }, [clanIcon('rose'), clanIcon('beast')]), '本阵营',
        ]);
      }
      const wild = kind === 'wild';
      return el('span', { class:kind, title:wild ? '任选玫瑰、野兽或未知' : '未知标记' }, [
        el('i', { 'aria-hidden':'true', text:wild ? '✦' : '?' }), wild ? '任意' : '未知',
      ]);
    }));
}

function clueButtons(self, moves, client, el, clanIcon) {
  const wild = ['rose','beast','unknown'];
  const menu = el('div', { class:'bb-clue-menu' });
  function button(kind, spent = false) {
    const flexible = kind === 'wild';
    const available = flexible ? wild.some(c => moves.includes(c)) : moves.includes(kind);
    const icon = kind === 'rank' ? String(self.card.rank || '✝')
      : flexible ? '✦' : kind === 'unknown' ? '?' : clanIcon(kind);
    const label = (spent ? '已点亮' : '点亮') + (kind === 'rank' ? token(self.card.rank)
      : flexible ? '任意阵营线索' : clans[kind]);
    return el('button', {
      type:'button', class:'bb-clue bb-' + kind + (spent ? ' spent' : ''),
      disabled:spent || !available, title:label, 'aria-label':label,
      onClick:() => {
        if (!flexible) return client.moves.choose(kind);
        if (menu.childElementCount) menu.replaceChildren();
        else menu.append(...wild.map(c => button(c)));
      },
    }, [icon]);
  }
  return el('div', { class:'bb-clues' }, [
    el('div', { class:'bb-clue-row' }, [
      moves.length ? '点亮线索' : '我的线索',
      button('rank', level(self) !== undefined),
      ...clueSlots(self).map(slot => button(slot.kind, slot.spent)),
    ]), menu,
  ]);
}

function renderResponse(heart, G, me, name, moves, client, connected, el, text) {
  const a = G.attack;
  if (me === a.from) {
    heart.replaceChildren(text('strong', name(a.target)), text('span', '等待挡刀回应'));
    return;
  }
  const victim = a.target === me;
  const timer = text('strong', '', 'bb-timer');
  const question = victim ? '是否请求挡刀？' : '是否为' + name(a.target) + '挡刀？';
  const buttons = el('div', { class:'bb-options' });
  heart.replaceChildren(timer);
  if (moves.length) {
    heart.append(text('div', question));
    for (const choice of moves) {
      const yes = choice === 'ask' || choice === 'offer';
      buttons.append(el('button', {
        class:yes ? 'attack' : '', text:yes ? '是' : '否', disabled:!connected,
        onClick: () => client.moves.respond(choice, a.deadline),
      }));
    }
    heart.append(buttons);
  } else {
    const message = !victim && level(G.players[me]) !== undefined
      ? '已亮等级，不能挡刀' : '已选择，等待其他人';
    heart.append(text('div', message));
  }
  heart.append(text('small', '待回应 ' + a.waiting.length + ' 人'));
  // The server sends the remaining duration on each sync, including reconnects.
  const end = performance.now() + a.remainingMs;
  function tick() {
    if (!timer.isConnected) return;
    const left = Math.max(0, end - performance.now());
    timer.textContent = Math.ceil(Math.min(RESPONSE_MS, left) / 1000) + 's';
    if (left) setTimeout(tick, Math.min(left, 100));
    else for (const button of buttons.children) button.disabled = true;
  }
  tick();
}

function prompt(G, me) {
  switch (G.step) {
    case 'act': return G.dagger === me ? '点击圆桌上的玩家' : '正在选择攻击或传匕对象';
    case 'respond': return no(G.attack.target) + '受袭 · 超时视为否';
    case 'offers': return no(G.attack.target) + '选择挡刀者或自己承伤';
    case 'reveal': return '选择受伤线索' + (G.damage.count === 2 ? ' · 还需承受两伤' : '');
    case 'heal': return '选择要收回的代币';
    case 'skill': {
      if (G.dagger === me) {
        const p = G.players[me];
        if (!p.card.rank) return p.picks.length ? '分配假诅咒 · 剩余 ' + (curseCount(G.ids.length) - p.picks.length) : '选择真诅咒持有者';
        if (p.card.rank === 3) return '选择窥视对象 · ' + (p.picks.length + 1) + '/2';
      }
      return roles[level(G.players[G.dagger])] + '决定是否发动技能';
    }
  }
}

// 私人标签只保存在当前浏览器。兼容原有的玫瑰、野兽下拉标记。
const privateTags = ['未知','玫瑰','野兽'];
const noteKey = (client, playerID) => 'bb-faction:' + (client.matchID || 'local') + ':' + playerID;

export function resetBloodBoundNotes(client, playerID) {
  try { localStorage.removeItem(noteKey(client, playerID)); } catch { /* 存储不可用 */ }
}

function notesFor(table, key, gameId) {
  if (table.notes?.key === key && table.notes.gameId === gameId) return table.notes;
  const notes = {};
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.gameId === gameId) {
      for (const [id, value] of Object.entries(saved.notes || {})) {
        const tag = value === 'rose' ? '玫瑰' : value === 'beast' ? '野兽' : value;
        if (privateTags.includes(tag)) notes[id] = tag;
      }
    }
  } catch { /* 本局仍可在内存中记录。 */ }
  table.notes = { key, gameId, notes };
  return table.notes;
}

function updateLabel(button, name, tag = '未知') {
  button.textContent = tag;
  button.dataset.tag = tag;
  button.title = name + ' · 编辑私人标签 · ' + tag;
  button.setAttribute('aria-label', button.title);
}

function editLabel(table, id, name, el) {
  const dialog = document.getElementById('bb-labels');
  const { key, gameId, notes } = table.notes;
  const list = el('div', { class:'bb-label-list', role:'radiogroup', 'aria-labelledby':'bb-label-title' });
  for (const tag of privateTags) {
    const radio = el('input', {
      type:'radio', name:'bb-private-tag', value:tag, checked:(notes[id] || '未知') === tag,
      onChange: () => {
        notes[id] = tag;
        try { localStorage.setItem(key, JSON.stringify({ gameId, notes })); } catch { /* 仅本局生效 */ }
        // 弹窗打开期间座位可能已被服务器更新，绝不重绘旧的对局状态。
        const trigger = table.querySelector('[data-label-seat="' + id + '"]');
        if (trigger) updateLabel(trigger, name, tag);
      },
    });
    list.append(el('label', { 'data-tag':tag }, [radio, tag]));
  }
  dialog.replaceChildren(el('h2', { id:'bb-label-title', text:name + ' · 私人标签' }),
    el('p', { text:'仅自己可见，选择「未知」可清除阵营标记。' }), list,
    el('button', { type:'button', text:'完成', onClick:() => dialog.close() }));
  dialog.showModal();
}

function roleIcon(rank, el) {
  return el('i', { class:'bb-role-icon', style:'--rank:' + rank, 'aria-hidden':'true' });
}

function skillPanel(G, self, moves, connected, client, names, el, text, clanIcon) {
  const healing = G.step === 'heal';
  const rank = healing ? 4 : self.card.rank;
  const picks = self.picks || [];
  const action = moves[0].split(':')[0];
  const title = healing ? '治疗 · 收回一枚标记'
    : rank === 0 ? (picks.length ? '分配假诅咒' : '分配真诅咒')
    : rank === 4 ? '炼金术 · 选择效果' : rank === 1 ? '族长交接' : labels[action] + ' · 选择目标';
  const total = rank === 0 ? curseCount(G.ids.length) : rank === 3 ? 2 : 1;
  const box = el('section', { class:'bb-skill', 'aria-label':'技能操作', 'aria-live':'polite' }, [
    el('div', { class:'bb-skill-head' }, [
      roleIcon(rank, el), text('strong', connected ? title : '正在重新连接…'),
      ...(total > 1 ? [text('span', (picks.length + 1) + ' / ' + total)] : []),
    ]),
  ]);
  if (picks.length) box.append(text('p', picks.map((id,i) =>
    (rank === 0 ? (i ? '假咒 ' : '真咒 ') : '已选 ') + no(id)).join(' · ')));
  if (action === 'harm') {
    const target = G.attack.target;
    box.append(text('p', no(target) + ' ' + names.get(target) + ' · 现有 ' + G.players[target].tokens.length + ' 伤'));
  }
  const grid = el('div', { class:'bb-skill-grid' });
  box.append(grid);
  for (const move of moves) {
    const [kind, target] = move.split(':');
    const button = el('button', { type:'button', class:'bb-do ' + kind, disabled:!connected,
      onClick:() => client.moves.choose(move) });
    if (kind === 'skip') {
      button.textContent = labels.skip;
      box.append(button);
    } else if (kind === 'return') {
      const clue = self.tokens[target];
      const icon = ['rose','beast'].includes(clue) ? clanIcon(clue)
        : text('i', clue === 'unknown' ? '?' : String(clue || '✝'));
      button.append(icon, text('b', typeof clue === 'number' ? roles[clue] : clans[clue]));
      button.title = '收回' + token(clue);
      grid.append(button);
    } else if (kind === 'quill') {
      button.textContent = '拿取羽笔 · 转移族长';
      grid.append(button);
    } else {
      const wounds = G.players[target].tokens.length;
      const damage = kind === 'strike' ? 2 : ['force','harm','revenge'].includes(kind) ? 1 : 0;
      const lethal = wounds + damage >= 4;
      const info = lethal ? '将被捕' : kind === 'heal' ? '治疗 1 伤'
        : kind === 'harm' ? '造成 1 伤' : '现有 ' + wounds + ' 伤';
      const name = names.get(target) || '玩家';
      button.title = (rank === 4 ? labels[kind] : title) + ' · ' + no(target) + ' ' + name + ' · ' + info;
      button.setAttribute('aria-label', button.title);
      if (lethal) button.classList.add('lethal');
      button.append(text('i', no(target)), text('b', name), text('span', info));
      grid.append(button);
    }
  }
  return box;
}

function settlement(G, me, name, names, el, text, clanIcon, back) {
  const r = G.results;
  const won = r.winners.includes(me);
  const emblem = clan => clan === 'order' ? text('span','✝') : clanIcon(clan);
  const banner = el('header', { class:'bb-verdict bb-' + r.winner }, [
    el('div', { class:'bb-emblem' }, [emblem(r.winner)]),
    el('div', {}, [
      text('small', '第 ' + G.turn + ' 回合 · ' + (won ? '你赢了' : '你落败了')),
      text('h2', r.winner === 'order' ? '审判者独胜' : clans[r.winner] + '氏族获胜'),
      text('p', r.reason),
    ]),
    el('div', { class:'bb-result-actions' }, [
      el('div', { class:'bb-capture' }, [
        text('b', name(r.source)), text('span','捕获'), text('b', name(r.victim)),
      ]),
      back(),
    ]),
  ]);
  const groups = el('div', { class:'bb-rosters' });
  const sides = [...new Set([r.winner, 'rose', 'beast', 'order'])];
  for (const side of sides) {
    const members = G.ids.filter(id => G.players[id].card.clan === side)
      .sort((a,b) => G.players[a].card.rank - G.players[b].card.rank);
    if (!members.length) continue;
    const group = el('section', { class:'bb-roster bb-' + side }, [
      el('h3', {}, [emblem(side), clans[side], text('span', members.length + ' 人'),
        ...(side === r.winner ? [text('b','胜方')] : [])]),
    ]);
    for (const id of members) {
      const p = G.players[id];
      const rank = p.card.rank;
      const marks = el('div', { class:'bb-result-marks' });
      if (r.chiefs[side] === id) marks.append(text('span','族长','chief'));
      if (id === r.victim) marks.append(text('span','被捕','victim'));
      if (id === r.source) marks.append(text('span','捕获者','source'));
      if (p.curse) marks.append(text('span', p.curse === 'true' ? '真咒' : '假咒', 'curse-' + p.curse));
      group.append(el('div', { class:'bb-result-row' + (id === me ? ' mine' : '') }, [
        text('i', no(id)),
        el('b', { class:'bb-result-player', text:names.get(id) || '玩家', title:name(id) }),
        el('span', { class:'bb-result-role' }, [
          roleIcon(rank, el), text('span', String(rank || '')), roles[rank],
        ]),
        marks,
      ]));
    }
    groups.append(group);
  }
  return [banner, groups];
}

export function renderBloodBound({ G, playerID: me, isConnected }, client, names, el, back) {
  const $ = id => document.getElementById('bb-' + id);
  const text = (tag, value, cls = '') => el(tag, { class: cls, text: value });
  const clanIcon = clan => el('span', { class:'bb-clan-icon ' + clan, role:'img', 'aria-label':clans[clan] });
  const name = id => no(id) + ' ' + (names.get(id) || '');
  const self = G.players[me];
  const hintBadge = id => {
    const own = id === me;
    const hint = own ? self.card.hint : self.hint;
    const title = (own ? '我的开局线索' : name(id) + '的开局线索') + ' · ' + clans[hint];
    return el('span', { class:'bb-hint ' + hint, title }, [clanIcon(hint)]);
  };
  const r = G.results;
  const n = G.ids.length;
  const moves = choices(G, me);
  const actor = ['respond','heal','offers'].includes(G.step) ? G.attack.target
    : G.step === 'reveal' ? G.damage.id : G.dagger;
  const table = $('table');
  if (!table.dataset.turn || (r && !table.dataset.ended)) window.scrollTo(0, 0);
  if (r) table.dataset.ended = '1';
  const headline = r ? clans[r.winner] + '获胜' : name(actor);
  const detail = r ? no(r.source) + '捕获' + no(r.victim) : prompt(G, me);
  const usingSkill = moves.length > 0 && ['skill','heal'].includes(G.step);
  const targeting = G.step === 'act' && G.dagger === me && isConnected;
  if (!targeting || table.dataset.turn !== String(G.turn)) delete table.dataset.selected;
  table.dataset.turn = G.turn;
  const selected = table.dataset.selected;
  const heart = el('div', { class:'bb-heart' }, [
    text('small', 'BLOOD BOUND  ·  ' + G.turn), el('img', { src:'assets/blood-bound/seal.svg', alt:'' }),
    text('strong', selected ? name(selected) : headline, r ? 'bb-' + r.winner : ''),
    text('span', selected ? '选择行动' : detail),
    el('div', { class:'bb-counts' }, [
      ...['rose','beast'].map(clan => el('span', { class:'bb-clan-label bb-' + clan }, [clanIcon(clan), clans[clan] + ' ' + clanSize(n)])),
      ...(n % 2 ? [text('span', '审判者 1', 'bb-order')] : []),
    ]),
  ]);
  const orbit = table.querySelector('.bb-orbit') || el('div', { class:'bb-orbit' });
  if (!orbit.parentNode) table.append(orbit);
  orbit.replaceChildren(heart);
  if (G.step === 'respond') {
    renderResponse(heart, G, me, name, moves, client, isConnected, el, text);
    if (moves.length && table.dataset.response !== String(G.attack.deadline)) {
      for (const modal of document.querySelectorAll('#bb .bb-reference[open]')) modal.close();
      table.dataset.response = G.attack.deadline;
      heart.scrollIntoView({ block:'nearest' });
    }
  }
  function targetButtons() {
    const group = el('div', { class:'bb-options' });
    for (const action of ['attack','pass']) {
      const choice = action + ':' + selected;
      if (moves.includes(choice)) group.append(el('button', {
        text:labels[action], class:action, onClick: () => client.moves.choose(choice),
      }));
    }
    return group;
  }
  if (selected) heart.append(targetButtons());
  const positions = {};
  table.dataset.dense = String(n >= 10);
  const { notes } = notesFor(table, noteKey(client, me), G.startedAt || 'legacy');
  const dialog = $('labels');
  if (dialog.open && (r || (G.step === 'respond' && moves.length && dialog.dataset.vote !== String(G.attack.deadline)))) dialog.close();
  G.ids.forEach((id, k) => {
    const p = G.players[id];
    const angle = 2 * Math.PI * k / n;
    const [x,y] = positions[id] = [50 + 50*Math.sin(angle), 50 - 50*Math.cos(angle)];
    const current = !r && G.dagger === id;
    const target = !r && G.attack?.target === id && ['offers','respond'].includes(G.step);
    const hint = !r && (id === me || id === self.left);
    const selectable = targeting && id !== me;
    const acting = !r && (G.step === 'respond' ? G.attack.waiting.includes(id) : id === actor);
    const face = el(selectable ? 'button' : 'div', {
      class:'bb-face',
      'aria-label':selectable ? '选择' + name(id) : null,
      'aria-pressed': selectable ? String(id === selected) : null,
      onClick: selectable ? () => {
        table.dataset.selected = id;
        renderBloodBound({ G, playerID:me, isConnected }, client, names, el, back);
      } : null,
    });
    const seat = el('section', {
      class: 'bb-seat' + (current ? ' current' : '') + (target ? ' target' : ''),
      style:'left:' + x + '%;top:' + y + '%',
    });
    const marks = Array.from({length:3}, (_,i) => {
      const t = p.tokens[i];
      const letter = typeof t === 'number' ? t || '✝' : { rose:'玫', beast:'兽', unknown:'?' }[t];
      return el('i', { text:['rose','beast'].includes(t) ? '' : letter || '', class:t === undefined ? '' : 'lit ' + t,
        title:t === undefined ? '未揭示' : token(t), 'aria-label':t === undefined ? '未揭示' : token(t) },
        ['rose','beast'].includes(t) ? [clanIcon(t)] : []);
    });
    const status = !r && G.marks && G.marks[id];
    face.append(el('i', { class:'bb-number', text:String(Number(id)+1),
      title:current ? no(id) + ' · 当前持刀者' : no(id) }),
      text('b', names.get(id) || '玩家', 'bb-name'),
      el('div', { class:'bb-wounds', 'aria-label':p.tokens.length + '伤' }, marks));
    seat.append(face);
    if (acting) seat.append(el('i', { class:'bb-clock', 'aria-hidden':'true' }));
    if (hint) face.append(hintBadge(id));
    if (status) seat.append(el('em', { class:'bb-status ' + status, text:STATUS_LABEL[status] || '' }));
    const footer = el('div', { class:'bb-seat-footer' });
    if (!r) {
      const edit = el('button', {
        type:'button', class:'bb-edit', 'data-label-seat':id, 'aria-haspopup':'dialog', 'aria-controls':'bb-labels',
        onClick:() => {
          dialog.dataset.vote = String(G.attack?.deadline || '');
          editLabel(table, id, name(id), el);
        },
      });
      updateLabel(edit, name(id), notes[id]);
      footer.append(edit);
    }
    const tags = equipment(G,id);
    for (const [label,effect] of tags) {
      footer.append(el('button', {
        type:'button', class:'bb-equipment', text:label, title:'查看' + label + '效果',
        'aria-label':'查看' + label + '效果', 'aria-haspopup':'dialog',
        onClick:event => showBuffEffect(label, effect, name(id), event.currentTarget, el),
      }));
    }
    seat.append(footer);
    orbit.append(seat);
  });
  animateAttack(table, G, positions, el);
  $('secret').classList.toggle('bb-settlement', !!r);
  $('secret').replaceChildren(...(r ? settlement(G, me, name, names, el, text, clanIcon, back) : [
    text('small','私人情报  /  仅你可见'), el('h2', { class:'bb-clan-label bb-' + self.card.clan }, [
      ...(['rose','beast'].includes(self.card.clan) ? [clanIcon(self.card.clan)] : []), identity(self),
    ]), text('p', skillDescription(self.card.rank, n)),
    ...(usingSkill ? [skillPanel(G, self, moves, isConnected, client, names, el, text, clanIcon)] : []),
    clueButtons(self, isConnected && G.step === 'reveal' ? moves : [], client, el, clanIcon),
    el('div', { class:'bb-intel bb-opening' }, [
      text('span','开局线索'), el('span', {}, ['我', hintBadge(me)]),
      el('span', { title:name(self.left) }, [text('b', name(self.left)), hintBadge(self.left)]),
    ]),
    ...self.seen.map(id => text('div', name(id) + ' · ' + identity(G.players[id]), 'bb-intel bb-' + G.players[id].card.clan)),
  ]));
  const skillKey = usingSkill ? G.turn + '-' + G.step : '';
  if (usingSkill && table.dataset.skill !== skillKey) {
    $('secret').querySelector('.bb-skill').scrollIntoView({ block:'nearest' });
  }
  table.dataset.skill = skillKey;
  if (G.step === 'reveal' && moves.length && table.dataset.reveal !== String(G.turn)) {
    table.dataset.reveal = G.turn;
    $('secret').querySelector('.bb-clues').scrollIntoView({ block:'nearest' });
  }
  const panel = $('actions');
  panel.replaceChildren();
  if (!r && !usingSkill) {
    panel.append(text('h3', !isConnected ? '正在重新连接…' : moves.length ? '轮到你了 · ' + detail : '等待 ' + headline + ' · ' + detail));
    if (G.attack && G.players[G.attack.target].tokens.length === 3 && ['offers','respond'].includes(G.step))
      panel.append(text('p', '注意：目标再受一伤就会被捕！'));
    if (targeting) {
      if (selected) {
        panel.append(text('p', '已选中 ' + name(selected) + '，请在桌心选择行动。'));
        if (!moves.includes('attack:' + selected)) panel.append(text('p', G.ids.some(i => G.players[i].shield === selected) ? '持盾者无法被攻击。' : '审判者不能攻击三伤者。'));
        else if (G.players[selected].tokens.length === 3) panel.append(text('p','再受一伤就会被捕，误捕将直接落败。'));
      } else panel.append(text('p','选中座位后可以攻击或传匕。点击另一座位可更换目标。'));
    }
    if (G.step === 'offers' && moves.length) {
      const group = el('div', { class:'bb-options' }, [text('b', labels.accept)]);
      for (const move of moves) {
        const [,id] = move.split(':');
        group.append(el('button', { text:id ? name(id) : labels.take, disabled:!isConnected,
          onClick:() => client.moves.choose(move) }));
      }
      panel.append(group);
    }
  }
  if (G.step === 'offers' && moves.length && table.dataset.offers !== String(G.turn)) {
    table.dataset.offers = G.turn;
    panel.scrollIntoView({ block:'nearest' });
  }
  if ($('roles').dataset.count !== String(n)) {
    $('roles').dataset.count = n;
    $('roles').replaceChildren();
    $('rules').replaceChildren();
    for (const button of document.querySelectorAll('#bb .bb-tools button')) {
      const modal = document.getElementById(button.getAttribute('aria-controls'));
      button.onclick = () => {
        modal.showModal();
        const scroll = modal.querySelector('.bb-scroll');
        scroll.scrollTop = scroll === $('log') ? scroll.scrollHeight : 0;
      };
      modal.onclick = event => { if (event.target === modal) modal.close(); };
    }
    for (const rank of [...roles.keys()].slice(1).concat(0)) {
      $('roles').append(el('article', {}, [
        roleIcon(rank, el),
        el('div', {}, [
          el('h3', {}, [roles[rank], text('span', rank ? '等级 ' + rank : '特殊 · 奇数局')]),
          roleClues(rank, el, clanIcon),
          text('p', skillDescription(rank, n)),
        ]),
      ]));
    }
    $('rules').append(
      text('p','短匕持有者攻击或传匕。受伤亮一枚代币，第四伤立即被捕。挡刀者必须亮等级并接匕。仅攻击中亮等级可发动技能。'),
      text('p','受袭后同时决定是否请求或提供挡刀，' + RESPONSE_MS / 1000 + ' 秒未选视为否。受击者可在报名者中选一人或拒绝。已亮等级者不能报名。'),
      text('p','匕首形座号表示持刀者，你和左邻座位上方的圆形徽记分别显示各自的开局线索。装备标签位于座位下方。'),
      text('p','族长为本族数字最小者，羽笔生效后改为最大者。捕获敌方族长才获胜，误捕则输。奇数局有审判者。左邻线索可能有假。'),
      text('p','玫瑰为红，野兽为蓝，两族人数相等。弄臣的开局线索显示敌族，审判者的开局线索随机显示玫瑰或野兽。'),
      text('p','每人可亮一次等级。1、5、6 另有两枚本族标记，2、3、4 有两个问号，7、8、9 各有一枚本族标记和一个问号。'),
      text('p','伤痕显示等级数字、玫瑰图标、狼首图标（野兽）或 ?（未知）。✝ 为审判者。'),
      text('p','座位从正上方按号顺时针排列，闹钟提示谁需要操作。点击座位下方的阵营标签记录私人推断。未知、玫瑰、野兽三选一。'));
  }
  const history = $('log');
  // 服务端最新记录在前。保留重叠的行，日志达到上限时只移除过期记录。
  const lines = G.log.slice().reverse();
  const previous = Array.from(history.children, row => row.textContent);
  let kept = Math.min(previous.length, lines.length);
  while (kept && !previous.slice(-kept).every((line, i) => line === lines[i])) kept--;
  if (kept !== previous.length || kept !== lines.length) {
    const follow = history.scrollHeight - history.clientHeight - history.scrollTop <= 2;
    while (history.childElementCount > kept) history.firstElementChild.remove();
    history.append(...lines.slice(kept).map(line => text('div', line)));
    if (follow) history.scrollTop = history.scrollHeight;
  }
  $('chat').hidden = !!r;
  $('chat').onsubmit = event => {
    event.preventDefault();
    const input = $('chat').querySelector('input');
    if (input.value.trim() && isConnected) {
      client.moves.speak(input.value);
      input.value = '';
    }
  };
}
