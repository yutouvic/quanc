import { actionStatus, blade, choices, seat, spells } from './blades-rose.js';

const labels = { claim:'申请拿取硬币', decline:'不申请', first:'首先行动', last:'最后行动', random:'随机出牌', skip:'放弃换牌', pass:'跳过' };
const emblems = { 白蔷薇:'rose', 司教:'bishop', 信者:'bud', 巨刃:'great', 双刃:'double', 暗刃:'dark', 幽魂:'ghost' };
const revealOrder = ['白蔷薇','司教','信者','暗刃','双刃','巨刃','幽魂'];
const defaults = ['好人','白蔷薇','司教','信者','坏人','暗刃','双刃','巨刃'];
const renameLegacy = tag => tag === '可信' ? '好人' : tag === '存疑' ? '坏人' : tag;
const forcePlay = '指定一名有手牌的玩家。该玩家本轮必须出牌，不能跳过。';
const effects = [
  '', forcePlay,
  '本轮揭示时不混洗卡牌，所有人都能看到每张牌由谁打出。',
  '持币者右邻本轮必须随机打出一张手牌。若已空手，则跳过此效果。',
  '持币者左邻本轮必须随机打出一张手牌。若已空手，则跳过此效果。',
  '指定两名有手牌的玩家。按行动顺序，先行动者出牌，后者也必须出牌。先行动者跳过，后者也自动跳过。',
  '持币者可以选择最后行动，也可以照常第一个行动。',
  '指定一名玩家获得一张幽魂，可以选择自己。幽魂不影响献祭或击杀。',
  '持币者左右两侧的邻座本轮都必须出牌。已空手的邻座不受影响。',
  '仅暗刃可以看到白蔷薇和司教所在的两个座位，无法分辨谁是白蔷薇、谁是司教。',
  '所有人行动后，可指定一名本轮已出牌且仍有手牌的玩家。该玩家必须用另一张手牌替换已出的牌，并收回原牌。也可放弃发动。',
  '指定一名有手牌的玩家，随机查看其一张手牌。只有你能看到结果，该牌仍留在对方手中。',
  forcePlay,
];
const storageKey = 'blades-rose:';
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(storageKey + key)) ?? fallback; }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(storageKey + key, JSON.stringify(value)); }
  catch { /* Local changes still work when persistent storage is disabled. */ }
}

function editTags(dialog, notes, id, name, el, refresh) {
  const list = el('div', {class:'br-list'});
  const button = (text,onClick) => el('button',{type:'button',text,onClick});
  const update = () => {
    save(notes.key,{game:notes.game, marks:notes.marks, version:2});
    refresh();
    draw();
  };
  function draw() {
    list.replaceChildren(...notes.tags.map(tag => {
      const active = notes.marks[id]?.includes(tag);
      const toggle = button(tag, () => {
        notes.marks[id] = active ? [] : [tag];
        update();
      });
      toggle.setAttribute('aria-pressed',Boolean(active));
      return toggle;
    }));
  }
  dialog.replaceChildren(el('h3',{text:name + ' · 私人标签'}),
    el('p',{text:'点击标签可单选，再次点击取消。'}),
    list, el('div',{class:'br-tags-footer'},[button('完成', () => dialog.close())]));
  draw();
  dialog.showModal();
}

function cardFace(card, el) {
  const kind = blade(card) ? '血刃' : card === '幽魂' ? '无效果' : card === '白蔷薇' ? '领袖' : '花蕾';
  const face = [
    el('img',{src:'assets/blades-rose-cards.svg#'+emblems[card],alt:''}),
    el('b',{text:card}), el('small',{text:kind}),
  ];
  return {kind, face};
}

