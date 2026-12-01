/** 角色、赛道与扭扭卡元数据。 */

/** 一代 36 角色（Magical Athlete）。 */
export const MA_G1_RACERS = [
  { id: 'alchemist',    generation: 'g1', nameCn: '炼金术师', nameEn: 'Alchemist',    skill: "Transmute 'N' Scoot", flavor: '实验室里可能有很多小老鼠在捣乱。',       description: '主动移动掷出 1 或 2 时，可选择改为移动 4 格。' },
  { id: 'blimp',        generation: 'g1', nameCn: '飞艇',     nameEn: 'Blimp',        skill: 'Blow It',              flavor: '可能有某种软着陆能力。',               description: '回合开始时：还没到达第二弯道 → 主动移动 +3；在第二弯道上或之后 → 主动移动 -1。' },
  { id: 'baba_yaga',    generation: 'g1', nameCn: '芭芭雅嘎', nameEn: 'Baba Yaga',    skill: 'Leg It',               flavor: '脾气古怪的老婆婆？',                   description: '任何人停在我的格子上，或我停在别人的格子上时，绊倒该选手。' },
  { id: 'banana',       generation: 'g1', nameCn: '香蕉',     nameEn: 'Banana',       skill: 'The Slip',             flavor: '香蕉皮太滑了。',                       description: '任何选手经过我时，该选手被绊倒。' },
  { id: 'centaur',      generation: 'g1', nameCn: '半人马',   nameEn: 'Centaur',      skill: 'Hoofwhack',            flavor: '跑步高手。',                           description: '我经过一名选手时，该选手后退 2 格（不能退到起点之前）。' },
  { id: 'cheerleader',  generation: 'g1', nameCn: '啦啦队长', nameEn: 'Cheerleader',  skill: 'Rah Rah',              flavor: '想鼓励大家。',                         description: '主动移动前：可选择让末位选手移动 2 格 → 自己移动 1 格；并列末位则全部被推动。' },
  { id: 'coach',        generation: 'g1', nameCn: '教练',     nameEn: 'Coach',        skill: 'Good Hustle',          flavor: '觉得没人真的努力。',                   description: '与我同格的所有选手（含自己）主动移动 +1。' },
  { id: 'copycat',      generation: 'g1', nameCn: '复制猫',   nameEn: 'Copycat',      skill: 'Copy That',            flavor: '可能没什么自己的能力。',               description: '拥有当前领先选手的能力（不复制赛前类能力）；并列领先则自选。' },
  { id: 'dicemonger',   generation: 'g1', nameCn: '骰子贩子', nameEn: 'Dicemonger',   skill: 'Dicey Deals',          flavor: '卖骰子的小贩子。',                     description: '每个选手每回合可重掷 1 次主动移动骰；其他选手重掷时我移动 1 格。' },
  { id: 'duelist',      generation: 'g1', nameCn: '决斗者',   nameEn: 'Duelist',      skill: 'Duel!',                flavor: '好斗的家伙。',                         description: '有选手与我同格时可发起决斗：双方掷骰，高点者移动 2 格（平局则我赢）。' },
  { id: 'egg',          generation: 'g1', nameCn: '蛋',       nameEn: 'Egg',          skill: 'Scramble',             flavor: '不知道是什么蛋。',                     description: '赛前：从牌堆抽 3 张选手卡选 1 张，我获得该选手能力（保留蛋的棋子）。' },
  { id: 'flip_flop',    generation: 'g1', nameCn: '翻转蛙',   nameEn: 'Flip Flop',    skill: 'Flop Flip',            flavor: '翻来翻去。',                           description: '可选择不掷骰，改为与另一名选手交换位置（传送，不算移动）。' },
  { id: 'genius',       generation: 'g1', nameCn: '天才',     nameEn: 'Genius',       skill: 'Think Good',           flavor: '自信的聪明人。',                       description: '每次主动移动掷骰前，可选择预测本次骰面；猜对则本回合结束后额外获得一回合。' },
  { id: 'gunk',         generation: 'g1', nameCn: '粘液怪',   nameEn: 'Gunk',         skill: "Goop 'Em",             flavor: '黏糊糊的。',                           description: '所有其他选手的主动移动 -1（减移动格数而非骰面点数）。' },
  { id: 'hare',         generation: 'g1', nameCn: '野兔',     nameEn: 'Hare',         skill: 'Hubris',               flavor: '骄傲的野兔。',                         description: '主动移动 +2；但若回合开始时我独占领先位置，跳过主动移动。' },
  { id: 'heckler',      generation: 'g1', nameCn: '嘲讽者',   nameEn: 'Heckler',      skill: 'Schadenfreude',        flavor: '幸灾乐祸。',                           description: '有选手回合结束时停在距其起始位置 1 格以内（含原地），我移动 2 格。' },
  { id: 'huge_baby',    generation: 'g1', nameCn: '巨大婴儿', nameEn: 'Huge Baby',    skill: 'Really Huge',          flavor: '好巨大。',                             description: '起点格外，任何人不得停在我的格子上；即将停入者改放到我后方一格。' },
  { id: 'hypnotist',    generation: 'g1', nameCn: '催眠师',   nameEn: 'Hypnotist',    skill: 'Hssssst',              flavor: '催眠。',                               description: '主动移动前，可选择将一名选手传送到我的格子上。' },
  { id: 'inchworm',     generation: 'g1', nameCn: '蠕虫',     nameEn: 'Inchworm',     skill: 'Wriggle',              flavor: '扭来扭去的小蠕虫。',                   description: '其他选手掷出 1 时，该选手跳过移动，我移动 1 格。' },
  { id: 'lackey',       generation: 'g1', nameCn: '跟班',     nameEn: 'Lackey',       skill: 'Very Good Sire',       flavor: '小跟班。',                             description: '其他选手掷出 6 时，在其移动之前我先移动 2 格。' },
  { id: 'legs',         generation: 'g1', nameCn: '长腿',     nameEn: 'Legs',         skill: 'Jog',                  flavor: '腿很长。',                             description: '可选择跳过掷骰，直接移动 5 格（算主动移动，受粘液怪/教练影响）。' },
  { id: 'leaptoad',     generation: 'g1', nameCn: '跳蛙',     nameEn: 'Leaptoad',     skill: 'Jumpfrog',             flavor: '跳来跳去。',                           description: '移动时，跳过有其他选手的格子（不停入）。' },
  { id: 'lovable_loser',generation: 'g1', nameCn: '可爱输家', nameEn: 'Lovable Loser',skill: "D'Aww",                flavor: '可爱的输家。',                         description: '主动移动前，若我独占末位，获得 1 片铜星积分片。' },
  { id: 'magician',     generation: 'g1', nameCn: '魔术师',   nameEn: 'Magician',     skill: 'Poof',                 flavor: '魔术大师。',                           description: '主动移动最多可重掷 2 次，必须使用最后掷出的结果。' },
  { id: 'mastermind',   generation: 'g1', nameCn: '策士',     nameEn: 'Mastermind',   skill: 'Know-It-All',          flavor: '自以为是的策士。',                     description: '赛前：预测本场冠军；猜对则比赛立即结束，我获得第二名。' },
  { id: 'mouth',        generation: 'g1', nameCn: '大嘴',     nameEn: 'M.O.U.T.H.',   skill: 'Chomp',                flavor: '大嘴巴。',                             description: '停在恰好有 1 名其他选手的格子上时，淘汰该选手。' },
  { id: 'party_animal', generation: 'g1', nameCn: '派对动物', nameEn: 'Party Animal', skill: 'Animal Magnetism',     flavor: '派对狂。',                             description: '主动移动前：所有选手向我靠近 1 格；每有 1 人与我同格，我的主动移动 +1。' },
  { id: 'rocket_scientist', generation: 'g1', nameCn: '火箭科学家', nameEn: 'Rocket Scientist', skill: 'Kablooey', flavor: '火箭科学。', description: '可选择将主动移动骰面翻倍移动；若这样做，移动后被绊倒。' },
  { id: 'romantic',     generation: 'g1', nameCn: '浪漫者',   nameEn: 'Romantic',     skill: 'Ah, Love!',            flavor: '爱看别人谈恋爱。',                     description: '任何选手停在恰好有 1 名其他选手的格子上时，我移动 2 格。' },
  { id: 'scoocher',     generation: 'g1', nameCn: '挤挤怪',   nameEn: 'Scoocher',     skill: 'Scooch Scooch',        flavor: '挤来挤去。',                           description: '其他选手的能力生效时，我移动 1 格。' },
  { id: 'skipper',      generation: 'g1', nameCn: '跳跃者',   nameEn: 'Skipper',      skill: 'Salty Dog',            flavor: '水手。',                               description: '任何人掷出 1 时，我成为下一个行动者。' },
  { id: 'sisyphus',     generation: 'g1', nameCn: '西西弗斯', nameEn: 'Sisyphus',     skill: 'Keep Rollin',          flavor: '永远在推石头。',                       description: '赛前获得 4 分。主动移动掷出 6 时传送回起点并失去 1 分，然后继续主动移动。' },
  { id: 'stickler',     generation: 'g1', nameCn: '纠察员',   nameEn: 'Stickler',     skill: 'Actually...',           flavor: '严格的纠察。',                         description: '其他选手必须恰好到达终点格（不多不少），超出则整次取消。' },
  { id: 'suckerfish',   generation: 'g1', nameCn: '吸盘鱼',   nameEn: 'Suckerfish',   skill: 'Sucker!',              flavor: '吸在别人身上。',                       description: '我与某选手同格时，对方每开始一段新的移动，我可选择跟随其移动到新位置。' },
  { id: 'third_wheel',  generation: 'g1', nameCn: '电灯泡',   nameEn: 'Third Wheel',  skill: 'Roll Through',         flavor: '电灯泡。',                             description: '主动移动前，可选择传送到任何恰好有 2 名选手的格子上。' },
  { id: 'twin',         generation: 'g1', nameCn: '双子',     nameEn: 'Twin',         skill: 'Double Dip',           flavor: '双胞胎。',                             description: '赛前：可选择任何往届冠军的能力参赛（保留双子棋子）。' },
];

