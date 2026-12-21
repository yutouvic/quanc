/**
 * src/games.js
 * 游戏库注册表：所有可玩的游戏及其元数据。
 *
 * 新增游戏的步骤：
 * 1. 在 src/ 下新建游戏定义文件（boardgame.io Game 对象，name 需全局唯一）。
 * 2. 在本文件 import 该游戏并加入 GAMES 数组。
 * 3. 在 src/client.js 的 GAME_RENDERERS 中注册该游戏的渲染函数。
 *
 * 说明：boardgame.io 用 game.name 作为大厅路由（/games/:name/...），
 * 因此这里统一以 game.name 作为游戏库的查找键，避免重复维护一套 id。
 */

import { BladesRoseGame } from './blades-rose.js';
import { BloodBoundGame } from './blood-bound.js';
import { CourtisansGame } from './courtisans.js';
import { Red7Game } from './red7.js';
import { RegicideGame } from './regicide.js';
import { PresagesGame } from './presages.js';
import { MagicalAthleteGame } from './magical-athlete.js';
import { Take6Game } from './take6.js';
import { DeadMansDrawGame } from './dead-mans-draw.js';
import { SplendorGame } from './splendor.js';

export const TAKE6_BULL_ICON = 'assets/take6/bull-head.svg';

export const GAMES = [
  {
    title: 'Courtisans',
    chineseTitle: '宫廷权谋',
    cover: 'assets/library/courtisans.webp?v=3',
    tagline: '2-5 人 · 拔河机制',
    description: '六大家族争名逐利，是扶持，是制衡，还是打压？间谍潜伏、刺客暗算、贵族权重，阴谋一触即发。',
    icon: '🦁',
    color: '#d6c01bff',
    game: CourtisansGame,
    css: 'css/courtisans.css',
    template: 'template-courtisans',
  },
  {
    title: 'Red7',
    chineseTitle: '红7',
    cover: 'assets/library/red7.webp?v=2',
    tagline: '2-4 人 · 可变规则 · 中途淘汰',
    description: '计划不如变化快。7个点数、7种颜色，规则组合千变万化。淘汰你的对手，坚持活到最后。',
    icon: '🌈',
    color: '#e53935',
    game: Red7Game,
    css: 'css/red7.css',
    template: 'template-red7',
  },
  {
    title: 'Regicide',
    chineseTitle: '弑君者',
    cover: 'assets/library/regicide.webp?v=2',
    tagline: '2-4 人 · 合作游戏 · 全体生存',
    description: '全体玩家合力齐心击败 12 位敌人，巧妙运用花色和组合，抵御魔王的进攻，不能丢下任何一个队友，否则你们就会落败。',
    icon: '⚔️',
    color: '#78c96cff',
    game: RegicideGame,
    css: 'css/regicide.css',
    template: 'template-regicide',
  },
  {
    title: 'Presages',
    chineseTitle: '奥秘小队',
    cover: 'assets/library/presages.webp?v=3',
    tagline: '4-6 人 · 团队对抗 · 奥秘对决',
    description: '玩家结成小队，在禁止沟通的默契中出牌、结算奥秘效果，率先赢得两轮的小队获胜。',
    icon: '🔮',
    color: '#613f9bff',
    game: PresagesGame,
    css: 'css/presages.css',
    template: 'template-presages',
  },
  {
    title: 'Magical Athlete',
    chineseTitle: '胡闹运动会',
    cover: 'assets/library/magical-athlete.webp?v=2',
    tagline: '2-6 人 · 骰子竞速 · 能力大乱斗',
    description: '两代共 72 名选手、4 条赛道与 13 张扭扭卡。可选择一代、二代或混玩，蛇形选秀组队，竞逐四场比赛的累计积分。',
    icon: '🏃',
    color: '#ff8f3f',
    game: MagicalAthleteGame,
    css: 'css/magical-athlete.css',
    template: 'template-magical-athlete',
  },
  {
    title: 'Take 6!',
    chineseTitle: '谁是牛头王',
    cover: 'assets/library/take6.webp?v=2',
    tagline: '2-10 人 · 同步出牌 · 数字接龙',
    description: '同时出牌、从小到大接龙。接成第 6 张必须收走该列，否则你得选一列带牛头走。累计 66 个牛头触发结局，牛头最少者获胜。',
    icon: TAKE6_BULL_ICON,
    color: '#8b5a2b',
    game: Take6Game,
    css: 'css/take6.css',
    template: 'template-take6',
  },
  {
    title: 'Splendor',
    chineseTitle: '璀璨宝石',
    cover: 'assets/library/splendor.webp?v=1',
    coverSize: 'cover',
    coverPosition: 'center 12%',
    tagline: '2-4 人 · 宝石交易 · 永久折扣',
    description: '在沙漠商路上收集宝石、购置发展卡，积累永久折扣与声望，吸引贵族来访。',
    icon: '💎',
    color: '#be8043',
    game: SplendorGame,
    css: 'css/splendor.css',
    template: 'template-splendor',
  },
  {
    title: 'Dead Man’s Draw',
    chineseTitle: '亡命神抽',
    cover: 'assets/dead-mans-draw/longship.svg',
    coverSize: 'cover',
    tagline: '2-4 人 · 抽牌爆牌 · 宝物入库',
    description: '雾海寻宝，逐张翻牌：花色重复便爆牌，收进宝库的每种花色只算最大点数。十种花色各怀奇技，贪多还是收手？',
    icon: '⚓',
    color: '#54caba',
    game: DeadMansDrawGame,
    css: 'css/dead-mans-draw.css',
    template: 'template-dead-mans-draw',
  },
  {
    title: 'Blades & Rose', chineseTitle: '血与刃的白蔷薇',
    cover: 'assets/blades-rose.svg', coverSize: 'cover',
    tagline: '5-10 人 · 隐藏身份 · 献祭博弈',
    description: '大教堂钟声响起，传递奉献硬币，唤醒水晶。护送白蔷薇与花蕾完成献祭，或让血刃在同一刻现身。',
    icon: '✥', color: '#a34450', game: BladesRoseGame,
    css: 'css/blades-rose.css', template: 'template-blades-rose',
  },
  {
    title: 'Blood Bound', chineseTitle: '血契猎杀',
    cover: 'assets/blood-bound/night.svg', coverSize: 'cover',
    tagline: '6-12 人 · 隐藏身份 · 阵营推理',
    description: '血月升起，玫瑰与野兽围坐古堡。每一刀都揭开一条线索，找出敌方族长，提防审判者的诅咒。',
    icon: '🗡', color: '#ac3045', game: BloodBoundGame,
    css: 'css/blood-bound.css', template: 'template-blood-bound',
  },
];

/** 按 game.name 查找游戏条目；未找到返回 null。 */
export function getGame(gameName) {
  return GAMES.find((g) => g.game.name === gameName) || null;
}