// Animate only the public, server-ordered reveal. Never pair a shuffled card with a seat.
function showReveal(dialog, round, el, finish) {
  const open = round.spell === 2;
  const cards = round.revealed;
  const shuffle = !open && cards.length > 1;
  const title = el('h3',{id:'br-reveal-title',text:'第 '+round.round+' 轮 · '+(open ? '明牌揭示' : '仪式揭示')});
  const tiles = cards.map(({card,id}) => {
    const {kind,face} = cardFace(card,el);
    if (open) face[2].textContent = seat(id);
    return el('div',{class:'br-tile'},[
      el('div',{class:'br-back'}),
      el('div',{class:'br-card','data-kind':kind},face),
    ]);
  });
  const grid = el('div',{class:'br-spread'},tiles);
  const skip = el('button',{type:'button',text:'跳过动画',onClick:()=>dialog.close()});
  dialog.replaceChildren(title,grid,skip);
  dialog.showModal();
  const rect = grid.getBoundingClientRect();
  const deal = shuffle ? 1150 : 250;
  const interval = 360;
  tiles.forEach((tile,i) => {
    const r = tile.getBoundingClientRect();
    const x = rect.left + rect.width/2 - r.left - r.width/2;
    const y = rect.top + rect.height/2 - r.top - r.height/2;
    const dir = i%2 ? 1 : -1;
    const stack = 'translate('+x+'px,'+y+'px) rotate('+(i-tiles.length/2)*2+'deg)';
    if (shuffle) {
      const split = side => 'translate('+(x+side*dir*r.width*.72)+'px,'+(y+i*1.5)+'px) rotate('+(side*dir*14)+'deg)';
      tile.animate(['none',stack,split(1),stack,split(-1),stack,'none'].map(transform=>({transform})),
        {duration:deal,easing:'ease-in-out'});
    }
    tile.animate([{transform:'rotateY(0deg)'},{transform:'rotateY(180deg)'}],
      {duration:420,delay:deal+i*interval,easing:'ease-in-out',fill:'forwards'});
  });
  const timer = setTimeout(()=>dialog.close(),deal+interval*(cards.length-1)+1700);
  dialog.onclose = () => {
    clearTimeout(timer);
    dialog.replaceChildren();
    finish();
  };
}

function renderVerdict(G,me,names,el,back,actions) {
  const {winner,reason} = G.results;
  const redWon = winner === '血刃';
  const score = (label,value,goal) => el('div',{},[
    el('span',{text:label}), el('b',{text:String(value)}), el('small',{text:' / '+goal}),
  ]);
  const groups = [redWon,!redWon].map(red => {
    const won = red === redWon;
    const members = G.ids.filter(id => blade(G.players[id].role) === red);
    return el('section',{class:'br-faction','data-side':red ? 'blade' : 'rose'},[
      el('h4',{},[
        el('span',{text:red ? '血刃' : '白蔷薇'}),
        el('small',{text:won ? '胜方' : '败方'}),
      ]),
      ...members.map(id => {
        const role = G.players[id].role;
        return el('div',{class:'br-member',title:names.get(id)},[
          el('small',{text:seat(id)}),
          el('b',{text:names.get(id) || '玩家'}),
          ...(me === id ? [el('small',{class:'br-you',text:'你'})] : []),
          el('img',{src:'assets/blades-rose-cards.svg#'+emblems[role],alt:''}),
          el('span',{text:role}),
        ]);
      }),
    ]);
  });
  actions.append(
    el('header',{class:'br-verdict'},[
      el('h3',{text:winner + '胜利'}),
      el('p',{text:reason}),
    ]),
    el('div',{class:'br-tally'},[score('白蔷薇',Number(G.alive),1),
      score('献祭',G.saved,G.goals[0]),score('击杀',G.killed,G.goals[1])]),
    el('section',{class:'br-results','aria-label':'玩家身份'},groups),
  );
  if (G.players[me]) actions.append(back());
}

