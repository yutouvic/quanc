/**
 * src/client.js
 * 前端客户端（原生 JS，经 esbuild 打包后供浏览器使用）。
 */

import { renderRose } from './blades-rose-ui.js';
import { renderBloodBound, resetBloodBoundNotes } from './blood-bound-ui.js';
import { BladesRoseGame } from './blades-rose.js';
import { BloodBoundGame } from './blood-bound.js';
import { DeadMansDrawGame } from './dead-mans-draw.js';
import { renderDeadMansDraw } from './dead-mans-draw-ui.js';
import { Client } from 'boardgame.io/client';
import { isValidPlayerName, randomPlayerName, PLAYER_NAME_ERROR } from './player-name.js';
import { SocketIO } from 'boardgame.io/multiplayer';
import { CourtisansGame, computeFamilyFates, pLabel, getTask } from './courtisans.js';
import { Red7Game, RED7_COLORS, computeWinningIds, ruleKeyCards, effectiveRuleIndex } from './red7.js';
import { RegicideGame, RG_SUITS, rgDiscardValue } from './regicide.js';
import {
  PresagesGame,
  PRESAGES_COLOR_META,
  PRESAGES_TEAM_COLORS,
  PRESAGES_TEAM_SYMBOLS,
  presagesResolutionPreview,
} from './presages.js';
import { GAMES, TAKE6_BULL_ICON, getGame } from './games.js';
import { playbackSteps, skillValue } from './magical-athlete-playback.js';
import { MagicalAthleteGame } from './magical-athlete.js';
import { RACER_BY_ID, TRACK_BY_ID, TRACK_SEQUENCES, TWIST_CARDS } from './magical-athlete-data.js';
import { FAMILIES, getFamily } from './courtisans-cards.js';
import { FAMILY_ICONS, TYPE_ICONS, BACK_EMBLEM, PRESAGES_TIMING_ICONS } from './courtisans-icons.js';
import { Take6Game, bullsOf, findPlacement } from './take6.js';
import { RANDOM_STARTER, SplendorGame } from './splendor.js';
import { createSplendorRenderer } from './splendor-ui.js';
import { createSplendorFlights } from './splendor-flights.js';

const API_BASE = `${window.location.protocol}//${window.location.host}`;
/** 会话存储键：保存当前房间与座位凭证，用于刷新后自动恢复。 */
const SESSION_KEY = 'courtisans_session';
const PLAYER_NAME_KEY = 'courtisans_player_name';

let client = null;
let currentState = null;     // 最近一次渲染所用的状态
let currentGame = null;      // 当前选中的游戏条目（registry 中的元数据 + game 对象）
let selectedIndex = null;    // 当前选中的手牌索引
let pendingPick = null;      // pending 结算中选中的牌 { type: 'action1'|'action7', targetPlayerID?, paletteIndex }
let prevForcedAction = false; // 上一帧是否处于强制行动（用于自动定位只触发一次）
let currentMatchID = null;   // 当前对局 ID（用于展示与复制）
let roomInfo = null;         // 当前房间信息 { matchID, playerID, credentials }
let inGameScreen = false;    // 当前是否已切换到游戏界面
let currentPlayerName = '';  // 当前玩家昵称（用于恢复会话时回填）
let seenCardIds = new Set(); // 已出现过的卡牌 id，用于给新牌播放进入动画
let prevEnded = false;       // 上一帧是否已结束（用于一次性触发翻牌/得分滚动）
let justEnded = false;       // 本帧是否为游戏结束瞬间
let prevCardLocations = new Map(); // 上一帧的「卡牌 id → 逻辑位置」映射，用于 diff 出移动/新增/消失以播放飞行动画
const loadedCSS = new Set(); // 已动态加载的游戏 CSS 路径（去重）
const CSS_VERSION = '253';    // CSS 版本号：样式更新时递增，防止浏览器缓存旧样式
const red7MobileLayout = matchMedia('(max-width: 480px)');
let rgSelected = [];         // Regicide 手牌多选索引（连招 / 承伤弃牌共用）
let prevRgForced = false;    // Regicide 上一帧是否处于强制结算（用于自动定位只触发一次）
let psSelected = null;       // Presages 当前选中的手牌索引
let psDreamTarget = '';      // Presages 《梦》的放置目标（空串表示打在自己面前）
let endTurnHintTimer = null;  // 结束回合闲置提示的定时器
let endTurnHintEl = null;     // 结束回合提示浮层 DOM

/** 当前游戏的 boardgame.io 名称（大厅路由键），未选择时为空串。 */
function gameName() {
  return currentGame ? currentGame.game.name : '';
}

// ---------- 基础工具 ----------

function $(sel) {
  return document.querySelector(sel);
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'style') node.setAttribute('style', v);
    else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v !== false && v != null) {
      node.setAttribute(k, v);
    }
  }
  for (const c of children) {
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

function turnClock() {
  // 服务端推送会重建座位，按同一页面时间轴续播钟身和指针。
  const elapsed = document.timeline.currentTime ?? 0;
  return el('i', {
    class: 'turn-clock', 'aria-hidden': 'true', style: `--clock-delay:${-elapsed}ms`,
  });
}

// 本地选牌只改手牌高亮和相关操作区，保留桌面与当前玩家节点。
function updateHandSelection(className, selected) {
  Array.from($('#hand').children).forEach((card, index) => {
    card.classList.toggle(className, selected.includes(index));
  });
}

/** 将纹章 SVG 字符串注入为 .ico 容器（颜色/尺寸由 CSS 控制）。 */
function svgNode(svg) {
  const span = document.createElement('span');
  span.className = 'ico';
  if (svg) span.innerHTML = svg;
  return span;
}

/** 标记新出现的牌：首次渲染时返回 true（用于播放进入动画）。 */
function markNew(card) {
  if (card && card.id && !seenCardIds.has(card.id)) {
    seenCardIds.add(card.id);
    return true;
  }
  return false;
}

/** 结算分数从 0 滚动到目标值。 */
function animateScore(el, target) {
  const start = performance.now();
  const dur = 700;
  function tick(now) {
    const p = Math.min((now - start) / dur, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = `${Math.round(target * eased)} 分`;
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = `${target} 分`;
  }
  requestAnimationFrame(tick);
}

// ---------- 大厅：创建 / 加入 / 离开对局 ----------

/** 将 boardgame.io REST 接口的错误响应转换为中文提示。 */
async function readErrorMessage(res, fallback) {
  const text = await res.text().catch(() => '');
  let serverMsg = text;
  try {
    const data = JSON.parse(text);
    if (data && (data.message || data.error)) serverMsg = data.message || data.error;
  } catch {
    // 非 JSON 响应（如 koa 默认纯文本错误），直接使用 text
  }
  if (res.status === 404) return '房间不存在，请检查对局 ID';
  if (res.status === 409) {
    if (/maximum number of players/i.test(serverMsg)) return '房间已满，无法加入';
    if (/not available/i.test(serverMsg)) return '该席位已被占用，请更换房间';
    return serverMsg || '房间当前无法加入';
  }
  if (res.status === 403) {
    if (/踢出|房主身份/.test(serverMsg)) return serverMsg;
    if (/游戏已开始/.test(serverMsg)) return '游戏已开始，无法加入';
    if (/昵称已被/.test(serverMsg)) return serverMsg;
    return '请先填写昵称';
  }
  return serverMsg || `${fallback}（${res.status}）`;
}

/** 当前游戏的玩家人数范围文案（如「2-4 名玩家」）。 */
function playerRange() {
  if (!currentGame || !currentGame.game) return '';
  const g = currentGame.game;
  return `${g.minPlayers}-${g.maxPlayers} 名玩家`;
}

async function createMatch() {
  // 房间座位数随游戏的 maxPlayers 自适应（Courtisans=5、Red7=4）
  const numPlayers = currentGame.game.maxPlayers;
  const res = await fetch(`${API_BASE}/games/${gameName()}/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ numPlayers }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res, '创建房间失败'));
  const data = await res.json();
  return data.matchID;
}

/**
 * 加入房间。
 * @param {string} [playerID] 不传时由服务端自动分配第一个空座位。
 * @returns {Promise<{playerID: string, credentials: string}>}
 */
async function joinMatch(matchID, playerName, playerID) {
  const body = { playerName };
  if (playerID !== undefined && playerID !== null && playerID !== '') {
    body.playerID = Number(playerID);
  }
  const res = await fetch(`${API_BASE}/games/${gameName()}/${matchID}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res, '加入房间失败'));
  const data = await res.json();
  return { playerID: String(data.playerID), credentials: data.playerCredentials };
}

/** 离开房间（释放座位；房间无人时服务端会自动销毁房间）。 */
async function leaveMatch(matchID, playerID, credentials) {
  const res = await fetch(`${API_BASE}/games/${gameName()}/${matchID}/leave`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerID: Number(playerID), credentials }),
  });
  return res.ok;
}

/** 房主将另一名玩家踢出等待大厅。 */
async function kickMatch(matchID, playerID, credentials, targetPlayerID) {
  const res = await fetch(`${API_BASE}/games/${gameName()}/${matchID}/kick`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerID: Number(playerID), credentials, targetPlayerID: Number(targetPlayerID) }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res, '踢出房间失败'));
}

async function addBotMatch(matchID, playerID, credentials, count) {
  const res = await fetch(`${API_BASE}/games/${gameName()}/${matchID}/addBot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerID: Number(playerID), credentials, count }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res, '添加机器人失败'));
  return res.json();
}

// ---------- 家族 / 卡牌渲染 ----------

function fateLabel(fate) {
  if (fate === 'favored') return { label: '得宠', cls: 'fate-favored' };
  if (fate === 'disfavored') return { label: '失宠', cls: 'fate-disfavored' };
  return { label: '中立', cls: 'fate-neutral' };
}

/** 手牌（较大）：家族 + 类型，间谍在自己手中可见 */
function handCardNode(card, { onClick, selected = false } = {}) {
  const cls = ['card', `card-${card.type}`];
  if (selected) cls.push('card-selected');
  if (markNew(card)) cls.push('card-enter');
  const f = getFamily(card.family) || { name: card.familyName, icon: '', color: '#888' };
  const attrs = { class: cls.join(' '), style: `--c:${f.color}`, 'data-card-id': card.id };
  if (onClick) { attrs.role = 'button'; attrs.tabindex = '0'; attrs.onClick = onClick; }

  const typeSvg = TYPE_ICONS[card.type];
  const typeKids = [];
  if (typeSvg) typeKids.push(svgNode(typeSvg));
  typeKids.push(el('span', { text: card.typeName }));

  const kids = [
    el('div', { class: 'card-frame' }, [
      el('div', { class: 'card-tex' }),
      el('div', { class: 'card-gloss' }),
      el('div', { class: 'card-emblem' }, [svgNode(FAMILY_ICONS[card.family])]),
      el('div', { class: 'card-fam', text: f.name.replace(/族$/, '') }),
      el('div', { class: 'card-type' }, typeKids),
    ]),
  ];
  if (card.type === 'noble') kids.push(el('div', { class: 'card-weight', text: '×2' }));
  return el('div', attrs, kids);
}

/** 区域小牌：间谍背面显示为牌背（传入 onClick 时牌背同样可点，用于刺客移除间谍） */
function miniCardNode(card, { onClick, disabled = false, title = '' } = {}) {
  // 小牌复用大卡结构（保留家族徽章/名称与类型文字），加 card-mini 缩放
  if (card.faceDown) {
    const cls = ['card', 'card-mini', 'card-back'];
    if (disabled) cls.push('card-disabled');
    if (markNew(card)) cls.push('card-enter');
    const attrs = {
      class: cls.join(' '),
      title: title || '间谍（背面，游戏结束时翻开）',
      'data-card-id': card.id,
    };
    if (onClick && !disabled) { attrs.role = 'button'; attrs.tabindex = '0'; attrs.onClick = onClick; }
    return el('div', attrs, [
      el('div', { class: 'card-frame' }, [
        el('div', { class: 'card-tex' }),
        el('div', { class: 'card-emblem' }, [svgNode(BACK_EMBLEM)]),
      ]),
    ]);
  }
  const f = getFamily(card.family) || { name: card.familyName, icon: '', color: '#888' };
  const cls = ['card', 'card-mini', `card-${card.type}`];
  if (disabled) cls.push('card-disabled');
  if (markNew(card)) cls.push('card-enter');
  if (justEnded && card.type === 'spy') cls.push('card-flip');
  const attrs = { class: cls.join(' '), style: `--c:${f.color}`, title, 'data-card-id': card.id };
  if (onClick && !disabled) { attrs.role = 'button'; attrs.tabindex = '0'; attrs.onClick = onClick; }

  const typeKids = [el('span', { text: card.typeName })];

  const kids = [
    el('div', { class: 'card-frame' }, [
      el('div', { class: 'card-tex' }),
      el('div', { class: 'card-gloss' }),
      el('div', { class: 'card-emblem' }, [svgNode(FAMILY_ICONS[card.family])]),
      el('div', { class: 'card-fam', text: f.name.replace(/族$/, '') }),
      el('div', { class: 'card-type' }, typeKids),
    ]),
  ];
  if (card.type === 'noble') kids.push(el('div', { class: 'card-weight', text: '×2' }));
  return el('div', attrs, kids);
}

// ---------- 渲染 ----------

/** 根据 boardgame.io 推送的房间元数据构建「座位号 → 昵称」映射，玩家面板与结算面板共用。 */
function nicknameMap() {
  return new Map(
    (Array.isArray(client && client.matchData) ? client.matchData : [])
      .filter(s => s && s.name)
      .map(s => [String(s.id), s.name]),
  );
}

/** 玩家编号徽章节点：圆形徽章显示座号（不分颜色，避免与家族/规则色混淆）。 */
function playerNoBadge(id) {
  return el('span', {
    class: 'player-no',
    text: String(pLabel(id)),
  });
}

/** 玩家标识节点：编号徽章 + 昵称（编号与名称视觉分离），自己的区域附加醒目「你」徽章。 */
function playerNameNode(id, nicknames, { me = false } = {}) {
  const name = (nicknames && nicknames.get(String(id))) || '';
  const kids = [
    playerNoBadge(id),
    el('span', { class: 'player-name', text: name }),
  ];
  if (me) kids.push(el('span', { class: 'player-me', text: '你' }));
  return el('span', { class: 'player-tag' }, kids);
}

// 餐桌和领地共用列顺序，背面间谍只进入最右列。
function boardCardsRow(zone, label, cards) {
  const columns = FAMILIES.map(f => el('div', {
    class: `board-col board-col-${zone}`, style: `--c:${f.color}`,
  }, cards.filter(c => !c.faceDown && c.family === f.id).map(c => miniCardNode(c))));
  columns.push(el('div', { class: `board-col board-col-${zone} board-col-spy` },
    cards.filter(c => c.faceDown && c.type === 'spy').map(c => miniCardNode(c))));
  return el('div', { class: 'board-row', 'data-zone': zone }, [
    el('div', { class: `board-side board-side-${zone}` }, [el('span', { text: label })]),
    el('div', { class: 'board-grid' }, columns),
  ]);
}

function territoryRows(G, ctx, playerID, fates) {
  const container = el('div', { id: 'players', class: 'board-territories' });
  const nicknames = nicknameMap();
  for (const id of ctx.playOrder) {
    const p = G.players[id];
    // 与 Red7 一致：本局结束后不再高亮当前回合玩家
    const isCurrent = !G.ended && id === ctx.currentPlayer;
    const isMe = id === playerID;
    // 即时得分预览（按权重；背面牌未知，暂不计）
    let preview = 0;
    for (const card of p.territory) {
      if (card.faceDown) continue;
      const fate = fates[card.family] && fates[card.family].fate;
      const w = card.weight ?? 1;
      if (fate === 'favored') preview += w;
      else if (fate === 'disfavored') preview -= w;
    }
    // 回合状态角标文案（与 Red7 一致）：仅标记当前回合玩家，自己→轮到你了，他人→该玩家行动中
    const turnText = isCurrent ? (isMe ? '轮到你了' : '该玩家行动中') : '';
    const node = el('div', {
      class: `territory ${isCurrent ? 'active' : ''} ${isMe ? 'me' : ''}`,
      'data-turn-text': turnText,
      'data-player-id': id, // 刺客结算时按座位定位领地容器
    }, [
      ...(isCurrent ? [turnClock()] : []),
      el('div', { class: 'territory-head' }, [
        el('span', { class: 'territory-name' }, [playerNameNode(id, nicknames, { me: isMe })]),
        el('span', { class: 'territory-score', text: `得分 ${preview}` }),
      ]),
      boardCardsRow('territory', '领地', p.territory),
    ]);
    container.appendChild(node);
  }
  return container;
}

function renderTable(G, ctx, playerID, fates) {
  const headCells = FAMILIES.map(f => {
    const lbl = fateLabel(fates[f.id].fate);
    // 家族状态板直接使用文字状态：得宠 / 失宠 / 中立
    return el('div', { class: `board-head-cell ${lbl.cls}`, style: `--c:${f.color}` }, [
      el('span', { class: 'chip-icon' }, [svgNode(FAMILY_ICONS[f.id])]),
      el('span', { class: 'board-head-name', text: f.name }),
      el('span', { class: 'fate-badge', text: lbl.label, title: lbl.label, 'aria-label': lbl.label }),
    ]);
  });

  headCells.push(el('div', { class: 'board-head-cell board-head-spy' }, [
    el('span', { class: 'chip-icon' }, [svgNode(TYPE_ICONS.spy)]),
    el('span', { class: 'board-head-name', text: '间谍' }),
    el('span', { class: 'fate-badge board-head-sub', text: '' }),
  ]));

  $('#table').replaceChildren(
    boardCardsRow('favored', '得宠', G.table.favored),
    el('div', { class: 'board-row' }, [
      el('div', { class: 'board-side' }, [el('span', { text: '餐桌' })]),
      el('div', { class: 'board-grid board-head' }, headCells),
    ]),
    boardCardsRow('disfavored', '失宠', G.table.disfavored),
    territoryRows(G, ctx, playerID, fates),
  );
}

function renderHand(G, playerID, active) {
  const container = $('#hand');
  container.innerHTML = '';
  // 手牌区标题右侧小字：摸牌堆剩余张数
  const handLabel = document.querySelector('.section-label-hand');
  if (handLabel) {
    handLabel.innerHTML = '';
    handLabel.appendChild(el('span', { text: '手牌区' }));
    handLabel.appendChild(el('span', { class: 'section-label-sub', style: 'margin-left: auto;', text: `摸牌堆 ${G.deck} 张` }));
  }
  const me = G.players[playerID];
  if (!me || !Array.isArray(me.hand)) {
    container.appendChild(el('div', { class: 'empty-hint', text: '等待其他玩家行动...' }));
    return;
  }
  if (me.hand.length === 0) {
    container.appendChild(el('div', { class: 'empty-hint', text: active ? '本回合已打完' : '手牌为空' }));
    return;
  }
  me.hand.forEach((card, idx) => {
    container.appendChild(handCardNode(card, {
      selected: selectedIndex === idx,
      onClick: active ? () => {
        selectedIndex = selectedIndex === idx ? null : idx;
        updateHandSelection('card-selected', [selectedIndex]);
        renderPlayPanel(currentState);
      } : undefined,
    }));
  });
}

/**
 * 刺客结算面板：展示刺客目标区域的全部卡牌，可点击移除；
 * 也可直接点击场上对应区域的发光牌移除。守卫与刺客自身置灰不可选。
 */
function renderAssassinPanel(state) {
  const { G, ctx, playerID } = state;
  const isActive = !G.results && ctx.currentPlayer === playerID;
  const pending = G.pendingAssassin;
  const panel = $('#play-panel');
  panel.innerHTML = '';

  let area;
  let areaName;
  if (pending.location.kind === 'territory') {
    area = (G.players[pending.location.owner] && G.players[pending.location.owner].territory) || [];
    areaName = pending.location.owner === playerID ? '你的领地' : `玩家 ${pLabel(pending.location.owner)} 的领地`;
  } else {
    area = G.table[pending.location.zone] || [];
    areaName = pending.location.zone === 'favored' ? '餐桌·得宠区' : '餐桌·失宠区';
  }

  // 可移除目标数：排除刺客自身；守卫免疫；间谍（牌背）同样可被移除
  const removableCount = area.filter(c => c.id !== pending.assassinCardId && c.type !== 'guard').length;

  panel.appendChild(el('div', {
    class: 'assassin-title',
    text: removableCount > 0
      ? `🗡️ 刺客效果：点击下方【${areaName}】的牌将其移除（守卫免疫），或直接点击场上发光的牌。`
      : `🗡️ 刺客效果：【${areaName}】中没有可移除的牌，可选择不发动。`,
  }));

  // 展示目标区域全部卡牌：可移除的牌可点击移除，守卫/刺客自身置灰
  const cardRow = el('div', { class: 'assassin-cards' });
  area.forEach((card, idx) => {
    const isImmune = card.id === pending.assassinCardId || card.type === 'guard';
    const opts = {
      disabled: isImmune || !isActive,
      title: isImmune
        ? (card.type === 'guard' ? '守卫免疫，无法被移除' : '刺客自身不可移除')
        : '点击移除该牌',
    };
    if (!isImmune && isActive) {
      opts.onClick = () => client.moves.resolveAssassin(idx);
    }
    const node = miniCardNode(card, opts);
    if (!isImmune) node.classList.add('assassin-target');
    else node.classList.add('assassin-immune');
    cardRow.appendChild(node);
  });
  panel.appendChild(cardRow);

  // 任何情况下都允许不发动
  panel.appendChild(el('button', {
    class: 'btn btn-sm', text: '不发动刺客', disabled: isActive ? false : 'disabled',
    onClick: () => client.moves.resolveAssassin(-1),
  }));
}

/**
 * 刺客待结算且轮到当前玩家时：
 * - 区域内可移除的牌加发光脉冲并绑定点击直接移除（守卫与刺客自身则弱化置灰）；
 * 每次渲染后重挂。
 */
function armAssassinArea(state) {
  const { G, ctx, playerID } = state;
  const pending = G.pendingAssassin;
  const isActive = !G.results && !G.ended && !!pending && ctx.currentPlayer === playerID;
  if (!isActive) return;

  let areaEl = null;
  let area = [];
  if (pending.location.kind === 'territory') {
    areaEl = document.querySelector(`#players .territory[data-player-id="${pending.location.owner}"]`);
    area = (G.players[pending.location.owner] && G.players[pending.location.owner].territory) || [];
  } else {
    areaEl = document.querySelector(`#table .board-row[data-zone="${pending.location.zone}"]`);
    area = G.table[pending.location.zone] || [];
  }
  if (!areaEl) return;

  // 区域内卡牌按 data-card-id 映射回数组索引，绑定点击 → 直接移除
  const indexById = new Map(area.map((c, i) => [c.id, i]));
  for (const node of areaEl.querySelectorAll('[data-card-id]')) {
    const idx = indexById.get(node.getAttribute('data-card-id'));
    if (idx == null) continue;
    const card = area[idx];
    if (card.id === pending.assassinCardId || card.type === 'guard') {
      node.classList.add('assassin-immune');
      node.title = card.type === 'guard' ? '守卫免疫，无法被移除' : '刺客自身不可移除';
      continue;
    }
    node.classList.add('assassin-target');
    node.setAttribute('role', 'button');
    node.setAttribute('tabindex', '0');
    node.title = '点击移除该牌';
    const remove = () => client.moves.resolveAssassin(idx);
    node.addEventListener('click', remove);
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); remove(); }
    });
  }
}

/** 隐藏并清理「结束回合」闲置提示。 */
function hideEndTurnHint() {
  if (endTurnHintTimer) { clearTimeout(endTurnHintTimer); endTurnHintTimer = null; }
  if (endTurnHintEl) { endTurnHintEl.remove(); endTurnHintEl = null; }
}

/** 弹出「结束回合」轻量提示框（底部浮层，含结束回合按钮与关闭按钮）。 */
function showEndTurnHint(text = '本回合行动已完成，是否结束回合？', onConfirm = () => client.moves.endTurn()) {
  if (endTurnHintEl) return;
  const toast = el('div', { class: 'end-turn-toast' }, [
    el('span', { class: 'end-turn-toast-text', text }),
    el('button', {
      class: 'btn btn-sm btn-primary', text: '结束回合',
      onClick: () => { onConfirm(); resetRed7Selection(); hideEndTurnHint(); },
    }),
    el('button', { class: 'end-turn-toast-close', text: '×', title: '稍后', onClick: hideEndTurnHint }),
  ]);
  document.body.appendChild(toast);
  endTurnHintEl = toast;
}