/** 二代 36 角色（Second Wind）。 */
export const MA_G2_RACERS = [
  { id: 'bite_mark',     generation: 'g2', nameCn: '咬痕',     nameEn: 'Bite Mark',     skill: 'HUUAARRGGHHH!!!!', flavor: '变身咬你！',                      hooks: ['beforeMove', 'onPass'] },
  { id: 'blunderdog',    generation: 'g2', nameCn: '笨狗',     nameEn: 'Blunderdog',    skill: 'BLUNDERTRAIL',     flavor: '笨狗。',                          hooks: ['beforeMove'] },
  { id: 'cheatah',       generation: 'g2', nameCn: '骗子豹',   nameEn: 'Cheatah',       skill: 'SLEIGHT OF PAW',  flavor: '出老千的猎豹。',                  hooks: ['beforeMove'] },
  { id: 'critic',        generation: 'g2', nameCn: '评论家',   nameEn: 'Critic',        skill: 'BON MOTS',        flavor: '只会喷。',                        hooks: ['turnStart'] },
  { id: 'diva',          generation: 'g2', nameCn: '绝色美人', nameEn: 'Diva',          skill: 'QUELLE DRAMATIQUE!', flavor: '戏剧女王。',                     hooks: ['turnStart'] },
  { id: 'doppelgangster',generation: 'g2', nameCn: '替身怪',   nameEn: 'Doppelgängster',skill: 'TAKE A DIVE',     flavor: '冒充冠军。',                      hooks: ['postRace'] },
  { id: 'gloth',         generation: 'g2', nameCn: '软泥怪',   nameEn: 'Gloth',         skill: 'GLORPOR',         flavor: '懒洋洋的软泥。',                  hooks: ['always', 'postRace'] },
  { id: 'hog_knight',    generation: 'g2', nameCn: '野猪骑士', nameEn: 'Hog Knight',    skill: 'PIGGYBACK',       flavor: '骑着野猪跑。',                    hooks: ['always', 'onSame'] },
  { id: 'hopfrog',       generation: 'g2', nameCn: '蹦跶蛙',   nameEn: 'Hopfrog',       skill: 'BOIOIOING',       flavor: 'BOIOIOING！',                     hooks: ['afterMove'] },
  { id: 'hotel',         generation: 'g2', nameCn: '旅馆',     nameEn: 'Hotel',         skill: 'MONOPOLIZE',      flavor: '收费旅馆。',                      hooks: ['onSame'] },
  { id: 'icarus',        generation: 'g2', nameCn: '伊卡洛斯', nameEn: 'Icarus',        skill: 'FLIGHT RISK',     flavor: '飞得太高会掉下来。',              hooks: ['always', 'afterMove'] },
  { id: 'kraken',        generation: 'g2', nameCn: '克拉肯',   nameEn: 'Kraken',        skill: 'GET OVER HERE',   flavor: '拉所有人过来。',                  hooks: ['turnStart'] },
  { id: 'kingtripper',   generation: 'g2', nameCn: '绊倒王',   nameEn: 'Kingtripper',   skill: 'REGISLIDE',       flavor: '绊倒别人的国王。',                hooks: ['turnStart'] },
  { id: 'le_saboteur',   generation: 'g2', nameCn: '破坏者',   nameEn: 'Le Saboteur',   skill: 'TROIS REVOIR',    flavor: '讨厌数字 3。',                    hooks: ['always'] },
  { id: 'magical_athlete', generation: 'g2', nameCn: '魔法运动员', nameEn: 'Magical Athlete', skill: 'FLEXOMANCY', flavor: '本游戏的头牌。', hooks: ['beforeMove', 'onPass'] },
  { id: 'mole',          generation: 'g2', nameCn: '鼹鼠',     nameEn: 'Mole',          skill: 'TUNNELIN\'',      flavor: '地下隧道。',                      hooks: ['turnStart'] },
  { id: 'mr_dice_guy',   generation: 'g2', nameCn: '骰子先生', nameEn: 'Mr. Dice Guy',  skill: 'YES! MORE!',      flavor: '就爱骰子。',                      hooks: ['beforeMove'] },
  { id: 'mush',          generation: 'g2', nameCn: '缝合怪',   nameEn: 'Mush',          skill: 'GLOBSTER MASH',   flavor: '拼拼凑凑。',                      hooks: ['beforeMove'] },
  { id: 'nemesis',       generation: 'g2', nameCn: '复仇女神', nameEn: 'Nemesis',       skill: 'GRUDGE MATCH',    flavor: '记仇。',                          hooks: ['always'] },
  { id: 'nepo_baby',     generation: 'g2', nameCn: '关系户宝宝', nameEn: 'Nepo Baby',   skill: 'HUGELY RICH',     flavor: '有钱真的可以为所欲为。',          hooks: ['preRace'] },
  { id: 'null',          generation: 'g2', nameCn: '故障',     nameEn: 'Null',          skill: '[VOID]',          flavor: '[VOID]。',                        hooks: ['always'] },
  { id: 'overtaker',     generation: 'g2', nameCn: '超车手',   nameEn: 'Overtaker',     skill: 'SKULLDIGGERY',    flavor: '擅长超车。',                      hooks: ['always'] },
  { id: 'party_pooper',  generation: 'g2', nameCn: '派对扫兴鬼', nameEn: 'Party Pooper', skill: 'NOISE COMPLAINT', flavor: '业主委员会的小动物。',           hooks: ['always', 'roll6'] },
  { id: 'penguin',       generation: 'g2', nameCn: '企鹅',     nameEn: 'Penguin',       skill: 'TUMMY TIME',      flavor: '冰雪关卡起飞。',                  hooks: ['onPassed', 'always'] },
  { id: 're_runner',     generation: 'g2', nameCn: '重播选手', nameEn: 'Re-Runner',     skill: 'RUN IT BACK',     flavor: '下饭老剧。',                      hooks: ['postRace', 'turnStart'] },
  { id: 'show_off',      generation: 'g2', nameCn: '炫技者',   nameEn: 'Show-Off',      skill: 'GUYS, WATCH!',    flavor: '令人捏把汗的特技。',              hooks: ['beforeMove'] },
  { id: 'soulmate',      generation: 'g2', nameCn: '灵魂伴侣', nameEn: 'Soulmate',      skill: 'TWIN FLAME',      flavor: '桌游与伴侣绝配。',                hooks: ['preRace', 'turnStart'] },
  { id: 'speed_demon',   generation: 'g2', nameCn: '速度恶魔', nameEn: 'Speed Demon',   skill: 'TERMINAL VELOCITY', flavor: '拍卖师诵读《死灵之书》时被召唤。', hooks: ['always', 'turnStart'] },
  { id: 'spoilsport',    generation: 'g2', nameCn: '爱哭鬼',   nameEn: 'Spoilsport',    skill: 'CRY FOUL',        flavor: '不想带他玩但他发脾气。',          hooks: ['turnStart'] },
  { id: 'stepdad',       generation: 'g2', nameCn: '后爸',     nameEn: 'Stepdad',       skill: 'STEP UP',         flavor: '让你母亲开心，对继子女好。',      hooks: ['always', 'postRace'] },
  { id: 'streaker',      generation: 'g2', nameCn: '裸奔者',   nameEn: 'Streaker',      skill: 'EXHIBIT B',       flavor: '规则书没写香蕉不能裸奔。',        hooks: ['onPass'] },
  { id: 'stunner',       generation: 'g2', nameCn: '惊艳者',   nameEn: 'Stunner',       skill: 'STOP TRAFFIC',    flavor: '你嫉妒吗？',                      hooks: ['always'] },
  { id: 'switcharoo',    generation: 'g2', nameCn: '狸猫换太子', nameEn: 'Switcharoo',   skill: 'MARSWAPIAL',      flavor: '来自"下半球（澳洲）"，也能翻到上面。', hooks: ['afterMove'] },
  { id: 'tail',          generation: 'g2', nameCn: '尾巴',     nameEn: 'Tail',          skill: 'REAR END',        flavor: '总聊依恋类型。',                  hooks: ['turnStart'] },
  { id: 'the_hose',      generation: 'g2', nameCn: '水管蛇',   nameEn: 'The Hose',      skill: 'POWER WASH',      flavor: '祈祷永远别遇上洒水器。',          hooks: ['afterMove'] },
  { id: 'understudy',    generation: 'g2', nameCn: '替身演员', nameEn: 'Understudy',    skill: 'THE METHOD',      flavor: '平时只是备选，名字挤在插页卡片上。', hooks: ['preRace'] },
];

