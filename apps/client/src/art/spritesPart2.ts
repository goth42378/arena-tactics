import type { PixelSpriteDef } from './types';

/**
 * Hand-crafted 16x16 pixel-art hero sprites — Part 2:
 * F04 夜幕契约 (5), F05 铸械工坊 (5), F06 苍穹猎团 (4), F07 幽冥王庭 (4), F08 金帆商会 (3),
 * plus Mechanical Constructs (3), Bone Wall, and PvE Relic Guardians.
 * Every row is strictly 16 characters wide; '.' is transparent.
 */
export const SPRITES_PART_2: Record<string, PixelSpriteDef> = {
  // ==================== F04 夜幕契约 (5) ====================

  // 20 黑羽: 渡鸦暗黑刺客兜帽 + 紫围巾 + 单侧发光紫眼 + 反手银匕
  heiyu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      D: '#111827', // raven black cloak
      N: '#1e293b', // cloak highlight
      P: '#7e22ce', // night purple scarf
      L: '#d8b4fe', // glowing eye
      S: '#f8fafc', // silver dagger
      M: '#94a3b8', // dagger edge
    },
    rows: [
      '.....KKKK.......',
      '....KDDDDK......',
      '...KDDNNDDK.....',
      '...KDDDDDDK.....',
      '...KDKLLKDK.....',
      '...KPPPPPPK...K.',
      '..KKPPDDPPKK.KSK',
      '.KDDPDDDDPDDKSMK',
      '.KDDNDDDDNDDKMKK',
      '..KKDDDDDDKKK...',
      '...KDDPPDDK.....',
      '...KDDKKDDK.....',
      '..KDDK..KDDK....',
      '..KKK....KKK....',
      '................',
      '................',
    ],
  },

  // 21 毒鸦: 瘟疫医生鸟嘴面具 + 宽檐紫帽 + 荧光绿护目镜 + 剧毒法杖
  duya: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      P: '#9333ea', // purple hat & trim
      D: '#1f2937', // plague coat
      W: '#e2e8f0', // white bird beak mask
      S: '#94a3b8', // beak shade
      G: '#a3e635', // toxic neon green
      M: '#14532d', // dark green robe
    },
    rows: [
      '....KKKKK.......',
      '...KPPPPPK...GG.',
      '.KKKKKKKKKK.KGGK',
      '...KDDKDDK..KMGK',
      '...KDGDWWKK..KM.',
      '....KDWWWSWK.KM.',
      '....KKDDSSK..KM.',
      '...KKPPPPPKK.KM.',
      '..KMMDDDDMMK.KM.',
      '..KMMDGDDMMKKKM.',
      '..KMMDDGGMMK.KM.',
      '..KMMMMMMMMK..K.',
      '..KDDDDDDDDK....',
      '...KKD..DKK.....',
      '....KK..KK......',
      '................',
    ],
  },

  // 22 双牙: 血月紫发红面巾 + 猩红双瞳 + 双持血刃弯牙匕
  shuangya: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      V: '#a855f7', // violet hair
      I: '#1e1b4b', // dark tunic
      R: '#f43f5e', // blood moon crimson
      W: '#ffe4e6', // blade glint
      P: '#fde68a', // skin
    },
    rows: [
      '....KK.KK.......',
      '...KVVVVVK......',
      '..KVVIVVVVK.....',
      '..KVPRPRPVK.....',
      '.K.KRRRRRK..K...',
      'KWKKKRRRKKKKWK..',
      'KRWKIIIIIIKWRK..',
      '.KRKIIVVIIKRK...',
      '..KKIIRRIKKK....',
      '...KIIIIIIK.....',
      '...KIIKKIIK.....',
      '...KRR..RRK.....',
      '..KIIK..KIIK....',
      '..KKK....KKK....',
      '................',
      '................',
    ],
  },

  // 23 夜弩: 暗紫猎手风帽 + 品红瞄准目镜 + 宽翼暗影十字弩
  yenu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      P: '#6b21a8', // shadow purple cowl
      D: '#0f172a', // dark trenchcoat
      M: '#e879f9', // magenta visor & bolt
      W: '#fdf4ff', // bolt core
      S: '#94a3b8', // crossbow steel
      B: '#475569', // bow arms
    },
    rows: [
      '....KKKKK.......',
      '...KPPPPPK......',
      '..KPPDDPPPK..KK.',
      '..KPDMDMDPK..KMK',
      '...KPDDDDK..KBK.',
      '...KKPPPPKKKBSK.',
      '..KDDPPPPDDKMWMK',
      '..KDDPDDPDDKBSK.',
      '..KDDDDDDDDKKBK.',
      '...KDDPPDDK..KK.',
      '...KDDKKDDK.....',
      '...KPP..PPK.....',
      '...KDD..DDK.....',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 24 夜枭: 羽耳猫头鹰面具 + 金紫双眸 + 死神长袍 + 巨大紫月镰刀
  yexiao: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      V: '#c084fc', // bright owl mask & scythe
      P: '#581c87', // deep reaper purple
      D: '#020617', // pitch black cloak
      Y: '#fde047', // piercing owl eyes
      W: '#f3e8ff', // scythe edge
    },
    rows: [
      '..KK....KK.KKKK.',
      '.KVVK..KVVKKWWVK',
      '..KVVKKVVK..KPVK',
      '..KVYKVYVK...KVK',
      '..KVVVVVVK...KDK',
      '...KKPPKK....KDK',
      '..KPPDDPPKK..KDK',
      '.KPDDDDDDPPK.KDK',
      '.KDDDDDDDDPK.KDK',
      '..KDDPPDDPK..KDK',
      '..KDDPPDDK...KDK',
      '..KDDDDDDK...KDK',
      '..KDDKKDDK....K.',
      '..KKK..KKK......',
      '................',
      '................',
    ],
  },

  // ==================== F05 铸械工坊 (5) ====================

  // 25 铆钉: 头顶冒白烟小烟囱的圆滚滚黄铜锅炉卫士 + 铆钉圆盾
  maoding: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f8fafc', // steam puff
      G: '#d97706', // brass dome
      Y: '#fde68a', // amber visor & rivets
      S: '#64748b', // iron body
      D: '#334155', // dark iron
    },
    rows: [
      '......WW........',
      '.......W........',
      '......KKK.......',
      '....KKGGGK......',
      '...KGGGGGGK.....',
      '...KGYYYYGK.....',
      '..KKGDDDDGKK....',
      '.KGGKSSYSSKDK...',
      'KGYGKSYSSYKDK...',
      'KGKGKSSSSSKDK...',
      '.KGGKDDDDDK.....',
      '...KDDKKDDK.....',
      '...KGG..GGK.....',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 26 火药: 青镜片黄铜飞行护目镜 + 橘头巾 + 手捧燃芯黑圆炸弹
  huoyao: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      O: '#f59e0b', // bandana & brass
      C: '#38bdf8', // aviator goggle lenses
      P: '#fed7aa', // skin
      B: '#451a03', // dark leather coat
      D: '#1f2937', // round iron bomb
      Y: '#fef08a', // burning fuse spark
      R: '#f97316', // flame spark
    },
    rows: [
      '....KKKKK....Y..',
      '...KOOOOOK..YRY.',
      '..KOCOKOCOK..K..',
      '..KOOOKOOOK.KKK.',
      '...KPPPPPK.KDDDK',
      '...KPPPPPK.KDODK',
      '..KKBBBBBK.KDDDK',
      '..KBBOBBBKK.KKK.',
      '..KBBOOBBBK.....',
      '..KBBBBBBBK.....',
      '...KBBKKBBK.....',
      '...KOO..OOK.....',
      '...KBB..BBK.....',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 27 铜拳: 莫西干头工业拳师 + 两侧超大号液压铜金巨拳
  tongquan: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      B: '#b45309', // copper fist
      G: '#fbbf24', // golden knuckle highlight
      S: '#475569', // steel torso
      D: '#1e293b', // dark steel
      P: '#fed7aa', // face
      E: '#0f172a', // eyes
    },
    rows: [
      '......KKK.......',
      '.....KBBBK......',
      '....KPPPPPK.....',
      '....KPEPEPK.....',
      '.KKK.KPPPK.KKK..',
      'KGGGKSSSSSKGGGK.',
      'KGBBKSGGBSKBBGK.',
      'KBBBKSBBBSKBBBK.',
      'KBBBKSSSSSKBBBK.',
      '.KKK.KDDDK.KKK..',
      '....KDDKDDK.....',
      '....KBB.BBK.....',
      '...KDDK.KDDK....',
      '...KKK...KKK....',
      '................',
      '................',
    ],
  },

  // 28 磁核: 双叉特斯拉雷电触角 + 蓝电弧核心电磁构装法师
  cihe: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      C: '#38bdf8', // electric cyan arcs
      W: '#e0f2fe', // bright spark
      O: '#ea580c', // copper armor
      G: '#fbbf24', // coil rings
      D: '#1e293b', // dark slate frame
    },
    rows: [
      '.WC..........CW.',
      '..KC.KKKK.CK....',
      '..KGKDDDDKGK....',
      '...KKDCCDKK.....',
      '...KDDWWDDK.....',
      '..KKOODDOOKK....',
      '.KOOODCCDOOOK...',
      '.KOGODWWDOGOK...',
      '..KKODCCDOKK....',
      '...KDDDDDDK.....',
      '...KOOKKOOK.....',
      '...KDD..DDK.....',
      '...KGG..GGK.....',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 29 天工: 宏伟黄铜动力外骨骼大铸造师 + 胸口青蓝反应堆 + 巨型扳手法杖
  tiangong: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#f59e0b', // grand brass armor
      Y: '#fde047', // bright gold trim
      C: '#67e8f9', // cyan reactor core
      W: '#ffffff', // core spark
      D: '#0f172a', // dark exo-frame
      S: '#64748b', // steel gears
    },
    rows: [
      '....KYYK....KKK.',
      '...KGGGGK..KSSSK',
      '..KGGCCGGK.KSK.K',
      '.KSSDDDDSSK.KSSK',
      'KGYGDDDDGYGK.KSK',
      'KGGGDCCDDGGK.KGK',
      'KSSGDWWDDSSK.KGK',
      '.KKGDCCDGKK..KGK',
      '..KGGDDGGK...KGK',
      '..KGGKKGGK...KGK',
      '..KDD..DDK....K.',
      '..KGG..GGK......',
      '.KSSK..KSSK.....',
      '.KKK....KKK.....',
      '................',
      '................',
    ],
  },

  // ==================== F06 苍穹猎团 (4) ====================

  // 30 白翎: 雪白羽绒斥候帽 + 碧青飘逸围巾 + 轻巧苍穹反曲弓
  bailing: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f8fafc', // snow-white feather hood
      S: '#cbd5e1', // shade
      C: '#0891b2', // sky teal scarf
      L: '#a5f3fc', // cyan arrow/glow
      P: '#fed7aa', // skin
      E: '#0f172a', // eyes
    },
    rows: [
      '.....KKKK.......',
      '....KWWWWK..KK..',
      '...KWWSSWWKKCK..',
      '...KWPPPPWK.KCK.',
      '...KWEPPWEK.SCK.',
      '....KPPPPK..SCK.',
      '..KKCCCCCCKLLCLK',
      '.KCCWWWWWWK.SCK.',
      '..KKWCCCCWK.KCK.',
      '...KWWWWWWKKCK..',
      '...KCCKKCCK.KK..',
      '...KWW..WWK.....',
      '...KCC..CCK.....',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 31 风行: 迎风狂舞蓝白围巾 + 飞翼头带 + 御风弯刀
  fengxing: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      C: '#06b6d4', // wind cyan
      L: '#cffafe', // wind aura
      W: '#f8fafc', // white tunic & wing
      D: '#164e63', // deep teal
      P: '#fed7aa', // skin
      E: '#0f172a', // eyes
    },
    rows: [
      '....K....K......',
      '...KWKKKKWK.....',
      '...KCCCCCCK...K.',
      '...KPPPPPPK..KLK',
      '...KPEPPPEK.KWLK',
      '.KKKCPPPPCCKWLK.',
      'KLLCCWWWWCCWWK..',
      '.KKKCDWWDCKCK...',
      '...KCDWWDCK.....',
      '...KDDDDDDK.....',
      '...KCCKKCCK.....',
      '..KWWK..KWWK....',
      '..KDDK..KDDK....',
      '..KKK....KKK....',
      '................',
      '................',
    ],
  },

  // 32 飞隼: 鹰喙流线战盔 + 展开蓝白翼斗篷 + 俯冲双青爪
  feisun: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      B: '#0284c7', // sky blue
      C: '#67e8f9', // glowing talons & visor
      W: '#e2e8f0', // silver falcon beak
      D: '#0f172a', // dark armor
    },
    rows: [
      '.....KKKK.......',
      '....KBBBBK......',
      '...KBWCCWBK.....',
      '...KBBWWBBK.....',
      '.KKKDDDDDDKKK...',
      'KBBWDDDDDDWBBK..',
      'KBWWDBBBBDWWBK..',
      'KBBKDBCCBDKBBK..',
      '.KKCKDDDDKCKK...',
      '..KCKDDDDKCK....',
      '...KKDKKDKK.....',
      '....KBB.BBK.....',
      '....KDD.DDK.....',
      '....KKK.KKK.....',
      '................',
      '................',
    ],
  },

  // 33 穿云: 圣洁白金羽翼 + 蓝金圣铠 + 拉满发光黄金圣弓
  chuanyun: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#ffffff', // seraphic white wings
      Y: '#fef08a', // sun gold bow & crown
      G: '#f59e0b', // gold armor trim
      C: '#06b6d4', // cyan glow
      B: '#1e3a8a', // royal azure armor
      P: '#fed7aa', // skin
    },
    rows: [
      '....KYYK........',
      '.KK.KWWK...KK...',
      'KWWKKPPKK.KGYK..',
      'KWWYKCPCK..KYK..',
      'KWWYKKPPK..WYK..',
      '.KWWKBBBBKWWYWY.',
      '.KYYKBGGBK.WYK..',
      '..KKKBBBBK.KYK..',
      '...KBBCCBBKGYK..',
      '...KBBKKBBKKK...',
      '...KGG..GGK.....',
      '...KBB..BBK.....',
      '...KKK..KKK.....',
      '................',
      '................',
      '................',
    ],
  },

  // ==================== F07 幽冥王庭 (4) ====================

  // 34 骨卒: 纯正森白骷髅士兵 — 清晰骷髅头 + 肋骨胸甲 + 幽蓝魂眼 + 骨盾长矛
  guzu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f1f5f9', // ivory bone
      S: '#cbd5e1', // bone shadow
      I: '#4f46e5', // nether indigo
      C: '#67e8f9', // glowing soul eyes
      D: '#1e1b4b', // dark tattered cape
    },
    rows: [
      '.....KKKK....K..',
      '....KWWWWK..KSK.',
      '...KWWSSWWK..K..',
      '...KWCKCWKK..K..',
      '...KWWWWWWK..K..',
      '....KWKWKWK..K..',
      '.KKKKDDDDKKK.K..',
      'KWWWKWWWWKDK.K..',
      'KWSWKDKKDKDK.K..',
      'KWSSKWWWWKDK.K..',
      'KWWWKDKWDKDK.K..',
      '.KKKKIDDDIK..K..',
      '....KWWKWWK.....',
      '....KSS.SSK.....',
      '....KKK.KKK.....',
      '................',
    ],
  },

  // 35 魂灯: 悬浮幽灵兜帽引魂使 + 悬吊发光幽蓝灵魂提灯
  hundeng: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      I: '#6366f1', // spirit indigo
      D: '#1e1b4b', // abyssal robe
      L: '#818cf8', // aura
      C: '#38bdf8', // soul lantern flame
      W: '#e0f2fe', // lantern core
    },
    rows: [
      '....KKKK........',
      '...KIIIIK...KKK.',
      '..KIDDDDIK..K.K.',
      '..KDCKCDIK.KCCK.',
      '..KIDDDDIK.KCWCK',
      '..KIILLIIK.KCCK.',
      '.KKIDDDDIKK.KK..',
      '.KIDDLLDDIK.....',
      '.KIDDWWDDK......',
      '..KIDDDDDIK.....',
      '..KDDDDDDDK.....',
      '..KDDIDIDDK.....',
      '..KD.KI.KDK.....',
      '.....KK..K......',
      '................',
      '................',
    ],
  },

  // 36 咒骨: 羊角骷髅萨满面具 + 浮空紫咒文 + 骷髅头诅咒法杖
  zhougu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#e2e8f0', // skull mask
      V: '#c4b5fd', // curse rune
      P: '#4338ca', // indigo-violet robe
      D: '#1e1b4b', // dark shroud
      M: '#a855f7', // curse magic
    },
    rows: [
      '.KV......VK..KK.',
      '..KKWWWWKK..KWWK',
      '...KWWWWK...KWKK',
      '...KWMKMWK..KMK.',
      '....KWWWK...KDK.',
      '...KKPPPKK..KDK.',
      '..KPPVVPPPKKKDK.',
      '..KPDDDDDPK.KDK.',
      '..KPDMMMDPK.KDK.',
      '..KPPDDDPPK.KDK.',
      '..KDDDDDDDK..K..',
      '..KDDPPDDDK.....',
      '..KDD..KDDK.....',
      '..KK....KK......',
      '................',
      '................',
    ],
  },

  // 37 冥皇: 永夜巫妖君主 — 尖刺紫金帝冠 + 幽蓝魂眸骷髅脸 + 暗夜魂焰斗篷 + 冥界权杖
  minghuang: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // lich crown gold tips
      V: '#a78bfa', // nether violet glow
      P: '#3730a3', // deep royal indigo
      D: '#020617', // void mantle
      W: '#e2e8f0', // pale skeletal visage
      C: '#38bdf8', // piercing cyan soul eyes
    },
    rows: [
      '..K..KY..K...KV.',
      '..KYKYVYKYK.KVVK',
      '...KVVVVVK..KCYK',
      '...KWWWWWK...KVK',
      '...KWCWCKK...KPK',
      '..KKWWWWKKK..KPK',
      '.KPPVVVVPPPKKKPK',
      'KPPDDDDDDPPK.KPK',
      'KPDVDDDDVDPK.KPK',
      '.KPDVVVVDPK..KPK',
      '.KPDDDDDDPK..KPK',
      '..KDDPPDDK...KPK',
      '..KDDVVDDK....K.',
      '..KVD..DVK......',
      '...K....K.......',
      '................',
    ],
  },

  // ==================== F08 金帆商会 (3) ====================

  // 38 水手: 金边海盗三角帽 + 浓密棕胡须 + 海军条纹衫 + 怀抱朗姆木酒桶
  shuishou: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      N: '#1e3a8a', // navy tricorne & coat
      Y: '#fef08a', // gold hat trim
      R: '#dc2626', // red bandana
      P: '#fed7aa', // skin
      B: '#78350f', // bushy beard & barrel wood
      T: '#ca8a04', // barrel bands & gold
      W: '#f8fafc', // striped shirt
    },
    rows: [
      '....KKKKK.......',
      '..KKNNYNNKK.....',
      '.KNNNNNNNNNK....',
      '..KKRRRRRKK.....',
      '...KPPPPPK......',
      '...KPBKBPK..KKK.',
      '...KBBBBBK.KBTBK',
      '..KKNNNNNKKKBBBK',
      '..KNNWWWNNKKTTTK',
      '..KNNNNNBBKKBBBK',
      '..KTTTTTTBK.KKK.',
      '...KNNKNNK......',
      '...KBB.BBK......',
      '...KKK.KKK......',
      '................',
      '................',
    ],
  },

  // 39 赌徒: 金丝高顶礼帽 + 神秘阴影半脸 + 燕尾服 + 空中三色飞牌(金/红/蓝)
  dutu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      D: '#27272a', // tuxedo & top hat
      S: '#52525b', // hat shine
      Y: '#fde047', // gold hatband & gold card
      R: '#f43f5e', // red card
      B: '#38bdf8', // blue card
      W: '#ffffff', // card white
      P: '#fed7aa', // smirk face
    },
    rows: [
      '....KKKKK.......',
      '...KDDSSDK......',
      '...KDDDDDK...KK.',
      '...KYYYYYK..KWYK',
      '.KKKKKKKKKK.KWKK',
      '...KDDPPPK.KWRKK',
      '....KPPPPK.KWBK.',
      '...KKDYYDKK.KK..',
      '..KDDDWWDDDK....',
      '..KDDYDDYDDK....',
      '..KDDDDDDDDK....',
      '...KDDKKDDK.....',
      '...KDD..DDK.....',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 40 炼金师: 翠绿金冠头巾 + 蓬松白胡须 + 黄金单片镜 + 冒泡黄金药剂瓶
  lianjinshi: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#065f46', // emerald sage robe/turban
      E: '#10b981', // emerald highlight
      Y: '#fde047', // gold elixir & monocle
      O: '#eab308', // deep gold
      W: '#f8fafc', // fluffy white beard & bubbles
      P: '#fed7aa', // skin
    },
    rows: [
      '....KKKKK....Y..',
      '...KGEEEGK..W...',
      '..KGGGYGGGK..KK.',
      '...KPPPPPK...KWK',
      '...KPEPYPK..KWWK',
      '...KWWWWWK..KYYK',
      '..KKWWWWWKKKOYOK',
      '..KGGWWWGGKKOOOK',
      '..KGGOOOGGK.KKK.',
      '..KGGEEEGGK.....',
      '..KGGGGGGGK.....',
      '..KGGYGGYGK.....',
      '..KGGGGGGGK.....',
      '...KKG..GKK.....',
      '....KK..KK......',
      '................',
    ],
  },

  // ==================== 机械造物 / 召唤物 / 野怪 (5) ====================

  // 机械造物 1: 重装壁垒
  heavy_bastion: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#d97706',
      Y: '#fde047',
      S: '#64748b',
      D: '#334155',
    },
    rows: [
      '...KKKKKKKK.....',
      '..KGGSSSSGGK....',
      '.KGGSDDDDSGGK...',
      '.KGSYYYYYYSGK...',
      '.KGSDDDDDDSGK...',
      '.KGGSSGGSSGGK...',
      '.KGGSGGGGSGGK...',
      '.KGGSSGGSSGGK...',
      '.KDDDDDDDDDDK...',
      '.KSSDDDDDDSSK...',
      '..KDDDDDDDDK....',
      '..KSSKKKKSSK....',
      '..KDD....DDK....',
      '..KKK....KKK....',
      '................',
      '................',
    ],
  },

  // 机械造物 2: 自动炮台
  auto_turret: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#f59e0b',
      Y: '#fef08a',
      S: '#94a3b8',
      D: '#334155',
      C: '#38bdf8',
    },
    rows: [
      '......KK........',
      '.....KCCK.......',
      '....KKGGKK......',
      '...KGGGGGGKKKKK.',
      '...KGCCGGSSSSSYK',
      '...KGGGGGGKKKKK.',
      '...KDDDDDDSSSSYK',
      '....KDDDDDKKKKK.',
      '.....KGGGK......',
      '....KDDDDDK.....',
      '...KDDKDKDDK....',
      '..KDDK.K.KDDK...',
      '..KKK..K..KKK...',
      '................',
      '................',
      '................',
    ],
  },

  // 机械造物 3: 能量中枢
  energy_nexus: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      C: '#38bdf8',
      W: '#e0f2fe',
      G: '#f59e0b',
      Y: '#fde047',
      D: '#1e293b',
    },
    rows: [
      '.......KK.......',
      '......KCCK......',
      '.....KCWWCK.....',
      '....KCCWWCCK....',
      '..KKKCCWWCCKKK..',
      '.KGYKCCWWCCKYGK.',
      '..KKKCCCCCCKKK..',
      '.....KCCCCK.....',
      '......KCCK......',
      '.....KDDDDK.....',
      '....KDDGGDDK....',
      '...KDDDDDDDDK...',
      '...KKKKKKKKKK...',
      '................',
      '................',
      '................',
    ],
  },

  // 幽冥骨卒阵亡召唤物: 骨墙
  bone_wall: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f1f5f9',
      S: '#94a3b8',
      I: '#6366f1',
      D: '#1e1b4b',
    },
    rows: [
      '................',
      '................',
      '...K...KK...K...',
      '..KWK.KWWK.KWK..',
      '..KWSKKWWKKSWK..',
      '.KWWWSWWWWSSWWK.',
      '.KWWIKWWWWKIWWK.',
      '.KWWWWWWWWWWWWK.',
      '.KSSWWDWWDDWSSK.',
      '.KWWWWWWWWWWWWK.',
      '.KDDDDDDDDDDDDK.',
      '..KKKKKKKKKKKK..',
      '................',
      '................',
      '................',
      '................',
    ],
  },

  // 野怪通用: 古代遗迹晶核守卫/魔像
  pve_guardian: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      S: '#64748b',
      D: '#334155',
      N: '#1e293b',
      C: '#38bdf8',
      W: '#e0f2fe',
    },
    rows: [
      '.....KKKKKK.....',
      '....KSSSSSSK....',
      '...KSDDDDDDSK...',
      '...KSDCWCCDSK...',
      '..KKSDDDDDDSKK..',
      '.KSSKSSSSSSKSSK.',
      'KSSDKSSCCSSKDSSK',
      'KDDDKSCWWCSKDDDK',
      'KNNDKSSCCSSKDNNK',
      '.KKK.KDDDDK.KKK.',
      '....KDDKKDDK....',
      '...KSSK..KSSK...',
      '...KNNK..KNNK...',
      '...KKK....KKK...',
      '................',
      '................',
    ],
  },
};