function renderPlayPanel(state) {
  const { G, ctx, playerID } = state;
  const isActive = !G.results && ctx.currentPlayer === playerID;
  const panel = $('#play-panel');

  // 刺客待结算属于强制操作：复用全局红色脉冲边框强调
  const forced = isActive && !!G.pendingAssassin;
  panel.classList.toggle('panel-forced', forced);

  // 闲置 5 秒提示结束回合：仅当前回合玩家、无待结算刺客、且本回合行动已用完时触发
  const remaining = G.turnDrawCount - G.turnPlayCount;
  if (isActive && !forced && !G.results && remaining <= 0) {
    if (!endTurnHintTimer) {
      endTurnHintTimer = setTimeout(showEndTurnHint, 5000);
    }
  } else {
    hideEndTurnHint();
  }

  if (G.results) return;

  /** 构建「撤回 / 结束回合」按钮行（当前回合玩家可见） */
  const buildTurnActions = () => {
    const undoUsed = (G.undoCount && G.undoCount[playerID]) || 0;
    const undoLeft = 3 - undoUsed;
    const remaining = G.turnDrawCount - G.turnPlayCount;
    const actions = el('div', { class: 'turn-actions' });
    if (G.turnPlayCount > 0) {
      actions.appendChild(el('button', {
        class: 'btn btn-sm btn-undo',
        text: `↩ 撤回（剩 ${undoLeft} 次）`,
        disabled: undoLeft <= 0 ? 'disabled' : false,
        onClick: () => client.moves.undoTurn(),
      }));
    }
    if (remaining <= 0) {
      actions.appendChild(el('button', {
        class: 'btn btn-sm btn-primary',
        text: '结束回合',
        onClick: () => client.moves.endTurn(),
      }));
    }
    return actions;
  };

  // 有待结算的刺客效果，且仅当前操作玩家可见并结算；其他玩家仅提示等待
  if (forced) {
    renderAssassinPanel(state);
    if (isActive) panel.appendChild(buildTurnActions());
    return;
  }

  panel.innerHTML = '';

  if (!isActive) {
    panel.appendChild(el('div', { class: 'empty-hint', text: '等待其他玩家行动...' }));
    return;
  }

  const me = G.players[playerID];
  const hand = Array.isArray(me.hand) ? me.hand : [];
  if (hand.length === 0) {
    panel.appendChild(el('div', { class: 'empty-hint', text: '本回合出牌已完成。' }));
    panel.appendChild(buildTurnActions());
    return;
  }

  if (selectedIndex == null || selectedIndex >= hand.length) {
    panel.appendChild(el('div', { class: 'empty-hint', text: `本回合还需打出 ${remaining} 张，请先点击一张手牌选择。` }));
    panel.appendChild(buildTurnActions());
    return;
  }

  const used = G.turnUsed;
  const others = ctx.playOrder.filter(id => id !== playerID);
  const play = (dest, target) => {
    client.moves.playCard(selectedIndex, dest, target);
    selectedIndex = null;
  };

  const row = (title, buttons) =>
    el('div', { class: 'dest-row' }, [
      el('span', { class: 'dest-title', text: title }),
      el('div', { class: 'dest-buttons' }, buttons),
    ]);

  panel.appendChild(el('div', { class: 'empty-hint', text: `已选：${getFamily(hand[selectedIndex].family).name}·${hand[selectedIndex].typeName}。选择出牌去向：` }));

  panel.appendChild(row('自己领地', [
    el('button', {
      class: 'btn btn-sm', disabled: used.own ? 'disabled' : false,
      text: used.own ? '已执行' : '打到自己领地',
      onClick: () => play('own'),
    }),
  ]));

  panel.appendChild(row('其他玩家领地', others.map(id =>
    el('button', {
      class: 'btn btn-sm', disabled: used.opponent ? 'disabled' : false,
      text: used.opponent ? `玩家 ${pLabel(id)}（已执行）` : `打到玩家 ${pLabel(id)} 领地`,
      onClick: () => play('opponent', id),
    }),
  )));

  panel.appendChild(row('餐桌', [
    el('button', {
      class: 'btn btn-sm btn-favored', disabled: used.table ? 'disabled' : false,
      text: used.table ? '已执行' : '打入得宠区',
      onClick: () => play('table', 'favored'),
    }),
    el('button', {
      class: 'btn btn-sm btn-disfavored', disabled: used.table ? 'disabled' : false,
      text: used.table ? '已执行' : '打入失宠区',
      onClick: () => play('table', 'disfavored'),
    }),
  ]));
  panel.appendChild(buildTurnActions());
}

function renderLog(G) {
  const container = $('#log');
  container.innerHTML = '';
  for (const line of G.log.slice(-12).reverse()) {
    container.appendChild(el('div', { class: 'log-line', text: line }));
  }
}

/**
 * 任务面板：显示当前玩家的餐桌 / 领地任务及其完成状态。
 * 实时状态基于客户端可见信息（playerView 后 G）预估；最终以结束结算为准。
 */
function renderTaskPanel(G, playerID) {
  const container = $('#task-panel');
  if (!container) return;
  const me = G.players[playerID];
  if (!me || !me.tasks) {
    container.style.display = 'none';
    container.innerHTML = '';
    return;
  }
  container.style.display = '';

  const items = [
    { label: '餐桌任务', task: getTask('table', me.tasks.table) },
    { label: '领地任务', task: getTask('territory', me.tasks.territory) },
  ];

  container.innerHTML = '';
  for (const { label, task } of items) {
    if (!task) continue;
    const done = task.check(G, playerID);
    container.appendChild(el('div', { class: `task-item ${done ? 'task-done' : ''}` }, [
      el('div', { class: 'task-head' }, [
        el('span', { class: 'task-label', text: label }),
        el('span', { class: 'task-status', text: done ? '得分+3' : '未完成' }),
      ]),
      el('div', { class: 'task-name', text: task.name }),
      el('div', { class: 'task-desc', text: task.desc }),
    ]));
  }
}

/**
 * 结算面板通用的「回到房间」按钮（点击后广播 backToLobby，全员退回大厅并清空本局）。
 * 所有游戏的结算界面统一复用，避免重复实现。
 */
function backToLobbyButton() {
  return el('button', {
    class: 'btn btn-primary go-back-lobby',
    text: '回到房间（开始新一局）',
    onClick: () => client.moves.backToLobby(),
  });
}

let gameoverScrolled = false; // 结算面板是否已自动滚动到位（每局仅滚动一次）