/** 两代合计 72 角色。 */
export const ALL_RACERS = [...MA_G1_RACERS, ...MA_G2_RACERS];

/** 按 generation 分组的便捷查找。 */
export const RACERS_BY_GEN = { g1: MA_G1_RACERS, g2: MA_G2_RACERS };

/** 按 id 查角色元数据。 */
export const RACER_BY_ID = Object.fromEntries(ALL_RACERS.map((r) => [r.id, r]));

/**
 * 赛道定义（4 条）。
 *
 * 每条赛道：
 * - generation：该赛道所属版本（'g1' = 一代温和/狂野，'g2' = 二代扭扭/螺旋）
 * - nameCn / nameEn：展示用名称
 * - type：赛道类型标识，能力引擎按此判断特殊格子
 * - cells：长度 31 的数组（0 起点、1-29 可停留、30 终点），每格为 null 或 { type, ... }
 *
 * 特殊格 type：
 *   'star'     星星（狂野赛道）
 *   'rock'     石头（狂野赛道，绊倒）
 *   'arrowF3'  前 +3（狂野赛道）
 *   'arrowF1'  前 +1
 *   'arrowF2'  前 +2
 *   'arrowB2'  后 -2
 *   'arrowB4'  后 -4
 *   'finish'   终点
 *   'twist13'  扭扭赛道的 13/14 边界标记（cells[13] 标一下）
 *   'spiralA-F' 螺旋赛道的管道端点（成对）
 */

