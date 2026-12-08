# 璀璨宝石素材索引

## 实物参考

| 内容 | 来源 |
| --- | --- |
| 新版包装、实物配件、玩法介绍和教学视频 | [Space Cowboys 官方产品页](https://www.spacecowboys-games.com/game/splendor/) |
| 盒面、卡牌、贵族与筹码的合照 | [Space Cowboys 官方展示图](https://cdn.svc.asmodee.net/production-spacecowboys/uploads/image-converter/2025/10/02-2-1536x1024.webp) |
| 筹码、发展卡、贵族板块和市场摆放示意图 | [GoKids 繁中规则 PDF](https://www.gokids.com.tw/tsaiss/gokids/rules/%E7%92%80%E7%92%A8%E5%AF%B6%E7%9F%B32024%E6%96%B0%E7%89%88_%E6%B0%B4%E5%8D%B0.pdf) |

官方图片与 PDF 从原始发布页查看，版权信息以原页面和文件为准。

## 页面场景

[沙漠商队场景](caravan.webp) 用于大厅封面与牌桌横幅，使用内置图像生成工具制作。

<details>
<summary>生成提示</summary>

> Historical-scene artwork for a web tabletop game's marketplace banner and library cover. Wide landscape of an Arabian desert trading caravan, three dromedary camels carrying cloth bundles, crossing ochre dunes toward a sandstone trading town with understated Islamic horseshoe arches. Burnished gold, reddish clay and warm cream, with deep blue-green shadows, rich textured painterly realism, subtle cinematic late-afternoon sun. Keep left third quiet for a UI label, camels and arches concentrated near central-right middle so wide and centered crops both work. No text, logos, watermarks, interface, borders, or resemblance to existing board-game art.

</details>

## 发展卡插图

五张原创插图使用内置图像生成工具制作。市场、预留、账册和购买预览都按发展卡的永久折扣选择插图。

| 永久折扣 | 卡面插图 |
| --- | --- |
| 钻石 | [diamond.webp](cards/diamond.webp) |
| 蓝宝石 | [sapphire.webp](cards/sapphire.webp) |
| 翡翠 | [emerald.webp](cards/emerald.webp) |
| 红宝石 | [ruby.webp](cards/ruby.webp) |
| 缟玛瑙 | [onyx.webp](cards/onyx.webp) |

<details>
<summary>图像生成提示</summary>

五张插图分别使用下列共用提示与对应的宝石描述。

> Asset type: original illustration for a single development card in an Arabian desert gemstone trading tabletop game. A cohesive series of textured painterly-realism oil illustrations, with carved sandstone, understated horseshoe arches, warm brass and visible brushwork. Portrait 4:5 composition. Feature one large, unmistakable faceted jewel against an atmospheric trading scene. Place the jewel around 64% from the left and at mid-height, within the central crop, legible at thumbnail size. Keep fine details secondary and the left edge quiet. Full bleed artwork only, no words, letters, numerals, logos, watermarks, frames, UI, or game components.

**钻石**

> White diamond. A clear, luminous diamond in a finely worked silver setting, resting on a pale sandstone merchant's counter beneath an ivory arcade at dawn. Cool pearl-white and silver-blue jewel, pale chalk and warm cream architecture, muted shadows. The light diamond must be readable against a darker neutral area of the counter.

**蓝宝石**

> Blue sapphire. A deep cobalt sapphire in a hammered brass pendant displayed beside lapis-blue ceramic tiles at a caravan trading house. A horseshoe arch frames a glimpse of sea-blue horizons and warm desert masonry. Sapphire and rich indigo dominate, with discreet brass and sandstone highlights.

**翡翠**

> Green emerald. A vivid deep green step-cut emerald in a small gold setting on an oasis merchant's counter, rich emerald silk nearby. Palm fronds and sunlit sandstone arches frame a distant green oasis. Jade, emerald and olive tones dominate, with warm antique-gold highlights.

**红宝石**

> Red ruby. A luminous crimson ruby in a chased gold setting on a burnished merchant tray, with brick-red woven cloth and a distant camel caravan framed by a rose sandstone arch at sunset. Garnet, ruby, muted coral and copper-gold tones dominate.

**缟玛瑙**

> Black onyx. A polished faceted black onyx in a quiet antique gold setting in a lamp-lit sandstone merchant vault. Show the pillared vault and arc of a warm lantern in soft focus, with charcoal, ink-black, smoky violet and burnished brass accents. A distinct thin silver highlight defines the onyx silhouette.

</details>

## 本地图标

[筹码图标图集](gem-tokens.svg) 使用原创几何图形。六种筹码从左到右排列，每格为 64 × 64，可按下表裁切。筹码同时用颜色和轮廓区分。

[宝石切面图集](gem-facets.svg) 沿用相同顺序，每格为 40 × 40，供发展卡左下角的费用使用。圆形底托的颜色在游戏样式中单独设置。

| 图标 | 左边界 x |
| --- | ---: |
| 钻石（白） | 0 |
| 蓝宝石（蓝） | 64 |
| 翡翠（绿） | 128 |
| 红宝石（红） | 192 |
| 缟玛瑙（黑） | 256 |
| 黄金（黄） | 320 |

## 开放素材来源

Game-icons.net 提供以下 SVG 和 PNG，采用 [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。使用时保留作者、来源与许可署名。

| 素材 | 作者 |
| --- | --- |
| [Cut diamond](https://game-icons.net/1x1/lorc/cut-diamond.html) | Lorc |
| [Emerald](https://game-icons.net/1x1/lorc/emerald.html) | Lorc |
| [Gems](https://game-icons.net/1x1/lorc/gems.html) | Lorc |
| [Jewel crown](https://game-icons.net/1x1/delapouite/jewel-crown.html) | Delapouite |

## 宝石轮廓修订

五张卡面已用内置 `image_gen` 以原图为编辑目标修改，保存在上表的 `cards/*.webp` 路径，保持 480 × 600。保留背景、色彩、构图和宝石位置，仅调整主宝石与镶座以匹配本地图标。

共用编辑提示：

> precise-object-edit. Edit this existing card illustration. Preserve portrait composition, painterly realism, scene, lighting, color and jewel placement. Change only the main jewel silhouette and adapt its setting to fit: [shape]. This is essential to match the game's geometric icon. Keep jewel large and readable around x64%, y52%. No text, no UI. Save resulting image.

各图的 `[shape]`：

- diamond: classic diamond side silhouette: flat wide top, two clipped upper shoulders, horizontal girdle, tapering triangular lower half ending in a single downward point
- sapphire: upright rhombus (diamond shape), exactly four sharp corners: top, right, bottom, left; angular straight edges, not oval
- emerald: upright elongated rectangular emerald cut, eight straight sides with clipped corners, taller than wide
- ruby: pentagonal ruby cut silhouette: wide flat top, two short sloping shoulders ending at wide horizontal girdle, then two long straight edges tapering to single downward point
- onyx: wide hexagonal gemstone, flat horizontal top and bottom, pointed left and right corners, six straight edges, wider than tall

卡牌数值来自用户提供的四张实物照片：图 1 为一级卡（40 张），图 2 为二级卡（30 张），图 3 为三级卡（20 张），图 4 为贵族（10 张）。在 `src/splendor.js` 中按白、蓝、绿、红、黑顺序逐色记录费用，不再循环旋转费用模板。新数值在新开局时生效，已开始的对局保留其现有状态。