/** 本局结算面板首次出现时，自动把玩家视角移到顶部的结束面板。 */
function scrollToGameover(box) {
  if (gameoverScrolled) return;
  gameoverScrolled = true;
  // 等本帧 DOM 写入完成后再滚动，确保面板高度已确定
  requestAnimationFrame(() => {
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function taskDetails(G, ids, nicknames) {
  const header = el('tr', {}, ['玩家', '餐桌任务', '领地任务', '任务总分'].map(text =>
    el('th', { scope: 'col', text })));
  const rows = ids.map(id => {
    const { tasks } = G.players[id];
    const result = G.results.taskResults[id];
    return el('tr', {}, [
      el('th', { scope: 'row' }, [playerNameNode(id, nicknames)]),
      ...['table', 'territory'].map(category => {
        const task = getTask(category, tasks?.[category]);
        const done = result[category];
        return el('td', {}, [
          el('strong', { text: task?.name ?? '—' }),
          el('div', { class: 'cs-task-desc', text: task?.desc ?? '' }),
          el('small', { class: done ? 'cs-gain' : '', text: done ? '已完成 +3 分' : '未完成 0 分' }),
        ]);
      }),
      el('td', { text: result.score }),
    ]);
  });
  return el('table', { class: 'cs-task-table', 'aria-label': '各玩家任务得分' }, [
    el('thead', {}, [header]),
    el('tbody', {}, rows),
  ]);
}

function territoryDetails(G, ids, nicknames) {
  const { fates, territoryScores } = G.results;
  const columns = FAMILIES.map(f => {
    const fate = fates[f.id].fate;
    const sign = fate === 'favored' ? 1 : fate === 'disfavored' ? -1 : 0;
    return { family: f, fate, sign };
  });
  const header = el('tr', {}, [
    el('th', { scope: 'col', text: '玩家' }),
    ...columns.map(({ family, fate, sign }) => el('th', { scope: 'col' }, [
      el('span', { style: `color:${family.color}` }, [svgNode(family.iconSvg)]),
      family.name,
      el('small', { class: sign > 0 ? 'cs-gain' : sign < 0 ? 'cs-loss' : 'cs-neutral', text: fateLabel(fate).label }),
    ])),
    el('th', { scope: 'col', text: '领地总分' }),
  ]);
  const rows = ids.map(id => el('tr', {}, [
    el('th', { scope: 'row' }, [playerNameNode(id, nicknames)]),
    ...columns.map(({ family, sign }) => {
      const cards = G.players[id].territory.filter(card => card.family === family.id);
      const weight = cards.reduce((sum, card) => sum + (card.weight ?? 1), 0);
      const points = weight * sign;
      return el('td', {
        class: points > 0 ? 'cs-gain' : points < 0 ? 'cs-loss' : '',
        text: points > 0 ? `+${points}` : points,
        title: `${family.name} · ${cards.length} 张 · 权重 ${weight}`,
      });
    }),
    el('td', { text: territoryScores[id] }),
  ]));
  return el('table', { class: 'cs-territory-table', 'aria-label': '各玩家领地得分' }, [
    el('thead', {}, [header]),
    el('tbody', {}, rows),
  ]);
}

function showScoreDetails(title, sections) {
  const dialog = el('dialog', { class: 'cs-details', 'aria-labelledby': 'cs-detail-title' }, [
    el('header', {}, [
      el('h3', { id: 'cs-detail-title', text: title }),
      el('button', { type: 'button', text: '×', 'aria-label': '关闭', onClick: () => dialog.close() }),
    ]),
    el('div', { class: 'cs-detail-body' }, sections),
  ]);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  $('#gameover').appendChild(dialog);
  dialog.showModal();
}

function renderGameover(G) {
  const box = $('#gameover');
  if (!G.results) {
    box.style.display = 'none';
    box.innerHTML = '';
    gameoverScrolled = false;
    return;
  }
  const { scores, territoryScores, taskResults } = G.results;
  const nicknames = nicknameMap();
  const ids = Object.keys(scores).sort((a, b) => scores[b] - scores[a]);
  let rank = 0;
  const rows = ids.map((id, index) => {
    if (!index || scores[id] !== scores[ids[index - 1]]) rank = index + 1;
    const result = taskResults[id];
    const total = el('strong', { class: 'cs-total', text: `${scores[id]} 分` });
    if (justEnded) animateScore(total, scores[id]);
    return el('li', { class: `cs-standing${rank === 1 ? ' cs-winner' : ''}` }, [
      el('span', { class: 'cs-place', text: `第 ${rank} 名` }),
      playerNameNode(id, nicknames),
      el('span', { class: 'cs-points' }, ['领地分', el('b', { text: territoryScores[id] })]),
      el('span', { class: 'cs-points' }, ['任务分', el('b', { text: result.score })]),
      el('span', { class: 'cs-points cs-sum' }, ['总得分', total]),
    ]);
  });

  const detailButton = (title, buildSections) => el('button', {
    type: 'button', text: title, 'aria-haspopup': 'dialog',
    onClick: () => showScoreDetails(title, buildSections()),
  });
  const actions = el('div', { class: 'cs-actions' }, [
    detailButton('领地详情', () => [
      territoryDetails(G, ids, nicknames),
      el('p', { class: 'cs-rule', text: '贵族权重为 2，其他牌为 1。得宠加分，失宠扣分，中立计 0 分。' }),
    ]),
    detailButton('任务详情', () => [taskDetails(G, ids, nicknames)]),
  ]);
  box.style.display = 'block';
  box.replaceChildren(
    el('h2', { class: 'cs-ranking-title', text: '最终排名' }),
    el('ol', { class: 'cs-standings' }, rows),
    actions,
    backToLobbyButton(),
  );
  scrollToGameover(box);
}

function renderCourtisans(state) {
  if (!state) return;
  currentState = state;
  const { G, ctx, playerID } = state;
  justEnded = !!G.results && !prevEnded;
  prevEnded = !!G.results;
  const fates = computeFamilyFates(G.table);
  renderTable(G, ctx, playerID, fates);
  renderTaskPanel(G, playerID);
  // 有刺客待结算时禁用选牌
  const canPick = !G.ended && ctx.currentPlayer === playerID && !G.pendingAssassin;
  renderHand(G, playerID, canPick);
  renderPlayPanel(state);
  renderLog(G);
  renderGameover(G);
  // 刺客待结算：高亮触发区域并武装可移除牌（须在 DOM 全量重建后执行）
  armAssassinArea(state);
}

// ---------- Red7 渲染 ----------

/** Red7 卡牌文字标签（如「红7」）。 */
function red7CardLabel(card) {
  return `${card.colorName}${card.number}`;
}

/** 清空 Red7 的选中手牌与强制行动标记。 */
function resetRed7Selection() {
  selectedIndex = null;
  pendingPick = null;
  prevForcedAction = false;
}

/** 清空 Regicide 的选中手牌与强制行动标记。 */
function resetRegicideSelection() {
  rgSelected = [];
  prevRgForced = false;
}

/** 清空 Presages 的选中手牌与《梦》放置目标。 */
function resetPresagesSelection() {
  psSelected = null;
  psDreamTarget = '';
}

/** 重置与单局渲染相关的临时状态（进入房间 / 返回房间大厅时调用）。 */
function resetGameUIState() {
  discardMaAnimations();
  maPreviousLogs = null;
  maLatestState = null;
  maLineupIndex = null;
  maLineup = [];
  resetRed7Selection();
  resetRegicideSelection();
  resetPresagesSelection();
  resetTake6UI();
  splendorRenderer.reset();
  splendorFlights.reset();
  hideEndTurnHint();
  seenCardIds.clear();
  prevEnded = false;
  justEnded = false;
  prevCardLocations = new Map(); // 清空牌位置快照，新一局首次渲染不播放飞行动画
  gameoverScrolled = false; // 新一局允许结算面板再次自动滚动
}

/** Red7 卡牌节点：数字 + 颜色底；keyColor 用于关键牌脉冲特效（跟随当前规则色）。 */
function red7CardNode(card, { mini = false, selected = false, onClick = undefined, dimmed = false, key = false, keyColor = undefined, soft = false } = {}) {
  const color = RED7_COLORS[card.colorIndex];
  const cls = ['r7-card'];
  if (mini) cls.push('r7-card-mini');
  if (selected) cls.push('r7-card-selected');
  if (dimmed) cls.push('r7-card-dimmed');
  if (key) cls.push('r7-card-key');
  if (soft) cls.push('r7-card-soft');
  if (!onClick) cls.push('r7-card-static');
  const attrs = { class: cls.join(' '), style: `--c:${color.color}${key && keyColor ? `;--kc:${keyColor}` : ''}`, 'data-card-id': card.id };
  if (onClick) { attrs.role = 'button'; attrs.tabindex = '0'; attrs.onClick = onClick; }
  // 大卡右上角：数字 1/3/5/7 为特效牌，显示小闪电标记
  const kids = [
    el('div', { class: 'r7-num', text: String(card.number) }),
    el('div', { class: 'r7-color', text: card.colorName }),
  ];
  if (!mini && [1, 3, 5, 7].includes(card.number)) {
    kids.push(el('div', { class: 'r7-card-fx-badge', title: '数字特效牌' }, [
      svgNode(PRESAGES_TIMING_ICONS.lightning),
    ]));
  }
  // key 牌：嵌套流光元素（外层 mask 固定裁剪边框，内层 transform 移动光带，GPU 加速）
  if (key) {
    kids.push(el('div', { class: 'r7-key-sheen-wrap' }, [
      el('div', { class: 'r7-key-sheen' }),
    ]));
  }
  return el('div', attrs, kids);
}

/** 画布区：当前生效规则牌 + 7 种颜色规则一览（当前高亮）+ 弃牌堆历史。 */
function renderRed7RuleArea(G) {
  const container = $('#table');
  const canvasOpen = container.querySelector('.r7-canvas')?.open ?? false;
  const previousRules = container.querySelector('.r7-rule-list');
  const rulesOpen = previousRules?.open ?? (previousRules?.dataset.mobileOpen === 'true');
  container.innerHTML = '';
  const rule = RED7_COLORS[G.ruleColorIndex];

  // 区域标题：画布区
  container.appendChild(el('div', { class: 'section-label section-label-canvas' }, [
    el('span', { text: '画布区/规则区' }),
    el('span', { class: 'section-label-sub', text: '弃牌到此改变规则' }),
  ]));

  // 当前生效规则
  const curKids = [
    el('div', { class: 'r7-rule-chip', style: `--c:${rule.color}` }, [
      el('span', { class: 'r7-rule-color', text: rule.name }),
    ]),
    el('div', { class: 'r7-rule-text', text: `${rule.name}规则：${rule.rule}` }),
  ];
  container.appendChild(el('div', { class: 'r7-rule', style: `--c:${rule.color}` }, curKids));

  // 7 种颜色规则一览（当前规则高亮）
  const rules = el('div', { class: 'r7-rules' }, RED7_COLORS.map((c, i) => {
    const active = i === G.ruleColorIndex;
    return el('div', {
      class: `r7-rule-card ${active ? 'r7-rule-card-active' : ''}`,
      style: `--c:${c.color}`,
    }, [
      el('span', { class: 'r7-rule-card-name', text: c.name }),
      el('span', { class: 'r7-rule-card-desc', text: c.rule }),
    ]);
  }));
  const comparisonHint = el('div', { class: 'r7-rule-hint' }, [
    el('span', { text: '比较卡牌：点数 7 最大、1 最小；点数相等则比颜色，红最大、紫最小。' }),
  ]);
  if (red7MobileLayout.matches) {
    container.appendChild(el('details', { class: 'r7-rule-list', open: rulesOpen }, [
      el('summary', { class: 'r7-disclosure-toggle', text: '七色规则一览' }),
      rules,
      comparisonHint,
    ]));
  } else {
    container.append(
      el('div', { class: 'r7-rule-list', 'data-mobile-open': String(rulesOpen) }, [rules]),
      comparisonHint,
    );
  }

  // 默认收起画布弃牌堆，重绘时保留玩家的展开状态。
  container.appendChild(el('details', { class: 'r7-canvas', open: canvasOpen }, [
    el('summary', { class: 'r7-disclosure-toggle', text: '画布弃牌' }),
    G.canvas.length === 0
      ? el('span', { class: 'empty-hint', text: '尚未弃牌，当前为初始规则' })
      : el('div', { class: 'r7-canvas-cards' }, G.canvas.map((c, i) => {
          const isActive = i === G.canvas.length - 1;
          return red7CardNode(c, { mini: true, soft: !isActive });
        })),
  ]));
}

/** 各玩家调色盘：淘汰置灰、当前回合高亮、优胜标记。 */
function renderRed7Players(G, ctx, playerID) {
  const container = $('#players');
  container.innerHTML = '';
  // 区域标题：调色盘
  container.appendChild(el('div', { class: 'section-label section-label-palette' }, [
    el('span', { text: '调色盘' }),
    el('span', { class: 'section-label-sub', text: '打出到此参与优胜判定' }),
  ]));
  const winners = computeWinningIds(G);
  const nicknames = nicknameMap();
  for (const id of G.playOrder) {
    const p = G.players[id];
    const isMe = id === playerID;
    const eliminated = p.eliminated;
    const isCurrent = !G.ended && !eliminated && id === ctx.currentPlayer;
    const winning = !eliminated && winners.includes(id);
    const cls = ['territory', 'r7-palette'];
    if (isMe) cls.push('me');
    if (isCurrent) cls.push('active');
    if (eliminated) cls.push('r7-eliminated');
    // 回合状态角标文案：仅标记当前回合玩家，自己→轮到你了，他人→该玩家行动中
    let turnText = '';
    if (isCurrent) {
      turnText = isMe ? '轮到你了' : '该玩家行动中';
    }
    const handCount = Array.isArray(p.hand) ? p.hand.length : p.hand;
    const rightKids = [el('span', { class: 'r7-hand-count' }, [
      el('span', { class: 'r7-hand-label', text: '手牌 ' }),
      el('span', { text: `${handCount} 张` }),
    ])];
    if (eliminated) rightKids.push(el('span', { class: 'r7-badge r7-badge-out', text: '已出局' }));
    else if (winning) rightKids.push(el('span', { class: 'r7-badge r7-badge-win', text: '优胜' }));
    const headKids = [
      el('span', { class: 'territory-name' }, [playerNameNode(id, nicknames, { me: isMe })]),
      el('span', { class: 'r7-head-right' }, rightKids),
    ];
    container.appendChild(el('div', { class: cls.join(' '), 'data-turn-text': turnText }, [
      ...(isCurrent ? [turnClock()] : []),
      el('div', { class: 'territory-head' }, headKids),
      el('div', { class: 'territory-cards' },
        p.palette.length === 0
          ? [el('span', { class: 'empty-hint', text: '调色盘为空' })]
          : (() => {
              const effRule = effectiveRuleIndex(G);
              const keyIds = new Set(ruleKeyCards(effRule, p.palette).map((k) => k.id));
              const keyColor = RED7_COLORS[effRule].color;
              return p.palette.map((c) => {
                const isKey = !eliminated && keyIds.has(c.id);
                return red7CardNode(c, { mini: true, dimmed: eliminated, key: isKey, keyColor, soft: !eliminated && !isKey });
              });
            })(),
      ),
    ]));
  }
}

/** 手牌：仅当前回合玩家可点选。 */
function renderRed7Hand(G, playerID, isMyTurn) {
  const container = $('#hand');
  container.innerHTML = '';
  // 手牌区标题右侧小字：摸牌堆剩余张数
  const handLabel = document.querySelector('.section-label-hand');
  if (handLabel) {
    handLabel.innerHTML = '';
    handLabel.appendChild(el('span', { text: '手牌区' }));
    handLabel.appendChild(el('span', { class: 'section-label-sub', style: 'margin-left: auto;', text: `摸牌堆 ${G.deck} 张` }));
  }
  const me = G.players[playerID];
  if (!me || !Array.isArray(me.hand)) {
    container.appendChild(el('div', { class: 'r7-hint', text: '等待其他玩家行动...' }));
    return;
  }
  if (me.hand.length === 0) {
    container.appendChild(el('div', { class: 'r7-hint', text: isMyTurn ? '手牌已空，回合开始将自动出局' : '手牌为空' }));
    return;
  }
  me.hand.forEach((card, idx) => {
    container.appendChild(red7CardNode(card, {
      selected: selectedIndex === idx,
      onClick: isMyTurn ? () => {
        // 统一「点击选中 → 在行动面板确认」：mustPlay 也先选中，由 tip 框内的按钮确认
        selectedIndex = (selectedIndex === idx ? null : idx);
        updateHandSelection('r7-card-selected', [selectedIndex]);
        renderRed7PlayPanel(currentState);
      } : undefined,
    }));
  });
}

/** Red7 结束回合：未处于优胜时需二次确认，避免误点直接出局。 */
function red7EndTurn(G, playerID) {
  const winning = computeWinningIds(G).includes(playerID);
  if (!winning && !window.confirm('你当前不在优胜状态，结束回合将被淘汰。确定结束回合吗？')) return;
  client.moves.endTurn();
  resetRed7Selection();
}

/** Red7「撤回」按钮行：本回合已有操作时显示（每人每局最多 3 次）。 */
function red7UndoRow(G, playerID) {
  if (!(G.turnPlayed || G.turnDiscarded)) return null;
  const used = (G.undoCount && G.undoCount[playerID]) || 0;
  const left = Math.max(0, 3 - used);
  return el('div', { class: 'turn-actions' }, [
    el('button', {
      class: 'btn btn-sm btn-undo',
      text: `↩ 撤回（剩 ${left} 次）`,
      disabled: left <= 0 ? 'disabled' : false,
      title: '撤回本回合已打出的牌、弃牌与规则变化',
      onClick: () => { client.moves.undoTurn(); resetRed7Selection(); },
    }),
  ]);
}

/** 进阶规则待结算面板：打出1（选其他玩家牌）或打出7（弃自己调色盘牌）。 */
function renderRed7PendingPanel(state) {
  const { G, playerID } = state;
  const panel = $('#play-panel');
  panel.innerHTML = '';
  const nicknames = nicknameMap();
  const pending = G.pending;

  if (pending.type === 'action1') {
    panel.appendChild(el('div', { class: 'r7-hint r7-hint-forced', text: '打出 1：选择其他玩家调色盘中的 1 张牌（置于抽牌堆顶部）。' }));
    const others = G.playOrder.filter(
      (id) => id !== playerID && !G.players[id].eliminated && G.players[id].palette.length > 0,
    );
    for (const id of others) {
      const palette = G.players[id].palette;
      panel.appendChild(el('div', { class: 'dest-row' }, [
        el('span', { class: 'dest-title' }, [playerNameNode(id, nicknames)]),
        el('div', { class: 'dest-buttons' }, palette.map((card, idx) => {
          const picked = pendingPick && pendingPick.type === 'action1'
            && pendingPick.targetPlayerID === id && pendingPick.paletteIndex === idx;
          return red7CardNode(card, {
            mini: true,
            selected: picked,
            onClick: () => {
              pendingPick = { type: 'action1', targetPlayerID: id, paletteIndex: idx };
              renderRed7PendingPanel(currentState);
            },
          });
        })),
      ]));
    }
    // 选中后显示「移除」确认按钮
    if (pendingPick && pendingPick.type === 'action1') {
      panel.appendChild(el('div', { class: 'dest-row' }, [
        el('button', {
          class: 'btn btn-sm btn-primary r7-action-play',
          text: '移除',
          onClick: () => {
            client.moves.resolveAction1(pendingPick.targetPlayerID, pendingPick.paletteIndex);
            pendingPick = null;
          },
        }),
      ]));
    }
  } else if (pending.type === 'action7') {
    panel.appendChild(el('div', { class: 'r7-hint r7-hint-forced', text: '打出 7：弃置 1 张调色盘中的牌（不含本张 7）到画布。' }));
    const me = G.players[playerID];
    const candidates = me.palette
      .map((card, idx) => ({ card, idx }))
      .filter(({ card }) => card.id !== pending.cardId);
    panel.appendChild(el('div', { class: 'dest-buttons' }, candidates.map(({ card, idx }) => {
      const picked = pendingPick && pendingPick.type === 'action7' && pendingPick.paletteIndex === idx;
      return red7CardNode(card, {
        mini: true,
        selected: picked,
        onClick: () => {
          pendingPick = { type: 'action7', paletteIndex: idx };
          renderRed7PendingPanel(currentState);
        },
      });
    })));
    // 选中后显示「弃置到画布」确认按钮（本次弃置也可能触发摸牌）
    if (pendingPick && pendingPick.type === 'action7') {
      panel.appendChild(el('div', { class: 'dest-row' }, [
        el('button', {
          class: 'btn btn-sm btn-primary r7-action-play',
          text: '弃置到画布',
          onClick: () => {
            client.moves.resolveAction7(pendingPick.paletteIndex);
            pendingPick = null;
          },
        }),
      ]));
    }
  }

  // 待结算状态下仍可撤回本回合操作（会撤销触发特效的那次出牌）
  const undoRow = red7UndoRow(G, playerID);
  if (undoRow) panel.appendChild(undoRow);
}

/**
 * 新手提示：选中手牌后，预览「打出到调色盘 / 弃置到画布」两种行动的规则效果。
 * 展示数字特效（1/3/5/7）与额外行动、规则切换详情、特殊摸牌判定。
 */
function renderRed7ActionPreview(panel, state, card) {
  const { G, playerID } = state;
  const me = G.players[playerID];
  const canPlay = !G.turnPlayed || G.mustPlay;
  const canDiscard = !G.turnDiscarded && !G.mustPlay;
  const paletteCount = me.palette.length;
  // playerView 后 deck 为张数（数字）
  const deckCount = typeof G.deck === 'number' ? G.deck : 0;

  // —— 打出到调色盘：数字特效 / 额外行动 ——
  const playLines = [];
  if (canPlay) {
    if (card.number === 1) {
      const hasTarget = G.playOrder.some(
        (id) => id !== playerID && !G.players[id].eliminated && G.players[id].palette.length > 0,
      );
      playLines.push(hasTarget
        ? el('div', { class: 'r7-preview-line r7-preview-fx', text: '触发数字1特效：须选其他玩家调色盘中的 1 张牌，置于摸牌堆顶。' })
        : el('div', { class: 'r7-preview-line', text: '数字1特效：其他玩家调色盘均无牌，无实际效果。' }));
    } else if (card.number === 3) {
      playLines.push(deckCount > 0
        ? el('div', { class: 'r7-preview-line r7-preview-fx', text: '触发数字3特效：额外摸 1 张牌。' })
        : el('div', { class: 'r7-preview-line', text: '数字3特效：摸牌堆已空，无法摸牌。' }));
    } else if (card.number === 5) {
      playLines.push(me.hand.length - 1 > 0
        ? el('div', { class: 'r7-preview-line r7-preview-fx', text: '触发数字5特效：额外行动，必须继续打出 1 张牌。' })
        : el('div', { class: 'r7-preview-line', text: '数字5特效：打出后已无手牌，无需续打。' }));
    } else if (card.number === 7) {
      playLines.push(paletteCount > 0
        ? el('div', { class: 'r7-preview-line r7-preview-fx', text: '触发数字7特效：须弃置调色盘中 1 张牌（不含本张）到画布改规则。' })
        : el('div', { class: 'r7-preview-line', text: '数字7特效：调色盘无其他牌，无实际效果。' }));
    } else {
      playLines.push(el('div', { class: 'r7-preview-line', text: `数字${card.number}无特效，打出后不触发额外行动。` }));
    }
  } else {
    playLines.push(el('div', { class: 'r7-preview-line', text: '本回合已打出过，每回合限 1 次。' }));
  }

  // —— 弃置到画布：规则切换详情 / 特殊摸牌 ——
  const discardLines = [];
  if (canDiscard) {
    const rule = RED7_COLORS[card.colorIndex];
    discardLines.push(el('div', { class: 'r7-preview-line', text: `规则切换为「${rule.name}：${rule.rule}」。` }));
    if (card.number > paletteCount) {
      discardLines.push(deckCount > 0
        ? el('div', { class: 'r7-preview-line r7-preview-draw', text: `触发特殊摸牌：点数 ${card.number} > 调色盘 ${paletteCount} 张 → 摸 1 张牌。` })
        : el('div', { class: 'r7-preview-line', text: `点数 ${card.number} > 调色盘 ${paletteCount} 张，但摸牌堆已空，无法摸牌。` }));
    } else {
      discardLines.push(el('div', { class: 'r7-preview-line', text: `点数 ${card.number} ≤ 调色盘 ${paletteCount} 张，不满足特殊摸牌条件。` }));
    }
  } else {
    discardLines.push(el('div', { class: 'r7-preview-line', text: '本回合已弃牌到画布，每回合限 1 次。' }));
  }

  // 特效提示文案：打出 1/3/5/7 触发特效、弃置点数大于调色盘数触发摸牌
  const playTriggers = [1, 3, 5, 7].includes(card.number);
  const discardDraw = card.number > paletteCount && deckCount > 0;

  // 操作回调（点击即执行，按钮文案已提示将触发的特效）
  const play = () => { client.moves.playCard(selectedIndex); resetRed7Selection(); };
  const discard = () => { client.moves.discardToCanvas(selectedIndex); resetRed7Selection(); };
  const end = () => red7EndTurn(G, playerID);

  // 建议结束回合（结束回合按钮高亮引导）
  const winning = computeWinningIds(G).includes(playerID);
  const noMoreOps = G.turnPlayed && G.turnDiscarded && !G.mustPlay;
  const suggestEnd = !G.mustPlay && (winning || noMoreOps);

  const previewSection = (title, ok, lines, btn) => el('div', {
    class: `r7-tip-section ${ok ? '' : 'r7-tip-section-off'}`,
  }, [
    el('div', { class: 'r7-preview-title' }, [
      el('span', { text: title }),
      el('span', { class: `r7-preview-state ${ok ? 'r7-preview-state-ok' : 'r7-preview-state-off'}`, text: ok ? '可用' : '不可用' }),
    ]),
    ...lines,
    btn,
  ]);

  // 合并为单个「游戏小tip」卡片：头部 + 两个行动小节（内含对应操作按钮）+ 底部结束回合
  panel.appendChild(el('div', {
    class: 'r7-tip',
    style: `--c:${RED7_COLORS[card.colorIndex].color}`,
  }, [
    el('div', { class: 'r7-tip-head', text: `游戏小tip · ${red7CardLabel(card)}` }),
    el('div', { class: 'r7-tip-body' }, [
      previewSection('打出到调色盘', canPlay, playLines, el('button', {
        class: 'btn btn-sm btn-primary r7-action-play',
        text: G.mustPlay ? '确认打出' : playTriggers ? '打出到调色盘（可触发特效）' : '打出到调色盘',
        disabled: canPlay ? false : 'disabled', onClick: play,
      })),
      previewSection('弃置到画布', canDiscard, discardLines, el('button', {
        class: 'btn btn-sm btn-primary r7-action-play',
        text: discardDraw ? '弃置到画布（可摸1张牌）' : '弃置到画布',
        disabled: canDiscard ? false : 'disabled', onClick: discard,
      })),
    ]),
    el('div', { class: 'r7-tip-foot' }, [
      el('button', {
        class: `btn btn-sm btn-primary ${suggestEnd ? 'btn-end-suggest' : ''}`,
        text: '结束回合', disabled: G.mustPlay ? 'disabled' : false, onClick: end,
      }),
    ]),
  ]));
}

/** 行动面板：打出到调色盘 / 弃置到画布 / 结束回合；超出使用次数或未选牌则置灰；含进阶规则待结算与「必须继续打」。 */
function renderRed7PlayPanel(state) {
  const { G, ctx, playerID } = state;
  const panel = $('#play-panel');
  panel.innerHTML = '';

  // 强制行动（打出 5 须续打 / 打出 1、7 待结算）：面板脉冲强调，并在出现时自动滚动定位
  const forced = !G.ended && ctx.currentPlayer === playerID && !!(G.pending || G.mustPlay);
  panel.classList.toggle('panel-forced', forced);
  if (forced && !prevForcedAction) {
    requestAnimationFrame(() => panel.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
  prevForcedAction = forced;

  if (G.results) {
    hideEndTurnHint();
    return;
  }

  const isMyTurn = ctx.currentPlayer === playerID;

  // 闲置 5 秒提示结束回合：当前回合玩家已处于优胜，且当前可合法结束回合
  //（无待结算效果、无「必须续打」，与 endTurn 的服务端校验保持一致）
  const winningNow = isMyTurn && !G.pending && !G.mustPlay
    && computeWinningIds(G).includes(playerID);
  if (winningNow) {
    if (!endTurnHintTimer) {
      endTurnHintTimer = setTimeout(() => showEndTurnHint('你已处于优胜状态，是否结束回合？'), 5000);
    }
  } else {
    hideEndTurnHint();
  }

  if (!isMyTurn) {
    panel.appendChild(el('div', { class: 'r7-hint', text: '等待其他玩家行动...' }));
    return;
  }

  // 进阶规则：待结算效果
  if (G.pending) {
    renderRed7PendingPanel(state);
    return;
  }

  const me = G.players[playerID];
  const hand = Array.isArray(me.hand) ? me.hand : [];
  const played = G.turnPlayed;
  const discarded = G.turnDiscarded;
  const mustPlay = G.mustPlay;

  const hasSel = selectedIndex != null && selectedIndex < hand.length;

  // 建议结束回合：已处于优胜，或本回合打出/弃置次数均已用完（仅剩结束回合可操作）
  const winning = computeWinningIds(G).includes(playerID);
  const noMoreOps = played && discarded && !mustPlay;
  const suggestEnd = !mustPlay && (winning || noMoreOps);

  // 提示文案：mustPlay 下提示必须续打；普通状态下区分未选牌 / 已选牌 / 无操作
  let hint;
  if (mustPlay) {
    hint = hasSel
      ? `已选：${red7CardLabel(hand[selectedIndex])}。点击「确认打出」继续。`
      : '打出 5：必须继续打出 1 张牌，请先点击选择一张手牌。';
  } else if (noMoreOps) {
    hint = null; // 无可用操作次数时不再提示选牌（下方有结束回合引导）
  } else if (hand.length === 0) {
    hint = '手牌已空，可结束回合。';
  } else if (!hasSel) {
    hint = '请先点击选择一张手牌。';
  } else {
    hint = `已选：${red7CardLabel(hand[selectedIndex])}。`;
  }

  if (hint) panel.appendChild(el('div', { class: `r7-hint ${mustPlay ? 'r7-hint-forced' : ''}`, text: hint }));

  // 建议结束回合的引导提示
  if (suggestEnd) {
    const tip = noMoreOps
      ? '本回合已无其他可用操作，点击「结束回合」进入下一位玩家。'
      : '你已处于优胜状态，点击「结束回合」保住领先。';
    panel.appendChild(el('div', { class: 'r7-hint r7-hint-suggest', text: tip }));
  }

  if (hasSel && !noMoreOps) {
    // 选中手牌：tip 框内展示两种行动的规则效果预览与对应操作按钮（含结束回合）
    renderRed7ActionPreview(panel, state, hand[selectedIndex]);
  } else if (!mustPlay) {
    // 未选牌或已无其他操作：保留「结束回合」按钮（不依赖选牌）
    panel.appendChild(el('div', { class: 'dest-row' }, [
      el('button', {
        class: `btn btn-sm btn-primary ${suggestEnd ? 'btn-end-suggest' : ''}`,
        text: '结束回合',
        onClick: () => red7EndTurn(G, playerID),
      }),
    ]));
  }

  // 本回合已有操作时提供「撤回」（每人每局最多 3 次）
  const undoRow = red7UndoRow(G, playerID);
  if (undoRow) panel.appendChild(undoRow);
}

/** 结算：仅显示获胜者。 */
function renderRed7Gameover(G) {
  const box = $('#gameover');
  if (!G.results) {
    box.style.display = 'none';
    box.innerHTML = '';
    gameoverScrolled = false;
    return;
  }
  const nicknames = nicknameMap();
  box.style.display = 'block';
  box.innerHTML = '';
  box.appendChild(el('h2', { text: '本轮结束' }));
  box.appendChild(el('p', { class: 'go-summary' }, [
    el('span', { text: '获胜者：' }),
    ...G.results.winners.flatMap((w, i) => (i === 0
      ? [playerNameNode(w, nicknames)]
      : [el('span', { text: '、' }), playerNameNode(w, nicknames)])),
  ]));
  box.appendChild(backToLobbyButton());
  scrollToGameover(box);
}

/** Red7 统一渲染。 */
function renderRed7(state) {
  if (!state) return;
  currentState = state;
  const { G, ctx, playerID } = state;
  const taskPanel = $('#task-panel');
  if (taskPanel) taskPanel.style.display = 'none';
  renderRed7RuleArea(G);
  renderRed7Players(G, ctx, playerID);
  renderRed7Hand(G, playerID, !G.ended && ctx.currentPlayer === playerID && !G.pending);
  renderRed7PlayPanel(state);
  renderLog(G);
  renderRed7Gameover(G);
}

// ---------- Regicide 渲染 ----------

/** Regicide 卡牌文字标签。 */
function rgCardLabel(card) {
  return card.isJoker ? '小丑' : `${card.suitName}${card.rank}`;
}

/** Regicide 卡牌节点：点数 + 花色（mini 用于弃牌堆 / 战利品）。 */
function rgCardNode(card, { mini = false, selected = false, dimmed = false, onClick = undefined } = {}) {
  const cls = ['rg-card'];
  if (mini) cls.push('rg-card-mini');
  if (selected) cls.push('rg-card-selected');
  if (dimmed) cls.push('rg-card-dimmed');
  if (card.isJoker) cls.push('rg-card-joker');
  if (!onClick) cls.push('rg-card-static');
  const attrs = { class: cls.join(' '), style: `--c:${card.color || '#777'}`, 'data-card-id': card.id };
  if (onClick) { attrs.role = 'button'; attrs.tabindex = '0'; attrs.onClick = onClick; }
  const kids = card.isJoker
    ? [el('div', { class: 'rg-num', text: '🃏' }), el('div', { class: 'rg-suit', text: '小丑' })]
    : [el('div', { class: 'rg-num', text: card.rank }), el('div', { class: 'rg-suit', text: `${card.symbol} ${card.suitName}` })];
  return el('div', attrs, kids);
}

/** 客户端预估本回合打出所选牌的总伤害（免疫只挡技能不挡伤害 + 梅花双倍），与服务端逻辑一致。 */
function rgPreviewDamage(G, cards) {
  if (!G.enemy) return 0;
  const immune = G.jokerUsed ? null : G.enemy.suit;
  let damage = 0;
  let hasClub = false;
  for (const c of cards) {
    if (c.isJoker) continue;
    damage += rgDiscardValue(c); // 免疫花色伤害仍计入；Boss 牌按承伤计值（J10/Q15/K20）
    if (c.suit === 'club' && c.suit !== immune) hasClub = true; // 梅花技能被免疫则不翻倍
  }
  return hasClub ? damage * 2 : damage;
}

/**
 * Regicide 花色技能看板：4 花色一览，标注
 * - 免疫：当前敌人同花色（技能不发动，伤害仍计入）；小丑打出后显示「免疫解除」
 * - 将触发：当前已选中手牌包含该花色
 * - 护盾生效：♠ 护盾累计值（直到该敌人被击败）
 */
function rgSuitBoard(G, playerID) {
  const shortDesc = {
    heart: '弃牌堆恢复牌到酒馆底',
    diamond: '玩家们顺时针轮流摸牌',
    club: '本回合伤害 ×2',
    spade: '累计护盾抵御反击',
  };
  // 当前选中手牌包含的花色（用于「将触发」提示）
  const me = G.players[playerID];
  const myHand = me && Array.isArray(me.hand) ? me.hand : [];
  const selectedSuits = new Set(
    rgSelected
      .filter((i) => i < myHand.length)
      .map((i) => myHand[i])
      .filter((c) => !c.isJoker)
      .map((c) => c.suit),
  );
  const enemySuit = G.enemy ? G.enemy.suit : null;

  return el('div', { class: 'rg-suits' },
    RG_SUITS.map((s) => {
      const badges = [];
      if (enemySuit === s.id) {
        badges.push(G.jokerUsed
          ? el('span', { class: 'rg-badge rg-badge-free', text: '免疫解除' })
          : el('span', { class: 'rg-badge rg-badge-immune', text: '免疫技能' }));
      }
      if (selectedSuits.has(s.id)) {
        badges.push(el('span', { class: 'rg-badge rg-badge-active', text: '将触发' }));
      }
      if (s.id === 'spade' && (G.shield || 0) > 0) {
        badges.push(el('span', { class: 'rg-badge rg-badge-shield', text: `护盾 ${G.shield}` }));
      }
      return el('div', { class: 'rg-suit-item', style: `--c:${s.color}` }, [
        el('span', { class: 'rg-suit-symbol', text: s.symbol }),
        el('span', { class: 'rg-suit-info' }, [
          el('span', { class: 'rg-suit-name', text: `${s.name} · ${s.ability.split('：')[0]}` }),
          el('span', { class: 'rg-suit-desc', text: shortDesc[s.id] }),
        ]),
        badges.length ? el('span', { class: 'rg-suit-badges' }, badges) : null,
      ].filter(Boolean));
    }));
}

/** Regicide 战场：当前敌人（血量 / 攻击 / 免疫 / 护盾）+ 花色技能看板 + 牌堆信息 + 战利品。 */
function renderRegicideTable(G, playerID) {
  const container = $('#table');
  container.innerHTML = '';

  container.appendChild(el('div', { class: 'section-label section-label-canvas' }, [
    el('span', { text: '战场' }),
    el('span', { class: 'section-label-sub', text: '击败敌人，或承受其反击' }),
  ]));

  // 当前敌人
  if (G.enemy) {
    const e = G.enemy;
    const hpPct = Math.max(0, Math.round((e.hp / e.maxHp) * 100));
    const nextDmg = Math.max(0, e.attack - (G.shield || 0));
    container.appendChild(el('div', { class: 'rg-enemy', style: `--c:${e.color}` }, [
      rgCardNode(e, {}),
      el('div', { class: 'rg-enemy-stats' }, [
        el('div', { class: 'rg-enemy-name', text: `${e.suitName} ${e.rank}` }),
        el('div', { class: 'rg-hpbar' }, [el('div', { class: 'rg-hp-fill', style: `width:${hpPct}%` })]),
        el('div', { class: 'rg-enemy-line', text: `血量 ${e.hp}/${e.maxHp}` }),
        el('div', { class: 'rg-enemy-line', text: `伤害：${nextDmg} 点（攻击 ${e.attack} − 护盾 ${G.shield || 0}）` }),
        el('div', { class: 'rg-enemy-badges' }, [
          G.jokerUsed
            ? el('span', { class: 'rg-badge rg-badge-free', text: '小丑：免疫已解除' })
            : el('span', { class: 'rg-badge rg-badge-immune', text: `免疫 ${e.suitName} 技能` }),
          (G.shield || 0) > 0 ? el('span', { class: 'rg-badge rg-badge-shield', text: `♠ 护盾 ${G.shield}` }) : null,
        ].filter(Boolean)),
      ]),
    ]));
  } else if (!G.ended) {
    container.appendChild(el('div', { class: 'empty-hint', text: '等待敌人登场…' }));
  }

  // 花色技能看板：免疫花色 / 当前选中触发 / 护盾生效
  container.appendChild(rgSuitBoard(G, playerID));

  // 牌堆信息行：城堡 / 酒馆 / 弃牌堆（公开信息；弃牌堆仅展示最新 10 张）
  const c = G.castle || {};
  const discardAll = G.discard || [];
  const discardTop = discardAll.slice(-10);
  container.appendChild(el('div', { class: 'rg-piles' }, [
    el('div', { class: 'rg-pile' }, [
      el('span', { class: 'rg-pile-title', text: '城堡牌堆' }),
      el('span', { class: 'rg-pile-body' }, [
        el('span', { class: 'rg-badge rg-badge-rank', text: `J×${c.J || 0}` }),
        el('span', { class: 'rg-badge rg-badge-rank', text: `Q×${c.Q || 0}` }),
        el('span', { class: 'rg-badge rg-badge-rank', text: `K×${c.K || 0}` }),
      ]),
    ]),
    el('div', { class: 'rg-pile' }, [
      el('span', { class: 'rg-pile-title', text: '酒馆牌堆' }),
      el('span', { class: 'rg-pile-body', text: `${G.tavern} 张` }),
    ]),
    el('div', { class: 'rg-pile' }, [
      el('span', { class: 'rg-pile-title', text: `弃牌堆（${discardAll.length} 张）` }),
      el('span', { class: 'rg-pile-body' }, [
        ...(discardAll.length > discardTop.length ? [el('span', { class: 'rg-pile-count', text: '…' })] : []),
        ...discardTop.map((cd) => rgCardNode(cd, { mini: true })),
        ...(discardTop.length ? [] : [el('span', { class: 'empty-hint', text: '空' })]),
      ]),
    ]),
  ]));

  // 战利品：已击败的敌人
  container.appendChild(el('div', { class: 'rg-slain' }, [
    el('span', { class: 'rg-pile-title', text: `已击败 ${G.slain.length}/12` }),
    el('span', { class: 'rg-pile-body' },
      G.slain.length
        ? G.slain.map((e2) => rgCardNode(e2, { mini: true, dimmed: true }))
        : [el('span', { class: 'empty-hint', text: '尚无战果' })]),
  ]));
}

/** Regicide 玩家区：手牌张数、回合高亮、结算状态角标。 */
function renderRegicidePlayers(G, ctx, playerID) {
  const container = $('#players');
  container.innerHTML = '';
  container.appendChild(el('div', { class: 'section-label section-label-palette' }, [
    el('span', { text: '玩家' }),
    el('span', { class: 'section-label-sub', text: '合作击败全部敌人' }),
  ]));
  const nicknames = nicknameMap();
  for (const id of G.playOrder) {
    const p = G.players[id];
    const isMe = id === playerID;
    const isCurrent = !G.ended && id === ctx.currentPlayer;
    const handCount = Array.isArray(p.hand) ? p.hand.length : p.hand;
    const cls = ['territory', 'rg-player'];
    if (isMe) cls.push('me');
    if (isCurrent) cls.push('active');
    // 回合状态角标文案：仅标记当前回合玩家
    let turnText = '';
    if (isCurrent) turnText = isMe ? '轮到你了' : '该玩家行动中';
    const rightKids = [el('span', { class: 'rg-hand-count', text: `手牌 ${handCount}/${G.handLimit} 张` })];
    if (G.pending && G.pending.type === 'damage' && G.pending.playerID === id) {
      rightKids.push(el('span', { class: 'rg-badge rg-badge-damage', text: '承受伤害中' }));
    } else if (G.pending && G.pending.type === 'chooseNext' && G.pending.playerID === id) {
      rightKids.push(el('span', { class: 'rg-badge rg-badge-free', text: '指定下一位中' }));
    } else if (isCurrent && handCount === 0) {
      rightKids.push(el('span', { class: 'rg-badge rg-badge-damage', text: '空手被迫跳过' }));
    }
    container.appendChild(el('div', { class: cls.join(' '), 'data-turn-text': turnText }, [
      ...(isCurrent ? [turnClock()] : []),
      el('div', { class: 'territory-head' }, [
        el('span', { class: 'territory-name' }, [playerNameNode(id, nicknames, { me: isMe })]),
        el('span', { class: 'r7-head-right' }, rightKids),
      ]),
      el('div', { class: 'territory-cards' }, [
        el('span', { class: 'empty-hint', text: isCurrent ? '正在行动…' : '等待行动' }),
      ]),
    ]));
  }
}

/** Regicide 手牌：连招多选；承伤结算时复用多选来挑选弃牌。 */
function renderRegicideHand(G, playerID, isMyTurn) {
  const container = $('#hand');
  container.innerHTML = '';
  // 手牌区标题：附加手牌上限提示
  const handLabel = document.querySelector('.section-label-hand');
  if (handLabel) {
    handLabel.innerHTML = '';
    handLabel.appendChild(el('span', { text: '手牌区' }));
    handLabel.appendChild(el('span', {
      class: 'section-label-sub', style: 'margin-left: auto;',
      text: `手牌上限 ${G.handLimit} · 酒馆 ${G.tavern} 张`,
    }));
  }
  const me = G.players[playerID];
  if (!me || !Array.isArray(me.hand)) {
    container.appendChild(el('div', { class: 'rg-hint', text: '等待其他玩家行动...' }));
    return;
  }
  if (me.hand.length === 0) {
    container.appendChild(el('div', {
      class: 'rg-hint',
      text: isMyTurn ? '手牌为空：本回合被迫跳过并承受伤害' : '手牌为空',
    }));
    return;
  }
  // 当前敌人的免疫花色（小丑已用则解除）：该花色手牌置灰
  const immuneSuit = G.enemy && !G.jokerUsed ? G.enemy.suit : null;
  me.hand.forEach((card, idx) => {
    container.appendChild(rgCardNode(card, {
      selected: rgSelected.includes(idx),
      dimmed: immuneSuit && !card.isJoker && card.suit === immuneSuit,
      onClick: isMyTurn
        ? () => {
            const pos = rgSelected.indexOf(idx);
            if (pos >= 0) rgSelected.splice(pos, 1);
            else rgSelected.push(idx);
            updateHandSelection('rg-card-selected', rgSelected);
            $('#table .rg-suits').replaceWith(rgSuitBoard(G, playerID));
            renderRegicidePanel(currentState);
          }
        : undefined,
    }));
  });
}

/**
 * Regicide 行动面板：
 * - 承伤结算（阶段 4）：多选弃牌，确认总和 ≥ 反击伤害；不足以承受时只能认败；
 * - 小丑结算：指定下一位行动玩家；
 * - 常规行动：连招校验 + 伤害/技能预览 + 打出 / 打出小丑 / 跳过。
 */
function renderRegicidePanel(state) {
  const { G, ctx, playerID } = state;
  const panel = $('#play-panel');
  panel.innerHTML = '';

  const forced = !G.ended && ctx.currentPlayer === playerID && !!G.pending;
  panel.classList.toggle('panel-forced', forced);
  if (forced && !prevRgForced) {
    requestAnimationFrame(() => panel.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
  prevRgForced = forced;

  if (G.results) return;

  const isMyTurn = ctx.currentPlayer === playerID;
  const me = G.players[playerID];
  const hand = me && Array.isArray(me.hand) ? me.hand : [];

  // —— 待结算：承受伤害（阶段 4） ——
  if (G.pending && G.pending.type === 'damage') {
    if (G.pending.playerID !== playerID) {
      panel.appendChild(el('div', { class: 'rg-hint', text: '该玩家正在弃牌承受伤害…' }));
      return;
    }
    const amount = G.pending.amount;
    const maxTotal = hand.reduce((s, c) => s + rgDiscardValue(c), 0);
    panel.appendChild(el('div', {
      class: 'rg-hint rg-hint-forced',
      text: amount > 0
        ? `阶段4：须弃掉数值总和 ≥ ${amount} 的手牌（A/数字按面值，J/Q/K 按 10/15/20，小丑按 0）。点击手牌选择弃牌。`
        : '护盾完全抵挡了反击，无需弃牌，直接确认即可。',
    }));
    if (amount > 0 && maxTotal < amount) {
      panel.appendChild(el('div', { class: 'rg-hint rg-hint-forced', text: `手牌数值总和最多 ${maxTotal} 点，不足以承受 ${amount} 点伤害！` }));
      panel.appendChild(el('div', { class: 'dest-row' }, [
        el('button', {
          class: 'btn btn-sm rg-btn-danger',
          text: '无力承受（全员败北）',
          onClick: () => { client.moves.surrenderDamage(); resetRegicideSelection(); },
        }),
      ]));
      return;
    }
    const total = rgSelected.filter((i) => i < hand.length).reduce((s, i) => s + rgDiscardValue(hand[i]), 0);
    panel.appendChild(el('div', { class: 'rg-damage-total', text: `已选总和：${total} / 需要 ≥ ${amount}` }));
    panel.appendChild(el('div', { class: 'dest-row' }, [
      el('button', {
        class: 'btn btn-sm btn-primary',
        text: amount > 0 ? '确认弃牌承受伤害' : '确认（无伤害）',
        disabled: total >= amount ? false : 'disabled',
        onClick: () => { client.moves.resolveDamage([...rgSelected]); resetRegicideSelection(); },
      }),
    ]));
    return;
  }

  // —— 待结算：小丑后指定下一位玩家 ——
  if (G.pending && G.pending.type === 'chooseNext') {
    if (G.pending.playerID !== playerID) {
      panel.appendChild(el('div', { class: 'rg-hint', text: '该玩家正在指定下一位行动者…' }));
      return;
    }
    panel.appendChild(el('div', {
      class: 'rg-hint rg-hint-forced',
      text: '你打出了小丑：解除当前敌人的免疫，跳过阶段 2-4（不承受反击），并指定下一位行动的玩家。',
    }));
    panel.appendChild(el('div', { class: 'dest-row dest-buttons' }, G.playOrder.map((id) =>
      el('button', {
        class: 'btn btn-sm btn-primary',
        text: id === playerID ? `玩家 ${pLabel(id)}（你自己）` : `玩家 ${pLabel(id)}`,
        onClick: () => { client.moves.chooseNext(id); resetRegicideSelection(); },
      }))));
    return;
  }

  if (!isMyTurn) {
    panel.appendChild(el('div', { class: 'rg-hint', text: '等待其他玩家行动...' }));
    return;
  }

  // —— 我的回合：选择行动 ——
  const cards = rgSelected.filter((i) => i < hand.length).map((i) => hand[i]);
  const yieldBlocked = G.lastAction === 'yield';
  const nextDmg = G.enemy ? Math.max(0, G.enemy.attack - (G.shield || 0)) : 0;

  if (cards.length === 0) {
    const hints = ['点击选择手牌：可单出、连招（同点数且总和 ≤ 10）或宠物协同（A 配任意牌）。'];
    if (yieldBlocked) hints.push('上一位玩家刚跳过，本回合不能再跳过。');
    panel.appendChild(el('div', { class: 'rg-hint', text: hints.join(' ') }));
    if (!yieldBlocked) {
      panel.appendChild(el('div', { class: 'dest-row' }, [
        el('button', {
          class: 'btn btn-sm',
          text: `跳过（直接承受 ${nextDmg} 点伤害）`,
          onClick: () => { client.moves.yieldTurn(); resetRegicideSelection(); },
        }),
      ]));
    }
    return;
  }

  // 校验所选牌构成合法行动（Boss 牌按承伤计值 J=10/Q=15/K=20）
  const jokers = cards.filter((c) => c.isJoker);
  const hasA = cards.some((c) => !c.isJoker && c.rank === 'A');
  const nonA = cards.filter((c) => !c.isJoker && c.rank !== 'A');
  const totalValue = cards.reduce((s, c) => s + (c.isJoker ? 0 : rgDiscardValue(c)), 0);
  const nonASame = nonA.length === 0 || nonA.every((c) => rgDiscardValue(c) === rgDiscardValue(nonA[0]));
  let mode = 'invalid'; // 'play' | 'joker' | 'invalid'
  let comboType = null;  // 'single' | 'combo' | 'pet' | 'joker'
  if (jokers.length > 0) {
    if (cards.length === 1) { mode = 'joker'; comboType = 'joker'; }
  } else if (cards.length === 1) {
    mode = 'play'; comboType = 'single';
  } else if (hasA) {
    // 宠物协同：A 可与任意非小丑牌合出，无同点数 / 总点数限制
    mode = 'play'; comboType = 'pet';
  } else if (nonASame && totalValue <= 10) {
    mode = 'play'; comboType = 'combo';
  }

  // 组合类型说明（宠物协同 / 连招 / 无效组合）
  const comboHint = {
    single: '单出一张牌。',
    combo: `连招：点数相同且总点数 ≤ 10（当前 ${nonA.length > 0 ? rgDiscardValue(nonA[0]) : '—'} 点 × ${nonA.length}，合计 ${totalValue}）。`,
    pet: `宠物协同：A 可与任意非小丑牌合出，A 计 1 点，无总点数限制（合计 ${totalValue}）。`,
    joker: null,
    invalid: null,
  }[comboType] || null;

  // 行动预览 tip（免疫花色：伤害计入但技能不发动，从触发列表排除）
  const suitAbilities = { heart: '♥治疗', diamond: '♦抽牌', club: '♣双倍伤害', spade: '♠护盾' };
  const immuneSuit = G.enemy && !G.jokerUsed ? G.enemy.suit : null;
  const totalPlayed = cards.filter((c) => !c.isJoker).reduce((s, c) => s + rgDiscardValue(c), 0);
  const abilities = [...new Set(cards.filter((c) => !c.isJoker && c.suit !== immuneSuit).map((c) => c.suit))]
    .map((s) => {
      const name = suitAbilities[s];
      return s === 'club' ? name : `${name} ${totalPlayed}`;
    }).join('、');
  const immuneBlocked = immuneSuit && cards.some((c) => !c.isJoker && c.suit === immuneSuit);
  const preview = rgPreviewDamage(G, cards);

  const lines = [];
  if (mode === 'invalid') {
    const reason = jokers.length > 0
      ? '小丑只能单独打出。'
      : !nonASame
        ? '连招无效：点数需相同。'
        : '连招无效：总点数超过 10。';
    lines.push(el('div', { class: 'rg-hint rg-hint-forced', text: `无效组合：${reason}` }));
    lines.push(el('div', {
      class: 'rg-preview-line',
      text: '合法组合：① 单出任意 1 张；② 连招 = 点数相同且总点数 ≤ 10；③ 宠物协同 = A（计 1 点）可与任意非小丑牌合出，无总点数限制；④ 小丑单独打出。',
    }));
  } else if (mode === 'joker') {
    lines.push(el('div', { class: 'rg-preview-line rg-preview-fx', text: '解除当前敌人的免疫，跳过阶段 2-4，指定下一位玩家。' }));
  } else {
    if (comboType === 'pet') {
      lines.push(el('div', { class: 'rg-preview-line rg-preview-fx', text: '宠物协同' }));
    } else if (comboType === 'combo') {
      lines.push(el('div', { class: 'rg-preview-line rg-preview-fx', text: '连招' }));
    }
    if (comboHint) lines.push(el('div', { class: 'rg-preview-line', text: comboHint }));
    lines.push(el('div', {
      class: 'rg-preview-line',
      text: `预计伤害：${preview}${immuneBlocked ? `（${G.enemy.suitName}免疫，同花色牌技能不发动）` : ''}`,
    }));
    if (abilities) lines.push(el('div', { class: 'rg-preview-line rg-preview-fx', text: `触发技能：${abilities}` }));
  }
  panel.appendChild(el('div', { class: 'rg-tip' }, [
    el('div', { class: 'rg-tip-head', text: '行动预览' }),
    el('div', { class: 'rg-tip-body' }, [
      el('div', { class: 'rg-preview-line', text: `已选：${cards.map(rgCardLabel).join(' + ')}` }),
      ...lines,
    ]),
  ]));

  // 操作按钮
  panel.appendChild(el('div', { class: 'dest-row' }, [
    mode === 'play'
      ? el('button', {
          class: 'btn btn-sm btn-primary',
          text: `打出 ${cards.length} 张牌`,
          onClick: () => { client.moves.playCards([...rgSelected]); resetRegicideSelection(); },
        })
      : null,
    mode === 'joker'
      ? el('button', {
          class: 'btn btn-sm btn-primary',
          text: '打出小丑',
          onClick: () => { client.moves.playJoker(rgSelected[0]); resetRegicideSelection(); },
        })
      : null,
    !yieldBlocked
      ? el('button', {
          class: 'btn btn-sm',
          text: `跳过（承受 ${nextDmg} 点）`,
          onClick: () => { client.moves.yieldTurn(); resetRegicideSelection(); },
        })
      : null,
  ].filter(Boolean)));
}

/** Regicide 结算：合作胜利 / 全员败北。 */
function renderRegicideGameover(G) {
  const box = $('#gameover');
  if (!G.results) {
    box.style.display = 'none';
    box.innerHTML = '';
    gameoverScrolled = false;
    return;
  }
  box.style.display = 'block';
  box.innerHTML = '';
  const win = !G.results.lost;
  box.appendChild(el('h2', { text: win ? '🏆 王座已定，玩家们胜利！' : '💀 全员败北' }));
  box.appendChild(el('p', { class: 'go-summary', text: G.results.reason }));
  box.appendChild(el('p', { class: 'go-summary', text: `本次共击败 ${G.slain.length}/12 个敌人。` }));
  box.appendChild(backToLobbyButton());
  scrollToGameover(box);
}

/** Regicide 统一渲染。 */
function renderRegicide(state) {
  if (!state) return;
  currentState = state;
  const { G, ctx, playerID } = state;
  const taskPanel = $('#task-panel');
  if (taskPanel) taskPanel.style.display = 'none';
  renderRegicideTable(G, playerID);
  renderRegicidePlayers(G, ctx, playerID);
  renderRegicideHand(G, playerID, !G.ended && ctx.currentPlayer === playerID);
  renderRegicidePanel(state);
  renderLog(G);
  renderRegicideGameover(G);
}

// ---------- 渲染分发 ----------

/**
 * 各游戏的渲染函数（按 game.name 注册）。
 * 新增游戏时，在此把 game.name 映射到对应的渲染函数即可。
 */
// ---------- Presages 渲染 ----------

/** 读取一名玩家的手牌张数（他人手牌在 playerView 中只有数字）。 */
function psHandCount(G, id) {
  const p = G.players && G.players[id];
  if (!p) return 0;
  if (Array.isArray(p.hand)) return p.hand.length;
  return Number(p.hand) || 0;
}

/** Presages 全部 35 个点数使用插画；30–35「绝对」在 CSS 中共用 30.webp。 */
const PRESAGES_CARD_ART = new Set(Array.from({ length: 35 }, (_, i) => i + 1));

/**
 * Presages 卡牌节点。
 * 大卡：顶部信息条 [左上圆形点数 · 居中名称 · 右上时机图标]（三项同高，均有背景色），下方为效果描述。
 * 小卡：沿用「左上点数 + 右上图标 + 名称」的紧凑布局。
 * 细则提醒仅在详情面板显示，无悬停提示。
 */
function presagesCardNode(card, {
  selected = false, dimmed = false, clickable = false, winning = false,
  mini = false,
  onClick = undefined, extraClass = '',
} = {}) {
  const meta = PRESAGES_COLOR_META[card.color] || PRESAGES_COLOR_META.green;
  const cls = ['ps-card'];
  if (mini) cls.push('ps-card-mini');
  cls.push(`ps-card-${card.color}`); // 颜色类提供边框色
  if (PRESAGES_CARD_ART.has(card.number)) cls.push('ps-card-art', `ps-card-n${card.number}`); // 有实景图的牌按点数挂卡面
  if (selected) cls.push('ps-card-selected');
  if (dimmed) cls.push('ps-card-dimmed');
  if (clickable) cls.push('ps-card-clickable');
  if (winning) cls.push('ps-card-winning');
  if (extraClass) cls.push(extraClass);
  if (!onClick) cls.push('ps-card-static');
  const attrs = {
    class: cls.join(' '),
    style: `--c:${meta.color};--ink:${meta.ink}`,
    'data-card-id': card.id,
  };
  if (onClick) { attrs.role = 'button'; attrs.tabindex = '0'; attrs.onClick = onClick; }
  const corner = el('div', { class: 'ps-corner', text: String(card.number) });
  const sym = el('div', { class: 'ps-sym', role: 'img', 'aria-label': card.timing === 'lightning' ? '立即结算' : '回合结束结算' }, [
    svgNode(PRESAGES_TIMING_ICONS[card.timing === 'lightning' ? 'lightning' : 'hourglass']),
  ]);
  const name = el('div', { class: 'ps-name', text: card.name });
  const effect = el('div', { class: 'ps-effect', text: card.effect });
  // 大卡：三项放入同高的顶部信息条；小卡：保持原有的紧凑布局
  const children = mini
    ? [corner, sym, name, effect]
    : [el('div', { class: 'ps-head' }, [corner, name, sym]), effect];
  return el('div', attrs, children);
}

/** Presages 玩家框内已打出的一张牌：小卡 + 结算预览（会赢/会被弃），待结算时承担嫉妒/背叛/愤怒的点选。 */
function presagesFieldNode(entry, index, playerID, pending, preview, noteOpen) {
  let onClick;
  if (pending && pending.playerID === playerID) {
    if (pending.type === 'envy' && entry.card.id !== pending.envyCardId) {
      onClick = () => client.moves.resolveEnvy(index);
    } else if (pending.type === 'betrayalField' && entry.card.id !== pending.betrayalCardId) {
      onClick = () => client.moves.resolveBetrayalField(index);
    } else if (pending.type === 'angerField' && entry.owner === playerID) {
      onClick = () => client.moves.resolveAngerField(index);
    }
  }
  const isWinner = !!preview && preview.winningCardId === entry.card.id;
  const willDiscard = !!preview && preview.discardedIds.includes(entry.card.id);
  // 弃牌来源（效果导致）；仅因「赢得本回合」被弃时不显示来源
  const effectReasons = (preview && preview.discardReasons[entry.card.id]) || [];
  const discardSources = effectReasons.filter((r) => r !== '赢得本回合');
  const card = presagesCardNode(entry.card, {
    mini: true,
    clickable: !!onClick,
    winning: isWinner,
    onClick,
  });
  // 结算预览：仅标注会赢/会被效果弃掉的牌（后续出牌会改变结果）
  const chips = [];
  if (isWinner) chips.push(el('span', { class: 'ps-preview-chip ps-preview-win', text: '赢' }));
  if (willDiscard && discardSources.length > 0) {
    chips.push(el('span', { class: 'ps-preview-chip ps-preview-discard', text: '可鸽可弃' }));
  }
  const { id, name, color, effect, note } = entry.card;
  const meta = PRESAGES_COLOR_META[color] || PRESAGES_COLOR_META.green;
  const content = [
    card,
    el('div', { class: 'ps-card-info' }, [
      el('div', { class: 'ps-card-heading' }, [
        el('strong', { text: `${name} · ${meta.name}` }),
        ...chips,
      ]),
      el('div', { class: 'ps-card-rule', text: effect }),
    ]),
  ];
  if (note) {
    content.push(el('details', { class: 'ps-rule-note', 'data-card': id, open: noteOpen }, [
      el('summary', { text: '规则细则' }),
      el('div', { text: note }),
    ]));
  }
  return el('div', { class: 'ps-field-card', style: `--c:${meta.color}` }, content);
}

/** Presages 顶部：轮次、律法与上一回合结算（队伍信息在各玩家框内，打出的牌显示在各自玩家框内）。 */
function renderPresagesTable(state) {
  const G = state.G;
  const container = $('#table');
  container.innerHTML = '';
  const nicknames = nicknameMap();

  // 轮次与状态
  const status = G.ended
    ? '本局已结束'
    : G.finalCompare
      ? '最终比牌，等待全员确认'
      : G.pending
        ? `等待 ${nicknames.get(String(G.pending.playerID)) || `玩家 ${G.pending.playerID}`} 作出选择`
        : G.turnConfirm
          ? '全员已出牌，等待确认结束回合'
          : `轮到 ${nicknames.get(String(G.playStage)) || `玩家 ${G.playStage}`} 出牌`;
  container.appendChild(el('div', { class: 'ps-round-head' }, [
    el('div', { class: 'ps-round-main' }, [
      el('div', { class: 'ps-round-title', text: `第 ${G.round} 轮 · 第 ${G.turnNo} 回合` }),
      el('div', { class: 'ps-round-sub', text: '先赢得 2 轮的小队获胜 · 禁止任何形式的沟通' }),
    ]),
  ]));

  if (G.law) {
    container.appendChild(el('div', { class: 'ps-law' }, [
      el('span', { class: 'ps-law-badge', text: '律法' }),
      el('span', {
        text: `本回合尚未出牌的玩家须打出${G.law.mode === 'lower' ? '低于' : '高于'} 15 的牌。`,
      }),
    ]));
  }

  // 秘密揭示（仅对观看者/持有者可见）
  const visibleReveals = (G.reveals || []).filter((r) => r.card);
  if (visibleReveals.length > 0) {
    container.appendChild(el('div', { class: 'ps-reveals' }, [
      el('span', { class: 'ps-reveals-label', text: '揭示给你：' }),
      ...visibleReveals.map((r) => el('span', {
        class: 'ps-reveal-chip',
        text: `${nicknames.get(String(r.ownerId)) || `玩家 ${r.ownerId}`} → ${r.card.number}《${r.card.name}》`,
      })),
    ]));
  }

  // 上一回合结算摘要
  const lr = G.lastResolution;
  if (lr) {
    // 卡牌引用按其颜色渲染（.ps-last-card）
    const cardRefNode = (card) => el('span', {
      class: 'ps-last-card',
      style: `color:${(PRESAGES_COLOR_META[card.color] || PRESAGES_COLOR_META.green).color}`,
      text: `${card.number}《${card.name}》`,
    });
    // 格式：「XX玩家 弃掉 N《牌》 ，YY玩家 弃掉 M《牌》」
    const bodyChildren = [];
    lr.discarded.forEach((d, i) => {
      if (i > 0) bodyChildren.push(document.createTextNode('，'));
      const ownerName = nicknames.get(String(d.owner)) || `玩家 ${d.owner}`;
      bodyChildren.push(document.createTextNode(`【${ownerName}】弃掉`), cardRefNode(d.card));
    });
    if (lr.discarded.length === 0) bodyChildren.push(document.createTextNode('无弃牌'));
    container.appendChild(el('div', { class: 'ps-last', style: `--tc:${PRESAGES_TEAM_COLORS[lr.winnerTeam] || '#888'}` }, [
      el('span', { class: 'ps-last-title', text: '上一回合' }),
      el('span', { class: 'ps-last-body' }, bodyChildren),
    ]));
  }

  // 当前阶段状态放在上一回合摘要下方，便于集中查看结算与后续流程
  container.appendChild(el('div', { class: 'ps-status', text: status }));

  if (G.reserve != null) {
    container.appendChild(el('div', {
      class: 'ps-reserve',
      text: `备用牌堆：${G.reserve} 张（本轮不使用）`,
    }));
  }
}

/** Presages 玩家区域：与 Courtisans/Red7 一致使用 .territory 样式，打出的牌显示在各自框内。 */
function renderPresagesPlayers(state) {
  const G = state.G;
  const playerID = state.playerID;
  const container = $('#players');
  const openNotes = new Set([...container.querySelectorAll('.ps-rule-note[open]')].map(node => node.dataset.card));
  container.innerHTML = '';
  const nicknames = nicknameMap();
  const preview = presagesResolutionPreview(G.field);
  const confirmed = G.finalCompare?.confirmed ?? G.turnConfirm;
  const actor = G.pending?.playerID ?? G.playStage;
  for (const id of G.playOrder) {
    const isMe = id === playerID;
    const team = G.teamOf[id];
    const color = PRESAGES_TEAM_COLORS[team] || '#8b8b8b';
    const teamWinCount = Math.min(2, G.teamWins[team] || 0);
    const isCurrent = !G.ended && (confirmed ? !confirmed[id] : actor === id);
    const turnText = !isCurrent ? '' : confirmed ? '待确认' : isMe ? '轮到你了' : '该玩家行动中';
    const cls = ['territory', 'ps-player'];
    if (isCurrent) cls.push('active');
    if (isMe) cls.push('me');
    const playedEntries = G.field
      .map((entry, index) => ({ entry, index }))
      .filter((item) => item.entry.owner === id)
      .sort((a, b) => b.entry.card.number - a.entry.card.number);
    const finalCompare = G.finalCompare;
    const isFinalCandidate = !!finalCompare && finalCompare.candidateIds.includes(id);
    const finalHand = isFinalCandidate && Array.isArray(G.players[id].hand) ? G.players[id].hand : [];
    let playedContent;
    if (finalCompare) {
      if (!isFinalCandidate) {
        playedContent = [el('span', { class: 'empty-hint', text: '不参与最终比牌' })];
      } else if (finalHand.length === 0) {
        playedContent = [el('span', {
          class: 'empty-hint',
          text: `空手牌 · 0 点${finalCompare.winnerId === id ? ' · 比牌获胜' : ''}`,
        })];
      } else {
        playedContent = finalHand.map((card) => {
          const isWinner = finalCompare.winnerId === id;
          const cardNode = presagesCardNode(card, { mini: true, winning: isWinner });
          if (!isWinner) return cardNode;
          return el('div', { class: 'ps-played-item' }, [
            cardNode,
            el('div', { class: 'ps-preview' }, [
              el('span', { class: 'ps-preview-chip ps-preview-win', text: '比牌获胜' }),
            ]),
          ]);
        });
      }
    } else {
      playedContent = playedEntries.length === 0
        ? [el('span', { class: 'empty-hint', text: '尚未出牌' })]
        : playedEntries.map((item) => presagesFieldNode(
          item.entry, item.index, playerID, G.pending, preview, openNotes.has(item.entry.card.id),
        ));
    }
    const stats = [
      el('span', { class: 'ps-stat', text: `手牌剩余 ${psHandCount(G, id)}` }),
      el('span', { class: 'ps-player-team', style: `--tc:${color}` }, [
        el('span', { text: `小队${PRESAGES_TEAM_SYMBOLS[team] || ''}` }),
        el('span', {
          class: 'ps-team-trophies', role: 'img', 'aria-label': `小队已赢得 ${teamWinCount} 轮`,
        }, Array.from({ length: 2 }, (_, index) => el('span', {
          class: `ps-team-trophy${index < teamWinCount ? ' is-won' : ''}`,
          text: '🏆',
          'aria-hidden': 'true',
        }))),
      ]),
    ];
    const boxChildren = [
      ...(isCurrent ? [turnClock()] : []),
      el('div', { class: 'territory-head' }, [
        el('span', { class: 'territory-name' }, [playerNameNode(id, nicknames, { me: isMe })]),
      ]),
      el('div', { class: 'ps-player-stats' }, stats),
      el('div', { class: 'ps-played' }, playedContent),
    ];
    container.appendChild(el('div', { class: cls.join(' '), 'data-turn-text': isFinalCandidate ? '最终比牌' : turnText }, boxChildren));
  }
}

/** Presages 是否允许按律法打出某张牌（手牌中存在符合条件者时强制）。 */
function psLawAllows(G, card) {
  if (!G.law) return true;
  const me = G.players[statePlayerID()];
  const hand = me && Array.isArray(me.hand) ? me.hand : [];
  const meets = (c) => (G.law.mode === 'lower' ? c.number < 15 : c.number > 15);
  const hasValid = hand.some(meets);
  if (!hasValid) return true;
  return meets(card);
}

/** 当前查看者 id（playerView 渲染期间由 currentState 提供）。 */
function statePlayerID() {
  return currentState ? currentState.playerID : '';
}

function updatePresagesSelection() {
  updateHandSelection('ps-card-selected', [psSelected]);
  renderPresagesPanel(currentState);
}

/** Presages 手牌区：普通选中出牌，或在待结算时直接点选手牌完成选择。 */
function renderPresagesHand(state) {
  const G = state.G;
  const playerID = state.playerID;
  const container = $('#hand');
  container.innerHTML = '';
  const me = G.players[playerID];
  if (!me || !Array.isArray(me.hand)) return;

  const pending = G.pending;
  const myPending = pending && pending.playerID === playerID;
  const canNormalPlay = !G.ended && !pending && G.playStage === playerID;

  // 普通出牌与《梦》强制出牌采用「先选牌再确认」；其他待结算为点选即执行
  const selectionMode = canNormalPlay || (myPending && pending.type === 'dream');
  if (psSelected != null && (psSelected >= me.hand.length || !selectionMode)) {
    psSelected = null;
    psDreamTarget = '';
  }

  me.hand.forEach((card, index) => {
    let onClick;
    let dimmed = false;
    let clickable = false;
    if (myPending) {
      const t = pending.type;
      if (t === 'dream') {
        if (!psLawAllows(G, card)) {
          dimmed = true;
        } else {
          clickable = true;
          onClick = () => {
            psSelected = psSelected === index ? null : index;
            updatePresagesSelection();
          };
        }
      } else if (t === 'secretReveal' || t === 'absoluteMine' || t === 'absoluteTheirs') {
        clickable = true;
        onClick = () => client.moves[{
          secretReveal: 'resolveSecretReveal',
          absoluteMine: 'resolveAbsoluteMine',
          absoluteTheirs: 'resolveAbsoluteTheirs',
        }[t]](index);
      } else if (t === 'betrayalHand') {
        clickable = true;
        onClick = () => client.moves.resolveBetrayalHand(index);
      } else if (t === 'angerHand') {
        clickable = true;
        onClick = () => client.moves.resolveAngerHand(index);
      } else if (t === 'luck') {
        const isFear = card.number === 12;
        if (isFear) {
          dimmed = true;
        } else {
          clickable = true;
          onClick = () => client.moves.resolveLuck(index);
        }
      }
    } else if (canNormalPlay) {
      const allowed = psLawAllows(G, card);
      if (allowed) {
        clickable = true;
        onClick = () => {
          if (psSelected === index) {
            psSelected = null;
            psDreamTarget = '';
          } else {
            psSelected = index;
            psDreamTarget = '';
          }
          updatePresagesSelection();
        };
      } else {
        dimmed = true;
      }
    }

    const selected = selectionMode && psSelected === index;
    container.appendChild(presagesCardNode(card, {
      selected,
      dimmed,
      clickable,
      onClick,
    }));
  });
}

/** Presages 卡牌详情。 */
function psCardDetail(card) {
  const meta = PRESAGES_COLOR_META[card.color] || PRESAGES_COLOR_META.green;
  const children = [
    el('div', { class: 'ps-detail-title', text: `${card.number}《${card.name}》 · ${meta.name}` }),
    el('div', { class: 'ps-detail-text', text: card.effect }),
  ];
  if (card.note) {
    children.push(el('div', { class: 'ps-detail-note', text: `注：${card.note}` }));
  }
  return el('div', { class: 'ps-detail', style: `--c:${meta.color}` }, children);
}

/** Presages 底部操作面板：普通出牌 / 待结算选择。 */
function renderPresagesPanel(state) {
  const G = state.G;
  const playerID = state.playerID;
  const container = $('#play-panel');
  container.innerHTML = '';
  const nicknames = nicknameMap();
  const nameOf = (id) => nicknames.get(String(id)) || `玩家 ${id}`;

  // 座号和昵称与玩家面板共用同一标识。《梦》先选目标，再确认出牌。
  function showTargets(prompt, ids, choose, selectedID) {
    container.append(
      el('div', { class: 'ps-panel-hint', text: prompt }),
      el('div', { class: 'ps-targets', role: 'group', 'aria-label': prompt }, ids.map(id => {
        const team = G.teamOf[id];
        const squad = `小队 ${PRESAGES_TEAM_SYMBOLS[team]}`;
        const me = id === playerID;
        return el('button', {
          type: 'button',
          class: 'ps-target',
          style: `--tc:${PRESAGES_TEAM_COLORS[team]}`,
          'aria-label': `${pLabel(id)}号位 ${nameOf(id)}${me ? '（你）' : ''} ${squad}`,
          'aria-pressed': selectedID == null ? null : String(selectedID === id),
          onClick: () => choose(id),
        }, [
          playerNameNode(id, nicknames, { me }),
          el('span', { class: 'ps-target-team', text: squad }),
        ]);
      })),
    );
  }

  // 回合结算与最终比牌确认阶段：闲置 5 秒提醒确认（浮层样式同 Red7）
  const awaitingConfirm = !!G.turnConfirm && G.playOrder.includes(playerID) && !G.turnConfirm[playerID];
  const awaitingFinalConfirm = !!G.finalCompare && G.playOrder.includes(playerID) && !G.finalCompare.confirmed[playerID];
  if (awaitingConfirm || awaitingFinalConfirm) {
    if (!endTurnHintTimer) {
      endTurnHintTimer = setTimeout(
        () => showEndTurnHint(
          awaitingFinalConfirm ? '最终比牌已完成，是否确认结束本轮？' : '全员已出牌，是否结束本回合？',
          () => (awaitingFinalConfirm ? client.moves.confirmFinalCompare() : client.moves.confirmTurnEnd()),
        ),
        5000,
      );
    }
  } else {
    hideEndTurnHint();
  }

  if (G.ended) {
    container.appendChild(el('div', { class: 'ps-panel-hint', text: '本局已结束，可点击右上角「回到房间」开始新一局。' }));
    return;
  }

  const pending = G.pending;
  if (pending) {
    const isActor = pending.playerID === playerID;
    if (!isActor) {
      container.appendChild(el('div', {
        class: 'ps-panel-hint',
        text: `等待 ${nameOf(pending.playerID)} 完成「${psPendingLabel(pending.type)}」…`,
      }));
      return;
    }
    container.appendChild(el('div', { class: 'ps-panel-title', text: psPendingLabel(pending.type) }));
    if (pending.type === 'law') {
      container.appendChild(el('div', { class: 'ps-panel-row' }, [
        el('button', {
          class: 'btn btn-sm',
          text: '必须打出低于 15 的牌',
          onClick: () => client.moves.resolveLaw('lower'),
        }),
        el('button', {
          class: 'btn btn-sm',
          text: '必须打出高于 15 的牌',
          onClick: () => client.moves.resolveLaw('higher'),
        }),
      ]));
    } else if (pending.type === 'secretTarget') {
      showTargets('选择一位玩家，由其选择一张手牌揭示', G.playOrder.filter(id => psHandCount(G, id) > 0),
        id => client.moves.resolveSecretTarget(id));
    } else if (pending.type === 'secretViewer') {
      showTargets('选择揭示给谁看', G.playOrder, id => client.moves.resolveSecretViewer(id));
    } else if (pending.type === 'angerTarget') {
      showTargets('选择一位已出过牌的玩家',
        G.playOrder.filter(id => id !== playerID && G.field.some(e => e.owner === id)),
        id => client.moves.resolveAngerTarget(id));
    } else if (pending.type === 'absoluteTarget') {
      showTargets('选择一位玩家交换一张手牌',
        G.playOrder.filter(id => id !== playerID && psHandCount(G, id) > 0),
        id => client.moves.resolveAbsoluteTarget(id));
    } else if (pending.type === 'dream') {
      const me = G.players[playerID];
      const sel = psSelected != null && me && Array.isArray(me.hand) && psSelected < me.hand.length
        ? me.hand[psSelected]
        : null;
      if (sel) {
        container.appendChild(psCardDetail(sel));
        container.appendChild(el('div', { class: 'ps-panel-row' }, [
          el('button', {
            class: 'btn btn-primary',
            text: '确认打出',
            onClick: () => {
              const idx = psSelected;
              psSelected = null;
              client.moves.resolveDream(idx);
            },
          }),
          el('button', {
            class: 'btn btn-ghost',
            text: '取消',
            onClick: () => { psSelected = null; updatePresagesSelection(); },
          }),
        ]));
      } else {
        container.appendChild(el('div', { class: 'ps-panel-hint', text: '请选择一张手牌，立刻打在《梦》的拥有者面前。' }));
      }
    } else {
      const hints = {
        envy: '请点击任意玩家框中已打出的牌，与《嫉妒》交换位置。',
        secretReveal: '请选择一张手牌向指定玩家揭示。',
        angerField: '请点击你自己框中已打出的牌，将其收回手中。',
        angerHand: '请选择一张手牌重新打出。',
        betrayalHand: '请选择一张手牌用于交换。',
        betrayalField: '请点击任意玩家框中已打出的牌完成交换。',
        absoluteMine: '请选择一张自己的手牌。',
        absoluteTheirs: '对方已选好手牌，请选择你要交换出的手牌。',
        luck: '《运气》触发：请选择一张手牌弃掉（不能弃《恐惧》）。',
      };
      container.appendChild(el('div', { class: 'ps-panel-hint', text: hints[pending.type] || '请完成选择。' }));
    }
    return;
  }

  // 多人最终比牌：候选手牌已公开，全体玩家确认后才结算本轮
  if (G.finalCompare) {
    const confirmed = G.playOrder.filter((id) => G.finalCompare.confirmed[id]).length;
    const total = G.playOrder.length;
    const isPlayer = G.playOrder.includes(playerID);
    const iConfirmed = isPlayer && !!G.finalCompare.confirmed[playerID];
    container.appendChild(el('div', {
      class: 'ps-panel-hint',
      text: `最终比牌：${nameOf(G.finalCompare.winnerId)} 获胜。全体确认后完成本轮结算。`,
    }));
    if (isPlayer) {
      container.appendChild(el('div', { class: 'ps-panel-row' }, [
        el('button', {
          class: `btn ${iConfirmed ? 'btn-ghost' : 'btn-primary'}`,
          text: iConfirmed ? `已确认，等待其他玩家（${confirmed}/${total}）` : `确认结束（${confirmed}/${total}）`,
          disabled: iConfirmed ? 'disabled' : false,
          onClick: () => client.moves.confirmFinalCompare(),
        }),
      ]));
    } else {
      container.appendChild(el('div', { class: 'ps-panel-hint', text: `等待玩家确认最终比牌（${confirmed}/${total}）。` }));
    }
    return;
  }

  // 全员已出牌：展示结算预览，等待全员点击「结束回合」后才真正结算
  if (G.turnConfirm) {
    const confirmed = G.playOrder.filter((id) => G.turnConfirm[id]).length;
    const total = G.playOrder.length;
    const isPlayer = G.playOrder.includes(playerID);
    const iConfirmed = isPlayer && !!G.turnConfirm[playerID];
    container.appendChild(el('div', { class: 'ps-panel-hint', text: '全员已出牌，确认后结算本回合（可先查看各牌旁的结算预览）。' }));
    if (isPlayer) {
      container.appendChild(el('div', { class: 'ps-panel-row' }, [
        el('button', {
          class: `btn ${iConfirmed ? 'btn-ghost' : 'btn-primary'}`,
          text: iConfirmed ? `已确认，等待其他玩家（${confirmed}/${total}）` : `结束回合（${confirmed}/${total}）`,
          disabled: iConfirmed ? 'disabled' : false,
          onClick: () => client.moves.confirmTurnEnd(),
        }),
      ]));
    } else {
      container.appendChild(el('div', { class: 'ps-panel-hint', text: `等待玩家确认结算（${confirmed}/${total}）。` }));
    }
    return;
  }

  if (G.playStage !== playerID) {
    container.appendChild(el('div', { class: 'ps-panel-hint', text: `等待 ${nameOf(G.playStage)} 出牌…` }));
    return;
  }

  const me = G.players[playerID];
  const selectedCard = psSelected != null && me && Array.isArray(me.hand) ? me.hand[psSelected] : null;
  if (!selectedCard) {
    container.appendChild(el('div', { class: 'ps-panel-hint', text: '选择一张手牌准备打出（点击手牌查看效果）。' }));
    return;
  }

  container.appendChild(psCardDetail(selectedCard));

  // 《梦》放置目标
  if (selectedCard.number === 21) {
    const targets = [playerID, ...G.playOrder.filter(id => id !== playerID && !G.playedSet[id])];
    showTargets('选择将《梦》打在谁面前（选自己不发动效果）', targets, id => {
      psDreamTarget = id === playerID ? '' : id;
      updatePresagesSelection();
    }, psDreamTarget || playerID);
  }

  container.appendChild(el('div', { class: 'ps-panel-row' }, [
    el('button', {
      class: 'btn btn-primary',
      text: '打出此牌',
      onClick: () => {
        const idx = psSelected;
        const target = selectedCard.number === 21 ? psDreamTarget : '';
        psSelected = null;
        psDreamTarget = '';
        client.moves.playCard(idx, target || '');
      },
    }),
    el('button', {
      class: 'btn btn-ghost',
      text: '取消',
      onClick: () => { psSelected = null; psDreamTarget = ''; updatePresagesSelection(); },
    }),
  ]));
}

/** 待结算类型的中文名。 */
function psPendingLabel(type) {
  return {
    law: '《律法》宣言',
    dream: '《梦》强制出牌',
    envy: '《嫉妒》交换',
    secretTarget: '《秘密》选择对象',
    secretViewer: '《秘密》选择观看者',
    secretReveal: '《秘密》揭示手牌',
    angerTarget: '《愤怒》选择目标',
    angerField: '《愤怒》收回旧牌',
    angerHand: '《愤怒》重新出牌',
    betrayalHand: '《背叛》选择手牌',
    betrayalField: '《背叛》选择场上牌',
    absoluteTarget: '《绝对》选择玩家',
    absoluteMine: '《绝对》选择自己的手牌',
    absoluteTheirs: '《绝对》对方选择手牌',
    luck: '《运气》弃手牌',
  }[type] || '待结算';
}

/** Presages 结算面板。 */
function renderPresagesGameover(G, playerID) {
  const box = $('#gameover');
  if (!G.results) {
    box.style.display = 'none';
    box.innerHTML = '';
    gameoverScrolled = false;
    return;
  }
  const { team, teamWins } = G.results;
  const nicknames = nicknameMap();
  const history = G.roundHistory ?? [];
  const teams = G.teams.map((_, t) => t).sort((a, b) => teamWins[b] - teamWins[a]);
  const teamLabel = t => el('strong', {
    class: 'ps-result-team',
    style: `--tc:${PRESAGES_TEAM_COLORS[t]}`,
    text: `小队 ${PRESAGES_TEAM_SYMBOLS[t]}`,
  });
  const scores = el('section', { class: 'ps-scores' }, [
    el('h3', { text: '小队战绩' }),
    ...teams.map(t => el('div', { class: t === team ? 'ps-score is-winner' : 'ps-score' }, [
      teamLabel(t),
      el('div', { class: 'ps-members' }, G.teams[t].map(id =>
        playerNameNode(id, nicknames, { me: id === playerID }))),
      el('strong', { class: 'ps-wins', text: `${teamWins[t]} 胜` }),
    ])),
  ]);
  const sections = [scores];
  if (history.length) {
    sections.push(el('section', { class: 'ps-history' }, [
      el('h3', { text: '每轮胜者' }),
      ...history.map(r => el('div', { class: 'ps-round-result' }, [
        el('span', { text: `第 ${r.round} 轮` }),
        teamLabel(r.team),
        playerNameNode(r.winnerId, nicknames),
        el('span', { class: 'ps-reason', text: r.reason }),
      ])),
    ]));
  }
  box.style.display = 'block';
  box.replaceChildren(el('div', { class: 'ps-results' }, [
    el('header', {}, [
      el('div', { class: 'ps-result-caption', text: `游戏结束 · 共 ${G.round} 轮` }),
      el('h2', { text: `小队 ${PRESAGES_TEAM_SYMBOLS[team]} 获胜` }),
    ]),
    el('div', { class: 'ps-breakdown' }, sections),
    backToLobbyButton(),
  ]));
  scrollToGameover(box);
}

function renderPresages(state) {
  if (!state) return;
  currentState = state;
  const G = state.G;
  renderPresagesTable(state);
  renderPresagesPlayers(state);
  renderPresagesHand(state);
  renderPresagesPanel(state);
  renderLog(G);
  renderPresagesGameover(G, state.playerID);
}

// ---------- Magical Athlete 渲染 ----------

/** 每位玩家在赛道上的棋子配色（按座位号轮换）。 */
const MA_COLORS = ['#e2574c', '#3f7fd6', '#3fae6e', '#d99a2b', '#8a5cd1', '#2aa9b8'];

function maColor(pid) {
  return MA_COLORS[Number(pid) % MA_COLORS.length];
}

/** 选手显示名（缺数据时回退 id）。 */
function maRacerName(racerId) {
  const racer = RACER_BY_ID[racerId];
  return racer ? racer.nameCn : racerId;
}

function maRacerPortrait(id, lazy = false) {
  const portrait = el('img', {
    class: 'ma-racer-portrait',
    src: `assets/magical-athlete/racers/${id}.png`,
    alt: '',
    width: 192,
    height: 192,
    loading: lazy ? 'lazy' : undefined,
    draggable: 'false',
  });
  portrait.addEventListener('error', () => portrait.remove(), { once: true });
  return portrait;
}

/** 房间内玩家昵称（来自 boardgame.io 推送的 matchData）。 */
function maPlayerName(pid) {
  if (client && client.matchData) {
    for (const seat of client.matchData) {
      if (String(seat.id) === String(pid)) return seat.name || `玩家 ${Number(pid) + 1}`;
    }
  }
  return `玩家 ${Number(pid) + 1}`;
}

function maTrackPosition(pos) {
  if (pos === 0) return { row: 1, col: 1 };
  if (pos <= 12) return { row: 1, col: pos + 3 };
  if (pos <= 14) return { row: pos - 11, col: 15 };
  if (pos <= 29) return { row: 4, col: 30 - pos };
  return { row: 3, col: 1 };
}

const MA_SVG_NS = 'http://www.w3.org/2000/svg';
let maTrackResizeObserver = null;

function updateMaTrackLinks(board) {
  if (!board?.isConnected) return;
  const overlay = board.querySelector('.ma-track-links');
  const bounds = overlay.getBoundingClientRect();
  const center = node => {
    const rect = node.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2 - bounds.left,
      y: rect.top + rect.height / 2 - bounds.top,
    };
  };
  const points = [];
  const links = [];
  for (const cell of board.querySelectorAll('.ma-cell')) {
    const dot = center(cell.querySelector('.ma-cell-dot'));
    points.push(`${dot.x},${dot.y}`);
    for (const token of cell.querySelectorAll('.ma-token')) {
      if (token.style.visibility === 'hidden') continue;
      const portrait = center(token);
      const line = document.createElementNS(MA_SVG_NS, 'line');
      line.setAttribute('x1', dot.x);
      line.setAttribute('y1', dot.y);
      line.setAttribute('x2', portrait.x);
      line.setAttribute('y2', portrait.y);
      line.setAttribute('stroke', token.style.getPropertyValue('--c'));
      links.push(line);
    }
  }
  const route = document.createElementNS(MA_SVG_NS, 'polyline');
  route.setAttribute('class', 'ma-track-route');
  route.setAttribute('points', points.join(' '));
  overlay.replaceChildren(route, ...links);
}

function maCellMark(pos, cell, bend) {
  if (pos === 0) return [el('span', { class: 'ma-cell-icon', text: '起点' })];
  if (cell?.type === 'finish') return [el('span', { class: 'ma-cell-icon', text: '终点' })];
  if (cell?.type === 'arrow') {
    const forward = cell.dir === 'f';
    return [el('span', {
      class: 'ma-cell-icon',
      title: `${forward ? '前进' : '后退'} ${cell.n} 格`,
      text: `${forward ? '+' : '−'}${cell.n}`,
    })];
  }
  if (cell?.type === 'spiral') return [el('span', { class: 'ma-cell-icon ma-spiral-mark', title: `螺旋 ${cell.group}，传送至第 ${cell.pair} 格` }, [
    el('span', { text: cell.group }), el('span', { text: String(cell.pair) }),
  ])];
  if (cell?.type === 'star') return [el('span', { class: 'ma-cell-icon', text: '★', title: '获得 1 分' })];
  if (cell?.type === 'rock') return [el('span', { class: 'ma-cell-icon', text: '🪨', title: '绊倒' })];
  if (bend) return [el('span', { class: 'ma-cell-icon', text: `弯${bend}`, title: `第 ${bend} 弯道` })];
  return [];
}

/** 顶部状态条：选秀进度、场次、赛道和奖牌。 */
function renderMaStatus(G, ctx) {
  const box = $('#ma-status');
  if (!box) return;
  box.innerHTML = '';
  const phase = ctx.phase;

  if (phase === 'draft') {
    const { round, rounds, order, pick } = G.draft;
    box.appendChild(el('div', { class: 'ma-status-item' }, [
      el('span', { class: 'ma-status-label', text: '选秀' }),
      el('span', { class: 'ma-status-value', text: `第 ${round + 1}/${rounds} 轮 · ${maPlayerName(order[pick])} 选人` }),
    ]));
    return;
  }

  if (phase === 'race' && G.race) {
    const track = TRACK_BY_ID[G.race.trackId];
    box.appendChild(el('div', { class: 'ma-status-item' }, [
      el('span', { class: 'ma-status-label', text: '场次' }),
      el('span', { class: 'ma-status-value', text: `${G.race.index + 1} / 4` }),
    ]));
    box.appendChild(el('div', { class: 'ma-status-item' }, [
      el('span', { class: 'ma-status-label', text: '赛道' }),
      el('span', { class: 'ma-status-value', text: track ? track.nameCn : G.race.trackId }),
    ]));
    const gold = G.race.instances.find((i) => i.instanceId === G.race.gold);
    const silver = G.race.instances.find((i) => i.instanceId === G.race.silver);
    if (gold || silver) {
      box.appendChild(el('div', { class: 'ma-status-item' }, [
        el('span', { class: 'ma-status-label', text: '奖牌' }),
        el('span', { class: 'ma-status-value', text: `${gold ? `🥇${maRacerName(gold.racerId)}` : '🥇—'} / ${silver ? `🥈${maRacerName(silver.racerId)}` : '🥈—'}` }),
      ]));
    }
    return;
  }

  if (phase === 'post') {
    box.appendChild(el('div', { class: 'ma-status-item' }, [
      el('span', { class: 'ma-status-label', text: '本局结束' }),
      el('span', { class: 'ma-status-value', text: '最终排名' }),
    ]));
  }
}

function renderMaRaceStage(G, ctx) {
  const banner = $('#ma-race-stage');
  if (!banner) return;
  const race = ctx.phase === 'race' ? G.race : null;
  banner.hidden = !race;
  if (!race) return;

  const text = race.step === 'lineup' ? '暗选上场选手'
    : race.step === 'preparation' ? '赛前技能'
      : `${maPlayerName(race.turnPlayer)}回合`;
  const value = $('#ma-race-stage-value');
  if (value.textContent !== text) value.textContent = text;
}

function showMaRacerSkill(inst) {
  const dialog = $('#ma-skill-dialog');
  if (!dialog) return;
  const card = RACER_BY_ID[inst.racerId];
  const ability = RACER_BY_ID[inst.effectiveSkill ?? inst.copied ?? inst.racerId];
  $('#ma-skill-title').textContent = card.nameCn;
  $('#ma-skill-owner').textContent = `操作玩家：${maPlayerName(inst.playerID)}`;
  const content = $('#ma-skill-content');
  content.replaceChildren(
    el('h3', { text: card.skill }),
    el('p', { text: card.description }),
  );
  const currentSkills = inst.effectiveSkills ?? [ability?.id].filter(Boolean);
  for (const skillId of currentSkills.filter(id => id !== card.id)) {
    const current = RACER_BY_ID[skillId];
    if (!current) continue;
    content.append(
      el('h3', { text: `当前能力 · ${current.nameCn} · ${current.skill}` }),
      el('p', { text: current.description }),
    );
  }
  if (!currentSkills.length && inst.alive) content.appendChild(el('p', { text: '当前能力受到故障影响而失效。' }));
  $('#ma-skill-close').onclick = () => dialog.close();
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  dialog.showModal();
}

/** 赛道棋盘：0-30 格 + 每格上的选手棋子。 */
function renderMaTrack(G) {
  const container = $('#ma-track');
  if (!container) return;
  const race = G.race;
  if (!race) return;
  const track = TRACK_BY_ID[race.trackId];
  if (!track) return;

  const byPos = new Map();
  for (const inst of race.instances) {
    if (!byPos.has(inst.pos)) byPos.set(inst.pos, []);
    byPos.get(inst.pos).push(inst);
  }

  container.appendChild(el('div', { class: 'section-label section-label-canvas' }, [
    el('span', { text: track.nameCn }),
    el('span', { class: 'section-label-sub', text: track.nameEn }),
  ]));

  const board = el('div', { class: `ma-track-board ma-track-${track.type}` });
  const grid = el('ol', { class: 'ma-track-grid', role: 'list', 'aria-label': track.nameCn });
  const rules = el('div', { class: 'ma-track-rules' });
  if (track.type === 'twisty') {
    const cardId = race.twistCards?.at(-1);
    const card = TWIST_CARDS.find(card => card.id === cardId);
    rules.append(
      el('strong', { text: card ? card.nameCn : '扭扭卡' }),
      el('p', { text: card ? card.description : '本场首次主动移动跨越 13 / 14 边界，立即抽取并执行一张扭扭卡。' }),
    );
  } else if (track.type === 'spiral') {
    rules.append(
      el('strong', { text: '螺旋管道' }),
      el('p', { text: 'A 4↔6 · B 8↔12 · C 11↔15 · D 17↔22 · E 20↔23 · F 24↔28' }),
    );
  }
  for (let pos = 0; pos < track.cells.length; pos++) {
    const physical = race.reversed ? 30 - pos : pos;
    const cell = pos === 30 ? { type: 'finish' } : pos === 0 ? null : track.cells[physical];
    const cls = ['ma-cell'];
    if (cell) cls.push(`ma-cell-${cell.type}`);
    if (pos === 0) cls.push('ma-cell-start');
    const bend = physical === track.lane1 ? 1 : physical === track.lane2 ? 2 : 0;
    if (bend) cls.push('ma-cell-lane');
    const { row, col } = maTrackPosition(physical);
    const edge = ['top', 'right', col === 1 ? 'left' : 'right', 'bottom'][row - 1];
    const avatarBand = [0, 12, 15, 29].includes(physical) ? 3 : 1 + col % 2;

    const tokens = (byPos.get(pos) ?? []).map((inst) => {
      const extra = [];
      if (race.gold === inst.instanceId) extra.push('ma-token-gold');
      if (race.silver === inst.instanceId) extra.push('ma-token-silver');
      if (!inst.alive && !inst.place) extra.push('ma-token-out');
      if (inst.alive && inst.tripped) extra.push('ma-token-tripped');
      const name = maRacerName(inst.racerId);
      const status = !inst.alive && !inst.place ? '已淘汰' : inst.tripped ? '被绊倒' : '';
      return el('button', {
        type: 'button',
        class: ['ma-token', ...extra].join(' '),
        'data-racer-id': inst.instanceId,
        'aria-label': `${status ? `${status}，` : ''}查看${name}的技能`,
        onClick: () => showMaRacerSkill(inst),
        style: `--c:${maColor(inst.playerID)}`,
        title: `${maPlayerName(inst.playerID)} · ${name}（第 ${inst.pos} 格）${status ? ` · ${status}` : ''}`,
      }, [el('span', { 'aria-hidden': 'true', text: name.slice(0, 2) }), maRacerPortrait(inst.racerId)]);
    });

    const terrain = [];
    if (race.trackEffects?.pinata?.[pos]) terrain.push(el('span', { class: 'ma-track-counter', text: '★', title: '皮纳塔积分' }));
    if (race.trackEffects?.monsterPos === pos) terrain.push(el('span', { class: 'ma-track-counter', text: '怪', title: '炼金怪物' }));
    if (race.pigs?.some(pig => race.instances.some(inst => inst.instanceId === pig.holder && inst.alive && inst.pos === pos))) terrain.push(el('span', { class: 'ma-track-counter', text: '猪', title: '野猪所在位置' }));
    grid.appendChild(el('li', {
      class: cls.join(' '),
      'data-space': pos,
      'data-physical-space': physical,
      'data-edge': edge,
      style: `--row:${row};--col:${col};--avatar-band:${avatarBand}`,
    }, [
      el('div', { class: 'ma-cell-markers' }, [
        el('span', { class: 'ma-cell-pos', text: String(pos) }),
        el('span', { class: 'ma-cell-dot', 'aria-hidden': 'true' }),
        el('span', { class: 'ma-cell-effects' }, [...maCellMark(pos, cell, bend), ...terrain]),
      ]),
      el('div', { class: 'ma-cell-tokens' }, tokens),
    ]));
  }
  const overlay = document.createElementNS(MA_SVG_NS, 'svg');
  overlay.setAttribute('class', 'ma-track-links');
  overlay.setAttribute('aria-hidden', 'true');
  board.append(grid, overlay);
  container.appendChild(board);
  if (rules.childElementCount) container.appendChild(rules);
  updateMaTrackLinks(board);
  maTrackResizeObserver = new ResizeObserver(() => updateMaTrackLinks(board));
  maTrackResizeObserver.observe(grid);
  if (race.reversed) container.appendChild(el('div', { class: 'ma-track-legend', text: '镜像世界生效，起终点互换，赛道方向反转。' }));
  if (track.type === 'spiral') container.appendChild(el('div', { class: 'ma-track-legend', text: '停在字母格时传送至同组另一端，每段落点连锁仅传送一次。' }));
  if (track.type === 'wild') {
    container.appendChild(el('div', { class: 'ma-track-legend' }, [
      el('span', { text: '★ 得 1 分' }),
      el('span', { text: '🪨 绊倒' }),
      el('span', { text: '± 额外移动' }),
    ]));
  }
}

function maRacerCard(id, onClick, selected) {
  const card = RACER_BY_ID[id];
  return el('button', {
    type: 'button',
    class: 'ma-racer-card',
    disabled: !onClick,
    'aria-pressed': selected == null ? undefined : String(selected),
    onClick,
  }, [
    el('span', { class: 'ma-racer-art' }, [maRacerPortrait(id, true)]),
    el('span', { class: 'ma-racer-name', text: card.nameCn }),
    el('span', { class: 'ma-racer-skill', text: card.skill }),
    el('span', { class: 'ma-racer-description', text: card.description }),
  ]);
}

function renderMaDraftPool(G, playerID) {
  const container = $('#ma-pool');
  const { draft } = G;
  const canPick = draft.order[draft.pick] === playerID;
  container.dataset.canPick = String(canPick);
  container.appendChild(el('div', { class: 'ma-pool-header' }, [
    el('h2', { text: '可选角色' }),
    el('span', { class: 'ma-pool-progress', text: `剩余 ${draft.pool.length} 名 · 你已选 ${G.players[playerID]?.team.length ?? 0}/${G.teamSize}` }),
  ]));
  container.appendChild(el('div', { class: 'ma-pool-grid' },
    draft.pool.map(id => maRacerCard(id, canPick ? () => client.moves.pickRacer(id) : undefined))));
}

/** 玩家面板：队伍 / 本场选手 / 累计分数。 */
function renderMaPlayers(G, ctx, playerID) {
  const container = $('#ma-players');
  if (!container) return;
  const phase = ctx.phase;
  const pids = (G.playOrder && G.playOrder.length ? G.playOrder : Object.keys(G.players || {}));
  const race = G.race;

  for (const pid of pids) {
    const isMe = String(pid) === String(playerID);
    const { team, used } = G.players[pid];
    const instances = race?.instances.filter(inst => inst.playerID === pid) ?? [];
    const turnPlayer = race?.pending?.playerID ?? race?.turnPlayer;
    const isTurn = phase === 'race' && race.step === 'running' && pid === turnPlayer;
    const chips = team.map(id => {
      const inst = instances.find(candidate => candidate.racerId === id);
      const status = inst ? inst.place === 'gold' ? '金牌' : inst.place === 'silver' ? '银牌'
        : !inst.alive ? '淘汰' : `${inst.tripped ? '绊倒 · ' : ''}${inst.pos} 格`
        : used.includes(id) ? '已出场' : phase === 'draft' ? '已选' : '待上场';
      const ability = RACER_BY_ID[inst?.effectiveSkill ?? id];
      return el('span', {
        class: `ma-chip${inst ? ' ma-chip-inst' : used.includes(id) ? ' ma-chip-empty' : ''}${inst?.place ? ` ma-chip-${inst.place}` : ''}`,
        title: (inst?.effectiveSkills ?? [ability.id]).map(id => `${RACER_BY_ID[id].nameCn} · ${RACER_BY_ID[id].description}`).join('\n') || '当前能力失效',
      }, [
        el('button', {
          type: 'button',
          class: 'ma-chip-name',
          text: maRacerName(id),
          title: '查看技能详情',
          'aria-label': `查看${maRacerName(id)}的技能详情`,
          onClick: () => showMaRacerSkill(inst ?? { racerId: id, playerID: pid }),
        }),
        el('span', { class: 'ma-chip-status', text: status }),
      ]);
    });
    const score = (G.totalScores[pid] ?? 0) + (phase === 'race' ? race.bonuses[pid] : 0);
    container.appendChild(el('div', {
      class: `ma-player${isMe ? ' ma-player-me' : ''}${isTurn ? ' ma-player-turn' : ''}`,
      style: `--c:${maColor(pid)}`,
    }, [
      el('div', { class: 'ma-player-head' }, [
        el('div', { class: 'ma-player-identity' }, [
          el('span', { class: 'ma-player-name', text: maPlayerName(pid) }),
          ...(isMe ? [el('span', { class: 'ma-player-you', text: '你' })] : []),
          ...(isTurn ? [el('span', { class: 'ma-player-turn-label', text: '回合' })] : []),
        ]),
        el('span', { class: 'ma-player-score' }, [
          el('strong', { text: String(score) }),
          el('span', { text: '分' }),
        ]),
      ]),
      ...(phase === 'race' && race.step === 'lineup' && race.lineups[pid]
        ? [el('div', { class: 'ma-player-ready', text: '✓ 已锁定阵容' })] : []),
      el('div', { class: 'ma-player-chips' }, chips),
    ]));
  }
}

let maLineupIndex = null;
let maLineup = [];

function renderMaPanel(G, ctx, playerID) {
  const panel = $('#ma-panel');
  const phase = ctx.phase;
  panel.classList.toggle('ma-panel-post', phase === 'post');
  const race = G.race;
  const button = (text, onClick, disabled = false) => el('button', {
    type: 'button', class: 'btn btn-primary', text, onClick, disabled,
  });
  const hint = text => panel.appendChild(el('div', { class: 'ma-panel-hint', text }));

  if (phase === 'race') {
    if (race.step === 'lineup') {
      if (maLineupIndex !== race.index) {
        maLineupIndex = race.index;
        maLineup = [];
      }
      if (playerID == null || !G.players[playerID] || race.lineups[playerID]) {
        hint('等待其他玩家锁定阵容。');
        return;
      }
      hint(`暗选 ${G.racersPerRace} 名上场选手，所有玩家锁定后同时揭晓。`);
      const { team, used } = G.players[playerID];
      panel.appendChild(el('div', { class: 'ma-pool-grid' }, team.filter(id => !used.includes(id)).map(id =>
        maRacerCard(id, () => {
          if (maLineup.includes(id)) maLineup = maLineup.filter(selected => selected !== id);
          else if (maLineup.length < G.racersPerRace) maLineup.push(id);
          panel.replaceChildren();
          renderMaPanel(G, ctx, playerID);
        }, maLineup.includes(id)))));
      panel.appendChild(button(`锁定阵容（${maLineup.length}/${G.racersPerRace}）`,
        () => client.moves.selectRacers(race.index, maLineup.slice()), maLineup.length !== G.racersPerRace));
      return;
    }
    if (race.pending) {
      if (race.pending.playerID !== playerID) {
        hint(`等待 ${maPlayerName(race.pending.playerID)} 处理技能。`);
        return;
      }
      hint(race.pending.label);
      panel.appendChild(el('div', { class: 'ma-options' }, race.pending.options.map(({ label, value, racerId }) =>
        racerId ? maRacerCard(racerId, () => client.moves.chooseAbility(value))
          : button(label, () => client.moves.chooseAbility(value)))));
      return;
    }
    if (race.turnPlayer !== playerID) {
      hint(`等待 ${maPlayerName(race.turnPlayer)} 行动。`);
      return;
    }
    const actions = race.turnOptions.map(id => {
      const inst = race.instances.find(candidate => candidate.instanceId === id);
      return button(`${maRacerName(inst.racerId)} · ${inst.tripped ? '结算绊倒回合' : '开始行动'}`, () => client.moves.moveRacer(id));
    });
    panel.appendChild(el('div', { class: 'ma-options' }, actions));
    return;
  }

  if (phase === 'post') {
    const entries = Object.entries(G.totalScores || {}).sort((a, b) => b[1] - a[1]);
    const winners = G.results.winnerIds;
    panel.appendChild(el('header', { class: 'ma-post-hero' }, [
      el('span', { class: 'ma-post-trophy', text: '🏆', 'aria-hidden': 'true' }),
      el('div', {}, [
        el('div', { class: 'ma-post-eyebrow', text: '胡闹运动会 · 最终战绩' }),
        el('h2', { class: 'ma-post-title', text: `${winners.map(maPlayerName).join('、')}${winners.length > 1 ? ' 并列获胜' : ' 获胜！'}` }),
        el('p', { class: 'ma-post-subtitle', text: `${G.history.length} 场精彩竞速，恭喜${winners.length > 1 ? '各位冠军' : '冠军'}！` }),
      ]),
    ]));
    const standings = el('div', { class: 'ma-post-standings' });
    entries.forEach(([pid, score]) => {
      const rank = 1 + entries.filter(([, other]) => other > score).length;
      const isMe = String(pid) === String(playerID);
      standings.appendChild(el('div', {
        class: `ma-rank-line${isMe ? ' ma-rank-me' : ''}${rank === 1 ? ' ma-rank-winner' : ''}`,
        style: `--c:${maColor(pid)}`,
      }, [
        el('span', { class: 'ma-rank-no', text: `#${rank}` }),
        el('span', { class: 'ma-rank-name', text: maPlayerName(pid) + (isMe ? '（你）' : '') }),
        el('span', { class: 'ma-rank-score', text: `${score} 分` }),
      ]));
    });
    panel.appendChild(standings);
    const medal = (racerId, place, label) => {
      const owner = Object.entries(G.players).find(([, player]) => player.team.includes(racerId))?.[0];
      return el('div', { class: 'ma-medal-result' }, [
        el('span', { class: `ma-medal-label ma-medal-label-${place}`, text: label }),
        el('strong', { class: 'ma-medal-racer', text: racerId ? maRacerName(racerId) : '暂无选手' }),
        el('span', { class: 'ma-medal-owner', text: owner != null ? maPlayerName(owner) : '—' }),
      ]);
    };
    const medals = el('div', { class: 'ma-medals' }, G.history.map(({ trackId, gold, silver }, index) =>
      el('article', { class: 'ma-medal-card' }, [
        el('div', { class: 'ma-medal-heading' }, [
          el('span', { text: `第 ${index + 1} 场` }),
          el('span', { text: TRACK_BY_ID[trackId]?.nameCn ?? trackId }),
        ]),
        medal(gold, 'gold', '金牌'), medal(silver, 'silver', '银牌'),
      ])));
    panel.appendChild(el('section', { class: 'ma-honors', 'aria-labelledby': 'ma-honors-title' }, [
      el('h3', { class: 'ma-post-section-title', id: 'ma-honors-title', text: '每场荣誉榜' }),
      medals,
    ]));
    panel.appendChild(el('div', { class: 'ma-post-actions' }, [backToLobbyButton()]));
  }
}

/** 比赛日志。 */
function renderMaLog(G) {
  const container = $('#ma-log');
  if (!container) return;
  container.innerHTML = '';
  const groups = [];
  for (const entry of G.log || []) {
    // 兼容已有对局中以字符串保存的战报。
    const category = { skill: '技能', status: '状态', terrain: '地形', score: '得分' }[entry.category];
    const message = `${category ? `【${category}】` : ''}${typeof entry === 'string' ? entry : entry.message}`;
    const racerId = typeof entry === 'string'
      ? Object.values(RACER_BY_ID).find(card => message.startsWith(card.nameCn))?.id
      : entry.racerId;
    const previous = groups.at(-1);
    if (racerId && previous?.racerId === racerId) {
      previous.messages.push(message);
    } else {
      groups.push({ racerId, messages: [message] });
    }
  }
  for (const group of groups.slice(-10).reverse()) {
    container.appendChild(el('div', { class: 'ma-log-line', text: group.messages.join(' ') }));
  }
}

let maAnimationEpoch = 0;
let maPreviousLogs = null;
let maDisplayedRace = null;
let maAnimationQueue = Promise.resolve();
let maLatestState = null;

function discardMaAnimations() {
  maAnimationEpoch++;
  maAnimationQueue = Promise.resolve();
  for (const node of document.querySelectorAll('.ma-animation')) {
    for (const animation of node.getAnimations({ subtree: true })) animation.cancel();
    node.remove();
  }
}

document.addEventListener('visibilitychange', () => {
  // 隐藏时使队列失效，回来时直接同步最新状态，不补播旧动作。
  discardMaAnimations();
  if (currentGame?.game.name !== MagicalAthleteGame.name || !maLatestState) return;
  maPreviousLogs = (maLatestState.G.log ?? []).map(entry => JSON.stringify(entry));
  drawMagicalAthlete(maLatestState);
});

function maOverlayPosition(width) {
  const board = $('#ma-track .ma-track-grid') ?? $('#ma-panel');
  const rect = board.getBoundingClientRect();
  const margin = Math.min(width / 2 + 12, innerWidth / 2);
  const left = Math.max(margin, Math.min(innerWidth - margin, rect.left + rect.width / 2));
  const top = Math.max(105, Math.min(innerHeight - 105, rect.top + rect.height / 2));
  return `left:${left}px;top:${top}px`;
}

async function animateMaSkill(event, index, count, reduceMotion) {
  const { source, change, message } = event;
  const token = [...document.querySelectorAll('#ma-track .ma-token')].find(node => node.dataset.racerId === event.id);
  const owner = maRacerName(source);
  const title = change?.ability && change.ability !== source
    ? `${owner} · ${maRacerName(change.ability)}的技能` : owner;
  const content = [
    el('span', { class: 'ma-trigger-step', text: count > 1 ? `技能触发  ${index} / ${count}` : '技能触发' }),
    el('strong', { class: 'ma-trigger-owner', text: title }),
  ];
  if (change) {
    const target = change.target && change.target !== source ? maRacerName(change.target) + '的' : '';
    const label = target + (change.die ? '骰面' : '移动值');
    content.push(el('div', { class: 'ma-trigger-change' }, [
      el('span', { text: label }),
      el('strong', {
        class: change.delta < 0 ? 'is-loss' : change.delta > 0 ? 'is-gain' : 'is-set',
        text: skillValue(change),
      }),
    ]));
  }
  // 数值以外的副作用（如翻倍后绊倒）也要保留。
  if (!change?.ability || change.ability === 'null') {
    content.push(el('div', { class: 'ma-trigger-text', text: message }));
  }
  const popup = el('div', {
    class: 'ma-animation ma-trigger', style: maOverlayPosition(354),
    role: 'status', 'aria-atomic': 'true',
  }, [maRacerPortrait(source), el('div', { class: 'ma-trigger-body' }, content)]);
  document.body.appendChild(popup);
  token?.classList.add('ma-trigger-source');
  try {
    const frames = reduceMotion ? [{ opacity: 1 }, { opacity: 1 }] : [
      { opacity: 0, translate: '0 7px' },
      { opacity: 1, translate: '0 0', offset: .1 },
      { opacity: 1, offset: .91 },
      { opacity: 0 },
    ];
    const duration = change?.ability ? 1100 : Math.min(2400, 950 + message.length * 45);
    await popup.animate(frames, { duration }).finished;
  } finally {
    token?.classList.remove('ma-trigger-source');
    popup.remove();
  }
}

function skipMaPlayback() {
  discardMaAnimations();
  if (maLatestState) drawMagicalAthlete(maLatestState);
}

async function animateMaRoll(event, reduceMotion = false) {
  const dice = el('div', {
    class: 'ma-animation ma-dice-overlay',
    style: maOverlayPosition(156),
    role: 'status',
    'aria-label': `${maRacerName(event.id)}掷出 ${event.value}`,
  }, [
    el('span', { class: 'ma-dice-name', text: maRacerName(event.id) }),
    el('span', { class: 'ma-dice-face', text: '⚀', 'aria-hidden': 'true' }),
  ]);
  document.body.appendChild(dice);
  const face = dice.querySelector('.ma-dice-face');
  const faces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  let tick = 0;
  const timer = reduceMotion ? null : setInterval(() => { face.textContent = faces[tick++ % 6]; }, 65);
  try {
    if (!reduceMotion) await face.animate([
      { transform: 'rotate(-25deg) scale(.7)' },
      { transform: 'rotate(20deg) scale(1.12)', offset: .5 },
      { transform: 'rotate(0deg) scale(1)' },
    ], { duration: 480, easing: 'ease-out' }).finished;
    clearInterval(timer);
    face.textContent = faces[event.value - 1];
    await dice.animate([{ opacity: 1 }, { opacity: 1, offset: .75 }, { opacity: 0 }], { duration: 850 }).finished;
  } finally {
    clearInterval(timer);
    dice.remove();
  }
}

async function animateMaMove(move, epoch) {
  const tokens = [...document.querySelectorAll('#ma-track .ma-token')];
  const token = tokens.find(node => node.dataset.racerId === move.id);
  const destination = document.querySelector(`#ma-track [data-space="${move.to}"] .ma-cell-tokens`);
  if (!token || !destination || move.from === move.to) return;
  const board = token.closest('.ma-track-board');
  const boardRect = board.getBoundingClientRect();
  const original = token.getBoundingClientRect();
  const tokenStyle = getComputedStyle(token);
  const clone = token.cloneNode(true);
  clone.classList.add('ma-animation', 'ma-moving-token');
  clone.removeAttribute('data-racer-id');
  clone.setAttribute('aria-hidden', 'true');
  clone.tabIndex = -1;
  clone.style.cssText += `;left:${original.left - boardRect.left}px;top:${original.top - boardRect.top}px;width:${original.width}px;height:${original.height}px;font-size:${tokenStyle.fontSize}`;
  token.style.visibility = 'hidden';
  board.appendChild(clone);
  updateMaTrackLinks(board);
  const direction = Math.sign(move.to - move.from);
  const positions = move.warp ? [move.to] : Array.from({ length: Math.abs(move.to - move.from) }, (_, index) => move.from + direction * (index + 1));
  const keyframes = [{ transform: 'translate(0,0)', opacity: 1 }];
  for (const pos of positions) {
    const target = board.querySelector(`[data-space="${pos}"] ${pos === move.to ? '.ma-cell-tokens' : '.ma-cell-dot'}`);
    if (!target) continue;
    const rect = target.getBoundingClientRect();
    const x = rect.left + (rect.width - original.width) / 2 - original.left;
    const y = rect.top + (rect.height - original.height) / 2 - original.top;
    keyframes.push({ transform: `translate(${x}px,${y}px)`, opacity: 1 });
  }
  if (move.warp) {
    keyframes[0].opacity = 0.2;
    keyframes[1].opacity = 1;
  }
  try {
    await clone.animate(keyframes, { duration: move.warp ? 300 : Math.min(900, 160 + positions.length * 65), easing: 'ease-in-out' }).finished;
    if (epoch === maAnimationEpoch) destination.appendChild(token);
  } finally {
    token.style.visibility = '';
    clone.remove();
    updateMaTrackLinks(board);
  }
}

function renderMagicalAthlete(state) {
  maLatestState = state;
  const epoch = maAnimationEpoch;
  const logs = state.G.log ?? [];
  const keys = logs.map(entry => JSON.stringify(entry));
  if (maPreviousLogs === null || document.hidden) {
    maPreviousLogs = keys;
    drawMagicalAthlete(state);
    return;
  }
  // 使用日志重叠部分定位新事件，兼容已有服务端尚未带动画序号的战报。
  let overlap = Math.min(maPreviousLogs.length, keys.length);
  while (overlap && !maPreviousLogs.slice(-overlap).every((key, index) => key === keys[index])) overlap--;
  const events = playbackSteps(logs.slice(overlap), maDisplayedRace);
  maPreviousLogs = keys;
  maAnimationQueue = maAnimationQueue.catch(() => {}).then(async () => {
    if (epoch !== maAnimationEpoch) return;
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const steps = events.filter(event => event.raceIndex === maDisplayedRace);
    if (steps.length) {
      const count = steps.filter(event => event.type === 'skill').length;
      let index = 0;
      const skip = el('button', {
        type: 'button', class: 'ma-animation ma-skip-playback', text: '跳过回放',
        onClick: skipMaPlayback,
      });
      document.body.appendChild(skip);
      $('#ma-panel')?.querySelectorAll('button').forEach(button => { button.disabled = true; });
      try {
        for (const event of steps) {
          if (epoch !== maAnimationEpoch) return;
          if (event.type === 'skill') await animateMaSkill(event, ++index, count, reduceMotion);
          if (event.type === 'roll') await animateMaRoll(event, reduceMotion);
          if (event.type === 'move' && !reduceMotion) await Promise.all(event.moves.map(move => animateMaMove(move, epoch)));
        }
      } catch (error) {
        if (epoch === maAnimationEpoch) console.warn('赛道动画播放中断', error);
      } finally {
        skip.remove();
      }
    }
    if (epoch === maAnimationEpoch) drawMagicalAthlete(state);
  });
}

/** Magical Athlete 主渲染入口（按 phase 分发）。 */
function drawMagicalAthlete(state) {
  if (!state) return;
  // 重绘会暂时清空赛道，保留视口位置，避免行动结算后页面跳动。
  const scrollPosition = { left: window.scrollX, top: window.scrollY, behavior: 'instant' };
  currentState = state;
  const { G, ctx, playerID } = state;
  const phase = ctx.phase;
  const layout = $('.ma-layout');
  if (layout) layout.dataset.phase = phase;
  const diceResult = $('#ma-dice-result');
  if (diceResult) {
    const latestRoll = playbackSteps(G.log ?? [], G.race?.index)
      .filter(event => event?.type === 'roll' && event.raceIndex === G.race?.index).at(-1);
    diceResult.hidden = phase !== 'race' || G.race?.step === 'lineup' || !latestRoll;
    diceResult.textContent = latestRoll ? `${maRacerName(latestRoll.id)}掷出 ${['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][latestRoll.value - 1]} ${latestRoll.value}` : '';
  }

  const trackEl = $('#ma-track');
  maDisplayedRace = G.race?.index;
  const poolEl = $('#ma-pool');
  const panelEl = $('#ma-panel');
  const playersEl = $('#ma-players');
  // 终局展示最终排名时隐藏玩家面板，避免与排名信息重复。
  const hidePlayers = phase === 'post';
  maTrackResizeObserver?.disconnect();
  maTrackResizeObserver = null;
  if (trackEl) trackEl.innerHTML = '';
  if (poolEl) poolEl.innerHTML = '';
  if (panelEl) panelEl.innerHTML = '';
  if (playersEl) {
    playersEl.innerHTML = '';
    playersEl.hidden = hidePlayers;
  }

  renderMaStatus(G, ctx);
  renderMaRaceStage(G, ctx);
  if (phase === 'draft') renderMaDraftPool(G, playerID);
  else if (phase === 'race' && G.race.step !== 'lineup') renderMaTrack(G);
  if (!hidePlayers) renderMaPlayers(G, ctx, playerID);
  renderMaPanel(G, ctx, playerID);
  renderMaLog(G);
  window.scrollTo(scrollPosition);
}

const splendorRenderer = createSplendorRenderer({ el, backToLobbyButton, turnClock });
const splendorFlights = createSplendorFlights();
let splendorHintTurn = null;

function canEndSplendorTurn(state) {
  return state?.isConnected && state.ctx.currentPlayer === state.playerID && state.G.step === 'confirm';
}

function renderSplendor(state) {
  const root = $('#splendor-root');
  const animate = splendorFlights.capture(state, root);
  splendorRenderer.render(state, root, client.moves, nicknameMap());
  animate?.();
  if (!canEndSplendorTurn(state)) {
    hideEndTurnHint();
    splendorHintTurn = null;
    return;
  }

  const turn = state.ctx.turn;
  if (splendorHintTurn === turn) return;
  splendorHintTurn = turn;
  const matchID = currentMatchID;
  const stillReady = () => currentMatchID === matchID && currentState?.ctx.turn === turn &&
    canEndSplendorTurn(currentState);
  endTurnHintTimer = setTimeout(() => {
    if (!stillReady()) return;
    showEndTurnHint('本回合行动已完成，是否结束回合？', () => {
      if (stillReady()) client.moves.endTurn();
    });
  }, 5000);
}

const GAME_RENDERERS = {
  [BladesRoseGame.name]: state => renderRose(state, client, nicknameMap(), el, backToLobbyButton, turnClock),
  [BloodBoundGame.name]: state => renderBloodBound(state, client, nicknameMap(), el, backToLobbyButton),
  [CourtisansGame.name]: renderCourtisans,
  [Red7Game.name]: renderRed7,
  [RegicideGame.name]: renderRegicide,
  [PresagesGame.name]: renderPresages,
  [MagicalAthleteGame.name]: renderMagicalAthlete,
  [Take6Game.name]: renderTake6,
  [SplendorGame.name]: renderSplendor,
  [DeadMansDrawGame.name]: state => renderDeadMansDraw(state, client, nicknameMap(), el, backToLobbyButton),
};

// ---------- 卡牌飞行动画（FLIP：First / Last / Invert / Play） ----------

/** Red7：提取每张牌当前的逻辑位置（playerView 后 G 可用）。 */
function red7CardLocations(G) {
  const map = new Map();
  for (const id of Object.keys(G.players || {})) {
    const p = G.players[id];
    if (Array.isArray(p.hand)) for (const c of p.hand) map.set(c.id, 'hand');
    if (Array.isArray(p.palette)) for (const c of p.palette) map.set(c.id, `palette:${id}`);
  }
  if (Array.isArray(G.canvas)) for (const c of G.canvas) map.set(c.id, 'canvas');
  return map;
}

/** Courtisans：提取每张牌当前的逻辑位置。 */
function courtisansCardLocations(G) {
  const map = new Map();
  for (const id of Object.keys(G.players || {})) {
    const p = G.players[id];
    if (Array.isArray(p.hand)) for (const c of p.hand) map.set(c.id, 'hand');
    if (Array.isArray(p.territory)) for (const c of p.territory) map.set(c.id, `territory:${id}`);
  }
  const table = G.table || {};
  if (Array.isArray(table.favored)) for (const c of table.favored) map.set(c.id, 'table:favored');
  if (Array.isArray(table.disfavored)) for (const c of table.disfavored) map.set(c.id, 'table:disfavored');
  // discard 不在界面上渲染，不纳入位置映射：被刺客移除的牌视为「消失」，播放飞出动画
  return map;
}

/** Regicide：提取每张牌当前的逻辑位置（playerView 后仅自己手牌为数组）。 */
function regicideCardLocations(G) {
  const map = new Map();
  for (const id of Object.keys(G.players || {})) {
    const p = G.players[id];
    if (Array.isArray(p.hand)) for (const c of p.hand) map.set(c.id, 'hand');
  }
  if (Array.isArray(G.discard)) for (const c of G.discard) map.set(c.id, 'discard');
  if (G.enemy) map.set(G.enemy.id, 'enemy');
  if (Array.isArray(G.slain)) for (const c of G.slain) map.set(c.id, 'slain');
  // 城堡 / 酒馆不在界面上逐张渲染，不纳入位置映射
  return map;
}

/** Presages：自己手牌 + 场上所有牌；弃牌堆不渲染。 */
function presagesCardLocations(G) {
  const map = new Map();
  for (const id of Object.keys(G.players || {})) {
    const p = G.players[id];
    if (Array.isArray(p.hand)) for (const c of p.hand) map.set(c.id, 'hand');
  }
  if (Array.isArray(G.field)) {
    for (const e of G.field) map.set(e.card.id, `field:${e.owner}`);
  }
  return map;
}

// ---------- Take 6! 渲染 ----------

let take6Selection = null;
let take6Playback = null;

function resetTake6UI() {
  take6Playback?.animation?.cancel();
  take6Playback = null;
  take6Selection = null;
}

function take6BullIcon(alt = '') {
  return el('img', { class: 't6-bull-icon', src: TAKE6_BULL_ICON, alt, width: 12, height: 12 });
}

/** Take6 卡牌节点：数字 + 牛头数。 */
function take6CardNode(card, { mini = false, selected = false, committed = false, onClick } = {}) {
  const cls = ['t6-card'];
  if (mini) cls.push('t6-card-mini');
  if (selected) cls.push('t6-card-selected');
  if (committed) cls.push('t6-card-committed');

  const bulls = card.bulls ?? bullsOf(card.number);
  // 根据牛头数用不同色阶
  const bullsCls = bulls >= 5 ? 't6-bulls-5' : bulls >= 3 ? 't6-bulls-3' : bulls >= 2 ? 't6-bulls-2' : 't6-bulls-1';
  if (bullsCls) cls.push(bullsCls);

  const label = `${card.number} 号 · ${bulls} 个牛头`;
  const attrs = { class: cls.join(' '), 'data-card-id': card.id, title: label };
  if (!mini) Object.assign(attrs, { type: 'button', disabled: !onClick, 'aria-label': label, 'aria-pressed': String(selected), onClick });

  const kids = [
    el('span', { class: 't6-num', text: String(card.number) }),
    el('span', { class: 't6-bulls' }, [
      take6BullIcon(),
      el('span', { class: 't6-bulls-count', text: String(bulls) }),
    ]),
  ];
  return el(mini ? 'div' : 'button', attrs, kids);
}

/** 4 列牌阵渲染。 */
function renderTake6Rows(G, playerID, reveal = G.mustChooseColumn ? G.reveal : null, placed = reveal?.placements.length ?? 0) {
  const container = $('#table');
  container.innerHTML = '';

  container.appendChild(el('div', { class: 'section-label section-label-canvas' }, [
    el('span', { text: `第 ${G.roundNumber} 轮 · 4 列牌阵` }),
    el('span', { class: 'section-label-sub', text: `每列最多 5 张，接成第 6 张需收走` }),
  ]));

  if (reveal) {
    container.appendChild(el('div', { class: 't6-reveal', 'aria-label': '本回合亮出的牌' }, [
      el('span', { class: 't6-reveal-label', text: '本回合亮牌' }),
      el('div', { class: 't6-reveal-cards' }, reveal.cards.map(({ card }, index) =>
        el('div', { class: 't6-reveal-slot' }, index < placed ? [] : [take6CardNode(card, { mini: true })])
      )),
    ]));
  }

  const rowsWrap = el('div', { class: 't6-rows' });
  const canChooseColumn = playerID != null && G.mustChooseColumn?.playerID === playerID;
  for (let i = 0; i < G.rows.length; i++) {
    const col = G.rows[i];

    const colCls = ['t6-column'];
    if (col.length >= 5) colCls.push('t6-column-full');
    if (canChooseColumn) colCls.push('t6-column-pickable');

    const cardNodes = col.map((c) => take6CardNode(c, { mini: true }));
    rowsWrap.appendChild(el('div', {
      class: colCls.join(' '),
      'data-column-index': String(i),
      onClick: canChooseColumn ? () => client.moves.chooseColumn(i) : undefined,
      role: canChooseColumn ? 'button' : undefined,
    }, [
      el('div', { class: 't6-col-head' }, [
        el('span', { class: 't6-col-num', text: `第 ${i + 1} 列` }),
        el('span', { class: 't6-col-count', text: `${col.length}/5` }),
      ]),
      el('div', { class: 't6-col-cards' }, cardNodes),
    ]));
  }
  container.appendChild(rowsWrap);
}

/** 玩家面板渲染（昵称 + 累计牛头 + 手牌数 + 出牌状态）。 */
function renderTake6Players(G, playerID) {
  const container = $('#players');
  container.innerHTML = '';
  const nicknames = nicknameMap();
  container.appendChild(el('div', { class: 'section-label section-label-palette' }, [
    el('span', { text: '玩家面板' }),
    el('span', { class: 'section-label-sub', text: '累计牛头达到 66 时结束' }),
  ]));

  for (const id of G.playOrder) {
    const p = G.players[id];
    const isMe = id === playerID;
    const hasPicked = p.pickedCard === true || Number.isInteger(p.pickedCard);
    const handCount = Array.isArray(p.hand) ? p.hand.length : p.hand;
    const needsColumn = G.mustChooseColumn?.playerID === id;
    const status = G.ended ? '已结算' : needsColumn ? '待选列' : hasPicked ? '已出牌' : '待出牌';
    const pCls = ['t6-player'];
    if (isMe) pCls.push('t6-player-self');
    if (p.totalBulls >= 66) pCls.push('t6-over66');

    const statusCls = ['t6-player-status'];
    if (needsColumn) statusCls.push('t6-must-choose');
    else if (hasPicked) statusCls.push('t6-picked');

    container.appendChild(el('div', { class: pCls.join(' ') }, [
      playerNameNode(id, nicknames, { me: isMe }),
      el('div', { class: 't6-player-stats' }, [
        el('span', { class: 't6-hand-count', text: `手牌 ${handCount}` }),
        el('span', { class: 't6-bulls-tag', title: `累计 ${p.totalBulls} 个牛头` }, [
          take6BullIcon('牛头'), String(p.totalBulls),
        ]),
      ]),
      el('span', { class: statusCls.join(' '), text: status }),
    ]));
  }
}

/** 手牌与出牌按钮共用本地选择，确认后才发送动作。 */
function renderTake6Controls(state, animating = false) {
  const { G, ctx, playerID } = state;
  const me = G.players[playerID];
  const hand = Array.isArray(me?.hand) && !(animating && G.reveal.roundNumber !== G.roundNumber) ? me.hand : [];
  const canPlay = !animating && ctx.phase === 'play' && !G.ended && !G.results && !G.mustChooseColumn && hand.length > 0;
  if (!canPlay || take6Selection?.roundNumber !== G.roundNumber || take6Selection?.handSize !== hand.length) {
    take6Selection = null;
  }
  const selectedIndex = take6Selection ? hand.findIndex(card => card.id === take6Selection.cardID) : -1;
  const committedIndex = me?.pickedCard;

  const container = $('#hand');
  container.innerHTML = '';
  // 界面按牌面排序，提交时仍使用服务端手牌中的索引。
  const sortedHand = hand.map((card, index) => ({ card, index })).sort((a, b) => a.card.number - b.card.number);
  sortedHand.forEach(({ card, index }, position) => {
    container.appendChild(take6CardNode(card, {
      selected: index === selectedIndex,
      committed: index === committedIndex,
      onClick: canPlay ? (event) => {
        const restoreFocus = document.activeElement === event.currentTarget;
        take6Selection = index === selectedIndex || index === committedIndex
          ? null
          : { cardID: card.id, roundNumber: G.roundNumber, handSize: hand.length };
        renderTake6Controls(state);
        if (restoreFocus) container.children[position].focus({ preventScroll: true });
      } : undefined,
    }));
  });

  const panel = $('#play-panel');
  panel.innerHTML = '';
  if (animating) {
    panel.appendChild(el('p', { class: 't6-action-hint', text: '亮出的牌正在依次入阵。' }));
    return;
  }
  if (G.results) return;

  if (G.mustChooseColumn) {
    const needsColumn = G.mustChooseColumn.playerID === playerID;
    panel.appendChild(el('p', {
      class: needsColumn ? 't6-action-hint t6-action-forced' : 't6-action-hint',
      text: needsColumn ? '你的牌比所有列尾都小，请点击上方任一列收走。' : `等待玩家 ${pLabel(G.mustChooseColumn.playerID)} 选择一列收走。`,
    }));
    return;
  }

  if (!canPlay) {
    panel.appendChild(el('p', { class: 't6-action-hint', text: me ? '手牌已空，等待其他玩家。' : '等待其他玩家。' }));
    return;
  }

  const selectedCard = hand[selectedIndex];
  const committedCard = hand[committedIndex];
  let hint = '请选择一张手牌。';
  if (selectedCard) hint = `已选 ${selectedCard.number} 号牌。`;
  else if (committedCard) hint = `已出 ${committedCard.number} 号牌，等待其他玩家。`;

  panel.appendChild(el('div', { class: 't6-play-actions' }, [
    el('p', { class: 't6-action-hint', text: hint }),
    el('button', {
      class: 'btn btn-primary t6-play-btn',
      type: 'button',
      text: '出牌',
      disabled: !selectedCard,
      onClick: () => {
        if (!selectedCard) return;
        take6Selection = null;
        renderTake6Controls(state);
        client.moves.pickCard(selectedIndex);
      },
    }),
  ]));
}

/** Take6 结算面板。 */
function renderTake6Gameover(G) {
  const box = $('#gameover');
  if (!G.results) {
    box.style.display = 'none';
    box.innerHTML = '';
    gameoverScrolled = false;
    return;
  }
  const { winners, scores, roundNumber, reason } = G.results;
  const nicknames = nicknameMap();
  box.style.display = 'block';
  box.innerHTML = '';
  box.appendChild(el('h2', { text: `第 ${roundNumber} 轮结束 · 游戏结束` }));
  box.appendChild(el('p', { class: 'go-summary' }, [
    el('span', { text: reason + ' 获胜者：' }),
    ...winners.flatMap((w, i) => (i === 0
      ? [playerNameNode(w, nicknames)]
      : [el('span', { text: '、' }), playerNameNode(w, nicknames)])),
    el('span', { text: `（最少牛头 ${G.results.minBulls}）` }),
  ]));

  const standings = [...G.playOrder].sort((a, b) => scores[a] - scores[b]);
  const rows = standings.map(id => {
    const score = scores[id];
    const scoreEl = el('span', { class: 'go-score', text: `${score} 个牛头` });
    if (justEnded) animateScore(scoreEl, score);
    const isWinner = winners.includes(id);
    return el('div', { class: `go-row ${isWinner ? 'go-row-winner' : ''}` }, [
      playerNameNode(id, nicknames),
      scoreEl,
      isWinner ? el('span', { class: 'go-winner-tag', text: '🏆 获胜' }) : null,
    ].filter(Boolean));
  });

  box.appendChild(el('div', { class: 'go-scores' }, rows));

  // 历史轮次
  if (G.roundHistory && G.roundHistory.length > 1) {
    box.appendChild(el('h3', { text: '历史轮次累计' }));
    const hist = el('div', { class: 't6-history' });
    const head = el('div', { class: 't6-hist-row t6-hist-head' }, [
      el('span', { text: '轮次' }),
      ...standings.map(id => el('span', { text: `玩家 ${pLabel(id)}` })),
    ]);
    hist.appendChild(head);
    for (const r of G.roundHistory) {
      const row = el('div', { class: 't6-hist-row' }, [
        el('span', { text: `第 ${r.roundNumber} 轮后` }),
        ...standings.map(id => el('span', {}, [String(r.scores[id]), take6BullIcon('牛头')])),
      ]);
      hist.appendChild(row);
    }
    box.appendChild(hist);
  }

  box.appendChild(backToLobbyButton());
  scrollToGameover(box);
}

function drawTake6(state) {
  const { G, playerID } = state;
  justEnded = !!G.results && !prevEnded;
  prevEnded = !!G.results;

  renderTake6Rows(G, playerID);
  renderTake6Players(G, playerID);
  renderTake6Controls(state);
  renderTake6Gameover(G);
}

/** 逐张播放服务器已结算的落牌，在等待选列或换轮时再显示最新状态。 */
async function playTake6Reveal(playback) {
  playback.running = true;
  try {
    while (take6Playback === playback) {
      const state = playback.latest;
      const { G } = state;
      const reveal = G.reveal;
      const justRevealed = playback.revealID !== reveal?.id;
      const placed = justRevealed ? 0 : playback.placed;
      if (!reveal || placed >= reveal.placements.length || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        playback.revealID = reveal?.id;
        playback.placed = reveal?.placements.length ?? 0;
        drawTake6(state);
        if (justRevealed && G.mustChooseColumn) showTake6Board();
        return;
      }

      // 保留亮牌时的牌阵，结算最后一手后也能先看完动画再换轮。
      const rows = reveal.rows.map(row => [...row]);
      const board = { rows, roundNumber: reveal.roundNumber };
      function place(index) {
        const { columnIndex, takeColumn } = reveal.placements[index];
        const card = reveal.cards[index].card;
        if (takeColumn) rows[columnIndex] = [card];
        else rows[columnIndex].push(card);
        return columnIndex;
      }

      for (let index = 0; index < placed; index++) place(index);
      playback.revealID = reveal.id;
      renderTake6Controls(state, true);
      renderTake6Rows(board, state.playerID, reveal, placed);
      if (justRevealed) showTake6Board();

      for (let index = placed; index < reveal.placements.length; index++) {
        const source = $('.t6-reveal-cards').children[index].getBoundingClientRect();
        const columnIndex = place(index);
        renderTake6Rows(board, state.playerID, reveal, index + 1);
        const target = $('.t6-rows').children[columnIndex].querySelector('.t6-col-cards').lastElementChild;
        const destination = target.getBoundingClientRect();
        target.classList.add('t6-card-flying');
        playback.animation = target.animate([
          { transform: `translate(${source.left - destination.left}px, ${source.top - destination.top}px)` },
          { transform: 'translate(0, 0)' },
        ], {
          duration: 1000,
          delay: index === 0 && justRevealed ? 180 : 0,
          easing: 'ease-in-out',
          fill: 'backwards',
        });
        await playback.animation.finished.catch(() => {});
        if (take6Playback !== playback) return;
        playback.animation = null;
        target.classList.remove('t6-card-flying');
        playback.placed = index + 1;
      }
    }
  } finally {
    playback.running = false;
  }
}

function showTake6Board() {
  const board = $('#table');
  if (board.getBoundingClientRect().top < 0) board.scrollIntoView({ block: 'start' });
}

/** 首次同步直接展示当前牌阵，后续落牌才播放动画。 */
function renderTake6(state) {
  const reveal = state.G.reveal;
  if (!take6Playback) {
    take6Playback = {
      latest: state,
      revealID: reveal?.id,
      placed: reveal?.placements.length ?? 0,
      animation: null,
      running: false,
    };
    drawTake6(state);
    return;
  }
  take6Playback.latest = state;
  if (!take6Playback.running) void playTake6Reveal(take6Playback);
}

/** 摸牌飞入动画的起点锚点：手牌区上方（牌堆方向），无手牌区时退回视口顶部中央。 */
function deckAnchorRect() {
  const hand = $('#hand');
  if (hand) {
    const r = hand.getBoundingClientRect();
    return { left: r.left + r.width / 2, top: r.top - 24 };
  }
  return { left: window.innerWidth / 2, top: 0 };
}

/** 按当前对局的游戏分发渲染，并在渲染前后做卡牌飞行动画。 */
function renderGame(state) {
  if (!state) return;
  const fn = currentGame && GAME_RENDERERS[currentGame.game.name];
  if (!fn) return;
  if ([Take6Game, SplendorGame, DeadMansDrawGame, BloodBoundGame, BladesRoseGame].some(game => currentGame.game.name === game.name)) {
    fn(state);
    return;
  }

  const G = state.G || {};
  const locFns = {
    [Red7Game.name]: red7CardLocations,
    [RegicideGame.name]: regicideCardLocations,
    [PresagesGame.name]: presagesCardLocations,
  };
  const locFn = (currentGame && locFns[currentGame.game.name]) || courtisansCardLocations;
  const currLocs = locFn(G);
  const firstRender = prevCardLocations.size === 0;

  // First：记录将移动/消失的牌旧位置，识别新牌
  const oldRects = new Map();
  const moved = [];
  const added = [];
  const removed = [];
  if (!firstRender) {
    // 一次性收集旧卡牌节点建索引，避免逐张 querySelector 反复遍历 DOM
    const oldNodes = new Map();
    for (const n of document.querySelectorAll('[data-card-id]')) oldNodes.set(n.dataset.cardId, n);

    for (const [id, to] of currLocs) {
      const from = prevCardLocations.get(id);
      const node = oldNodes.get(id);
      if (node) {
        if (from !== to) {
          oldRects.set(id, node.getBoundingClientRect());
          moved.push({ id, from, to });
        }
      } else if (from === undefined) {
        added.push({ id });
      }
    }
    for (const [id] of prevCardLocations) {
      if (!currLocs.has(id)) {
        const node = oldNodes.get(id);
        if (node) removed.push({ clone: node.cloneNode(true), rect: node.getBoundingClientRect() });
      }
    }
  }

  // 渲染（全量重建 DOM，同步执行）
  fn(state);

  // Last + Invert + Play：确有移动/新增时才建新节点索引并补间
  if (moved.length || added.length) {
    const newNodes = new Map();
    for (const n of document.querySelectorAll('[data-card-id]')) newNodes.set(n.dataset.cardId, n);

    for (const m of moved) {
      const node = newNodes.get(m.id);
      const or = oldRects.get(m.id);
      if (!node || !or) continue;
      const nr = node.getBoundingClientRect();
      const dx = or.left - nr.left;
      const dy = or.top - nr.top;
      if (dx || dy) {
        node.animate(
          [{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }],
          { duration: 420, easing: 'cubic-bezier(.22,.68,.35,1)' },
        );
      }
    }

    if (added.length) {
      const anchor = deckAnchorRect();
      for (const a of added) {
        const node = newNodes.get(a.id);
        if (!node) continue;
        node.classList.remove('card-enter'); // 移除 CSS 弹入动画，避免与飞入动画叠加冲突
        const nr = node.getBoundingClientRect();
        const dx = anchor.left - nr.left;
        const dy = anchor.top - nr.top;
        node.animate(
          [
            { transform: `translate(${dx}px,${dy}px) scale(0.7)`, opacity: 0 },
            { transform: 'translate(0,0) scale(1)', opacity: 1 },
          ],
          { duration: 650, easing: 'ease-out' },
        );
      }
    }
  }

  // 消失牌：用克隆节点在原位置播放飞出
  for (const r of removed) {
    r.clone.removeAttribute('data-card-id'); // 克隆节点不参与后续节点索引
    r.clone.style.position = 'fixed';
    r.clone.style.left = `${r.rect.left}px`;
    r.clone.style.top = `${r.rect.top}px`;
    r.clone.style.width = `${r.rect.width}px`;
    r.clone.style.height = `${r.rect.height}px`;
    r.clone.style.margin = '0';
    r.clone.style.zIndex = '9999';
    r.clone.style.pointerEvents = 'none';
    document.body.appendChild(r.clone);
    const anim = r.clone.animate(
      [
        { transform: 'translate(0,0)', opacity: 1 },
        { transform: 'translate(0,-26px) scale(0.72)', opacity: 0 },
      ],
      { duration: 460, easing: 'ease-in' },
    );
    anim.onfinish = () => r.clone.remove();
  }

  prevCardLocations = currLocs;
}

// ---------- 房间等待界面 ----------

/**
 * 渲染房间等待界面。
 * 座位昵称 / 在线状态来自 boardgame.io 推送的 client.matchData；
 * 「准备」状态来自游戏状态 G.lobby.ready。
 */
function renderLobby(state) {
  $('#room-match-id').textContent = currentMatchID || '-';

  const seatsEl = $('#room-seats');
  const countEl = $('#room-count');
  const actionEl = $('#room-action');
  const statusEl = $('#room-status');
  seatsEl.innerHTML = '';
  const previousCount = $('#bot-count')?.valueAsNumber;
  const previousStarter = $('#splendor-starter')?.value;
  actionEl.innerHTML = '';
  statusEl.textContent = '';

  const matchData = client ? client.matchData : null;
  if (!state || !matchData) {
    countEl.textContent = '正在连接房间…';
    seatsEl.appendChild(el('div', { class: 'empty-hint', text: '正在与服务器同步房间信息…' }));
    return;
  }

  const seats = [...matchData].sort((a, b) => a.id - b.id);
  const total = seats.length;
  const readyMap = (state.G && state.G.lobby && state.G.lobby.ready) || {};
  const filledSeats = seats.filter(s => s.name);
  const joined = filledSeats.length;
  // 不同游戏最少开局人数不同（如 Presages 需要 4 人）
  const minStart = Math.max(2, (currentGame && currentGame.game && currentGame.game.minPlayers) || 2);
  // Bot 没有 socket 连接，始终视为在线；准备状态由服务端自动设置
  const allOnline = filledSeats.every(s => s.isBot || s.isConnected === true);
  const allReady = filledSeats.every(s => readyMap[String(s.id)]);
  const canStart = joined >= minStart && allOnline && allReady;
  const hostID = String(state.G.hostID ?? '0');
  const isHost = roomInfo && String(roomInfo.playerID) === hostID;

  countEl.textContent = `玩家 ${joined}/${total} · ${canStart ? '全员就位，可以开局' : joined < minStart ? `至少 ${minStart} 人开局` : '等待就位'}`;

  seats.forEach(s => {
    const filled = Boolean(s.name);
    const online = s.isBot || s.isConnected === true;
    const ready = Boolean(readyMap[String(s.id)]);
    const isMe = roomInfo && String(s.id) === roomInfo.playerID;
    const cls = ['seat'];
    if (filled) cls.push('seat-filled');
    else cls.push('seat-empty');
    if (online) cls.push('online');
    if (ready) cls.push('ready');

    const badges = [];
    if (isMe) badges.push(el('span', { class: 'badge badge-me', text: '你' }));
    if (filled && String(s.id) === hostID) badges.push(el('span', { class: 'badge badge-host', text: '房主' }));
    if (filled && s.isBot) badges.push(el('span', { class: 'badge badge-bot', text: 'AI', title: 'AI 机器人' }));
    const seatName = el('div', { class: 'seat-name', text: filled ? s.name : '虚位以待' });
    if (badges.length) seatName.appendChild(el('span', { class: 'seat-badges' }, badges));

    let stateText = '空位 · 等待加入';
    if (filled) stateText = ready ? (online ? '已就位' : '已准备 · 重连中…') : '准备中…';

    const seatChildren = [
      el('div', { class: 'seat-head' }, [
        el('span', { class: 'seat-no player-tag' }, [el('span', { text: '座位' }), playerNoBadge(s.id)]),
      ]),
      seatName,
      el('div', { class: `seat-state ${online ? 'is-online' : ''}` }, [
        el('span', { class: `dot ${s.isBot ? 'dot-bot' : online ? 'dot-on' : filled ? 'dot-off' : 'dot-empty'}` }),
        el('span', { text: stateText }),
      ]),
    ];
    if (isHost && filled && !isMe) {
      seatChildren.push(el('button', {
        class: 'btn btn-sm btn-leave',
        title: '踢出房间',
        'aria-label': `将${s.name}踢出房间`,
        onClick: async (event) => {
          if (!window.confirm(`确定要将「${s.name}」踢出房间吗？`)) return;
          const button = event.currentTarget;
          button.disabled = true;
          statusEl.textContent = '';
          try {
            await kickMatch(currentMatchID, roomInfo.playerID, roomInfo.credentials, s.id);
          } catch (e) {
            statusEl.textContent = e.message;
            button.disabled = false;
          }
        },
      }));
    }
    seatsEl.appendChild(el('div', { class: cls.join(' ') }, seatChildren));
  });

  let startingPlayer;
  if (joined < minStart) {
    actionEl.appendChild(el('div', {
      class: 'room-hint',
      text: isHost
        ? `至少还需 ${minStart - joined} 名玩家，把对局 ID 发给好友加入吧。`
        : `等待其他玩家加入…（${joined}/${total}，至少 ${minStart} 人开局）`,
    }));
  } else if (!allOnline) {
    actionEl.appendChild(el('div', { class: 'room-hint', text: '有玩家连接中断，等待重新连接…' }));
  } else if (!allReady) {
    actionEl.appendChild(el('div', { class: 'room-hint', text: '玩家准备中…' }));
  } else if (isHost) {
    if (gameName() === MagicalAthleteGame.name) {
      const config = state.G.config;
      const choices = (title, name, options, selected, onSelect) =>
        el('fieldset', { class: 'ma-edition-picker' }, [
          el('legend', { text: title }),
          ...options.map(([value, label]) => el('label', { class: 'ma-edition-option' }, [
            el('input', {
              type: 'radio', name, value: String(value), checked: selected === value,
              onChange: event => { if (event.target.checked) onSelect(value); },
            }),
            el('span', { text: label }),
          ])),
        ]);
      actionEl.appendChild(choices('角色与赛道', 'ma-edition',
        TRACK_SEQUENCES.map(preset => [preset.id, preset.id === 'mixed' ? '两代混玩' : preset.nameCn]),
        config?.edition ?? 'g1_only', value => client.moves.setEdition(value)));
      if (joined === 3) {
        actionEl.appendChild(choices('三人局 · 每人上场人数', 'ma-racers',
          [[false, '单人上场'], [true, '双人上场']],
          config?.doubleRacers ?? false, value => client.moves.setConfig(value)));
      }
    }
    if (gameName() === SplendorGame.name) {
      const picker = el('select', { id: 'splendor-starter' }, [
        el('option', { value: RANDOM_STARTER, text: '随机' }),
        ...filledSeats.map(seat => el('option', { value: String(seat.id), text: seat.name })),
      ]);
      picker.value = filledSeats.some(seat => String(seat.id) === previousStarter) ? previousStarter : RANDOM_STARTER;
      startingPlayer = picker;
      actionEl.appendChild(el('label', { class: 'sp-starter-field' }, [
        el('span', { text: '起始玩家' }), picker,
      ]));
    }
  } else {
    actionEl.appendChild(el('div', { class: 'room-hint room-ready-hint', text: '全部玩家已就位，等待房主开始游戏…' }));
  }

  if (!isHost) return;
  const startButton = el('button', {
    class: 'btn btn-primary btn-start',
    text: '开始游戏', disabled: !canStart,
    onClick: () => {
      try {
        if (startingPlayer) client.moves.startGame(startingPlayer.value);
        else client.moves.startGame();
      } catch (e) {
        statusEl.textContent = `无法开始：${e.message}`;
      }
    },
  });
  actionEl.appendChild(startButton);
  if (joined === total) return;

  const available = total - joined;
  const count = el('input', {
    id: 'bot-count', type: 'number', inputmode: 'numeric', min: 1, max: available,
    'aria-label': '添加机器人数量',
    onInput: () => adjust(0, true),
    onBlur: () => adjust(0),
  });
  const minus = el('button', {
    type: 'button', text: '−', 'aria-label': '减少机器人数量', onClick: () => adjust(-1),
  });
  const plus = el('button', {
    type: 'button', text: '+', 'aria-label': '增加机器人数量', onClick: () => adjust(1),
  });
  function adjust(delta, editing = false) {
    if (editing && !count.value) return;
    const value = Math.trunc(count.valueAsNumber || 1) + delta;
    count.value = Math.max(1, Math.min(available, value));
    minus.disabled = count.valueAsNumber <= 1;
    plus.disabled = count.valueAsNumber >= available;
  }
  count.value = previousCount || 1;
  adjust(0);
  const botButton = el('button', {
    class: 'btn btn-bot', text: '添加 AI 机器人',
    onClick: async () => {
      adjust(0);
      controls.disabled = true;
      statusEl.textContent = '';
      try {
        await addBotMatch(currentMatchID, roomInfo.playerID, roomInfo.credentials, count.valueAsNumber);
      } catch (e) {
        if (controls.isConnected) statusEl.textContent = e.message;
      } finally {
        controls.disabled = false;
      }
    },
  });
  const controls = el('fieldset', { class: 'bot-controls', 'aria-label': '添加 AI 机器人' }, [
    el('div', { class: 'bot-stepper' }, [minus, count, plus]), botButton,
  ]);
  actionEl.appendChild(controls);
}

// ---------- 会话持久化（localStorage：刷新 / 关闭浏览器后仍可恢复） ----------

/** 保存当前房间与座位信息，供刷新后恢复。 */
function saveSession() {
  if (!roomInfo) return;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      ...roomInfo,
      playerName: currentPlayerName,
      game: gameName(),
    }));
  } catch {
    // 存储不可用时静默降级：仅本次刷新无法自动恢复，不影响正常游戏
  }
}

/** 读取已保存的房间与座位信息；缺失或格式异常时返回 null。 */
function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || !saved.matchID || saved.playerID == null || !saved.credentials || !saved.game) return null;
    return saved;
  } catch {
    return null;
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // 忽略存储异常
  }
}