function buildMildMile() {
  const cells = new Array(31).fill(null);
  cells[30] = { type: 'finish' };
  return {
    id: 'mild_mile',
    generation: 'g1',
    nameCn: '温和赛道',
    nameEn: 'Mild Mile',
    type: 'mild',
    cells,
    lane1: 12,
    lane2: 15,
  };
}

function buildWildWilds() {
  const cells = new Array(31).fill(null);
  cells[1]  = { type: 'star' };
  cells[5]  = { type: 'rock' };
  cells[7]  = { type: 'arrow', dir: 'f', n: 3 };
  cells[11] = { type: 'arrow', dir: 'f', n: 1 };
  cells[13] = { type: 'star' };
  cells[16] = { type: 'arrow', dir: 'b', n: 4 };
  cells[17] = { type: 'rock' };
  cells[23] = { type: 'arrow', dir: 'f', n: 2 };
  cells[24] = { type: 'arrow', dir: 'b', n: 2 };
  cells[26] = { type: 'rock' };
  cells[30] = { type: 'finish' };
  return {
    id: 'wild_wilds',
    generation: 'g1',
    nameCn: '狂野赛道',
    nameEn: 'Wild Wilds',
    type: 'wild',
    cells,
    lane1: 12,
    lane2: 15,
  };
}

