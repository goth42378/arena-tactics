import type { PixelSpriteDef } from './types';

/**
 * Hand-crafted 16x16 pixel-art mythological hero sprites for 《弈境：封神西游》 — Part 1:
 * F01 花果齐天 (7), F02 昆仑仙庭 (6), F03 四海灵林 (6).
 * Every row is strictly 16 characters wide; '.' is transparent.
 */
export const SPRITES_PART_1: Record<string, PixelSpriteDef> = {
  // ==================== F01 花果齐天 (7) ====================

  // 01 沙僧: 戒箍光头 + 浓密大胡子 + 黄金骷髅大佛珠 + 月牙降妖宝杖
  tielei: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      P: '#f5cba7', // skin
      G: '#fbbf24', // golden headband & beads
      H: '#1f2937', // thick beard
      B: '#1d4ed8', // monk blue robe
      D: '#1e3a8a', // robe shade
      R: '#b91c1c', // crimson sash
      S: '#e2e8f0', // crescent spade blade
      W: '#92400e', // staff shaft
    },
    rows: [
      '....KKKKK....KSK',
      '...KPPPPPK..KSSK',
      '...KGGGGGK...KWK',
      '...KPHPHPK...KWK',
      '...KHHHHHK...KWK',
      '..KKHGGGHKK..KWK',
      '.KBBGKGKGBBK.KWK',
      '.KBBBRRRBBBK.KWK',
      '.KBDBRRRBDKK.KWK',
      '..KDBBBBBK...KWK',
      '..KDDKKDDK...KWK',
      '..KDD..DDK...KWK',
      '..KBB..BBK...KSK',
      '..KKK..KKK....K.',
      '................',
      '................',
    ],
  },

  // 02 猪八戒: 招牌粉色大猪耳+翘猪鼻 + 黑僧帽 + 肥硕蓝袍 + 九齿铁钉耙
  huiya: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      D: '#1f2937', // black cap & dark cloth
      P: '#fda4af', // pink pig face & ears
      N: '#fb7185', // rosy pig snout
      E: '#0f172a', // eyes
      B: '#334155', // robe
      R: '#dc2626', // crimson belt
      S: '#cbd5e1', // 9-tooth rake steel
      W: '#92400e', // rake handle
    },
    rows: [
      '....KKKKK...KSKS',
      '...KDDDDDK..KSSS',
      '.KKPPPPPPPKK.KWK',
      'KPPPEPPPEPPPKKWK',
      '.KKPPNNNPPKK.KWK',
      '...KPPPPPK...KWK',
      '..KKBBBBBBKK.KWK',
      '.KBBBBBBBBBKKKWK',
      '.KBBBRRRRBBK.KWK',
      '.KBBBBBBBBBK.KWK',
      '..KDDDDDDDDK.KWK',
      '...KDDKKDDK..KWK',
      '...KDD..DDK...K.',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 03 六耳猕猴: 招牌双层尖红金猴耳 + 红额带 + 黑金甲 + 随心铁杆兵
  chiyu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      R: '#f43f5e', // crimson ears & bandana
      G: '#fbbf24', // golden eye & rod tips
      M: '#78350f', // dark monkey fur
      P: '#fde68a', // monkey face
      D: '#1f2937', // dark iron armor
      S: '#e2e8f0', // steel rod
      C: '#be123c', // crimson trim
    },
    rows: [
      '..KK....KK...KK.',
      '.KRRKKKKRRK.KGGK',
      'KRRMGGGGMRRKKSK.',
      '.KKMPPPPMKK.KSK.',
      '..KMGPPGMK..KSK.',
      '...KPPPPK..KSK..',
      '..KKDDDDKKKGGK..',
      '.KCCDDDDDDCCK...',
      '.KCDDDDDDDCDK...',
      '..KCDGGGDCK.....',
      '...KDDKKDDK.....',
      '...KCC..CCK.....',
      '...KDD..DDK.....',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 04 红孩儿: 冲天烈焰红发 + 双揪揪 + 红肚兜 + 掌托炽热三昧真火球
  huochong: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      F: '#f97316', // flame hair & fireball
      Y: '#fef08a', // bright fire core
      R: '#dc2626', // scarlet hair & vest
      P: '#fed7aa', // skin
      E: '#0f172a', // eyes
      G: '#fbbf24', // gold neck ring
      B: '#78350f', // shorts
    },
    rows: [
      '....K.KK.K......',
      '...KRFFFRRK..Y..',
      '..KRRFFFFRRKYFY.',
      '...KPPPPPPK.KFK.',
      '...KPEPPPEK..K..',
      '....KPPPPK..KFK.',
      '...KKGGGGKKKFFK.',
      '..KRRRRRRRRK.K..',
      '..KRRYRRYRRK....',
      '...KRRRRRRK.....',
      '...KBBBBBBK.....',
      '...KBBKKBBK.....',
      '...KPP..PPK.....',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 05 哪吒: 双丸子头红发带 + 飘飞混天绫 + 火尖枪 + 脚踏双烈焰风火轮!!
  fenfeng: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      D: '#111827', // black hair buns
      R: '#e11d48', // crimson Huntianling sash
      P: '#ffedd5', // skin
      E: '#0f172a', // fierce eyes
      G: '#fbbf24', // gold collar & spear
      W: '#f8fafc', // lotus tunic
      O: '#f97316', // Wind-Fire Wheels flame
      Y: '#fef08a', // wheel core
    },
    rows: [
      '..KK....KK...KK.',
      '.KDDK..KDDK.KOYK',
      '..KDRKKRDK..KGGK',
      '...KPPPPK...KGK.',
      '.RRKPEPEKRR.KGK.',
      'KRRKKPPKKRRKKGK.',
      'KR.KGGGGK.RKKGK.',
      '...KWWWWK..K.GK.',
      '...KWRRWK....GK.',
      '...KWWWWK....K..',
      '...KRRKRRK......',
      '..KOYK.KYOK.....',
      '.KOOYK.KYOOK....',
      '..KKK...KKK.....',
      '................',
      '................',
    ],
  },

  // 06 牛魔王: 巨幅弯曲象牙大牛角 + 金鼻环黑牛首 + 红金重铠 + 巨斧
  tiexue: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#fef3c7', // huge ivory bull horns
      B: '#451a03', // bull head dark brown
      R: '#991b1b', // crimson armor
      G: '#f59e0b', // gold nose ring & trim
      Y: '#fde047', // glowing eyes
      D: '#1e293b', // iron plates
      S: '#cbd5e1', // iron axe blade
    },
    rows: [
      '.KK......KK.....',
      'KWWK....KWWK.KK.',
      'KWKKBBBBKKWKKSSK',
      '.KKBYYYYBKK.KSSK',
      '...KBBBBK...KGGK',
      '...KBGGGK...KDK.',
      '..KKRRRRRKK.KDK.',
      '.KDRRGGGRRDKKDK.',
      '.KDRRRRRRRDK.K..',
      '.KDDGGGGDDK.....',
      '..KDDDDDDK......',
      '...KDDKKDDK.....',
      '...KRR..RRK.....',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 07 孙悟空: 凤翅紫金冠+双长红金雉鸡尾 + 火眼金睛 + 黄金锁子甲 + 赤焰披风 + 金箍棒!!
  zhanwang: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // golden crown & cudgel
      G: '#f59e0b', // golden armor & fur
      R: '#e11d48', // scarlet cape & plumes
      P: '#fed7aa', // monkey face
      B: '#92400e', // monkey fur brown
      D: '#1e293b', // dark boot/underarmor
    },
    rows: [
      'KRK......KRK..K.',
      '.KRYK..KYRK..KYK',
      '..KKYYYYKK...KRK',
      '...KBBBBK....KYK',
      '..KBPPPPBK...KYK',
      '..KBYPPYBK...KYK',
      '.KKRPPPPKK...KYK',
      'KRRKGGGGKKRKKRYK',
      'KRRKGYYGKKRK.KYK',
      'KRRKGGGGKRK..KYK',
      '.KRKGRRGKK...KRK',
      '..KKDKKDK....KYK',
      '...KDD.DDK...KYK',
      '...KGG.GGK....K.',
      '...KKK.KKK......',
      '................',
    ],
  },

  // ==================== F02 昆仑仙庭 (6) ====================

  // 08 申公豹: 高髻道冠 + 狡黠眼神山羊胡 + 靛青道袍 + 掌中雷咒球
  xinghuo: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      D: '#1e1b4b', // dark Daoist hair/robe
      B: '#0284c7', // Kunlun cyan-blue robe
      C: '#7dd3fc', // thunder orb
      W: '#ffffff', // orb spark
      P: '#fed7aa', // skin
      G: '#fbbf24', // crown pin
    },
    rows: [
      '......KK........',
      '.....KGGK.......',
      '....KDDDDK......',
      '....KPPPPK...CW.',
      '....KPKKPK..CWWC',
      '....KPPDPK...CW.',
      '...KKBGBBKK..K..',
      '..KBBDBBBBBBKK..',
      '..KBBBBBBBDBK...',
      '..KDDCCCCDDK....',
      '..KDDDDDDDDK....',
      '..KDDDBBDDDK....',
      '..KDDDDDDDDK....',
      '...KKKKKKKK.....',
      '................',
      '................',
    ],
  },

  // 09 唐僧: 五瓣金红毗卢佛冠 + 慈悲面容 + 锦襕红金袈裟 + 九环锡杖
  yinling: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // golden staff & crown
      G: '#f59e0b', // kasaya gold trim
      R: '#dc2626', // scarlet kasaya
      W: '#f8fafc', // inner white robe
      P: '#ffedd5', // serene face
      E: '#0f172a', // eyes
    },
    rows: [
      '....KYYK....KYYK',
      '...KRYRYK..KYKKY',
      '...KGGGGK...KYK.',
      '...KPPPPK...KYK.',
      '...KPEPEK...KYK.',
      '....KPPK....KYK.',
      '...KWRRGK...KYK.',
      '..KWRRGRRK.KKYK.',
      '..KWGRRRGK..KYK.',
      '..KWRRRRGK..KYK.',
      '..KWWGRWWK..KYK.',
      '..KWWWWWWK..KYK.',
      '..KWWWWWWK...K..',
      '...KKKKKK.......',
      '................',
      '................',
    ],
  },

  // 10 托塔李靖: 金盔长须天王 + 蓝金天将铠 + 掌托发光七宝玲珑金塔!!
  xingfu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // glowing golden pagoda
      G: '#f59e0b', // gold armor
      B: '#2563eb', // heavenly blue cape
      D: '#1e3a8a', // dark armor
      P: '#fed7aa', // face
      H: '#1f2937', // beard
      W: '#ffffff', // pagoda glow
    },
    rows: [
      '....KGGK....KY..',
      '...KGGGGK..KYYK.',
      '...KPPPPK..KGWK.',
      '...KPHHPK.KYYYYK',
      '...KHHHHK.KGGWGK',
      '..KKGGGGKKKYYYYK',
      '.KBBGYYGBBKGGGGK',
      '.KBBGGGGGBBKKK..',
      '.KDBBGGGBBDK....',
      '..KDDDDDDDK.....',
      '..KDDGGDDK......',
      '...KDDKKDDK.....',
      '...KGG..GGK.....',
      '...KKK..KKK.....',
      '................',
      '................',
    ],
  },

  // 11 太乙真人: 白发金簪圆脸仙师 + 蔚蓝道袍 + 挥舞发光白拂尘
  liuguang: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f8fafc', // white hair & horsetail whisk
      C: '#67e8f9', // celestial cyan glow
      B: '#0ea5e9', // Daoist azure robe
      D: '#0c4a6e', // deep trim
      P: '#fed7aa', // cheerful round face
      G: '#fbbf24', // hair pin & whisk handle
      E: '#0f172a', // eyes
    },
    rows: [
      '.....KGGK...WW..',
      '....KWWWWK.WWCW.',
      '...KWWPPWWKWWWK.',
      '...KWPEPEWK.KGK.',
      '...KWWPPWWK.KGK.',
      '....KKWWKK..KGK.',
      '...KKBBBBKKKGK..',
      '..KBBCCCCBBKK...',
      '..KDBBWWBBDK....',
      '..KDBBBBBBDK....',
      '..KDDCCCCDDK....',
      '..KDDDDDDDDK....',
      '...KKD..DKK.....',
      '....KK..KK......',
      '................',
      '................',
    ],
  },

  // 12 嫦娥: 乌黑仙髻 + 发光银金新月头饰 + 紫白广袖飘带 + 广寒月华
  yueshi: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fef08a', // golden moon hairpin
      M: '#e9d5ff', // silver-lavender silk
      V: '#c084fc', // moon violet glow
      H: '#1e1b4b', // dark black hair
      P: '#ffedd5', // fair face
      B: '#312e81', // midnight gown
      W: '#ffffff', // moonlight orb
    },
    rows: [
      '....KY..YK......',
      '...KYYHHYYK..W..',
      '...KHHHHHHK.WVW.',
      '...KHPPPPKK..W..',
      '...KHPKKPK..KVK.',
      '.MMKKPPPPKKMMK..',
      'KMMKMVVVVMKMMK..',
      'KM.KMVWWVMK.MK..',
      '...KMBBBBKM.....',
      '..KMMBBBBMMK....',
      '..KMBBMMBBMK....',
      '..KMBBBBBBMK....',
      '..KMMMMMMMMK....',
      '...KKKKKKKK.....',
      '................',
      '................',
    ],
  },

  // 13 姜子牙: 白发长白须金莲冠 + 左展发光金色封神榜 + 右握打神鞭!!
  xingzhu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // Fengshen Scroll & golden crown
      G: '#f59e0b', // God-beating whip
      W: '#f8fafc', // long white hair & beard
      C: '#38bdf8', // celestial cyan aura
      B: '#0284c7', // Kunlun strategist robe
      D: '#0f172a', // starry mantle
      P: '#fed7aa', // face
    },
    rows: [
      '.....KYYK.......',
      '.KKK.KWWK....K..',
      'KYYYKWWWWK..KGK.',
      'KYCYKWPPWK..KGK.',
      'KYYYKWWWWK..KYK.',
      'KYCYKKWWKK..KGK.',
      '.KKKBBWWBBKKKGK.',
      '..KDBBWWBBDKKGK.',
      '..KDBYWWYBDK.K..',
      '..KDDBCCBBDK....',
      '..KDDDBBDDDK....',
      '..KDDYYYYDDK....',
      '...KDDDDDDK.....',
      '....KKCCKK......',
      '.....KKKK.......',
      '................',
    ],
  },

  // ==================== F03 四海灵林 (6) ====================

  // 14 龟丞相: 戴翠玉官帽的圆滚滚绿甲老寿龟 + 翡翠龟背 + 玉杖
  taiwei: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      C: '#38bdf8', // official hat gem
      G: '#15803d', // turtle shell green
      L: '#86efac', // turtle skin mint
      Y: '#fde047', // shell pattern gold
      D: '#14532d', // deep shell
      W: '#f8fafc', // wise beard
    },
    rows: [
      '....KKKKK.......',
      '...KGGCGK....K..',
      '..KKLLLLKK..KLK.',
      '..KLKLLKLK..KGK.',
      '..KLLWWLLK..KGK.',
      '.KKGGYYGGKK.KGK.',
      'KGGYGGGGYGGKKGK.',
      'KGGGYGGYGGGK.GK.',
      'KGDGGGGGGDGK.GK.',
      '.KDDDDDDDDK..K..',
      '..KLLKKLLK......',
      '..KGG..GGK......',
      '..KKK..KKK......',
      '................',
      '................',
      '................',
    ],
  },

  // 15 小龙女: 碧发小珊瑚龙角 + 翠绿仙裙 + 碧波水灵长弓
  qingzhi: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      C: '#fb7185', // coral dragon horns
      T: '#10b981', // teal-emerald hair/gown
      D: '#064e3b', // dark sea trim
      L: '#a7f3d0', // aqua arrow glow
      P: '#ffedd5', // skin
      E: '#0f172a', // eyes
      W: '#38bdf8', // water bow
    },
    rows: [
      '...KK..KK.......',
      '..KCKTTKCK..KK..',
      '...KTTTTK..KWK..',
      '...KPPPPK...KWK.',
      '...KPEPEK..KLWK.',
      '....KPPK..KLLWLK',
      '...KTTTTKK..KWK.',
      '..KTTLLTTK..KWK.',
      '..KTDTTDTK.KWK..',
      '..KTTTTTTK.KK...',
      '..KDDDDDDK......',
      '...KTTKTTK......',
      '...KKK.KKK......',
      '................',
      '................',
      '................',
    ],
  },

  // 16 黑熊精: 浑圆大熊耳黑毛巨汉 + 金项圈 + 绿战袍 + 黑铁长枪
  yanmu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      D: '#1f2937', // black bear fur
      S: '#475569', // fur highlight
      B: '#78350f', // bear snout
      Y: '#fbbf24', // gold chest medallion & eyes
      G: '#047857', // forest battle robe
      L: '#6ee7b7', // trim
      M: '#94a3b8', // spear tip
    },
    rows: [
      '..KK....KK...K..',
      '.KDSKKKKSDK.KMK.',
      '.KDDDDDDDDK.KMK.',
      '.KDDYDDYDDK..K..',
      '..KDDBBDDK...K..',
      '.KKDDYYDDKK..K..',
      'KDDDGGGGDDDK.K..',
      'KDSDGGYGGDSK.K..',
      'KDDDGGGGDDDK.K..',
      '.KKDGGGGDKK..K..',
      '..KDDKKDDK...K..',
      '..KDD..DDK......',
      '..KKK..KKK......',
      '................',
      '................',
      '................',
    ],
  },

  // 17 九色鹿: 高耸分叉金鹿角 + 圣洁白鹿身 + 蓝绿金九色仙光灵泉球!!
  luming: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // golden branching antlers
      G: '#f59e0b', // amber antler base
      W: '#f8fafc', // snow-white sacred deer
      C: '#38bdf8', // nine-color cyan stripe
      E: '#22c55e', // emerald glow
      M: '#f472b6', // lotus pink accent
    },
    rows: [
      '.KYK......KYK...',
      '..KGK.KK.KGK....',
      '..KGGKWWKGGK....',
      '...KKWWWWKK.....',
      '...KWCKCWK...C..',
      '...KWWWWWK..CEC.',
      '...KKWMWKK..KCK.',
      '..KWWCECWKK..C..',
      '..KWWYMCWWK.....',
      '..KWWECWWWK.....',
      '..KWWWWWWWK.....',
      '...KWWKWWK......',
      '...KWW.WWK......',
      '...KKK.KKK......',
      '................',
      '................',
    ],
  },

  // 18 敖丙: 冰蓝长发 + 弯白龙角 + 碧玉龙鳞甲 + 双持冰晶锤戟
  fengji: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f8fafc', // white dragon horns
      C: '#38bdf8', // ice-blue hair & weapon
      L: '#6ee7b7', // dragon scale jade
      G: '#059669', // emerald armor
      P: '#ffedd5', // skin
      E: '#0369a1', // eyes
    },
    rows: [
      '..KK....KK......',
      '.KWWKCCKWWK.....',
      '..KKCCCCKK......',
      '...KPPPPK.......',
      '.KKKPEPEKKK.....',
      'KCCKKPPKKCCK....',
      'KCLKKGGKKLCK....',
      '.KKKGLLGKKK.....',
      '...KGLLGK.......',
      '...KGGGGK.......',
      '...KCCKKCCK.....',
      '...KGG..GGK.....',
      '...KKK..KKK.....',
      '................',
      '................',
      '................',
    ],
  },

  // 19 东海龙王: 威严翡翠龙首+金龙角+飘逸金龙须 + 龙袍 + 手托发光定海龙珠!!
  gushu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // golden dragon horns & whiskers
      G: '#10b981', // jade dragon face & scales
      D: '#065f46', // deep royal dragon robe
      C: '#38bdf8', // glowing Dragon Pearl
      W: '#e0f2fe', // pearl gleam
      R: '#f59e0b', // dragon robe gold
    },
    rows: [
      '..KYK..KYK......',
      '...KGGGGK....C..',
      '..KGYYYYGK..CWC.',
      '.KYGGKGGGYK.KCK.',
      'KY.KGGGGK.YK.C..',
      '...KKRRKK...K...',
      '..KDDYYDDKKK....',
      '.KDDDRRRDDDK....',
      '.KDGDYGYDGDK....',
      '.KDDDRRRDDDK....',
      '..KDDDDDDDK.....',
      '..KDDYYDDDK.....',
      '..KGG..GGK......',
      '..KKK..KKK......',
      '................',
      '................',
    ],
  },
};