/**
 * 刷新后恢复上次的房间与座位：凭本地保存的凭证重连，避免退回首页。
 * 仅当对局仍存在、且座位仍属于本玩家（未被服务端释放）时才恢复。
 * @returns {Promise<boolean>} 是否恢复成功
 */
async function restoreSession() {
  const saved = loadSession();
  if (!saved) return false;

  const game = getGame(saved.game);
  if (!game) {
    clearSession();
    return false;
  }
  currentGame = game;

  const status = $('#library-status');
  const goneMsg = '上次的对局已结束，请重新选择游戏并创建或加入。';
  const abort = () => {
    clearSession();
    status.textContent = goneMsg;
    return false;
  };

  status.textContent = '正在恢复上次的对局…';

  let data;
  try {
    const res = await fetch(`${API_BASE}/games/${gameName()}/${saved.matchID}`);
    if (!res.ok) return abort(); // 房间已被销毁
    data = await res.json();
  } catch {
    return abort();
  }

  // 座位被释放（玩家已离开房间，服务端会清掉座位昵称），
  // 或对局 ID 被复用后落到他人座位（昵称不符）时，均不再恢复。
  const seat = (Array.isArray(data.players) ? data.players : [])
    .find(p => p && String(p.id) === String(saved.playerID));
  if (!seat || !seat.name || (saved.playerName && seat.name !== saved.playerName)) return abort();

  currentPlayerName = saved.playerName || '';
  $('#player-name').value = currentPlayerName;
  status.textContent = '';
  enterRoom(saved.matchID, saved.playerID, saved.credentials, saved.playerName);
  return true;
}