function buildTwistyTwirl() {
  const cells = new Array(31).fill(null);
  cells[30] = { type: 'finish' };
  return {
    id: 'twisty_twirl',
    generation: 'g2',
    nameCn: '扭扭赛道',
    nameEn: 'Twisty Twirl',
    type: 'twisty',
    cells,
    lane1: 12,
    lane2: 15,
    twistBoundary: 13, // 跨越 13/14 边界触发扭扭卡
  };
}

function buildWhirlyWorld() {
  const cells = new Array(31).fill(null);
  cells[4]  = { type: 'spiral', pair: 6,   group: 'A' };
  cells[6]  = { type: 'spiral', pair: 4,   group: 'A' };
  cells[8]  = { type: 'spiral', pair: 12,  group: 'B' };
  cells[11] = { type: 'spiral', pair: 15,  group: 'C' };
  cells[12] = { type: 'spiral', pair: 8,   group: 'B' };
  cells[15] = { type: 'spiral', pair: 11,  group: 'C' };
  cells[17] = { type: 'spiral', pair: 22,  group: 'D' };
  cells[20] = { type: 'spiral', pair: 23,  group: 'E' };
  cells[22] = { type: 'spiral', pair: 17,  group: 'D' };
  cells[23] = { type: 'spiral', pair: 20,  group: 'E' };
  cells[24] = { type: 'spiral', pair: 28,  group: 'F' };
  cells[28] = { type: 'spiral', pair: 24,  group: 'F' };
  cells[30] = { type: 'finish' };
  return {
    id: 'whirly_world',
    generation: 'g2',
    nameCn: '螺旋世界',
    nameEn: 'Whirly World',
    type: 'spiral',
    cells,
    lane1: 12,
    lane2: 15,
  };
}

