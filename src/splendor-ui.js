import {
  GEMS, TOKENS, TOKEN_LIMIT, RESERVE_LIMIT, WIN_PRESTIGE, tokenCount,
  availableColors, eligibleNobles, bonusesOf, paymentQuote, canTakeGems, canTakeTurnAction,
} from './splendor.js';

const LABELS = {
  white: '钻石', blue: '蓝宝石', green: '翡翠', red: '红宝石', black: '缟玛瑙', gold: '黄金',
};
const TIERS = ['Ⅰ', 'Ⅱ', 'Ⅲ'];
const ACTIONS = { take: '拿取了宝石', reserve: '预留了发展卡', buy: '购买了发展卡', pass: '跳过了回合' };

export function createSplendorRenderer({ el, backToLobbyButton }) {
  let selectedGems = [];
  let returned = {};
  let selectedCard = null;
  let turnKey = null;
  let resultsScrolled = false; // 本局结算面板是否已自动滚动到位
  let observedMarket = null;
  let marketResizeObserver = null;

  function resetTurn() {
    selectedGems = [];
    returned = Object.fromEntries(TOKENS.map(color => [color, 0]));
    selectedCard = null;
    turnKey = null;
  }

  function reset() {
    resetTurn();
    marketResizeObserver?.disconnect();
    observedMarket = null;
  }

  function observeMarketCardWidth(root, market) {
    if (market === observedMarket) return;
    marketResizeObserver?.disconnect();
    observedMarket = market;
    marketResizeObserver = new ResizeObserver(() => {
      // 空位与发展卡使用同一列宽，市场耗尽后也可继续作为尺寸基准。
      const width = market.firstElementChild?.lastElementChild?.getBoundingClientRect().width;
      if (width) root.style.setProperty('--sp-market-card-width', `${width}px`);
    });
    marketResizeObserver.observe(market);
  }

  function gem(color, label = LABELS[color], backing = 'token') {
    return el('span', {
      class: `sp-gem sp-gem-${color} sp-gem-${backing}`, role: label ? 'img' : undefined,
      'aria-label': label || undefined, 'aria-hidden': label ? undefined : 'true',
    });
  }

  function gemAmount(color, count, backing = 'token') {
    return el('span', { class: 'sp-amount', title: LABELS[color] }, [gem(color, LABELS[color], backing), String(count)]);
  }

  function amounts(counts, colors = GEMS, hideZero = false, backing = 'token') {
    return el('span', { class: 'sp-amounts' }, colors.filter(color => !hideZero || counts[color])
      .map(color => gemAmount(color, counts[color], backing)));
  }

  function describeTurn(report) {
    const { card, type } = report;
    const cardLabel = card?.bonus ? el('span', { class: 'sp-report-card' }, [
      `${card.tier} 级`,
      gem(card.bonus, `永久折扣：${LABELS[card.bonus]}`, 'discount'),
      '发展卡',
    ]) : null;
    let action = [ACTIONS[type]];
    if (type === 'take' && report.taken) action = ['拿取 ', amounts(report.taken, TOKENS, true)];
    if (type === 'reserve' && card) {
      action = cardLabel ? ['预留市场中的', cardLabel] : [`暗抽预留 1 张 ${card.tier} 级发展卡`];
      if (report.gold) action.push('，获得 ', gemAmount('gold', 1));
    }
    if (type === 'buy' && cardLabel) {
      action = [`购买${report.source === 'reserved' ? '已预留的' : '市场中的'}`, cardLabel];
      if (TOKENS.some(color => report.paid?.[color] > 0)) {
        action.push('，支付 ', amounts(report.paid, TOKENS, true));
      } else {
        action.push('，免费获得');
      }
    }
    if (report.returned) action.push('。退回 ', amounts(report.returned, TOKENS, true));
    if (report.noble) action.push('。获得贵族来访');
    return action;
  }

  function ledgerGems(tokens, bonuses) {
    return el('span', { class: 'sp-ledger-gems' }, TOKENS.map(color => {
      const discount = bonuses[color];
      const label = `${LABELS[color]}，筹码 ${tokens[color]}${discount === undefined ? '' : `，折扣 ${discount}`}`;
      return el('span', { class: 'sp-ledger-gem', 'data-gem': color, role: 'img', title: label, 'aria-label': label }, [
        gem(color, ''),
        el('span', { class: 'sp-ledger-held', 'aria-hidden': 'true', text: String(tokens[color]) }),
        ...(discount === undefined ? [] : [
          el('span', { class: 'sp-ledger-discount', 'aria-hidden': 'true', text: String(discount) }),
        ]),
      ]);
    }));
  }

  function development(card, onClick, affordable = false, selected = false) {
    const attrs = {
      class: `sp-development sp-card-${card.bonus}${affordable ? ' sp-affordable' : ''}`,
      'data-card': card.id,
    };
    if (onClick) {
      Object.assign(attrs, { type: 'button', onClick, 'aria-pressed': String(selected) });
    }
    return el(onClick ? 'button' : 'div', attrs, [
      el('span', { class: 'sp-card-points', title: '声望', 'aria-label': `${card.points} 点声望`, text: String(card.points) }),
      el('span', { class: 'sp-card-bonus' }, [gem(card.bonus, `永久折扣：${LABELS[card.bonus]}`, 'discount')]),
      el('span', { class: 'sp-card-cost' }, [amounts(card.cost, GEMS, true)]),
      el('span', { class: 'sp-card-tier', 'aria-label': `${card.tier} 级`, text: TIERS[card.tier - 1] }),
    ]);
  }

  function nobleTile(noble, onClick) {
    return el(onClick ? 'button' : 'div', {
      class: `sp-noble${onClick ? ' sp-claim' : ''}`,
      'data-noble': noble.id,
      type: onClick ? 'button' : undefined,
      onClick,
    }, [
      el('strong', { text: '+3 声望' }),
      amounts(noble.cost, GEMS, true, 'discount'),
      ...(onClick ? [el('span', { class: 'sp-claim-label', text: '邀请来访' })] : []),
    ]);
  }

  function deedGroup(title, cards, gridClass = 'sp-mini-grid') {
    return el('section', { class: 'sp-deed-group' }, [
      el('h3', { text: title }),
      el('div', { class: gridClass }, cards),
    ]);
  }

  function blindCard(tier, pending = false) {
    const label = `${TIERS[tier - 1]} 级暗牌`;
    return el('div', { class: 'sp-empty-card', text: pending ? `${label} · 结束回合后可查看` : label });
  }

  function costBreakdown(card, quote, gold) {
    const colors = GEMS.filter(color => card.cost[color] > 0);
    const rows = [
      ['原始费用', color => gemAmount(color, card.cost[color])],
      ['折扣', color => gemAmount(color, card.cost[color] - quote.cost[color], 'discount')],
      ['折后费用', color => gemAmount(color, quote.cost[color])],
      ['支付筹码', color => {
        if (!quote.affordable) return '—';
        const colored = quote.cost[color] - gold[color];
        if (!gold[color]) return gemAmount(color, colored);
        return el('span', { class: 'sp-payment-cell' }, [
          ...(colored ? [gemAmount(color, colored)] : []),
          gemAmount('gold', gold[color]),
        ]);
      }],
    ];
    return el('table', { class: 'sp-cost-table', 'aria-label': '购买费用明细' }, [
      el('thead', {}, [el('tr', {}, [
        el('td'),
        ...colors.map(color => el('th', { scope: 'col', title: LABELS[color] }, [gem(color)])),
      ])]),
      el('tbody', {}, rows.map(([label, cell]) => el('tr', {}, [
        el('th', { scope: 'row', text: label }),
        ...colors.map(color => el('td', {}, [cell(color)])),
      ]))),
    ]);
  }

  function button(label, onClick, { primary = false, disabled = false, key, ariaLabel } = {}) {
    return el('button', {
      type: 'button', class: `btn${primary ? ' btn-primary' : ''}`,
      text: label, onClick, disabled, 'data-focus': key, 'aria-label': ariaLabel,
    });
  }

  function tokenCounter(color, count, onChange, { key, label, more, less, canIncrease, canDecrease }) {
    return el('div', { class: 'sp-token-counter' }, [
      button('+', () => onChange(1), { disabled: !canIncrease, key: `${key}-plus-${color}`, ariaLabel: more }),
      el('output', { 'aria-label': label }, [gemAmount(color, count)]),
      button('−', () => onChange(-1), { disabled: !canDecrease, key: `${key}-minus-${color}`, ariaLabel: less }),
    ]);
  }

  function render(state, root, moves, names) {
    const { G, ctx, playerID } = state;
    const player = G.players[playerID];
    if (!player) return;
    const playerBonuses = bonusesOf(player);
    const quoteFor = card => paymentQuote(player, card, playerBonuses);
    const isMyTurn = ctx.currentPlayer === playerID;
    const active = state.isConnected && isMyTurn && !G.results;
    const canAct = active && G.step === 'action';
    const canEnd = active && G.step === 'confirm';
    const canReserve = canAct && player.reserved.length < RESERVE_LIMIT;
    const nobles = G.step === 'noble' && active ? eligibleNobles(player, G.nobles) : [];
    const id = `${ctx.turn}:${G.step}`;
    const stepChanged = turnKey !== id;
    const dialog = root.querySelector('.sp-dialog');
    const get = suffix => root.querySelector(`#sp-${suffix}`);
    const actionPrompt = get('action-prompt');
    if ((!canAct || stepChanged) && actionPrompt.open) actionPrompt.close();
    if (stepChanged || !active) {
      resetTurn();
      turnKey = id;
      if (dialog.open) dialog.close();
    }

    const name = id => names.get(id) || `玩家 ${Number(id) + 1}`;
    const redraw = () => render(state, root, moves, names);
    const focusKey = root.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
    const openDeeds = new Set([...root.querySelectorAll('.sp-deeds[open]')].map(node => node.dataset.player));
    const activeName = name(ctx.currentPlayer);
    const availableCount = Math.min(3, availableColors(G.bank).length);
    const heldCount = tokenCount(player.tokens);

    function confirmAction(action, message, onConfirm) {
      actionPrompt.setAttribute('aria-label', `确认${action}`);
      get('action-message').textContent = message;
      const cancel = get('action-cancel');
      cancel.setAttribute('aria-label', `取消${action}`);
      cancel.onclick = () => actionPrompt.close();
      const confirm = get('action-confirm');
      confirm.textContent = `确认${action}`;
      confirm.onclick = () => {
        actionPrompt.close();
        onConfirm();
      };
      actionPrompt.showModal();
    }

    get('target').textContent = WIN_PRESTIGE;
    get('round').textContent = G.finalRound ? `第 ${G.round} 轮 · 最后一轮` : `第 ${G.round} 轮`;
    get('turn').textContent = G.results ? '本局已结算' : active ? '轮到你了' : `${activeName} 的回合`;
    let hint = '行动三选一：\n1、拿取宝石。\n2、购买1张发展卡。\n3、预留1张发展卡(包含暗抽)，并拿取1枚黄金。';
    if (G.step === 'return') hint = `请退回 ${heldCount - TOKEN_LIMIT} 枚筹码`;
    if (G.step === 'noble') hint = '请选择来访的贵族';
    if (G.step === 'confirm') hint = '本回合行动已完成，请确认结束回合';
    const status = get('status');
    status.classList.toggle('sp-action-options', canAct);
    status.textContent = G.results || !isMyTurn ? '' : (state.isConnected ? hint : '连接中…');
    const turnActions = get('turn-actions');
    turnActions.hidden = !active;
    turnActions.replaceChildren(...(active ? [
      button(`回退（剩 ${G.undoLeft} 次）`, () => moves.undoTurn(), {
        disabled: G.step === 'action' || G.undoLeft <= 0, key: 'undo-turn',
      }),
      button('结束回合', () => moves.endTurn(), { primary: true, disabled: !canEnd, key: 'end-turn' }),
    ] : []));

    get('bank').replaceChildren(...TOKENS.map(color => {
      const count = selectedGems.filter(value => value === color).length;
      const pickable = canAct && color !== 'gold' && G.bank[color] > 0;
      const node = el(pickable ? 'button' : 'div', {
        class: `sp-bank-token${count ? ' sp-picked' : ''}`,
        'data-color': color,
        title: LABELS[color],
        type: pickable ? 'button' : undefined,
        'aria-pressed': pickable ? String(Boolean(count)) : undefined,
        'data-focus': pickable ? `bank-${color}` : undefined,
        onClick: pickable ? () => {
          if (count === 0) {
            if (selectedGems.length === 3 || new Set(selectedGems).size !== selectedGems.length) selectedGems = [];
            selectedGems.push(color);
          } else if (count === 1 && selectedGems.length === 1 && G.bank[color] >= 4) {
            selectedGems.push(color);
          } else {
            selectedGems = selectedGems.filter(entry => entry !== color);
          }
          redraw();
        } : undefined,
      }, [
        gem(color, ''),
        el('span', { class: 'sp-bank-name', text: LABELS[color] }),
        el('strong', { class: 'sp-bank-count', text: String(G.bank[color]) }),
        ...(count ? [el('span', { class: 'sp-picked-count', text: `+${count}` })] : []),
      ]);
      return node;
    }));

    const bankActions = get('bank-actions');
    bankActions.hidden = !canAct;
    bankActions.replaceChildren(...(canAct ? [
      el('p', { text: selectedGems.length ? `已选 ${selectedGems.map(color => LABELS[color]).join('、')}`
        : availableCount ? `${availableCount}种宝石各拿1枚。同种宝石拿2枚(该宝石库存≧4时)。` : '普通宝石库存已空。' }),
      button('拿取宝石', () => {
        const colors = [...selectedGems];
        const total = heldCount + colors.length;
        if (total > TOKEN_LIMIT) {
          confirmAction('拿取', `拿取后将持有 ${total} 枚筹码，需要退回 ${total - TOKEN_LIMIT} 枚。确定拿取吗？`,
            () => moves.takeGems(colors));
        } else {
          moves.takeGems(colors);
        }
      }, {
        primary: true, disabled: !canTakeGems(G.bank, selectedGems), key: 'take',
      }),
      ...(canTakeTurnAction(G, player, G.deckCounts) ? [] : [
        button('跳过回合', () => moves.passTurn(), { key: 'pass' }),
      ]),
    ] : []));

    const mandatory = get('mandatory');
    mandatory.hidden = !active || G.step !== 'return';
    mandatory.replaceChildren();
    if (!mandatory.hidden) {
      const excess = heldCount - TOKEN_LIMIT;
      const selected = tokenCount(returned);
      mandatory.append(
        el('p', { class: 'end-turn-toast-text', text: `筹码超过 ${TOKEN_LIMIT} 枚，已选择退回 ${selected} / ${excess} 枚。` }),
        el('div', { class: 'sp-counter-grid' }, TOKENS.map(color => el('div', { class: 'sp-return-counter' }, [
          tokenCounter(color, returned[color], delta => { returned[color] += delta; redraw(); }, {
            key: 'return',
            label: `退回${LABELS[color]}`,
            more: `多退回一枚${LABELS[color]}`,
            less: `少退回一枚${LABELS[color]}`,
            canIncrease: selected < excess && returned[color] < player.tokens[color],
            canDecrease: returned[color] > 0,
          }),
          el('small', { text: `持有 ${player.tokens[color]}` }),
        ]))),
        button('确认退回', () => moves.returnTokens({ ...returned }), { primary: true, disabled: selected !== excess, key: 'return' }),
      );
    }

    get('nobles').replaceChildren(...(G.nobles.length ? G.nobles.map(noble =>
      nobleTile(noble, nobles.includes(noble) ? () => moves.claimNoble(noble.id) : undefined),
    ) : [el('p', { class: 'sp-muted', text: '贵族已全部来访' })]));

    function selectCard(card, source, tier, slot) {
      selectedCard = { card, source, tier, slot, gold: { ...quoteFor(card).minimumGold } };
      redraw();
      if (!dialog.open) dialog.showModal();
    }

    const market = get('market');
    market.replaceChildren(...[2, 1, 0].map(tier => {
      const count = G.deckCounts[tier];
      const deck = el(canReserve && count ? 'button' : 'div', {
        class: 'sp-deck',
        'data-tier': tier + 1,
        type: canReserve && count ? 'button' : undefined,
        onClick: canReserve && count
          ? () => confirmAction('暗抽', `确定暗抽预留 ${TIERS[tier]} 级发展卡？结束回合后才能查看牌面。`,
            () => moves.reserveCard('deck', tier))
          : undefined,
        'data-focus': `deck-${tier}`,
      }, [
        el('strong', { text: TIERS[tier] }),
        el('span', { text: `余 ${count} 张` }),
        el('small', { text: count ? '暗抽预留' : '牌堆已空' }),
      ]);
      return el('div', { class: 'sp-market-row', 'aria-label': `${tier + 1} 级发展卡` }, [
        deck,
        ...G.market[tier].map((card, slot) => card
          ? development(card, canAct ? () => selectCard(card, 'market', tier, slot) : undefined,
            canAct && quoteFor(card).affordable, selectedCard?.card.id === card.id)
          : el('div', { class: 'sp-empty-card', text: '空位' })),
      ]);
    }));
    observeMarketCardWidth(root, market);

    get('reserve-count').textContent = `${player.reserved.length} / ${RESERVE_LIMIT}`;
    get('reserve').replaceChildren(...(player.reserved.length
      ? player.reserved.map(({ card, tier }) => card
        ? development(card, canAct ? () => selectCard(card, 'reserved', null, null) : undefined,
          canAct && quoteFor(card).affordable, selectedCard?.card.id === card.id)
        : blindCard(tier, true))
      : [el('p', { class: 'sp-muted', text: '暂无预留发展卡' })]));

    const { playOrder } = G;
    const ledgerStart = Math.max(0, playOrder.indexOf(playerID));
    const ledgerOrder = [...playOrder.slice(ledgerStart), ...playOrder.slice(0, ledgerStart)];
    get('players').replaceChildren(...ledgerOrder.map(id => {
      const entry = G.players[id];
      const isMe = id === playerID;
      const isCurrent = id === ctx.currentPlayer && !G.results;
      const total = tokenCount(entry.tokens);
      const reserved = `${entry.reserved.length}/${RESERVE_LIMIT}`;
      return el('article', {
        class: `sp-player territory${isCurrent ? ' active' : ''}`,
        'data-turn-text': isCurrent ? (isMe ? '轮到你了' : '该玩家行动中') : '',
      }, [
        el('details', { class: 'sp-deeds', 'data-player': id, open: openDeeds.has(id) }, [
          el('summary', { class: 'sp-ledger-summary', 'data-focus': `ledger-${id}` }, [
            el('span', { class: 'sp-ledger-identity' }, [
              el('span', { class: 'sp-ledger-name-row' }, [
                el('strong', { class: 'sp-ledger-name', text: name(id), title: name(id) }),
                ...(isMe ? [el('span', { class: 'sp-ledger-me', text: '你' })] : []),
              ]),
              el('span', { class: 'sp-ledger-badges' }, [
                el('span', { class: 'sp-ledger-score', text: `${entry.prestige} 声望`, title: '声望' }),
                ...(id === G.startingPlayer ? [el('span', { class: 'sp-starter-tag', text: '先手' })] : []),
              ]),
            ]),
            ledgerGems(entry.tokens, isMe ? playerBonuses : bonusesOf(entry)),
            el('span', { class: 'sp-ledger-overview' }, [
              el('strong', { class: 'sp-token-count', text: `${total}/${TOKEN_LIMIT}`, title: '筹码总数' }),
              el('span', { class: 'sp-ledger-reserve' }, [
                el('span', { class: 'sp-ledger-reserve-count', role: 'img', text: reserved,
                  'aria-label': `已预留 ${entry.reserved.length} 张，上限 ${RESERVE_LIMIT} 张`, title: '预留发展卡' }),
                el('span', { class: 'sp-ledger-chevron', 'aria-hidden': 'true' }),
              ]),
            ]),
          ]),
          el('p', { class: 'sp-deed-counts', text: `发展卡 ${entry.purchased.length} · 贵族 ${entry.nobles.length} · 预留 ${reserved}` }),
          ...(entry.purchased.length
            ? [deedGroup('已购发展卡', entry.purchased.map(card => development(card)), 'sp-compact-cards')]
            : []),
          ...(entry.nobles.length ? [deedGroup('来访贵族', entry.nobles.map(noble => nobleTile(noble)))] : []),
          ...(entry.reserved.length
            ? [deedGroup('预留发展卡', entry.reserved.map(({ card, blind, tier }) => blind
              ? blindCard(card?.tier ?? tier)
              : development(card)), 'sp-compact-cards')]
            : []),
        ]),
      ]);
    }));

    const reports = G.turnReports ?? [];
    get('report-empty').hidden = reports.length > 0;
    get('reports').hidden = reports.length === 0;
    get('reports').replaceChildren(...reports.slice().reverse().map(report => el('li', {}, [
      el('div', { class: 'sp-report-head' }, [
        el('strong', { text: name(report.playerID) }),
        el('small', { text: `第 ${report.round} 轮` }),
      ]),
      el('p', {}, describeTurn(report)),
      ...(report.score ? [el('p', {
        class: 'sp-report-score',
        text: `声望 ${report.score.before} → ${report.score.after}`,
      })] : []),
    ])));

    if (selectedCard) renderDialog();
    if (!G.results) resultsScrolled = false;
    if (G.results) {
      const results = get('results');
      results.hidden = false;
      results.replaceChildren(
        el('div', { class: 'sp-results-head' }, [
          el('p', { class: 'sp-results-eyebrow', text: 'FINAL SCORE · 对局结算' }),
          el('h2', {
            class: 'sp-results-title',
            text: `${G.results.winners.map(name).join('、')}${G.results.winners.length > 1 ? '共享胜利' : '获胜'}`,
          }),
        ]),
        el('ol', { class: 'sp-standings' }, G.results.standings.map((row, index) => {
          const won = G.results.winners.includes(row.id);
          const nobleCount = G.players[row.id]?.nobles.length ?? 0;
          return el('li', { class: `sp-standing${won ? ' sp-standing-win' : ''}` }, [
            el('span', { class: 'sp-standing-rank', text: String(index + 1) }),
            el('span', { class: 'sp-standing-who' }, [
              el('span', { class: 'sp-standing-name-cell' }, [
                el('strong', { text: name(row.id) }),
                ...(won ? [el('small', { text: '获胜' })] : []),
              ]),
              el('span', { class: 'sp-standing-stat is-prestige' }, [el('b', { text: String(row.points) }), '声望']),
            ]),
            el('span', { class: 'sp-standing-stats' }, [
              el('span', { class: 'sp-standing-stat' }, [el('b', { text: String(row.developmentCount) }), '发展卡']),
              el('span', { class: 'sp-standing-stat' }, [el('b', { text: String(nobleCount) }), '贵族']),
            ]),
          ]);
        })),
        backToLobbyButton(),
      );
      if (!resultsScrolled) {
        resultsScrolled = true;
        // 等本帧 DOM 写入完成后再滚动，确保面板高度已确定
        requestAnimationFrame(() => results.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
    }

    if (focusKey) {
      const target = [...root.querySelectorAll('[data-focus]')].find(node => node.dataset.focus === focusKey);
      if (target && !target.disabled) target.focus({ preventScroll: true });
    }
    if (stepChanged && active) {
      if (G.step === 'return') get('mandatory').focus();
      if (G.step === 'noble') get('nobles-title').focus();
      if (canEnd) turnActions.querySelector('[data-focus="end-turn"]').focus();
    }

    function renderDialog() {
      const { card, source, tier, slot, gold } = selectedCard;
      const quote = quoteFor(card);
      const goldUsed = GEMS.reduce((sum, color) => sum + gold[color], 0);
      const payments = GEMS.filter(color => quote.cost[color] > 0);
      const focused = dialog.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
      const close = () => dialog.close();
      dialog.onclose = () => {
        selectedCard = null;
        if (root.isConnected) {
          const previous = root.querySelector(`button[data-card="${card.id}"]`);
          if (previous) {
            previous.setAttribute('aria-pressed', 'false');
            previous.focus({ preventScroll: true });
          }
        }
      };
      get('dialog-title').textContent = `${card.tier} 级 · ${LABELS[card.bonus]}发展卡`;
      get('dialog-content').replaceChildren(
        el('div', { class: 'sp-dialog-card' }, [
          development(card),
          el('div', {}, [
            costBreakdown(card, quote, gold),
            ...(!quote.affordable || !payments.length ? [
              el('p', { class: 'sp-cost-note', text: quote.affordable ? '免费购买' : '筹码不足' }),
            ] : []),
          ]),
        ]),
        ...(quote.affordable && player.tokens.gold > 0 && payments.length ? [
          el('p', { text: `黄金替代 · 已用 ${goldUsed} / ${player.tokens.gold}` }),
          el('div', { class: 'sp-counter-grid' }, payments.map(color =>
            tokenCounter(color, gold[color], delta => { gold[color] += delta; renderDialog(); }, {
              key: 'gold',
              label: `用于替代${LABELS[color]}的黄金数量`,
              more: `多用一枚黄金替代${LABELS[color]}`,
              less: `少用一枚黄金替代${LABELS[color]}`,
              canIncrease: goldUsed < player.tokens.gold && gold[color] < quote.cost[color],
              canDecrease: gold[color] > quote.minimumGold[color],
            })
          )),
        ] : []),
        source === 'market'
          ? el('p', { class: 'sp-muted', text: canReserve
            ? (G.bank.gold ? '预留此卡可获得 1 枚黄金。' : '黄金库存已空，仍可预留此卡。')
            : '预留已满。' })
          : el('p', { class: 'sp-muted', text: '这张卡已由你预留。' }),
        el('div', { class: 'sp-dialog-actions' }, [
          button('关闭', close, { key: 'dialog-close' }),
          ...(source === 'market' ? [
            button('预留', () => moves.reserveCard(source, tier, slot, card.id), { disabled: !canReserve, key: 'reserve' }),
          ] : []),
          button('购买', () => moves.buyCard(source, tier, slot, card.id, { ...gold }), {
            disabled: !quote.affordable, primary: true, key: 'buy',
          }),
        ]),
      );
      if (focused) {
        const target = dialog.querySelector(`[data-focus="${focused}"]:not(:disabled)`);
        (target || dialog.querySelector('[data-focus="buy"]:not(:disabled)'))?.focus({ preventScroll: true });
      }
    }
  }

  reset();
  return { render, reset };
}