// ---------- 游戏库：选择游戏 ----------

/** 渲染游戏库卡片网格。 */
function renderLibrary() {
  const grid = $('#game-grid');
  grid.innerHTML = '';
  for (const g of GAMES) {
    grid.appendChild(el('div', {
      class: 'game-card',
      style: `--c:${g.color}`,
      role: 'button',
      tabindex: '0',
      'aria-label': `创建「${g.chineseTitle}」房间`,
      onClick: () => createLibraryRoom(g),
      onKeydown: (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        createLibraryRoom(g);
      },
    }, [
      el('div', {
        class: 'library-cover',
        'aria-hidden': 'true',
        style: `background-image: url("${g.cover}")${g.coverSize ? `; background-size: ${g.coverSize}` : ''}${g.coverPosition ? `; background-position: ${g.coverPosition}` : ''}`,
      }),
      el('div', { class: 'game-card-body' }, [
        el('div', { class: 'library-title-row' }, [
          el('h3', { class: 'game-card-title', text: g.chineseTitle }),
          el('span', { class: 'game-card-tagline', text: g.tagline.split('·')[0].trim() }),
        ]),
      ]),
    ]));
  }
}

/** 按需加载游戏专属 CSS（base.css 已静态引入，游戏 CSS 首次需要时动态注入；带版本号防浏览器缓存）。 */
function ensureGameCSS(game) {
  const css = game && game.css;
  if (!css || loadedCSS.has(css)) return;
  loadedCSS.add(css);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `${css}?v=${CSS_VERSION}`;
  document.head.insertBefore(link, document.getElementById('card-designs'));
}

