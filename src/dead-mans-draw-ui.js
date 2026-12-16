import { animateCards, motionFor } from './dead-mans-draw-motion.js';
import {
  SUITS, SUIT_KEYS, canCollect, chestBonusCount, collectAllowed, collectValue, vaultCount, vaultScore, vaultTop,
} from './dead-mans-draw.js';

const PENDING_TITLES = {
  hook: '钩索：从自己宝库选一堆，把顶牌移入甲板区',
  cannon: '火炮：选一名对手的宝库堆，弃掉它的顶牌',
  map: '地图：从翻开的牌中选 1 张移入甲板区',
  oracle: '先知：牌堆顶已公开',
  sword: '长剑：夺取对手宝库中自己缺少的花色',
};

const boards = new WeakMap();

export function renderDeadMansDraw(state, client, names, el, backToLobbyButton) {
  const root = document.getElementById('dead-mans-draw');
  const board = boards.get(root) ?? {};
  boards.set(root, board);
  // 动画期间只保留最新快照，避免重绘打断动画或重放过期操作。
  if (board.busy) {
    board.next = () => renderDeadMansDraw(state, client, names, el, backToLobbyButton);
    return;
  }
  const previous = board.state;
  const motion = root.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    && motionFor(previous?.G, state.G);
  board.state = state;
  const settling = motion === 'draw' ? null : motion;
  const frame = settling
    ? { ...previous, G: { ...previous.G, play: motion.cards, pending: null } }
    : state;
  paint(frame, client, names, el, backToLobbyButton, settling);
  if (!motion) return;
  board.busy = true;
  const controls = root.querySelector('.dmd-actions, .dmd-pending');
  controls.inert = true;
  const finish = () => {
    board.busy = false;
    const next = board.next;
    board.next = null;
    if (!root.isConnected || document.getElementById('dead-mans-draw') !== root) return;
    if (next) next();
    else if (settling) paint(state, client, names, el, backToLobbyButton);
    else controls.inert = false;
  };
  animateCards(root, motion).then(finish, finish);
}

