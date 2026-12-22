import type { PixelSpriteDef } from './types';

/**
 * Hand-crafted 16x16 pixel-art hero sprites — Part 1:
 * F01 赤锋帝国 (7), F02 星环议会 (6), F03 翡翠森域 (6).
 * Every row is strictly 16 characters wide; '.' is transparent.
 */
export const SPRITES_PART_1: Record<string, PixelSpriteDef> = {
  // ==================== F01 赤锋帝国 (7) ====================

  // 01 铁垒: 平顶铁桶盔 + 琥珀目镜 + 巨型方塔盾 + 铁枪
  tielei: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      S: '#cbd5e1', // steel highlight
      M: '#64748b', // steel mid
      D: '#334155', // steel dark
      R: '#b91c1c', // crimson tunic
      A: '#991b1b', // crimson dark
      G: '#fbbf24', // gold visor & trim
      W: '#92400e', // spear shaft
    },
    rows: [
      '......KKKK...K..',
      '.....KSSMMK..SK.',
      '.....KSMMMK..WK.',
      '.....KGGGGK..WK.',
      '....KKDDDDKK.WK.',
      '.KKKKKRRRRKK.WK.',
      'KGGGGKRRRMMK.WK.',
      'KGSSGKRRMMMK.WK.',
      'KGSGGKRDDDDK.WK.',
      'KGSSGKRRRRRKKWK.',
      'KGMMGKAAKKAAK.K.',
      'KGGGGKDD..DDK...',
      '.KKKKKDD..DDK...',
      '.....KDD..DDK...',
      '.....KKK..KKK...',
      '................',
    ],
  },

  // 02 灰牙: 尖耳灰狼头 + 獠牙 + 猩红围巾 + 双骨爪
  huiya: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      L: '#cbd5e1', // light grey fur
      F: '#64748b', // mid grey fur
      D: '#334155', // dark fur
      E: '#f87171', // fierce red eyes
      W: '#f8fafc', // fangs & claws
      R: '#dc2626', // crimson scarf
      A: '#7f1d1d', // dark crimson
    },
    rows: [
      '...KK......KK...',
      '..KLFK....KFLK..',
      '..KLFFKKKKFFLK..',
      '..KFFFFLLFFFFK..',
      '..KFKEFLLFEKFK..',
      '...KFFLWWLFFK...',
      '...KDFWWWWFDK...',
      '..KKRRRRRRRRKK..',
      '.KWRRRAFFARRRWK.',
      'KWWRRDDDDDDRRWWK',
      'KW.KRDDDDDDRK.WK',
      'K..KKDFFFFDKK..K',
      '....KDFKKFDK....',
      '...KDDK..KDDK...',
      '...KKK....KKK...',
      '................',
    ],
  },

  // 03 赤羽: 猩红羽冠剑客 + 飘逸红发 + 双交叉银剑
  chiyu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      R: '#f43f5e', // bright crimson hair/plume
      C: '#be123c', // deep crimson
      P: '#fde68a', // skin
      E: '#0f172a', // eyes
      G: '#fbbf24', // gold trim/hilt
      S: '#f8fafc', // silver blade
      M: '#94a3b8', // blade shade
      D: '#1f2937', // dark duelist tunic
    },
    rows: [
      '.......KKK......',
      '.....KKRRRK.....',
      '....KRRRRCCK..K.',
      '.K..KRCCCCK..KSK',
      'KSK.KPPPPP..KSMK',
      '.KSKKEPPEP.KSMK.',
      '..KSKKPPPKKSMK..',
      '...KGGDDGGGMK...',
      '..KRRDDDDDRGK...',
      '..KCRDDGDDCCK...',
      '...KCDDDDDKK....',
      '....KDDKKDDK....',
      '....KCC..CCK....',
      '...KDDK..KDDK...',
      '...KKK....KKK...',
      '................',
    ],
  },

  // 04 火铳: 宽檐红羽火枪帽 + 铜铁长火铳 + 炽炎枪口火花
  huochong: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      H: '#991b1b', // crimson hat
      F: '#fb923c', // bright flame/feather
      Y: '#fef08a', // spark yellow
      P: '#fed7aa', // skin
      E: '#0f172a', // eyes
      C: '#dc2626', // coat
      B: '#78350f', // wood stock & leather
      S: '#94a3b8', // barrel iron
      G: '#f59e0b', // brass trim
    },
    rows: [
      '....KKK.........',
      '...KFFHK........',
      '..KHHHHHHK......',
      '.KKKKKKKKKK.....',
      '...KPPPPPK......',
      '...KPEPEPK....Y.',
      '....KPPPK....YFY',
      '...KKCCCGGKKKFFK',
      '..KBBCCCSSSSSSFK',
      '..KBBCCCBBBBGGK.',
      '...KCCCCCGCK....',
      '...KBBBBBBBK....',
      '...KBBK.KBBK....',
      '...KBBK.KBBK....',
      '...KKK...KKK....',
      '................',
    ],
  },

  // 05 焚锋: 烈焰角盔 + 猩红重肩甲 + 斜扛熔岩巨剑
  fenfeng: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fef08a', // molten core
      O: '#f97316', // flame orange
      R: '#be123c', // crimson armor
      D: '#374151', // dark iron
      S: '#94a3b8', // iron edge
      E: '#fbbf24', // glowing eyes
    },
    rows: [
      '......KK....KK..',
      '..K..KOYK..KOYK.',
      '.KDK.KOOK.KOYK..',
      '.KDDKKDDKKOYK...',
      '..KDDDDDDKYK....',
      '..KDEKDDEKK.....',
      '.KKRRDDDDKKK....',
      'KRRRDDRRRDDK....',
      'KRDDDRRRDDDK....',
      '.KKDRROORDK.....',
      '..KDRRRRRDK.....',
      '...KDDKKDDK.....',
      '...KRR..RRK.....',
      '..KDDK..KDDK....',
      '..KKK....KKK....',
      '................',
    ],
  },

  // 06 铁血统领: 高金羽黑铁元帅盔 + 暗红披风 + 金边鸢盾 + 重锤
  tiexue: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#f59e0b', // gold crest & trim
      Y: '#fde047', // bright gold
      D: '#1e293b', // black iron
      S: '#64748b', // iron highlight
      R: '#881337', // royal crimson cape
      C: '#be123c', // crimson highlight
    },
    rows: [
      '......KYYK......',
      '.....KYYYYK.....',
      '.....KGGGGK..KK.',
      '....KSDDDDSKKSSK',
      '....KDYDDYDKSSSK',
      '...KKDDDDDDKKGK.',
      '..KRRRRGGRRRKDK.',
      '.KGGKRRRRRRRKDK.',
      'KGYGKRRGGRRKKDK.',
      'KGKGKCRGGCRK.K..',
      'KGKGKCDDDDCK....',
      '.KGGKDDDDDDK....',
      '..KKKDDKKDDK....',
      '....KDD..DDK....',
      '....KKK..KKK....',
      '................',
    ],
  },

  // 07 战王: 黄金巨角王冠 + 赤焰披风 + 左擎不屈赤金战旗 + 右执重斧
  zhanwang: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // emperor gold
      G: '#f59e0b', // deep gold
      R: '#e11d48', // blazing scarlet
      C: '#881337', // dark crimson
      D: '#0f172a', // obsidian armor
      S: '#e2e8f0', // axe blade
    },
    rows: [
      '.KKK..KY.YK.....',
      'KRRRK.KYGYK.....',
      'KRYRK.KGGGK..KK.',
      'KRRRK.KDDDK.KSSK',
      'KCCGK.KYDYK.KSSK',
      '.KKGK.KDDDK.KGGK',
      '..KGKKRYYRRKKGK.',
      '..KGKCRDDDRCGK..',
      '..KGKCRYYDRCK...',
      '..KGKCRDDDRCK...',
      '..KGKCCGGGCCK...',
      '..KGKCDKKDCK....',
      '..KGKDD..DDK....',
      '..KGKGG..GGK....',
      '..KK.KK..KK.....',
      '................',
    ],
  },

  // ==================== F02 星环议会 (6) ====================

  // 08 星火: 经典尖顶星蓝法师帽 + 蔚蓝法袍 + 施放奥术飞弹
  xinghuo: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      B: '#0284c7', // astral blue
      D: '#1e3a8a', // deep robe
      C: '#7dd3fc', // arcane cyan
      W: '#f0f9ff', // bright core
      P: '#fed7aa', // skin
      E: '#0f172a', // eyes
      Y: '#fde047', // hat star
    },
    rows: [
      '.......KK.......',
      '......KBBK......',
      '.....KBBBBK.....',
      '....KBBYBBBK....',
      '..KKCCCCCCCCKK..',
      '..KKKPPPPPPKKK..',
      '....KPEPPPEK.CW.',
      '.....KPPPPK.CWWC',
      '....KKBBBBKK.CW.',
      '...KBBBBBBBKK...',
      '...KBBDBBBDBK...',
      '...KDDDDDDDDK...',
      '...KDDCCCCDDK...',
      '...KDDDDDDDDK...',
      '....KKKKKKKK....',
      '................',
    ],
  },

  // 09 银铃: 银白短发 + 新月银发饰 + 晴空祭司裙 + 闪烁银铃铛
  yinling: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f8fafc', // silver-white hair & dress
      S: '#cbd5e1', // silver shade
      C: '#38bdf8', // sky cyan
      L: '#e0f2fe', // sparkle
      P: '#ffedd5', // skin
      E: '#0284c7', // blue eyes
      Y: '#fef08a', // bell clapper
    },
    rows: [
      '.....KLLK.......',
      '....KWWWWK......',
      '...KWWSSWWK.....',
      '..KWWPPPPWWK..L.',
      '..KWPEPPPEWK.KCK',
      '..KWWPPPPWWKKWWK',
      '...KKKPPKKKKWSWK',
      '...KCCWWCCKKWYK.',
      '..KCCWWWWCCK.L..',
      '..KCCWWWWCCK....',
      '..KSCWWWWCSK....',
      '..KSCCCCCCSK....',
      '..KWWWWWWWWK....',
      '...KKWKKWKK.....',
      '....KK..KK......',
      '................',
    ],
  },

  // 10 星缚: 靛蓝高领兜帽 + 额间第三眼 + 悬浮引力星环
  xingfu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      I: '#312e81', // indigo hood
      B: '#2563eb', // royal blue
      L: '#a5b4fc', // lavender glow
      V: '#818cf8', // gravity ring
      W: '#ffffff', // third eye core
      D: '#0f172a', // void face
    },
    rows: [
      '.....KKKK.......',
      '....KIIIIK...VV.',
      '...KIIBIIIK.V..V',
      '...KIWLDIIK.VWWV',
      '...KIDLDIDK.V..V',
      '...KIIBBIIK..VV.',
      '..KKIBBBBIKK....',
      '.KIIBBLLBBIIK...',
      '.KIBBBLBLBBIK...',
      '..KIBBBBBBBK....',
      '..KIIBBBBIIK....',
      '..KIIILLIIIK....',
      '..KIIIIIIIIK....',
      '...KKI..IKK.....',
      '....KK..KK......',
      '................',
    ],
  },

  // 11 流光: 白发晶冠折光术士 + 折射棱镜水晶
  liuguang: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f8fafc', // white hair & glint
      C: '#67e8f9', // prism cyan
      B: '#0ea5e9', // azure robe
      D: '#0c4a6e', // deep sea coat
      P: '#fed7aa', // skin
      E: '#0369a1', // eyes
      M: '#f472b6', // rainbow refraction pink
    },
    rows: [
      '......KCK....W..',
      '....KKCWC...KCK.',
      '...KWWWWWK.KCWCK',
      '...KWPPPPWKKCMCK',
      '...KWEPPWEK.KCK.',
      '....KPPPPK...W..',
      '...KKBBBBKKK....',
      '..KBBCCCCBBK....',
      '..KDBBWWBBBK....',
      '..KDBBBBBDDK....',
      '..KDDCCCCDDK....',
      '..KDDDDDDDDK....',
      '...KDDKKDDK.....',
      '...KBB..BBK.....',
      '...KKK..KKK.....',
      '................',
    ],
  },

  // 12 月蚀: 悬浮银紫新月冠 + 暗夜头纱 + 紫色眼眸 + 月华法杖
  yueshi: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      M: '#e9d5ff', // bright crescent moon
      V: '#c084fc', // violet glow
      P: '#7e22ce', // deep violet
      B: '#1d4ed8', // midnight blue
      D: '#1e1b4b', // abyssal robe
      W: '#ffffff', // glint
    },
    rows: [
      '....KK...KK.....',
      '...KMMK.KMMK..K.',
      '...KMVKKKVMK.KMK',
      '....KDDDDDK..KVK',
      '...KDDVVDDDK.KPK',
      '...KDVDDVDDK.KDK',
      '...KDDDDDDDK.KDK',
      '..KKBBVVBBBKKKDK',
      '..KDBBMMBBBDKKDK',
      '..KDBBBBBBBK.KDK',
      '..KDDPBBPDDK.KDK',
      '..KDDPPPPDDK..K.',
      '..KDDDDDDDDK....',
      '...KKDDDDKK.....',
      '....KKKKKK......',
      '................',
    ],
  },

  // 13 星主: 背后悬浮黄金星环 + 白发穹顶执政官 + 双手浮空星光球
  xingzhu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // radiant gold halo
      G: '#f59e0b', // deep gold
      W: '#f8fafc', // celestial white hair
      C: '#38bdf8', // astral cyan
      B: '#0284c7', // royal blue
      D: '#0f172a', // starry midnight mantle
    },
    rows: [
      '....KYYYYK......',
      '...KYKKKKYK.....',
      '..KYKWWWWKYK....',
      '..KYKWCCWKYK....',
      '...KKWWWWKK.....',
      '.CY.KKYYKK.YC...',
      'CWWCKBBBBKCWWC..',
      '.CYKDDYYDDKCY...',
      '...KDDBBDDK.....',
      '..KDDYBBYDDK....',
      '..KDDBCCBDDK....',
      '..KDDDBBDDDDK...',
      '...KDDYYDDK.....',
      '....KDDDDK......',
      '.....KCCK.......',
      '......KK........',
    ],
  },

  // ==================== F03 翡翠森域 (6) ====================

  // 14 苔卫: 头顶嫩绿双叶芽的圆滚滚苔藓小石灵
  taiwei: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      L: '#86efac', // bright sprout & eyes
      G: '#22c55e', // lush moss
      M: '#15803d', // mid moss
      D: '#3f6212', // dark olive moss
      S: '#78716c', // forest stone
      B: '#44403c', // dark stone
    },
    rows: [
      '....KK..KK......',
      '...KLLKKLLK.....',
      '....KKGGKK......',
      '...KKGGGGKK.....',
      '..KGGGGGGGGK....',
      '.KGGMMGGMMGGK...',
      '.KGMLKGGKLMGK...',
      '.KGMMMMMMMMGK...',
      'KSSMDDDDDDMSSK..',
      'KSSMDSSSSDSSSK..',
      'KBBMDSSSSDBBBK..',
      '.KKBDDDDDDBKK...',
      '...KBBKKBBK.....',
      '...KBB..BBK.....',
      '...KKK..KKK.....',
      '................',
    ],
  },

  // 15 青枝: 精灵尖耳翡翠兜帽 + 木质荆棘长弓 + 荧光毒箭
  qingzhi: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#10b981', // emerald hood/tunic
      D: '#064e3b', // dark forest
      L: '#a7f3d0', // poison arrow glow
      P: '#fed7aa', // elf skin
      E: '#065f46', // eyes
      W: '#92400e', // wooden bow
      S: '#e2e8f0', // bowstring
    },
    rows: [
      '....KKKKK.......',
      '...KGGGGGK..KK..',
      '..KGDDDDGGKKWK..',
      '.KPPGGGGPPK.KWK.',
      '..KPEPPPEK..SWK.',
      '...KPPPPK..KSWK.',
      '..KKGGGGKKLLSWLK',
      '..KGDGGDGKK.SWK.',
      '..KGDDDDGK..KWK.',
      '...KGGGGK..KKWK.',
      '...KDDDDK...KK..',
      '...KDDKDK.......',
      '...KWW.WK.......',
      '...KKK.KK.......',
      '................',
      '................',
    ],
  },

  // 16 岩木: 宽厚巨岩树皮肩甲 + 发光翡翠眼 + 巨木臂
  yanmu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      B: '#713f12', // bark brown
      T: '#a16207', // bark highlight
      G: '#047857', // dark moss
      L: '#6ee7b7', // glowing eyes/runes
      S: '#64748b', // stone shoulder
      D: '#334155', // dark stone
    },
    rows: [
      '....KKKKKK......',
      '..KKGGGGGGKK....',
      '.KSSBBBBBBSSK...',
      'KSSDBBTTBBSSSK..',
      'KSSDBLBBBLDSSK..',
      'KDDBBBBBBBBDDK..',
      'KBBKGGTTGGKBBK..',
      'KBTKGBTTBGKTBK..',
      'KBBKGBLLBGKBBK..',
      'KBBKBBBBBBKBBK..',
      '.KKKBBBBBBKKK...',
      '...KBBKKBBK.....',
      '..KBBB..BBBK....',
      '..KDDD..DDDK....',
      '..KKKK..KKKK....',
      '................',
    ],
  },

  // 17 鹿鸣: 高耸金色分叉鹿角 + 翠绿灵袍 + 发光灵泉球
  luming: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      A: '#d97706', // golden-brown antlers
      Y: '#fde68a', // antler tips
      W: '#f8fafc', // white hair
      P: '#ffedd5', // skin
      C: '#67e8f9', // spirit water orb
      G: '#22c55e', // emerald cloak
      D: '#14532d', // deep green
      L: '#bbf7d0', // spring glow
    },
    rows: [
      '.KYK......KYK...',
      '..KAK.KK.KAK....',
      '..KAAKWWKAAK....',
      '...KKWWWWKK.....',
      '...KWPPPPWK..L..',
      '...KWCPPCWK.KCK.',
      '....KPPPPK.KCLCK',
      '...KKGGGGKK.KCK.',
      '..KGGWWWWGGKKL..',
      '..KGGWLLWGGK....',
      '..KDDGLLGDDK....',
      '..KDDGGGGDDK....',
      '..KDDDDDDDDK....',
      '...KKD..DKK.....',
      '....KK..KK......',
      '................',
    ],
  },

  // 18 风棘: 狂风刺猬绿发 + 灵巧战衣 + 双手展翼翡翠弯刃
  fengji: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      L: '#4ade80', // bright jade hair/blades
      G: '#16a34a', // emerald
      D: '#1f2937', // dark agile vest
      P: '#fed7aa', // skin
      E: '#0f172a', // eyes
      W: '#ecfdf5', // blade gleam
    },
    rows: [
      '....K.KK.K......',
      '...KLLGLLLK.....',
      '...KGGGGGGK.....',
      '....KPPPPK......',
      '.KK.KEPPEK..KK..',
      'KWLKKPPPPKKKLWK.',
      'KGLKKDDDDKKKLGK.',
      '.KKKDGLLGDKKKK..',
      '...KDGLLGDK.....',
      '...KDDDDDDK.....',
      '...KGGKKGGK.....',
      '..KDDK..KDDK....',
      '..KGGK..KGGK....',
      '..KKK....KKK....',
      '................',
      '................',
    ],
  },

  // 19 古树: 参天世界树长老 — 茂密翠绿金花树冠 + 智慧绿眸 + 盘根巨躯
  gushu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#10b981', // canopy emerald
      D: '#065f46', // deep foliage
      Y: '#fde047', // golden blossoms
      L: '#6ee7b7', // glowing wise eyes
      B: '#78350f', // gnarled bark
      T: '#92400e', // bark ridge
      C: '#451a03', // dark root
    },
    rows: [
      '...KKKKKKK......',
      '..KGGGYGGGGK....',
      '.KGGDDGGGDGGK...',
      'KGDGYGGGGGYDGK..',
      'KDDGGGGGGGGDDK..',
      '.KKBBTTTTBBKK...',
      '..KBLBBBBBLBK...',
      '.KBBTTBBBBTTBK..',
      'KBBKBBTGGTBBKBK.',
      'KBCKBBTGGTBBKCK.',
      '.KKKBBBBBBBBKK..',
      '..KBBCCBBCCBBK..',
      '.KBBCC.BB.CCBBK.',
      'KCCCC..CC..CCCCK',
      '.KKKK..KK..KKKK.',
      '................',
    ],
  },
};