/** 按当前游戏把对应的 <template> 注入到游戏界面容器。 */
function mountGameTemplate(game) {
  const body = $('#game-body');
  if (!body) return;
  maTrackResizeObserver?.disconnect();
  maTrackResizeObserver = null;
  body.innerHTML = '';
  const tpl = game && game.template ? document.getElementById(game.template) : null;
  if (tpl) body.appendChild(tpl.content.cloneNode(true));
}

// ---------- 进入房间 / 切换界面 ----------

function showLibraryScreen() {
  document.body.classList.add('library-home');
  document.body.classList.remove('lobby-home');
  inGameScreen = false;
  $('#join-dialog').close();
  $('#lobby').style.display = 'none';
  $('#game').style.display = 'none';
  $('#library').style.display = 'block';
  renderLibrary();
}

function showLobbyScreen() {
  document.body.classList.remove('library-home');
  document.body.classList.add('lobby-home');
  inGameScreen = false;
  hideEndTurnHint(); // 返回大厅时清除可能残留的结束回合提示
  $('#library').style.display = 'none';
  $('#join-dialog').close();
  $('#game').style.display = 'none';
  $('#lobby').style.display = 'block';
  $('#lobby h1').textContent = currentGame?.chineseTitle || '游戏房间';
  const subtitle = $('#lobby-subtitle');
  if (subtitle) subtitle.textContent = `${playerRange()}就位后，由房主开始游戏`;
}

