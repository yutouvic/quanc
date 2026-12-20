import { roles, clans, level, choices, clanSize, remainingClues } from './blood-bound.js';

const skills = [
  '依次选择四人，第一人得真诅咒，其余为假。你被捕或胜方族长持有真诅咒时独胜。不能攻击三伤者。',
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

// Keep effects outside the re-rendered seats: a vote can arrive mid-flight.
function animateAttack(table, G, positions, el) {
  const a = G.attack;
  if (!a || table.dataset.attack === String(G.turn)) return;
  table.dataset.attack = G.turn;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const [x,y] = positions[a.from];
  const [tx,ty] = positions[a.target];
  const angle = Math.atan2(ty-y,tx-x);
  const flight = el('div', { class:'bb-flight', 'aria-hidden':'true',
    style:'transform:rotate(' + angle + 'rad)' }, [
    el('img', { src:'assets/blood-bound/knife.svg', alt:'' }),
  ]);
  const hit = el('div', { class:'bb-impact', 'aria-hidden':'true', style:'left:'+tx+'%;top:'+ty+'%' });
  table.append(flight, hit);
  const path = (left, top, opacity) => ({ left:left+'%', top:top+'%', opacity });
  const motion = flight.animate([
    path(x,y,0), { ...path(x,y,1), offset:.15 }, path(tx,ty,1),
  ], { duration:540, easing:'cubic-bezier(.45,0,.85,.6)' });
  const burst = hit.animate([
    { transform:'scale(.25)', opacity:1 }, { transform:'scale(1.5)', opacity:0 },
  ], { delay:510, duration:420 });
  motion.onfinish = () => flight.remove();
  burst.onfinish = () => hit.remove();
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
    timer.textContent = Math.ceil(left / 1000) + 's';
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
        if (!p.card.rank) return p.picks.length ? '分配假诅咒 · 剩余 ' + (4 - p.picks.length) : '选择真诅咒持有者';
        if (p.card.rank === 3) return '选择窥视对象 · ' + (p.picks.length + 1) + '/2';
      }
      return roles[level(G.players[G.dagger])] + '决定是否发动技能';
    }
  }
}

// 大厅阶段清除上一局的私人标记，兼容未提供 startedAt 的服务端。
export function resetBloodBoundNotes(client, playerID) {
  const key = 'bb-faction:' + (client.matchID || 'local') + ':' + playerID;
  try { localStorage.removeItem(key); } catch { /* 存储不可用时无需清理 */ }
}