export const G1_TRACKS = [buildMildMile(), buildWildWilds()];
export const G2_TRACKS = [buildTwistyTwirl(), buildWhirlyWorld()];
export const ALL_TRACKS = [...G1_TRACKS, ...G2_TRACKS];
export const TRACK_BY_ID = Object.fromEntries(ALL_TRACKS.map((t) => [t.id, t]));

/** 13 张扭扭卡（Twist Cards）。能力引擎按 id 实现效果。 */
export const TWIST_CARDS = [
  { id: 'roast_chicken',          nameCn: '地上的烤鸡！',               nameEn: 'Roast Chicken on the Ground!' },
  { id: 'mirror_world',           nameCn: '镜像世界理论确认！',         nameEn: 'Mirror World Theory Confirmed!' },
  { id: 'conveyor_belt',          nameCn: '传送带启动！',               nameEn: 'The Conveyor Belt is On!' },
  { id: 'no_running',             nameCn: '水晶池边禁止奔跑！',         nameEn: 'No Running by the Scrying Pool!' },
  { id: 'bonkbug',                nameCn: '终点线的蹦虫灾！',           nameEn: 'Bonkbug Infestation at the Finish Line!' },
  { id: 'randomness_ceased',      nameCn: '随机性已经随机终止！',       nameEn: 'Randomness has Randomly Ceased!' },
  { id: 'pinata_leak',            nameCn: '皮纳塔在漏！',               nameEn: 'The Piñata is Leaking!' },
  { id: 'curse_wands',            nameCn: '诅咒法杖人人有！',           nameEn: 'Curse Wands for Everyone!' },
  { id: 'alchemy_breach',         nameCn: '炼金实验室泄漏！',           nameEn: 'Alchemy Lab Containment Breach!' },
  { id: 'fans_demand_chaos',      nameCn: '观众要求混乱！',             nameEn: 'The Fans Demand Chaos!' },
  { id: 'swap_meet',              nameCn: '旧货集市！',                 nameEn: 'Swap Meet!' },
  { id: 'season_finale',          nameCn: '季终决赛！',                 nameEn: 'Season Finale!' },
  { id: 'time_imp',               nameCn: '你踩到了时间小恶魔！',       nameEn: 'You Tromped on a Time Imp!' },
];

/** 赛道使用顺序的预设模板。房主在 lobby phase 选择其一。 */
export const TRACK_SEQUENCES = [
  {
    id: 'g1_only',
    nameCn: '一代独立',
    tracks: ['mild_mile', 'wild_wilds', 'mild_mile', 'wild_wilds'],
  },
  {
    id: 'g2_only',
    nameCn: '二代独立',
    tracks: ['twisty_twirl', 'whirly_world', 'twisty_twirl', 'whirly_world'],
  },
  {
    id: 'mixed',
    nameCn: '混玩（两版混搭）',
    tracks: ['mild_mile', 'wild_wilds', 'twisty_twirl', 'whirly_world'],
  },
];

/**
 * 版本预设：房主在 lobby phase 选择启用哪一代的角色池。
 * 可独立配置的核心入口——startGame move 读取 G.config.versions
 * 来确定从 ALL_RACERS 中抽取哪些角色进入选秀候选池。
 */
export const VERSION_PRESETS = [
  { id: 'g1',       nameCn: '仅一代',       generations: ['g1'] },
  { id: 'g2',       nameCn: '仅二代',       generations: ['g2'] },
  { id: 'g1_g2',    nameCn: '两代全选（推荐）', generations: ['g1', 'g2'] },
];