function paint({ G, ctx, playerID, _stateID }, client, names, el, backToLobbyButton, settling = false) {
  const { moves } = client;
  const root = document.getElementById('dead-mans-draw');
  const opened = new Set([...root.querySelectorAll('details[open]')].map(d => d.id));
  const name = id => names.get(id) || `船长 ${Number(id) + 1}`;
  const text = (tag, content, cls = '') => el(tag, { text: content, class: cls });
  const icon = suit => el('img', { src: `assets/dead-mans-draw/${suit}.svg`, alt: '' });
  const fold = (id, label, items) => el('details', { id, open: opened.has(id) }, [text('summary', label), ...items]);
  const id = ctx.currentPlayer;
  const { results, pending } = G;
  const mine = !results && playerID === id;
  const me = playerID != null ? G.players[playerID] : null;
  const deckCount = G.deckCount ?? G.deck?.length ?? 0;
  const discardCount = G.discardCount ?? G.discard?.length ?? 0;
  const score = pid => vaultScore(G.players[pid].vault);
  const cardsOf = pid => vaultCount(G.players[pid].vault);
  const oracleCanKeep = collectAllowed(G);
  const krakenLeft = deckCount > 0 ? Math.max(0, G.krakenNeed - G.entered) : 0;
  const krakenHint = `海怪要求再进 ${krakenLeft} 张牌`;

  const cardNode = c => el('div', {
    class: 'dmd-card', style: `--tone:${SUITS[c.suit].color}`, title: `${SUITS[c.suit].name} ${c.value} 点`,
  }, [
    icon(c.suit),
    text('b', String(c.value)),
    text('span', SUITS[c.suit].name),
  ]);

  function collectPreview() {
    if (!G.play.length) return '本回合还没有牌';
    const bonus = chestBonusCount(G);
    const points = collectValue(G, playerID);
    return bonus
      ? `共 ${G.play.length + bonus} 张（含宝箱奖励 ${bonus} 张）· 至少 +${points} 分`
      : `${G.play.length} 张 · 预计 +${points} 分`;
  }

  const logLine = entry => {
    const list = cards => cards?.length ? `（${cards.map(c => `${SUITS[c.suit].name}${c.value}`).join('、')}）` : '';
    const notes = (entry.notes ?? []).map(note => note.kind === 'cannon'
      ? `火炮弃掉 ${name(note.playerID)} 的 ${SUITS[note.suit].name}${note.value}` : '').filter(Boolean);
    const suffix = notes.length ? `；${notes.join('；')}` : '';
    const reward = entry.bonus
      ? `，宝箱奖励 ${entry.bonus} 张${list(entry.bonusCards)}，共入库 ${entry.collected + entry.bonus} 张`
      : '';
    if (entry.bust) {
      const saved = entry.saved.length ? `，船锚保住 ${entry.saved.length} 张${list(entry.saved)}${reward}` : '';
      return `${name(entry.playerID)} 爆牌${saved}，弃掉 ${entry.lost.length} 张${list(entry.lost)}${suffix}`;
    }
    return `${name(entry.playerID)} 收手 ${entry.collected} 张${list(entry.cards)}${reward}${suffix}`;
  };

  function suitOption(suit, top, onClick, enabled, label) {
    return el('button', {
      class: 'dmd-option', style: `--tone:${SUITS[suit].color}`, disabled: !enabled, onClick,
    }, [
      icon(suit),
      el('span', {}, [
        text('b', label ?? SUITS[suit].name),
        text('small', top ? `顶牌 ${top.value} 点` : '空'),
      ]),
    ]);
  }

  function vaultTiles(pid) {
    const vault = G.players[pid].vault;
    return el('div', { class: 'dmd-vault' }, SUIT_KEYS.map(suit => {
      const top = vaultTop(vault, suit);
      return el('div', {
        class: `dmd-slot${top ? '' : ' dmd-slot-empty'}`,
        style: `--tone:${SUITS[suit].color}`,
        title: `${SUITS[suit].name}${top ? ` ${top.value} 点` : '：空'}`,
      }, [
        icon(suit),
        text('b', top ? String(top.value) : ''),
        text('span', SUITS[suit].name),
      ]);
    }));
  }

  function pendingPanel() {
    const p = pending;
    const actor = playerID === p.playerID;
    const items = [text('h3', PENDING_TITLES[p.type] || '技能结算')];
    if (p.type === 'hook') {
      items.push(text('p', '即使会爆牌也必须选一堆；宝库为空时跳过。', 'dmd-hint'));
      items.push(el('div', { class: 'dmd-options' }, p.suits.map(suit =>
        suitOption(suit, vaultTop(G.players[p.playerID].vault, suit), () => moves.resolveHook(suit), actor))));
    } else if (p.type === 'cannon' || p.type === 'sword') {
      items.push(text('p', p.type === 'cannon'
        ? '选一堆弃掉顶牌；所有对手都没有牌时跳过。'
        : '从对手宝库取该花色顶牌移入甲板区，有合法目标就必须拿。', 'dmd-hint'));
      items.push(el('div', { class: 'dmd-options' }, p.options.map(o => suitOption(
        o.suit,
        vaultTop(G.players[o.playerID].vault, o.suit),
        () => (p.type === 'cannon' ? moves.resolveCannon(o.playerID, o.suit) : moves.resolveSword(o.playerID, o.suit)),
        actor,
        `${name(o.playerID)} · ${SUITS[o.suit].name}`,
      ))));
    } else if (p.type === 'map') {
      items.push(text('p', '其余翻开的牌放回弃牌堆。', 'dmd-hint'));
      items.push(el('div', { class: 'dmd-options' }, p.revealed.map((c, index) => el('button', {
        class: 'dmd-option', style: `--tone:${SUITS[c.suit].color}`, disabled: !actor,
        onClick: () => moves.resolveMap(index),
      }, [
        icon(c.suit),
        el('span', {}, [text('b', SUITS[c.suit].name), text('small', `${c.value} 点`)]),
      ]))));
    } else if (p.type === 'oracle') {
      // 界面尚未替换时，旧按钮不能替新的对局状态提交选择。
      const resolveOracle = choice => {
        const latest = client.getState();
        if (!actor || !latest || latest._stateID !== _stateID
          || latest.G.pending?.type !== 'oracle' || latest.G.pending.playerID !== playerID) return;
        moves.resolveOracle(choice);
      };
      items.push(text('p', `牌堆顶是 ${SUITS[p.card.suit].name} ${p.card.value} 点。`, 'dmd-hint'));
      items.push(el('div', { class: 'dmd-options' }, [
        el('div', { class: 'dmd-reveal', style: `--tone:${SUITS[p.card.suit].color}` }, [cardNode(p.card)]),
        el('button', {
          class: 'dmd-option', disabled: !actor || deckCount === 0, onClick: () => resolveOracle('draw'),
        }, [el('span', {}, [text('b', '翻入甲板区'), text('small', '可能继续连锁或爆牌')])]),
        el('button', {
          class: 'dmd-option', 'data-kraken-lock': krakenLeft > 0,
          disabled: !actor || !oracleCanKeep, onClick: () => resolveOracle('keep'),
        }, [el('span', {}, [
          text('b', '盖回并收手'),
          text('small', krakenLeft ? krakenHint : collectPreview()),
        ])]),
      ]));
    }
    if (!actor) items.push(text('p', `等待 ${name(p.playerID)} 结算技能`, 'dmd-hint'));
    return el('section', { class: 'dmd-pending' }, items);
  }

  function actionsPanel() {
    if (settling) {
      return el('div', { class: 'dmd-actions' }, [
        text('strong', settling.bust ? '爆牌！' : '收牌中…', 'dmd-outcome'),
        el('button', { class: 'dmd-collect' }, [
          text('strong', '收手'), text('small', `入库 ${settling.saved.length + settling.bonus} 张`),
        ]),
      ]);
    }
    if (!mine || !me) {
      return el('div', { class: 'dmd-actions' }, [
        text('p', `等待 ${name(id)} 抽牌或收手 · 甲板 ${G.play.length} 张`, 'dmd-hint'),
      ]);
    }
    return el('div', { class: 'dmd-actions' }, [
      el('button', { class: 'dmd-draw', disabled: deckCount === 0, onClick: () => moves.drawCard() }, [
        text('strong', '抽一张牌'),
        text('small', deckCount ? `牌堆还剩 ${deckCount} 张` : '牌堆已空'),
      ]),
      el('button', {
        class: 'dmd-collect', 'data-kraken-lock': krakenLeft > 0,
        disabled: !canCollect(G), onClick: () => moves.collect(),
      }, [
        text('strong', '收手'),
        text('small', krakenLeft ? krakenHint : collectPreview()),
      ]),
    ]);
  }

  const headline = results ? results.winners.map(name).join('、') + ' 获胜'
    : mine ? '轮到你掌舵' : `${name(id)} 掌舵中`;
  const header = el('header', { class: 'dmd-hero' }, [
    text('small', results ? '航程结束' : `牌堆剩 ${deckCount} 张　·　第 ${G.log.length + 1} 航次`),
    text('h2', headline),
    text('span', results ? '宝库每种花色只计最大点数；同分比宝库张数' : '花色重复即爆牌，收手前请三思'),
  ]);

  const standings = el('section', { class: 'dmd-scores' }, [
    text('h3', results ? '最终战绩' : '船队战绩'),
    ...(results?.ranking ?? G.playOrder).map(pid => el('div', {
      class: (results ? results.winners.includes(pid) : pid === id) ? 'dmd-active' : '',
    }, [
      text('strong', name(pid)),
      ...(pid === playerID ? [text('b', '你')] : []),
      text('small', `${cardsOf(pid)} 张`),
      text('strong', `${score(pid)} 分`),
    ])),
    ...(results ? [backToLobbyButton()] : []),
  ]);

  const board = [header];
  if (!results) {
    board.push(
      el('div', { class: 'dmd-piles' }, [
        el('div', { class: 'dmd-pile-count' }, [text('span', '抽牌堆'), text('strong', String(deckCount)), text('small', '张')]),
        el('div', { class: 'dmd-pile-count' }, [text('span', '弃牌堆'), text('strong', String(discardCount)), text('small', '张')]),
      ]),
      el('section', { class: 'dmd-table' }, [
        el('div', { class: 'dmd-table-head' }, [text('h3', '甲板区')]),
        G.play.length
          ? el('div', { class: 'dmd-play' }, G.play.map(cardNode))
          : text('p', '还没有翻牌。抽一张，开始本航次。', 'dmd-hint'),
      ]),
      pending ? pendingPanel() : actionsPanel(),
      el('div', { class: 'dmd-status', role: 'status', text: G.log.length ? logLine(G.log.at(-1)) : '抽一张牌开始本航次' }),
    );
    if (me) {
      board.push(el('section', { class: 'dmd-table dmd-my-vault' }, [
        el('div', { class: 'dmd-table-head' }, [
          text('h3', '我的宝库'),
          text('small', `${score(playerID)} 分 · ${cardsOf(playerID)} 张`),
        ]),
        vaultTiles(playerID),
      ]));
    }
  } else {
    board.push(el('div', { class: 'dmd-status', role: 'status', text: '牌堆已空，航程结束。' }));
  }

  const info = [
    standings,
    fold('dmd-vaults', '各船宝库', G.playOrder.map(pid => el('section', { class: 'dmd-vault-block' }, [
      el('div', { class: 'dmd-table-head' }, [text('h4', name(pid)), text('small', `${score(pid)} 分 · ${cardsOf(pid)} 张`)]),
      vaultTiles(pid),
    ]))),
    fold('dmd-help', '航行规则', [
      text('p', '战利品牌共 60 张，10 种花色各 6 张（美人鱼 4–9，其余 2–7）。每种花色最小的一张组成 10 张弃牌堆，其余 50 张洗混为抽牌堆。'),
      text('p', '回合内先翻一张放进甲板区。甲板区一旦出现重复花色就会爆牌，重复牌的技能不发动，船锚左侧的牌仍可入库，其余弃掉。'),
      text('p', '未爆牌时必须结算花色技能；技能带进来的牌同样先查重，可能连锁。结算完可继续翻牌，或把整排甲板区收进宝库结束回合。'),
      text('p', '收牌时同花色叠放，大数压小数，宝库每种花色只计堆顶最大点数。钥匙与宝箱同时收走时，洗混弃牌堆并按收牌张数补奖励牌直接入库。'),
      text('p', '抽牌堆抽完后，抽走最后一张的玩家完成本回合，再全员结算：宝库每种花色取最大点数求和，最高分获胜；同分比宝库张数，仍相同则并列。'),
    ]),
    fold('dmd-suits', '十种花色', SUIT_KEYS.map(suit => el('div', { class: 'dmd-legend' }, [
      icon(suit), text('b', SUITS[suit].name), text('span', SUITS[suit].text),
    ]))),
    fold('dmd-history', `航海日志 · ${G.log.length} 次`, G.log.length
      ? G.log.slice().reverse().map((entry, index) => el('article', {}, [
        text('strong', `第 ${G.log.length - index} 航次　${name(entry.playerID)}${entry.bust ? ' 爆牌' : ' 收手'}`),
        text('p', logLine(entry)),
      ]))
      : [text('p', '完成首次航行后记录在这里。')]),
  ];

  root.replaceChildren(el('section', { class: 'dmd-board' }, board), el('aside', {}, info));
  if (results && !root.dataset.finished) {
    root.dataset.finished = 'true';
    root.scrollIntoView({ block: 'start' });
  } else if (!results) {
    delete root.dataset.finished;
  }
}
