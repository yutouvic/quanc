/** 角色、赛道与扭扭卡元数据。 */

/** 一代 36 角色（Magical Athlete）。 */
export const MA_G1_RACERS = [
  { id: 'alchemist',    generation: 'g1', nameCn: '炼金术士', nameEn: 'Alchemist',    skill: "Transmute 'N' Scoot", flavor: '实验室里可能有很多小老鼠在捣乱。',       description: '主动移动掷出 1 或 2 时，可选择改为移动 4 格。' },
  { id: 'blimp',        generation: 'g1', nameCn: '飞艇',     nameEn: 'Blimp',        skill: 'Blow It',              flavor: '可能有某种软着陆能力。',               description: '回合开始时：还没到达第二弯道 → 主动移动 +3；在第二弯道上或之后 → 主动移动 -1。' },
  { id: 'baba_yaga',    generation: 'g1', nameCn: '芭芭雅嘎', nameEn: 'Baba Yaga',    skill: 'Leg It',               flavor: '脾气古怪的老婆婆？',                   description: '任何人停在我的格子上，或我停在别人的格子上时，绊倒该选手。' },
  { id: 'banana',       generation: 'g1', nameCn: '香蕉',     nameEn: 'Banana',       skill: 'The Slip',             flavor: '香蕉皮太滑了。',                       description: '任何选手经过我时，该选手被绊倒。' },
  { id: 'centaur',      generation: 'g1', nameCn: '半人马',   nameEn: 'Centaur',      skill: 'Hoofwhack',            flavor: '跑步高手。',                           description: '我经过一名选手时，该选手后退 2 格（不能退到起点之前）。' },
  { id: 'cheerleader',  generation: 'g1', nameCn: '啦啦队长', nameEn: 'Cheerleader',  skill: 'Rah Rah',              flavor: '想鼓励大家。',                         description: '主动移动前：可选择让末位选手移动 2 格 → 自己移动 1 格；并列末位则全部被推动。' },
  { id: 'coach',        generation: 'g1', nameCn: '教练',     nameEn: 'Coach',        skill: 'Good Hustle',          flavor: '觉得没人真的努力。',                   description: '与我同格的所有选手（含自己）主动移动 +1。' },
  { id: 'copycat',      generation: 'g1', nameCn: '模仿猫',   nameEn: 'Copy Cat',      skill: 'Copy That',            flavor: '可能没什么自己的能力。',               description: '拥有当前领先选手的能力（不复制赛前类能力）；并列领先则自选。' },
  { id: 'dicemonger',   generation: 'g1', nameCn: '骰贩子', nameEn: 'Dicemonger',   skill: 'Dicey Deals',          flavor: '卖骰子的小贩子。',                     description: '每个选手每回合可重掷 1 次主动移动骰；其他选手重掷时我移动 1 格。' },
  { id: 'duelist',      generation: 'g1', nameCn: '决斗者',   nameEn: 'Duellist',      skill: 'Duel!',                flavor: '好斗的家伙。',                         description: '有选手与我同格时可发起决斗：双方掷骰，高点者移动 2 格（平局则我赢）。' },
  { id: 'egg',          generation: 'g1', nameCn: '蛋',       nameEn: 'Egg',          skill: 'Scramble',             flavor: '不知道是什么蛋。',                     description: '赛前：从牌堆抽 3 张选手卡选 1 张，我获得该选手能力（保留蛋的棋子）。' },
  { id: 'flip_flop',    generation: 'g1', nameCn: '人字拖',   nameEn: 'Flip Flop',    skill: 'Flop Flip',            flavor: '翻来翻去。',                           description: '可选择不掷骰，改为与另一名选手交换位置（传送，不算移动）。' },
  { id: 'genius',       generation: 'g1', nameCn: '天才',     nameEn: 'Genius',       skill: 'Think Good',           flavor: '自信的聪明人。',                       description: '每次主动移动掷骰前，可选择预测本次骰面；猜对则本回合结束后额外获得一回合。' },
  { id: 'gunk',         generation: 'g1', nameCn: '黏糊怪',   nameEn: 'Gunk',         skill: "Goop 'Em",             flavor: '黏糊糊的。',                           description: '所有其他选手的主动移动 -1（减移动格数而非骰面点数）。' },
  { id: 'hare',         generation: 'g1', nameCn: '野兔',     nameEn: 'Hare',         skill: 'Hubris',               flavor: '骄傲的野兔。',                         description: '主动移动 +2；但若回合开始时我独占领先位置，跳过主动移动。' },
  { id: 'heckler',      generation: 'g1', nameCn: '起哄者',   nameEn: 'Heckler',      skill: 'Schadenfreude',        flavor: '幸灾乐祸。',                           description: '有选手回合结束时停在距其起始位置 1 格以内（含原地），我移动 2 格。' },
  { id: 'huge_baby',    generation: 'g1', nameCn: '巨婴', nameEn: 'Huge Baby',    skill: 'Really Huge',          flavor: '好巨大。',                             description: '起点格外，任何人不得停在我的格子上；即将停入者改放到我后方一格。' },
  { id: 'hypnotist',    generation: 'g1', nameCn: '催眠师',   nameEn: 'Hypnotist',    skill: 'Hssssst',              flavor: '催眠。',                               description: '主动移动前，可选择将一名选手传送到我的格子上。' },
  { id: 'inchworm',     generation: 'g1', nameCn: '小蠕虫',     nameEn: 'Inchworm',     skill: 'Wriggle',              flavor: '扭来扭去的小蠕虫。',                   description: '其他选手掷出 1 时，该选手跳过移动，我移动 1 格。' },
  { id: 'lackey',       generation: 'g1', nameCn: '随儿',     nameEn: 'Lackey',       skill: 'Very Good Sire',       flavor: '小跟班。',                             description: '其他选手掷出 6 时，在其移动之前我先移动 2 格。' },
  { id: 'legs',         generation: 'g1', nameCn: '大长腿',     nameEn: 'Legs',         skill: 'Jog',                  flavor: '腿很长。',                             description: '可选择跳过掷骰，直接移动 5 格（算主动移动，受黏糊怪/教练影响）。' },
  { id: 'leaptoad',     generation: 'g1', nameCn: '跳跳蛙',     nameEn: 'Leaptoad',     skill: 'Jumpfrog',             flavor: '跳来跳去。',                           description: '移动时，跳过有其他选手的格子（不停入）。' },
  { id: 'lovable_loser',generation: 'g1', nameCn: '可爱的失败者', nameEn: 'Lovable Loser',skill: "D'Aww",                flavor: '可爱的输家。',                         description: '主动移动前，若我独占末位，获得 1 片铜星积分片。' },
  { id: 'magician',     generation: 'g1', nameCn: '魔术师',   nameEn: 'Magician',     skill: 'Poof',                 flavor: '魔术大师。',                           description: '主动移动最多可重掷 2 次，必须使用最后掷出的结果。' },
  { id: 'mastermind',   generation: 'g1', nameCn: '神秘妙算',     nameEn: 'Mastermind',   skill: 'Know-It-All',          flavor: '自以为是的策士。',                     description: '赛前：预测本场冠军；猜对则比赛立即结束，我获得第二名。' },
  { id: 'mouth',        generation: 'g1', nameCn: '大嘴',     nameEn: 'M.O.U.T.H.',   skill: 'Chomp',                flavor: '大嘴巴。',                             description: '停在恰好有 1 名其他选手的格子上时，淘汰该选手。' },
  { id: 'party_animal', generation: 'g1', nameCn: '派对动物', nameEn: 'Party Animal', skill: 'Animal Magnetism',     flavor: '派对狂。',                             description: '主动移动前：所有选手向我靠近 1 格；每有 1 人与我同格，我的主动移动 +1。' },
  { id: 'rocket_scientist', generation: 'g1', nameCn: '火箭科学家', nameEn: 'Rocket Scientist', skill: 'Kablooey', flavor: '火箭科学。', description: '可选择将主动移动骰面翻倍移动；若这样做，移动后被绊倒。' },
  { id: 'romantic',     generation: 'g1', nameCn: '浪漫主义者',   nameEn: 'Romantic',     skill: 'Ah, Love!',            flavor: '爱看别人谈恋爱。',                     description: '任何选手停在恰好有 1 名其他选手的格子上时，我移动 2 格。' },
  { id: 'scoocher',     generation: 'g1', nameCn: '蹭蹭怪',   nameEn: 'Scoocher',     skill: 'Scooch Scooch',        flavor: '挤来挤去。',                           description: '其他选手的能力生效时，我移动 1 格。' },
  { id: 'skipper',      generation: 'g1', nameCn: '船长',   nameEn: 'Skipper',      skill: 'Salty Dog',            flavor: '水手。',                               description: '任何人掷出 1 时，我成为下一个行动者。' },
  { id: 'sisyphus',     generation: 'g1', nameCn: '西西弗斯', nameEn: 'Sisyphus',     skill: 'Keep Rollin',          flavor: '永远在推石头。',                       description: '赛前获得 4 分。主动移动掷出 6 时传送回起点并失去 1 分，然后继续主动移动。' },
  { id: 'stickler',     generation: 'g1', nameCn: '较真狂',   nameEn: 'Stickler',     skill: 'Actually...',           flavor: '严格的纠察。',                         description: '其他选手必须恰好到达终点格（不多不少），超出则整次取消。' },
  { id: 'suckerfish',   generation: 'g1', nameCn: '吸盘鱼',   nameEn: 'Suckerfish',   skill: 'Sucker!',              flavor: '吸在别人身上。',                       description: '我与某选手同格时，对方每开始一段新的移动，我可选择跟随其移动到新位置。' },
  { id: 'third_wheel',  generation: 'g1', nameCn: '电灯泡',   nameEn: 'Third Wheel',  skill: 'Roll Through',         flavor: '电灯泡。',                             description: '主动移动前，可选择传送到任何恰好有 2 名选手的格子上。' },
  { id: 'twin',         generation: 'g1', nameCn: '双胞胎',     nameEn: 'Twin',         skill: 'Double Dip',           flavor: '双胞胎。',                             description: '赛前：可选择任何往届冠军的能力参赛（保留双胞胎棋子）。' },
];