export function renderRose(state, client, names, el, back) {
  const {G, playerID:me, isConnected} = state;
  const table = document.querySelector('#br-table');
  if (!table || !G.lobby.started) return;
  for (const button of document.querySelectorAll('[data-br-dialog]')) {
    button.onclick = () => document.getElementById(button.dataset.brDialog).showModal();
  }
  const self = G.players[me];
  const name = i => seat(i) + ' ' + (names.get(i) || '');
  const text = (tag, value, cls) => el(tag,{text:value,class:cls});
  const key = client.matchID + ':' + me;
  if (table.notes?.game !== G.startedAt || table.notes.key !== key) {
    const stored = read(key,{});
    const marks = stored.game === G.startedAt ? stored.marks : {};
    // 仅保留预设标签，且每人最多一个标签（单选）。
    for (const id in marks) {
      marks[id] = [...new Set(marks[id].map(renameLegacy))].filter(tag => defaults.includes(tag)).slice(0,1);
    }
    table.notes = { key, game:G.startedAt, tags:[...defaults], marks };
  }
  const notes = table.notes;
  const steps = {claim:'申请奉献硬币', coin:'传递奉献硬币', spell:G.spell === 6 ? '选择行动顺序' :
    G.spell === 5 ? '选择同伴 ' + (G.pair.length+1) + '/2' : '指定目标',
    play:'选择出牌', swap:'指定换牌者', replace:'换出另一张牌', end:'仪式结束'};
  // Keep the pre-settlement board until the last card flips, even as bots keep playing.
  // On reconnect, show the existing statistics without replaying historical rounds.
  if (table.playback?.game !== G.startedAt) {
    table.playback = {game:G.startedAt,seen:G.history.length};
  }
  const playback = table.playback;
  playback.latest = state;
  if (playback.running) return;
  while (playback.seen < G.history.length) {
    playback.seen++;
    const round = G.history[G.history.length - playback.seen];
    if (!round.revealed.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) continue;
    playback.running = true;
    showReveal(document.querySelector('#br-reveal'),round,el,()=>{
      playback.running = false;
      if (table.isConnected && table.playback === playback) renderRose(playback.latest,client,names,el,back);
    });
    return;
  }
  function crystal(number, privateNumber) {
    const known = number ?? privateNumber;
    const label = known ? '查看水晶 ' + known + ' 的效果' : '未公开的水晶';
    return el('button',{type:'button',class:'br-inspect','aria-label':label,title:label,
      'aria-haspopup':'dialog',onClick:() => {
        const dialog = document.querySelector('#br-effect');
        dialog.querySelector('h3').textContent = known ? '水晶 ' + known + ' · ' + spells[known] : '水晶尚未公开';
        dialog.querySelector('p').textContent = known ? effects[known] : '水晶使用后才会公开编号和效果。';
        const usage = known && (known === G.spell ? G.usage : G.history.find(h => h.spell === known)?.usage);
        if (usage) dialog.querySelector('p').append(text('strong','本局使用 · ' + usage,'br-usage'));
        dialog.showModal();
      }},[el('i',{class:'br-gem' + (number ? '' : ' sealed'), text:number || '?','aria-hidden':true})]);
  }
  const spellLine = (number, prefix) => el('div',{class:'br-spell'},[
    crystal(number), text('span',prefix + spells[number]),
  ]);
  const hall = document.querySelector('#br-hall');
  const victory = G.results && (G.results.winner === '血刃' ? 'blade' : 'rose');
  if (victory) hall.dataset.victory = victory;
  else delete hall.dataset.victory;
  const center = victory ? el('div',{class:'br-altar br-finale'},[
    el('img',{src:'assets/blades-rose-victory.svg#'+victory,alt:''}),
    text('strong',G.results.winner+'胜利'),
    text('small','第 '+G.round+' 轮 · 仪式终结'),
  ]) : el('div',{class:'br-altar'},[
    text('small','第 ' + G.round + ' / ' + G.ids.length + ' 轮'),
    text('div','白蔷薇 ' + (G.alive ? 1 : 0) + '/1　献祭 ' + G.saved + '/' + G.goals[0] + '　击杀 ' + G.killed + '/' + G.goals[1]),
    ...(G.spell ? [spellLine(G.spell,'本轮 · ')] : []),
  ]);
  const seesCircle = G.ids.some(id => G.players[id].recognized);
  function showRecognition() {
    const dialog = document.querySelector('#br-recognition');
    const members = G.ids.filter(id => id === me || G.players[id].recognized);
    const roles = ['白蔷薇','司教','双刃','巨刃'].filter(role => (G.roleCounts?.[role] ?? 0) > 0);
    dialog.querySelector('.br-recognition-hint').textContent = '互认角色为：' + roles.join('、') + '。';
    dialog.querySelector('.br-recognition-count').textContent = members.length + ' 位玩家';
    dialog.querySelector('ul').replaceChildren(...members.map(id =>
      el('li',{class:'br-recognition-member' + (id === me ? ' is-self' : '')},[
        text('span',String(Number(id)+1),'br-recognition-seat'),
        el('div',{class:'br-recognition-person'},[
          text('b',names.get(id) || '玩家'),text('small',seat(id) + '座位'),
        ]),
        ...(id === me ? [text('span','你','br-recognition-self')] : []),
      ])));
    dialog.showModal();
  }
  function drawSeats() {
    const seats = G.ids.map((id,index) => {
      const p = G.players[id];
      const captain = !victory && id === G.coin;
      // 1 号座位固定在 12 点钟方向，其余按座位顺序顺时针排列。
      const a = index*2*Math.PI/G.ids.length;
      const tags = notes.marks[id] || [];
      const acted = id in G.plays;
      const status = !G.results && (!acted || [6,7,9,10,11].includes(G.spell)) ? actionStatus(G,id) : '';
      const awake = seesCircle && (id === me || p.recognized);
      const side = victory && (blade(p.role) ? 'blade' : 'rose');
      return el('div',{class:'br-seat' + (id === G.actor ? ' active' : ''),
        'data-side':side, 'data-won':victory && side === victory,
        style:'left:'+(50+50*Math.sin(a))+'%;top:'+(50-50*Math.cos(a))+'%'},[
        text('i',String(Number(id)+1),captain ? 'br-number br-captain' : 'br-number'),
        ...(status ? [text('small',status,'br-status')] : []),
        ...(id === G.actor && !G.results ? [el('i',{class:'turn-clock','aria-hidden':'true'})] : []),
        text('b',names.get(id) || '玩家','br-name'),
        el('span',{class:'br-stock'},[
          G.results ? '' : p.count+'张',crystal(p.used ? p.crystal : null, id === me ? p.crystal : null),
        ]),
        ...(G.results ? [text('span',p.role,blade(p.role)?'br-red':'')] : []),
        ...(awake ? [el('button',{type:'button',class:'br-eye',
          title:'查看夜里互认玩家名单','aria-label':'查看夜里互认玩家名单',
          'aria-haspopup':'dialog','aria-controls':'br-recognition',onClick:showRecognition})] : []),
        ...(p.investigated ? [text('small','调查','br-investigated')] : []),
        ...(acted ? [el('img',{
          class:'br-action-icon',
          src:G.plays[id] ? 'assets/blades-rose-played.svg' : 'assets/blades-rose-pass.svg',
          alt:G.plays[id] ? '已出牌' : '已跳过',
        })] : []),
        ...(!victory || tags.length ? [el('button',{type:'button',class:'br-edit',title:(captain ? '队长 · 持有奉献硬币 · ' : '')+name(id)+' · '+(tags.join('、') || '编辑私人标签'),
          'aria-label':(captain ? '队长 · ' : '')+name(id)+' · 编辑私人标签',
          onClick:() => editTags(document.querySelector('#br-tags'),notes,id,name(id),el,drawSeats)},[
          text('span',tags.length ? tags[0] : '＋ 标签','br-tag-label'),
        ])] : []),
      ]);
    });
    table.replaceChildren(center,...seats);
  }
  drawSeats();
  const privateBox = document.querySelector('#br-private');
  const options = choices(G,me);
  const playing = G.step === 'play' || G.step === 'replace';
  const playable = card => playing && options.includes(card);
  function handCard(card) {
    const {kind, face} = cardFace(card,el);
    return el('button',{
      type:'button', class:'br-card', 'data-kind':kind,
      disabled:!isConnected || !playable(card),
      'aria-label':(playable(card) ? '打出' : '') + card + '，' + kind,
      onClick:() => client.moves.choose(card),
    },face);
  }
  // 结算后右侧只保留胜负与身份信息，隐藏私密区域。
  privateBox.hidden = Boolean(G.results);
  privateBox.replaceChildren(...(G.results ? [] : self ? [
    text('h3',(blade(self.role)?'血刃':'白蔷薇')+'阵营 · '+ self.role,blade(self.role)?'br-red':''),
    spellLine(self.crystal, self.used ? '已用 · ' : '私密 · '),
    ...(G.plays[me] ? [text('div','本轮已出 · '+G.plays[me])] : []),
    ...(self.hand.length ? [el('div',{class:'br-hand',role:'group','aria-label':'我的手牌'},self.hand.map(handCard))]
      : [text('p','手牌已用完')]),
    ...self.clues.map(line => text('div','私密 · '+line)),
  ] : [text('h3','旁观仪式')]));
  const actions = document.querySelector('#br-action');
  actions.replaceChildren();
  if (G.results) {
    renderVerdict(G,me,names,el,back,actions);
  } else {
    actions.append(text('h3',G.step === 'claim' ? '第 1 轮 · 申请奉献硬币' :
      (me === G.actor ? '轮到你' : name(G.actor)) + ' · '+steps[G.step]));
    if (G.step === 'claim') {
      actions.append(text('p','每人选择是否申请；仅一人申请时由其开始，多人申请时从申请者中随机选择，无人申请时从全体玩家中随机选择。'));
      actions.append(text('p','已选择 ' + Object.keys(G.coinClaims).length + '/' + G.ids.length +
        (me in G.coinClaims ? ' · 你已选择' + (G.coinClaims[me] ? '申请，等待其他玩家' : '不申请，等待其他玩家') : '')));
    }
    if (self?.hand.some(playable)) actions.append(text('div','点击上方手牌' + (G.step === 'replace' ? '换牌' : '出牌')));
    for (const value of options) {
      if (playing && self.hand.includes(value)) continue;
      actions.append(el('button',{text:G.ids.includes(value) ? name(value) : labels[value] || value,
        disabled:!isConnected, class:blade(value)?'br-red':'',
        onClick:() => client.moves.choose(value)}));
    }
  }
  const rows = [...G.history];
  if (!G.results) {
    const waiting = G.step === 'coin' || G.step === 'claim';
    rows.unshift({round:G.round,from:waiting ? G.coin : G.from,owner:waiting ? null : G.owner,
      spell:G.spell,actions:waiting ? [] : G.actions ?? []});
  }
  rows.sort((a,b) => a.round - b.round);
  const maxActions = Math.max(G.ids.length,...rows.map(h => h.actions?.length ?? 0));
  const actionsPerRow = G.ids.length <= 5 ? maxActions : Math.ceil(maxActions / 2);
  document.querySelector('#br-stats-dialog').style.setProperty('--br-actions-width',
    (actionsPerRow * 32 + 8) + 'px');
  const label = id => el('span',{class:'br-seat-ref',text:seat(id),title:name(id)});
  document.querySelector('#br-rounds').replaceChildren(...rows.map(h => {
    const oldPeek = h.spell === 11 && h.actions?.flatMap(a => a.tags).find(tag => /^偷窥\d+$/.test(tag));
    const actionItems = (h.actions ?? []).map(action => {
      // Older saved rounds used longer action labels.
      const tags = action.tags.filter(tag => tag !== '调查' && tag !== oldPeek)
        .map(tag => tag === '重选' ? '换牌' : tag === '末位' ? '最后' :
        tag.replace(/^跟随(\d+)号$/, '跟随$1'));
      if (oldPeek === '偷窥' + (Number(action.id) + 1)) tags.push('被窥');
      const description = name(action.id) + ' · ' + (action.played ? '出牌' : '不出牌') +
        (tags.length ? ' · ' + tags.join('、') : '');
      return el('span',{class:'br-round-action',title:description},[
        el('span',{class:'br-action-seat ' + (action.played ? 'played' : 'passed'),
          text:String(Number(action.id)+1),'aria-label':description}),
        ...tags.map(tag => text('small',tag,'br-action-tag')),
      ]);
    });
    const orderedCards = h.revealed && (h.spell === 2 ? h.revealed :
      [...h.revealed].sort((a,b) => revealOrder.indexOf(a.card) - revealOrder.indexOf(b.card)));
    const cards = orderedCards?.map(({card,id}) =>
      text('span',(h.spell === 2 && id != null ? seat(id)+' ' : '')+card,blade(card)?'br-red':''));
    const split = G.ids.length <= 5 ? actionItems.length : Math.ceil(actionItems.length / 2);
    const actionRows = actionItems.length ? [actionItems.slice(0,split)] : [];
    if (split < actionItems.length) actionRows.push(actionItems.slice(split));
    return el('tr',{class:h.revealed ? '':'br-live'},[
      el('th',{scope:'row',text:String(h.round)}),
      el('td',{},h.owner != null ? [label(h.owner)] : ['待分配']),
      el('td',{},h.spell ? [crystal(h.spell)] : ['—']),
      el('td',{},[el('div',{class:'br-round-actions'},actionRows.length ? actionRows.map(items =>
        el('div',{class:'br-action-row'},items)) : ['—'])]),
      el('td',{class:'br-cards'},cards?.length ? cards : [cards ? '全员跳过' : '待揭示']),
    ]);
  }));
  document.querySelector('#br-rules').replaceChildren(
    ...spells.slice(1).map((_,i) => spellLine(i+1,'')));
  document.querySelector('#br-roles').replaceChildren(
    ...revealOrder.filter(role => role !== '幽魂').map(role =>
      el('div',{class:'br-result'},[
        text('b',role,blade(role) ? 'br-red' : ''),
        text('span',(G.roleCounts?.[role] ?? 0) + ' 人'),
      ])));
  document.querySelector('#br-messages').replaceChildren(...(G.messages || []).map(line => text('div',line)));
  const chat = document.querySelector('#br-chat');
  chat.hidden = !self || !!G.results;
  chat.onsubmit = e => {
    e.preventDefault();
    const input = chat.querySelector('input');
    if (input.value.trim()) client.moves.speak(input.value.trim());
    input.value = '';
  };
}