export function renderBloodBound({ G, playerID: me, isConnected }, client, names, el, back) {
  const $ = id => document.getElementById('bb-' + id);
  const text = (tag, value, cls = '') => el(tag, { class: cls, text: value });
  const clanIcon = clan => el('span', { class:'bb-clan-icon ' + clan, role:'img', 'aria-label':clans[clan] });
  const clanLabel = (clan, cls = '') => el('span', { class:'bb-clan-label ' + cls }, [
    ...(['rose','beast'].includes(clan) ? [clanIcon(clan)] : []), clans[clan],
  ]);
  const name = id => no(id) + ' ' + (names.get(id) || '');
  const self = G.players[me];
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
  const seatActions = !r && ['skill','reveal','heal'].includes(G.step);
  const actionSeat = move => G.step === 'skill' ? (move.split(':')[1] ?? me) : me;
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
  const ids = [...G.ids.slice(G.ids.indexOf(me)), ...G.ids.slice(0, G.ids.indexOf(me))];
  const positions = {};
  table.dataset.dense = String(n >= 10);
  // 同局刷新保留标记；服务端开局时间变化时清空上一局的记录。
  const noteKey = 'bb-faction:' + (client.matchID || 'local') + ':' + me;
  const gameId = G.startedAt || 'legacy';
  let notes = {};
  const saveNotes = () => {
    try { localStorage.setItem(noteKey, JSON.stringify({ gameId, notes })); } catch { /* 存储不可用时仅本次生效 */ }
  };
  try {
    const saved = JSON.parse(localStorage.getItem(noteKey));
    if (saved?.gameId === gameId && saved.notes && typeof saved.notes === 'object' && !Array.isArray(saved.notes)) {
      notes = saved.notes;
    } else saveNotes();
  } catch { saveNotes(); }
  const setNote = (id, value) => {
    notes[id] = value;
    saveNotes();
    renderBloodBound({ G, playerID: me, isConnected }, client, names, el, back);
  };
  ids.forEach((id, k) => {
    const p = G.players[id];
    const angle = 2 * Math.PI * k / n;
    const [x,y] = positions[id] = [50 - 50*Math.sin(angle), 50 + 50*Math.cos(angle)];
    const current = !r && G.dagger === id;
    const target = !r && G.attack?.target === id && ['offers','respond'].includes(G.step);
    const hint = !r && id === self.left;
    const hintTitle = hint ? '私密开局线索 · ' + clans[self.hint] : '';
    const selectable = targeting && id !== me;
    const seat = el(selectable ? 'button' : 'section', {
      'aria-pressed': selectable ? String(id === selected) : null,
      onClick: selectable ? () => {
        table.dataset.selected = id;
        renderBloodBound({ G, playerID:me, isConnected }, client, names, el, back);
      } : null,
      title: hintTitle,
      class: 'bb-seat' + (current ? ' current' : '') + (target ? ' target' : '') +
        (hint ? ' bb-hint bb-' + self.hint : ''),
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
    if (status) seat.append(el('em', { class:'bb-status ' + status, text:STATUS_LABEL[status] || '' }));
    const nameRow = [text('span', no(id)), text('span', names.get(id) || '')];
    seat.append(el('b', {}, nameRow),
      el('div', { class:'bb-wounds', 'aria-label':p.tokens.length + '伤' }, marks));
    if (current) seat.append(el('span', { class:'bb-hold', title:'持短匕 · 当前持刀者' }, [
      el('img', { src:'assets/blood-bound/knife.svg', alt:'' }),
      el('span', { text:'持刀' }),
    ]));
    const tags = equipment(G,id);
    if (tags.length) seat.append(el('div', { class:'bb-tags' }, tags.map(([label,effect]) => {
      const open = event => {
        event.stopPropagation();
        showBuffEffect(label, effect, name(id), event.currentTarget, el);
      };
      return el('span', {
        text:label, title:'查看' + label + '效果', role:'button', tabindex:'0',
        'aria-label':'查看' + label + '效果', 'aria-haspopup':'dialog',
        onClick:open,
        onKeydown:event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(event); }
        },
        onKeyup:event => { if (event.key === 'Enter' || event.key === ' ') event.stopPropagation(); },
      });
    })));
    if (!r) {
      const note = notes[id] || 'unknown';
      const picker = el('select', {
        class:'bb-note-select',
        title:'阵营标记（仅自己可见）',
        'aria-label':'阵营标记',
        onClick: event => event.stopPropagation(),
        onChange: event => { event.stopPropagation(); setNote(id, event.target.value); },
      }, [
        el('option', { value:'rose', text:'玫瑰' }),
        el('option', { value:'beast', text:'野兽' }),
        el('option', { value:'unknown', text:'未知' }),
      ]);
      picker.value = note;
      seat.append(el('span', { class:'bb-note ' + note }, [
        ...(['rose','beast'].includes(note) ? [clanIcon(note)] : []), picker,
      ]));
    }
    if (seatActions) {
      const localMoves = moves.filter(move => actionSeat(move) === id);
      if (localMoves.length) {
        seat.classList.add('bb-seat-acting');
        const actions = el('div', { class:'bb-options bb-seat-actions', 'aria-label':name(id) + '的操作' });
        for (const move of localMoves) {
          const [action, index] = move.split(':');
          const clue = action === 'return' ? self.tokens[index] : action;
          const label = labels[action] + (action === 'return' ? ' ' + token(clue) : '');
          actions.append(el('button', {
            class:action + (action === 'return' ? ' ' + clue : ''), disabled:!isConnected,
            title:label + ' · ' + name(id),
            onClick: event => { event.stopPropagation(); client.moves.choose(move); },
          }, [
            ...(['rose','beast'].includes(clue) ? [clanIcon(clue)] : []), label,
          ]));
        }
        seat.append(actions);
      }
    }
    orbit.append(seat);
  });
  animateAttack(table, G, positions, el);
  $('secret').replaceChildren(...(r ? [
    text('h2', r.winners.includes(me) ? '你赢了' : '你落败了'), text('p', r.reason),
    text('p', '胜者 · ' + r.winners.map(no).join('、')),
    ...[...G.ids].sort((a, b) => {
      const clanOrder = { rose:0, beast:1, order:2 };
      const left = G.players[a].card;
      const right = G.players[b].card;
      return clanOrder[left.clan] - clanOrder[right.clan] || left.rank - right.rank;
    }).map(id => {
      const p = G.players[id];
      const chief = Object.values(r.chiefs).includes(id);
      return el('div', { class:'bb-result-row bb-' + p.card.clan }, [
        el('span', { class:'bb-result-player' }, [
          text('i', no(id), 'bb-result-seat'),
          text('b', names.get(id) || '', 'bb-result-name'),
        ]),
        el('span', { class:'bb-result-identity' }, [
          el('span', { class:'bb-result-clan', title:clans[p.card.clan] }, [
            ['rose','beast'].includes(p.card.clan) ? clanIcon(p.card.clan)
              : el('span', { role:'img', 'aria-label':clans[p.card.clan], text:'✝' }),
          ]),
          el('b', { class:'bb-result-role' }, [
            text('i', String(p.card.rank || '✝'), 'bb-result-rank'),
            text('span', roles[p.card.rank] || '审判者'),
          ]),
        ]),
        el('span', { class:'bb-result-marks' }, [
          ...(chief ? [text('span', '族长', 'bb-result-chief')] : []),
          ...(id === r.victim ? [text('span', '被捕', 'bb-result-victim')] : []),
          ...(id === r.source ? [text('span', '凶手', 'bb-result-killer')] : []),
          ...(p.curse ? [text('span', p.curse === 'true' ? '真咒' : '假咒', 'bb-result-curse ' + p.curse)] : []),
        ]),
      ]);
    }),
    back(),
  ] : [
    text('small','私人情报  /  仅你可见'), el('h2', { class:'bb-clan-label bb-' + self.card.clan }, [
      ...(['rose','beast'].includes(self.card.clan) ? [clanIcon(self.card.clan)] : []), identity(self),
    ]), text('p', skills[self.card.rank]),
    el('div', { class:'bb-intel' }, [
      '未亮线索',
      ...(level(self) === undefined ? [text('span', self.card.rank || '✝')] : []),
      ...remainingClues(self).map(t => ['rose','beast'].includes(t) ? clanLabel(t, 'bb-' + t) : text('span', t === 'wild' ? '任意' : '?', 'bb-' + t)),
      ...(self.tokens.length === 3 ? ['无'] : []),
    ]),
    text('div', name(self.left) + ' · 开局线索 ' + clans[self.hint], 'bb-intel bb-' + self.hint),
    ...self.seen.map(id => text('div', name(id) + ' · ' + identity(G.players[id]), 'bb-intel bb-' + G.players[id].card.clan)),
  ]));
  const panel = $('actions');
  panel.replaceChildren();
  if (!r) {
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
    const groups = new Map();
    for (const move of targeting || G.step === 'respond' || seatActions ? [] : moves) {
      const [action,id] = move.split(':');
      const key = id && action !== 'return' ? action : '';
      if (!groups.has(key)) {
        const group = el('div', { class:'bb-options' });
        if (key) group.append(text('b', labels[key]));
        groups.set(key, group);
        panel.append(group);
      }
      const label = key ? name(id) : labels[action] + (id ? ' ' + token(self.tokens[id]) : '');
      groups.get(key).append(el('button', { text:label, class:action + (action === 'return' ? ' ' + self.tokens[id] : ''), disabled:!isConnected,
        onClick: () => client.moves.choose(move) }));
    }
  }
  if (G.step === 'offers' && moves.length && table.dataset.offers !== String(G.turn)) {
    table.dataset.offers = G.turn;
    panel.scrollIntoView({ block:'nearest' });
  }
  if (!$('rules').childElementCount) $('rules').append(
    text('p','短匕持有者攻击或传匕。受伤亮一枚代币，第四伤立即被捕。挡刀者必须亮等级并接匕。仅攻击中亮等级可发动技能。'),
    text('p','受袭后同时决定是否请求或提供挡刀，10 秒未选视为否。受击者可在报名者中选一人或拒绝。已亮等级者不能报名。'),
    text('p','金边表示持匕者，红蓝菱形为私密开局线索。装备标签位于座位下方。'),
    text('p','族长为本族数字最小者，羽笔生效后改为最大者。捕获敌方族长才获胜，误捕则输。奇数局有审判者。左邻线索可能有假。'),
    text('p','玫瑰为红，野兽为蓝，两族人数相等。私密线索只对你可见，可能与真实身份不同。'),
    text('p','每人可亮一次等级。1、5、6 另有两枚本族标记，2、3、4 有两个问号，7、8、9 各有一枚本族标记和一个问号。'),
    text('p','伤痕显示等级数字、玫瑰图标、狼首图标（野兽）或 ?（未知）。✝ 为审判者。'),
    text('p','座位左上角为你的阵营标记（仅自己可见，下拉选择玫瑰/野兽/未知）；右上角为该玩家最近动作：攻击、被攻击、传刀、挡刀、申请挡刀、请求挡刀。'),
    ...roles.map((role,i) => text('p', token(i) + ' · ' + skills[i])));
  const history = $('log');
  const offset = history.scrollTop;
  history.replaceChildren(...G.log.map(line => text('div', line)));
  history.scrollTop = offset;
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