/** 二代 36 角色（Second Wind）。 */
export const MA_G2_RACERS = [
  { id: 'bite_mark',     generation: 'g2', nameCn: '咬痕',     nameEn: 'Bite Mark',     skill: 'HUUAARRGGHHH!!!!', flavor: '变身咬你！',                      description: '主动移动掷出 1 或 2：本场剩余时间变身为怪物，被我经过的选手直接淘汰。' },
  { id: 'blunderdog',    generation: 'g2', nameCn: '笨笨狗',     nameEn: 'Blunderdog',    skill: 'BLUNDERTRAIL',     flavor: '笨笨狗。',                          description: '末位时主动移动骰面 ×3；非末位时主动移动向反方向前进。' },
  { id: 'cheatah',       generation: 'g2', nameCn: '骗小豹',   nameEn: 'Cheetah',       skill: 'SLEIGHT OF PAW',  flavor: '出老千的猎豹。',                  description: '不掷骰，秘密写下骰面数字；右手边玩家猜对则我不移动。' },
  { id: 'critic',        generation: 'g2', nameCn: '评论家',   nameEn: 'Critic',        skill: 'BON MOTS',        flavor: '只会喷。',                        description: '每回合限 1 次：让自己前方的选手重掷主动移动骰。' },
  { id: 'diva',          generation: 'g2', nameCn: '天后', nameEn: 'Diva',          skill: 'QUELLE DRAMATIQUE!', flavor: '戏剧女王。',                     description: '回合开始时：若我在末位则与领先交换位置；否则与末位交换位置（传送）。' },
  { id: 'doppelgangster',generation: 'g2', nameCn: '黑帮替身',   nameEn: 'Doppelgängster',skill: 'TAKE A DIVE',     flavor: '冒充冠军。',                      description: "首个冲线者被淘汰，未获得名次，我获得其能力。若自己首个冲线，同样被淘汰。取得能力后仍需继续竞速，无法使用仅赛后触发的能力。" },
  { id: 'gloth',         generation: 'g2', nameCn: '树懒',   nameEn: 'Gloth',         skill: 'GLORPOR',         flavor: '懒洋洋的软泥。',                  description: "主动移动 -1。本场结束时，若仍未超过第二弯道（包括恰在第 15 格），获得 3 分。" },
  { id: 'hog_knight',    generation: 'g2', nameCn: '野猪骑士', nameEn: 'Hog Knight',    skill: 'PIGGYBACK',       flavor: '骑着野猪跑。',                    description: "赛前骑上野猪，骑手主动移动 +2。其他选手停在野猪所在格时接管野猪，可同时骑多头野猪。" },
  { id: 'hopfrog',       generation: 'g2', nameCn: '跃蛙',   nameEn: 'Hopfrog',       skill: 'BOIOIOING',       flavor: 'BOIOIOING！',                     description: '回合结束时若恰好停在某选手后方 1 格，额外获得一回合。' },
  { id: 'hotel',         generation: 'g2', nameCn: '旅馆',     nameEn: 'Hotel',         skill: 'MONOPOLIZE',      flavor: '收费旅馆。',                      description: '任何人停在我的格子上必须支付 1 积分片；付不出则被绊倒。' },
  { id: 'icarus',        generation: 'g2', nameCn: '伊卡洛斯', nameEn: 'Icarus',        skill: 'FLIGHT RISK',     flavor: '飞得太高会掉下来。',              description: '主动移动 +3；主动移动掷出 6 时立即淘汰。' },
  { id: 'kraken',        generation: 'g2', nameCn: '触手怪',   nameEn: 'Kraken',        skill: 'GET OVER HERE',   flavor: '拉所有人过来。',                  description: "每场比赛限一次。回合开始时，可选择将所有其他选手同时传送到自己的格子并绊倒他们。" },
  { id: 'kingtripper',   generation: 'g2', nameCn: '绊王者',   nameEn: 'Kinggripper',   skill: 'REGISLIDE',       flavor: '绊倒别人的国王。',                description: '回合开始时可选择绊倒当前领先者。' },
  { id: 'le_saboteur',   generation: 'g2', nameCn: '破坏者',   nameEn: 'Le Saboteur',   skill: 'TROIS REVOIR',    flavor: '讨厌数字 3。',                    description: "其他选手的主动移动掷出 3 时，反转其整段主动移动方向，按所有修正后的距离结算。两次方向反转恢复向前。炫技者任一次掷出 3、骰子先生六枚骰中出现 3，都会触发。" },
  { id: 'magical_athlete', generation: 'g2', nameCn: '魔法运动员', nameEn: 'Magical Athlete', skill: 'FLEXOMANCY', flavor: '本游戏的头牌。', description: "主动移动掷出 1，移动 7 格。掷出 2，所有末位选手传送到自己格子。掷出 3，传送到另一名选手处并绊倒该格所有其他选手。掷出 4，移动 4 格并获得额外回合。掷出 5，所有领先者后退 5 格。掷出 6，移动 6 格并绊倒被超越者。2、3、5 的效果替代本次主动移动。" },
  { id: 'mole',          generation: 'g2', nameCn: '鼹鼠',     nameEn: 'Mole',          skill: 'TUNNELIN\'',      flavor: '地下隧道。',                      description: '回合开始时，若我周围 1 格内没有其他选手，可选择跳过掷骰直接移动 6 格。' },
  { id: 'mr_dice_guy',   generation: 'g2', nameCn: '骰子先生', nameEn: 'Mr. Dice Guy',  skill: 'YES! MORE!',      flavor: '就爱骰子。',                      description: "主动移动一次掷 6 颗骰子，可选择任意重复出现的点数作为移动值，无重复则不移动。全部骰子都计入掷骰触发。" },
  { id: 'mush',          generation: 'g2', nameCn: '缝合怪',   nameEn: 'Mush',          skill: 'GLOBSTER MASH',   flavor: '拼拼凑凑。',                      description: "主动移动掷出 1 或 2 时，从剩余选手牌堆抽一张，获得其能力至本场结束。多次触发可以持续叠加，互斥的主动移动方式由玩家选择，无法使用赛前或赛后触发类能力。复制缝合怪不复制已叠加的额外能力。" },
  { id: 'nemesis',       generation: 'g2', nameCn: '复仇女神', nameEn: 'Nemesis',       skill: 'GRUDGE MATCH',    flavor: '记仇。',                          description: '其他选手掷主动移动骰时，我也可以掷一颗：若点数相同则我移动该格数。' },
  { id: 'nepo_baby',     generation: 'g2', nameCn: '富二代', nameEn: 'Nepo Baby',   skill: 'HUGELY RICH',     flavor: '有钱真的可以为所欲为。',          description: '赛前直接放在赛道第一弯道（第 12 格）开始比赛。' },
  { id: 'null',          generation: 'g2', nameCn: '故障',     nameEn: 'Null',          skill: '[VOID]',          flavor: '[VOID]。',                        description: '我前方的所有选手：主动移动 -1，且所有能力完全失效。' },
  { id: 'overtaker',     generation: 'g2', nameCn: '追猎者',   nameEn: 'Overtaker',     skill: 'SKULLDIGGERY',    flavor: '擅长超车。',                      description: '每有 1 名选手在我前方，主动移动 +1。' },
  { id: 'party_pooper',  generation: 'g2', nameCn: '派对扫兴鬼', nameEn: 'Party Pooper', skill: 'NOISE COMPLAINT', flavor: '业主委员会的小动物。',           description: '所有选手掷出 6 时必须重掷；每次重掷我移动 1 格。适用于全部掷骰，不限于主动移动。' },
  { id: 'penguin',       generation: 'g2', nameCn: '企鹅',     nameEn: 'Penguin',       skill: 'TUMMY TIME',      flavor: '冰雪关卡起飞。',                  description: '每当其他选手经过我时，我被绊倒。绊倒期间我不用跳过主动移动，而是让掷骰点数翻倍。' },
  { id: 're_runner',     generation: 'g2', nameCn: '重插选手', nameEn: 'Re-Runner',     skill: 'RUN IT BACK',     flavor: '下饭老剧。',                      description: "自己首次参赛结束后，作为该玩家的额外选手参加余下赛事，每场仍需另外暗选正常选手。玩家自行决定同回合多名选手的行动顺序，一名完整结算后再行动下一名。" },
  { id: 'show_off',      generation: 'g2', nameCn: '炫技者',   nameEn: 'Show-Off',      skill: 'GUYS, WATCH!',    flavor: '令人捏把汗的特技。',              description: '主动移动第一次掷骰后即可选择继续掷骰，把每次点数累加到移动值上；一旦掷出小于或等于上一次的点数就停止不移动。停止掷骰后执行一次完整的主动移动，而非每次掷后都移动。' },
  { id: 'soulmate',      generation: 'g2', nameCn: '灵魂伴侣', nameEn: 'Soulmate',      skill: 'TWIN FLAME',      flavor: '桌游与伴侣绝配。',                description: "赛前选定一名对手的选手。回合开始时若距目标 5 格以内，传送到目标位置，可向前或向后传送，之后继续主动移动。" },
  { id: 'speed_demon',   generation: 'g2', nameCn: '飙车狂', nameEn: 'Speed Demon',   skill: 'TERMINAL VELOCITY', flavor: '拍卖师诵读《死灵之书》时被召唤。', description: '玩家每拥有 1 点积分，我的主动移动 +1。回合开始时若我领先 4 格及以上，直接被淘汰。' },
  { id: 'spoilsport',    generation: 'g2', nameCn: '玩不起',   nameEn: 'Spoilsport',    skill: 'CRY FOUL',        flavor: '不想带他玩但他发脾气。',          description: '回合开始时若其他所有选手都领先我 5 格及以上，则本场比赛终止，我获得 3 分。第一名、第二名无法获得分数；但终止时已经冲线的选手照常拿金银。' },
  { id: 'stepdad',       generation: 'g2', nameCn: '后爹',     nameEn: 'Stepdad',       skill: 'STEP UP',         flavor: '让你母亲开心，对继子女好。',      description: "左侧相邻选手主动移动 +2，该选手夺冠时自己获得 3 分。继子女被淘汰后改为支持新的左侧相邻选手。多选手变体中作为玩家最左侧选手，优先支持自己的另一名选手。自己冲线或淘汰后能力失效。" },
  { id: 'streaker',      generation: 'g2', nameCn: '裸奔蕉',   nameEn: 'Streaker',      skill: 'EXHIBIT B',       flavor: '规则书没写香蕉不能裸奔。',        description: '我经过任意选手时，获得 1 分。同一次移动中，无论经过多少名选手，都只能获得 1 分。' },
  { id: 'stunner',       generation: 'g2', nameCn: '绝色美人',   nameEn: 'Stunner',       skill: 'STOP TRAFFIC',    flavor: '你嫉妒吗？',                      description: '和我距离 1 格以内的其他选手，所有掷骰结果固定为 1（不限于主动移动，包括重掷、能力触发骰等全部）。' },
  { id: 'switcharoo',    generation: 'g2', nameCn: '狸猫换太子', nameEn: 'Switcharoo',   skill: 'MARSWAPIAL',      flavor: '来自"下半球（澳洲）"，也能翻到上面。', description: '回合结束时若与另一名选手相距 1 格内，可选择互换双方选手的操控权：玩家完整交换卡牌，各自操控对方的选手（棋子留在原地）。同格多名选手时由我挑选交换对象。若我与缝合怪交换，我也能获得其能力。' },
  { id: 'tail',          generation: 'g2', nameCn: '小尾巴',     nameEn: 'Tail',          skill: 'REAR END',        flavor: '总聊依恋类型。',                  description: '回合开始时可选择传送至前方下一位选手身后的格子。传送完成后依旧可执行主动移动。' },
  { id: 'the_hose',      generation: 'g2', nameCn: '水管蛇',   nameEn: 'The Hose',      skill: 'POWER WASH',      flavor: '祈祷永远别遇上洒水器。',          description: '回合结束时掷一枚骰子，让我前方在该骰面格数范围内的所有选手被绊倒。' },
  { id: 'understudy',    generation: 'g2', nameCn: '替补', nameEn: 'Understudy',    skill: 'THE METHOD',      flavor: '平时只是备选，名字挤在插页卡片上。', description: "赛前复制一名本场参赛选手的能力。多选手变体可复制自己操控的另一名选手。可使用赛前能力，例如蛋与野猪骑士，无法使用仅赛后触发的能力，例如重插选手。" },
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
  { id: 'roast_chicken',          nameCn: '地上的烤鸡！',               nameEn: 'Roast Chicken on the Ground!', description: "末位选手移动 7 格。" },
  { id: 'mirror_world',           nameCn: '镜像世界理论确认！',         nameEn: 'Mirror World Theory Confirmed!', description: "整场比赛方向反转（起终点互换、前进方向完全改变）。" },
  { id: 'conveyor_belt',          nameCn: '传送带启动！',               nameEn: 'The Conveyor Belt is On!', description: "所有选手传送回第 1 格；本场后续所有主动移动 +3。" },
  { id: 'no_running',             nameCn: '水晶池边禁止奔跑！',         nameEn: 'No Running by the Scrying Pool!', description: "任何主动移动 ≥ 6 格的选手被淘汰。" },
  { id: 'bonkbug',                nameCn: '终点线的蹦虫灾！',           nameEn: 'Bonkbug Infestation at the Finish Line!', description: "停在最后两格（28、29）的选手立即后退 5 格。" },
  { id: 'randomness_ceased',      nameCn: '随机性已经随机终止！',       nameEn: 'Randomness has Randomly Ceased!', description: "每位选手各掷一颗骰；本场剩余所有主动移动固定为该骰面。" },
  { id: 'pinata_leak',            nameCn: '皮纳塔在漏！',               nameEn: 'The Piñata is Leaking!', description: "第二弯道后的每个空格放 1 积分片；停留者收取。" },
  { id: 'curse_wands',            nameCn: '诅咒法杖人人有！',           nameEn: 'Curse Wands for Everyone!', description: "每回合结束时掷骰，跳过该骰面数的选手。" },
  { id: 'alchemy_breach',         nameCn: '炼金实验室泄漏！',           nameEn: 'Alchemy Lab Containment Breach!', description: "起点刷出一只怪物；每回合结束后前进 1 格，被它经过者淘汰。" },
  { id: 'fans_demand_chaos',      nameCn: '观众要求混乱！',             nameEn: 'The Fans Demand Chaos!', description: "再抽 2 张扭扭卡并依次执行。" },
  { id: 'swap_meet',              nameCn: '旧货集市！',                 nameEn: 'Swap Meet!', description: "每位玩家抽 1 张新选手卡，可选择替换当前参赛选手；执行后仍会洗回牌堆。" },
  { id: 'season_finale',          nameCn: '季终决赛！',                 nameEn: 'Season Finale!', description: "当前第 1、2 名清场后，从第二弯道重新开赛一局定金银归属。" },
  { id: 'time_imp',               nameCn: '你踩到了时间小恶魔！',       nameEn: 'You Tromped on a Time Imp!', description: "触发者被淘汰，但作为额外选手参加下一场比赛。" },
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