/** 检测游戏标题是否超出显示宽度，超出则标记 is-overflow 并写入滚动距离（配合 CSS 左右滚动动画）。 */
function updateGameTitleMarquee() {
  const title = $('#game-title');
  const text = $('#game-title-text');
  if (!title || !text) return;
  const overflow = text.scrollWidth - text.clientWidth;
  if (overflow > 2) {
    title.classList.add('is-overflow');
    title.style.setProperty('--marquee-shift', `${overflow}px`);
  } else {
    title.classList.remove('is-overflow');
    title.style.removeProperty('--marquee-shift');
  }
}

function showGameScreen() {
  document.body.classList.remove('library-home');
  document.body.classList.remove('lobby-home');
  if (!inGameScreen) {
    inGameScreen = true;
    resetRed7Selection();
    resetRegicideSelection();
    resetPresagesSelection();
    mountGameTemplate(currentGame);
    $('#library').style.display = 'none';
    $('#join-dialog').close();
    $('#lobby').style.display = 'none';
    $('#game').style.display = 'block';
  }
  // 顶栏仅展示中文游戏名
  const titleText = $('#game-title-text');
  if (titleText) titleText.textContent = currentGame ? currentGame.chineseTitle : '';
  updateGameTitleMarquee();
  $('#match-id').textContent = currentMatchID;
  // 进行中仅当前房主可结束；本局结束后所有玩家都可返回房间大厅
  const isHost = !!roomInfo && roomInfo.playerID === String(currentState?.G.hostID ?? '0');
  const isGameover = !!(currentState && currentState.G && currentState.G.results);
  $('#end-game-btn').style.display = (isHost || isGameover) ? '' : 'none';
  const endText = isGameover ? '回到房间' : '结束游戏';
  const endLabel = $('#end-game-btn').querySelector('.gh-label');
  if (endLabel) endLabel.textContent = endText;
  $('#end-game-btn').setAttribute('aria-label', endText);
}

function roomTransport(options) {
  const transport = SocketIO({ server: API_BASE })(options);
  const connect = transport.connect.bind(transport);
  transport.connect = () => {
    connect();
    transport.socket.on('roomClosed', (matchID, { message }) => {
      if (currentMatchID === matchID) resetToLibrary(message || '房间已关闭。');
    });
    transport.socket.on('playerKicked', (matchID, { playerID, message }) => {
      if (currentMatchID !== matchID || !roomInfo || String(roomInfo.playerID) !== String(playerID)) return;
      resetToLibrary(message || '你已被房主踢出房间。');
    });
  };
  return transport;
}

/** 创建 / 加入成功后进入房间：立刻建立游戏连接，在大厅阶段等待房主开始。 */
function enterRoom(matchID, playerID, credentials, playerName) {
  // 加入接口与历史会话可能返回不同的座位 ID 类型，统一后再用于房主权限与客户端身份判断
  playerID = String(playerID);
  ensureGameCSS(currentGame); // 覆盖创建/加入/会话恢复所有路径
  roomInfo = { matchID, playerID, credentials };
  if (playerName) currentPlayerName = playerName;
  saveSession(); // 记录会话，刷新后可自动恢复
  inGameScreen = false;
  currentState = null;
  resetGameUIState();
  currentMatchID = matchID;
  showLobbyScreen();
  renderLobby(null);

  client = Client({
    game: currentGame.game,
    matchID,
    playerID,
    credentials,
    multiplayer: roomTransport,
    // 关闭 boardgame.io 内置调试面板（Controls/Players/Moves/G/ctx）
    debug: false,
  });

  client.subscribe(state => {
    if (!state) {
      // 尚未完成首次同步
      showLobbyScreen();
      renderLobby(null);
      return;
    }

    const view = { ...state, playerID };
    currentState = view;
    const phase = state.ctx && state.ctx.phase;

    if ((phase && phase !== 'lobby') || state.ctx.gameover) {
      // 房主已开始游戏（或游戏已结束）：进入游戏界面
      showGameScreen();
      renderGame(view);
      return;
    }

    if (currentGame?.game.name === BloodBoundGame.name) resetBloodBoundNotes(client, playerID);

    // 回到大厅阶段（进入房间 / 本局结束返回房间）：重置单局界面状态
    resetGameUIState();
    // 大厅阶段：以服务端状态为准自动准备（幂等，且可在丢包/竞争时重发）
    if (state.isConnected && view.G?.lobby && !view.G.lobby.ready[roomInfo.playerID]) {
      client.moves.lobbyReady();
    }
    showLobbyScreen();
    renderLobby(view);
  });

  client.start();
}

/** 断开当前游戏连接并回到游戏库。 */
function resetToLibrary(message) {
  if (client) {
    client.stop();
    client = null;
  }
  currentState = null;
  currentGame = null;
  discardMaAnimations();
  maLatestState = null;
  maPreviousLogs = null;
  resetRed7Selection();
  resetRegicideSelection();
  resetTake6UI();
  splendorFlights.reset();
  hideEndTurnHint();
  seenCardIds.clear();
  prevEnded = false;
  justEnded = false;
  gameoverScrolled = false;
  currentMatchID = null;
  roomInfo = null;
  inGameScreen = false;
  clearSession(); // 主动离开后不再自动恢复

  // 清空游戏界面残留（模板内元素可能尚未注入，需空值安全）
  for (const sel of ['#players', '#table', '#log', '#hand', '#play-panel', '#task-panel', '#gameover', '#room-seats', '#room-action', '#game-body']) {
    const node = $(sel);
    if (node) node.innerHTML = '';
  }
  $('#gameover').style.display = 'none';
  $('#match-id').textContent = '-';
  const copyBtn = $('#copy-match-btn');
  const copyLabel = copyBtn.querySelector('.gh-label');
  if (copyLabel) copyLabel.textContent = '复制';
  else copyBtn.textContent = '复制';
  $('#room-copy-btn').textContent = '复制邀请';
  $('#room-count').textContent = '';

  showLibraryScreen();
  $('#library-status').textContent = message || '';
}

// ---------- 设置界面事件 ----------

let libraryBusy = false;
function setLibraryBusy(busy) {
  libraryBusy = busy;
  for (const button of document.querySelectorAll('#open-join-btn, #join-btn, #close-join-btn')) button.disabled = busy;
  for (const card of document.querySelectorAll('#library .game-card')) card.classList.toggle('is-busy', busy);
  $('#player-name').disabled = busy;
}

async function createLibraryRoom(game) {
  if (libraryBusy) return;
  const status = $('#library-status');
  const playerName = $('#player-name').value.trim();
  if (!isValidPlayerName(playerName)) {
    status.textContent = PLAYER_NAME_ERROR;
    $('#player-name').focus();
    return;
  }
  setLibraryBusy(true);
  currentGame = game;
  status.textContent = '正在创建房间…';
  try {
    const matchID = await createMatch();
    const { playerID, credentials } = await joinMatch(matchID, playerName, 0);
    status.textContent = '';
    enterRoom(matchID, playerID, credentials, playerName);
  } catch (e) {
    status.textContent = `创建失败：${e.message}`;
  } finally {
    setLibraryBusy(false);
  }
}

function bindSetupEvents() {
  const nameInput = $('#player-name');
  let savedName;
  try { savedName = localStorage.getItem(PLAYER_NAME_KEY); } catch { /* Storage may be unavailable. */ }
  const previousName = loadSession()?.playerName;
  nameInput.value = isValidPlayerName(savedName) ? savedName
    : isValidPlayerName(previousName) ? previousName : randomPlayerName();
  const persistName = () => {
    if (!isValidPlayerName(nameInput.value)) return;
    try { localStorage.setItem(PLAYER_NAME_KEY, nameInput.value); } catch { /* Keep the in-memory value. */ }
  };
  persistName();
  nameInput.addEventListener('input', persistName);
  nameInput.addEventListener('compositionend', persistName);
  $('#open-join-btn').addEventListener('click', () => {
    if (!isValidPlayerName(nameInput.value.trim())) {
      $('#library-status').textContent = PLAYER_NAME_ERROR;
      nameInput.focus();
      return;
    }
    $('#library-status').textContent = '';
    $('#join-status').textContent = '';
    $('#join-dialog').showModal();
    $('#join-match').focus();
  });
  $('#close-join-btn').addEventListener('click', () => $('#join-dialog').close());
  $('#join-dialog').addEventListener('cancel', event => { if (libraryBusy) event.preventDefault(); });
  $('#join-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (libraryBusy) return;
    const matchID = $('#join-match').value.trim();
    const playerName = $('#player-name').value.trim();
    const status = $('#join-status');
    if (!isValidPlayerName(playerName)) {
      status.textContent = PLAYER_NAME_ERROR;
      return;
    }
    if (!/^\d{4}$/.test(matchID)) {
      status.textContent = '请输入4位对局 ID';
      return;
    }
    setLibraryBusy(true);
    status.textContent = '正在加入房间…';
    try {
      const response = await fetch(`${API_BASE}/rooms/${matchID}`);
      if (!response.ok) throw new Error(await readErrorMessage(response, '查询房间失败'));
      const { gameName: targetGame } = await response.json();
      currentGame = getGame(targetGame);
      if (!currentGame) throw new Error('房间游戏不可用');
      // 不传座位号：由服务端自动分配第一个空座位
      const { playerID, credentials } = await joinMatch(matchID, playerName);
      status.textContent = '';
      $('#join-match').value = matchID;
      enterRoom(matchID, playerID, credentials, playerName);
      return;
    } catch (e) {
      if (!e.message.startsWith('昵称已被')) {
        status.textContent = `加入失败：${e.message}`;
        return;
      }
      $('#join-dialog').close();
      $('#library-status').textContent = e.message;
    } finally {
      setLibraryBusy(false);
    }
    nameInput.focus();
    nameInput.select();
  });
}

/** 同步兜底复制（剪贴板 API 不可用或失败时使用）。 */
function copyViaTextarea(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}

/** 复制文本，并在按钮上给出短暂反馈（图标按钮仅切换文案标签，不动 SVG 图标）。 */
async function copyText(text, btn, originalLabel) {
  const label = btn ? btn.querySelector('.gh-label') : null;
  if (label) label.textContent = '已复制';
  else if (btn) btn.textContent = '已复制';
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      copyViaTextarea(text);
    }
  } catch {
    copyViaTextarea(text);
  }
  if (btn) setTimeout(() => {
    if (label) label.textContent = originalLabel;
    else if (btn) btn.textContent = originalLabel;
  }, 1200);
}

/** 房间等待界面事件：复制对局 ID、离开房间。 */
function bindRoomEvents() {
  $('#room-copy-btn').addEventListener('click', () => {
    if (currentMatchID) copyText(currentMatchID, $('#room-copy-btn'), '复制邀请');
  });

  $('#room-leave-btn').addEventListener('click', async () => {
    if (!window.confirm('确定要离开房间吗？')) return;
    const info = roomInfo;
    if (info) await leaveMatch(info.matchID, info.playerID, info.credentials).catch(() => {});
    resetToLibrary('你已离开房间，可返回游戏库重新选择游戏。');
  });
}

/** 游戏页事件：复制对局 ID、结束本局 / 回到房间（清空本局信息，全员退回大厅，房间可复用）。 */
function bindGameEvents() {
  $('#copy-match-btn').addEventListener('click', () => {
    if (currentMatchID) copyText(currentMatchID, $('#copy-match-btn'), '复制');
  });

  // 视口尺寸变化时重新检测标题是否需要左右滚动
  window.addEventListener('resize', updateGameTitleMarquee);
  red7MobileLayout.addEventListener('change', () => {
    if (inGameScreen && currentGame?.game.name === Red7Game.name && currentState?.G) {
      renderRed7RuleArea(currentState.G);
    }
  });

  $('#end-game-btn').addEventListener('click', () => {
    // 本局已自然结束：任意玩家点击均可让全员回到房间大厅（可开始新一局）
    const isGameover = !!(currentState && currentState.G && currentState.G.results);
    if (isGameover) {
      client.moves.backToLobby();
      return;
    }
    // 进行中：仅房主可结束，并通过 move 广播给所有玩家统一返回房间大厅
    if (!roomInfo || roomInfo.playerID !== String(currentState?.G.hostID ?? '0')) return;
    if (!window.confirm('确定要结束本局吗？本局信息将被清除且不做结算，所有玩家将回到房间大厅。')) return;
    client.moves.backToLobby();
  });
}

async function init() {
  bindSetupEvents();
  bindRoomEvents();
  bindGameEvents();
  // 默认展示游戏库
  showLibraryScreen();
  // 刷新页面后自动回到上次的房间 / 对局（无有效会话则留在游戏库）
  await restoreSession();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
