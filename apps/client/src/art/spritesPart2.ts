import type { PixelSpriteDef } from './types';

/**
 * Hand-crafted 16x16 pixel-art mythological hero sprites for 《弈境：封神西游》 — Part 2:
 * F04 狮驼魔域 (5), F05 墨家天工 (5), F06 天庭神将 (4), F07 幽冥地府 (4), F08 财神宝阁 (3),
 * plus 3 Mohist Mechanical Constructs (机关玄武 / 连弩朱雀 / 八卦灵枢), 白骨阴墙, and PvE 巡山魔像.
 * Every row is strictly 16 characters wide; '.' is transparent.
 */
export const SPRITES_PART_2: Record<string, PixelSpriteDef> = {
  // ==================== F04 狮驼魔域 (5) ====================

  // 20 白骨精: 骨簪高髻 + 惨白妖魅骨面紫眸 + 紫白幽纱 + 锐利骨爪
  heiyu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f1f5f9', // pale ivory skull/bone hairpin & claws
      H: '#1e1b4b', // dark hair
      P: '#7e22ce', // eerie purple robe
      L: '#d8b4fe', // glowing purple eyes & silk
      D: '#111827', // dark shadow
    },
    rows: [
      '...KWKKWK.......',
      '...KHHHHK.......',
      '..KHHWWWHK......',
      '..KHWLWLWK......',
      '...KWWWWK....K..',
      '...KKPPKK...KWK.',
      '..KPPWWPPK.KWWK.',
      '.KDDPLLPDDKWKK..',
      '.KDDPPPPDDK.....',
      '..KKPWWPKK......',
      '..KPPPPPPK......',
      '..KDDKKDDK......',
      '..KDD..DDK......',
      '..KKK..KKK......',
      '................',
      '................',
    ],
  },

  // 21 蝎子精: 高翘荧光绿剧毒倒马蝎尾 + 紫黑妖甲 + 毒绿妖眼
  duya: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#a3e635', // neon toxic stinger & eyes
      M: '#15803d', // venom dark green
      P: '#9333ea', // scorpion purple armor
      D: '#1f2937', // dark carapace
      W: '#fef08a', // stinger drop
    },
    rows: [
      '..........KWK...',
      '....KKKK..KGKK..',
      '...KPPPPK..KMGK.',
      '...KDDDDK...KPK.',
      '...KDGKDK...KPK.',
      '...KPPPPK...KDK.',
      '..KKPGGPKK..KPK.',
      '.KDDPPPPDDKKPK..',
      '.KDDPGGPDDKPK...',
      '..KKPPPPPKKK....',
      '..KDDPPDDK......',
      '..KDDKKDDK......',
      '..KPP..PPK......',
      '..KKK..KKK......',
      '................',
      '................',
    ],
  },

  // 22 九尾妲己: 尖白狐耳 + 猩红妖眸 + 绯红霓裳 + 背后绽放蓬松雪白九尾狐尾!!
  shuangya: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f8fafc', // snow-white fluffy fox tails & ears
      L: '#fbcfe8', // pink foxfire tail tips
      R: '#f43f5e', // crimson silk dress & eyes
      P: '#ffedd5', // fair face
      V: '#a855f7', // violet sash
    },
    rows: [
      '...KK..KK.......',
      '..KWKKKKWK......',
      '.KWKPPPPKWK..KK.',
      'KWLKPRPRKLWKWWLK',
      'KWWKKPPKKWWKWWWK',
      'KWLKRRRRKLWKWWK.',
      '.KKKRVVRKKKWKK..',
      '..KWRRRRWWKK....',
      '..KWRVVRWWK.....',
      '...KRRRRRK......',
      '...KRRKRRK......',
      '...KVV.VVK......',
      '...KKK.KKK......',
      '................',
      '................',
      '................',
    ],
  },

  // 23 蜘蛛精: 红目蛛冠 + 背后伸展4只紫黑蛛足 + 射出粉紫盘丝箭
  yenu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      D: '#0f172a', // spider legs & suit
      P: '#6b21a8', // purple silk
      R: '#f43f5e', // spider-eye crown
      M: '#e879f9', // glowing web darts
      W: '#fdf4ff', // silk core
      S: '#ffedd5', // face
    },
    rows: [
      '....KRRK........',
      '.K..KPPK..K.....',
      'KDK.KSSK.KDK.MM.',
      '.KDKKSKSKDK.MWWM',
      '..KDKPPKDK...MM.',
      '.KDDPPPPDDKK....',
      'KDKDPWWPDKDK....',
      '.K..KPPK..K.....',
      '...KPPPPK.......',
      '...KDDDDK.......',
      '...KDDKDK.......',
      '...KPP.PK.......',
      '...KKK.KK.......',
      '................',
      '................',
      '................',
    ],
  },

  // 24 金翅大鹏: 锐金鹰喙面具 + 猩红雕眸 + 满幅展开璀璨金紫鹏翼 + 双利爪!!
  yexiao: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // golden roc wings & beak
      G: '#f59e0b', // deep gold feathers
      P: '#581c87', // dark violet wing edge
      R: '#f43f5e', // piercing crimson eyes
      D: '#020617', // obsidian armor
    },
    rows: [
      '.....KKKK.......',
      '.KK.KGGGGK.KK...',
      'KYYKGRYYRGKYYK..',
      'KGYKKGYYGKKYGK..',
      'KPGYKDDDDKYGPK..',
      'KPPGKDGDDKGPPK..',
      '.KPGKGGGGKGPK...',
      '..KKKDDDDKKK....',
      '...KDDYYDDK.....',
      '...KDDKKDDK.....',
      '...KYY..YYK.....',
      '...KKK..KKK.....',
      '................',
      '................',
      '................',
      '................',
    ],
  },

  // ==================== F05 墨家天工 (5) ====================

  // 25 土行孙: 矮壮机灵地行仙 + 青镜铜帽 + 土金遁地铁甲 + 捆仙金绳
  maoding: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#d97706', // earth brass armor
      Y: '#fde68a', // bind-immortal golden rope
      C: '#38bdf8', // goggle lens
      P: '#fed7aa', // face
      B: '#78350f', // earth beard/tunic
      D: '#334155', // iron shield
    },
    rows: [
      '................',
      '....KKKKK.......',
      '...KGGGGGK......',
      '..KGCGKCGK......',
      '...KPPPPK...KK..',
      '...KPBKPK..KYYK.',
      '.KKKKBBKKKKYKKYK',
      'KDDDKGGGKDKYYK..',
      'KGYDKGYYKDK.K...',
      'KDDDKGGGKDK.....',
      '.KKKKBBKKK......',
      '...KBBKBBK......',
      '...KGG.GGK......',
      '...KKK.KKK......',
      '................',
      '................',
    ],
  },

  // 26 银角大王: 醒目银白弯双角 + 铜黑魔铠 + 托举引燃火弹
  huoyao: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      S: '#e2e8f0', // bright silver twin horns
      M: '#94a3b8', // silver shade
      P: '#fed7aa', // face
      E: '#0f172a', // eyes
      O: '#f59e0b', // amber armor
      B: '#451a03', // dark coat
      R: '#f97316', // bomb flame
      Y: '#fef08a', // spark
    },
    rows: [
      '..KK....KK...Y..',
      '.KSSK..KSSK.YRY.',
      '..KSMKKMSK...K..',
      '...KPPPPK...KKK.',
      '...KPEPEK..KBBBK',
      '....KPPK...KBRBK',
      '...KOOOOOK.KBBBK',
      '..KBBOOBBKK.KKK.',
      '..KBBBBBBK......',
      '...KBBKBBK......',
      '...KOO.OOK......',
      '...KKK.KKK......',
      '................',
      '................',
      '................',
      '................',
    ],
  },

  // 27 巨灵神: 红缨金盔络腮巨汉 + 两侧超大号铜金双宣花重锤!!
  tongquan: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      R: '#dc2626', // red helm plume
      G: '#fbbf24', // massive gold-bronze hammers
      B: '#b45309', // bronze shade
      S: '#475569', // iron armor
      P: '#fed7aa', // face
      H: '#1f2937', // beard
    },
    rows: [
      '......KK........',
      '.....KRRK.......',
      '....KGGGGK......',
      '....KPPPPK......',
      '.KKK.KHHK..KKK..',
      'KGGGKSSSSSKGGGK.',
      'KGBBKSGGBSKBBGK.',
      'KBBBKSBBBSKBBBK.',
      'KBBBKSSSSSKBBBK.',
      '.KKK.KSSSK.KKK..',
      '....KSSKSSK.....',
      '....KBB.BBK.....',
      '...KSSK.KSSK....',
      '...KKK...KKK....',
      '................',
      '................',
    ],
  },

  // 28 金角大王: 醒目黄金双弯角 + 橙黑魔袍 + 高举吸人紫金红葫芦!!
  cihe: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // bright golden horns
      O: '#ea580c', // amber-orange armor
      D: '#1e293b', // dark robe
      P: '#fed7aa', // face
      V: '#9333ea', // purple-gold calabash
      R: '#e11d48', // calabash red sheen
      C: '#38bdf8', // suction vortex glow
    },
    rows: [
      '..KK....KK...CC.',
      '.KYYK..KYYK.CKC.',
      '..KYKKKKYK..KVK.',
      '...KPPPPK..KVRVK',
      '...KPKKPK...KVK.',
      '...KPPPPK..KVRVK',
      '..KKOODDOKKKVVVK',
      '.KOOODDDDOKK.KK.',
      '.KOYODDDDOK.....',
      '..KKDDDDDDK.....',
      '...KOOKKOOK.....',
      '...KDD..DDK.....',
      '...KKK..KKK.....',
      '................',
      '................',
      '................',
    ],
  },

  // 29 鲁班: 青铜工匠儒冠 + 须髯 + 墨家青铜八卦机甲胸核 + 黄金鲁班尺斧!!
  tiangong: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#f59e0b', // Mohist brass exo-frame
      Y: '#fde047', // golden carpenter ruler/axe
      C: '#67e8f9', // cyan Bagua core
      W: '#ffffff', // core gleam
      P: '#fed7aa', // master craftsman face
      D: '#0f172a', // dark frame
      S: '#64748b', // iron gears
    },
    rows: [
      '....KYYK...KKKK.',
      '...KGGGGK..KYYYK',
      '...KPPPPK...KYKK',
      '.KSSKWWKSSK..KGK',
      'KGYGDDDDGYGK.KGK',
      'KGGGDCCDDGGK.KGK',
      'KSSGDWWDDSSK.KGK',
      '.KKGDCCDGKK..KGK',
      '..KGGDDGGK...KGK',
      '..KGGKKGGK....K.',
      '..KDD..DDK......',
      '..KGG..GGK......',
      '.KSSK..KSSK.....',
      '.KKK....KKK.....',
      '................',
      '................',
    ],
  },

  // ==================== F06 天庭神将 (4) ====================

  // 30 玉兔精: 一对修长雪白粉芯长兔耳 + 月蓝仙裙 + 玉杵
  bailing: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f8fafc', // long snow-white rabbit ears
      M: '#fda4af', // pink inner ears
      C: '#06b6d4', // sky moon dress
      L: '#a5f3fc', // jade pestle glow
      P: '#ffedd5', // cute face
      E: '#e11d48', // ruby bunny eyes
    },
    rows: [
      '...KK..KK.......',
      '..KWMKKWMK......',
      '..KWMKKWMK...K..',
      '..KWWKKWWK..KLK.',
      '...KPPPPK...KLK.',
      '...KPEPEK...KLK.',
      '...KKPPKK..KWK..',
      '..KCCWWCCKKLK...',
      '..KCWWWWCK.K....',
      '..KCCCCCCK......',
      '..KCCWWCCK......',
      '...KWWKWWK......',
      '...KKK.KKK......',
      '................',
      '................',
      '................',
    ],
  },

  // 31 哮天犬: 竖耳神骏黑银天犬 + 发光青眸 + 金铃颈圈 + 凌风飞扑利爪
  fengxing: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      D: '#1e293b', // sleek black-slate hound fur
      S: '#cbd5e1', // silver chest & muzzle
      C: '#38bdf8', // spirit cyan eyes & wind
      Y: '#fde047', // golden collar bell
      W: '#f8fafc', // fangs & claws
    },
    rows: [
      '...KK....KK.....',
      '..KDDK..KDDK....',
      '..KDDDKKDDDK..C.',
      '..KDCDSSDCK..CW.',
      '..KDDSSSSDK.CC..',
      '...KKYYYYKK.....',
      '..KDDYSSYDDK....',
      '.KDDSSSSSSDDK...',
      'KWDDSSSSSSDDWK..',
      '.KKDDDDDDDDKK...',
      '...KDDKKDDK.....',
      '..KWWK..KWWK....',
      '..KKK....KKK....',
      '................',
      '................',
      '................',
    ],
  },

  // 32 雷震子: 标志青面獠牙 + 展开雷电青蓝风雷双翼 + 手执黄金雷棍!!
  feisun: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      C: '#38bdf8', // lightning blue wings
      W: '#e0f2fe', // electric spark
      B: '#0284c7', // blue-green thunder face
      Y: '#fde047', // golden thunder staff & eyes
      R: '#e11d48', // red loincloth
      D: '#0f172a', // dark armor
    },
    rows: [
      '.....KKKK....K..',
      '.KK.KBBBBK..KYK.',
      'KCCKBYBBYBK.KYK.',
      'KWCKKBBBBKK.KYK.',
      'KCCKDDDDDDKKKYK.',
      'KBCKDDYYDDKKKYK.',
      '.KCKDRRRRDK.KYK.',
      '..KKDDDDDDK..K..',
      '...KDDKKDDK.....',
      '...KBB..BBK.....',
      '...KDD..DDK.....',
      '...KKK..KKK.....',
      '................',
      '................',
      '................',
      '................',
    ],
  },

  // 33 二郎神: 三山飞凤银冠 + 额间璀璨发光黄金天眼 + 银蓝战甲红披风 + 三尖两刃刀!!
  chuanyun: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      S: '#e2e8f0', // silver armor & 3-pointed glaive
      Y: '#fde047', // glowing golden THIRD EYE!
      G: '#f59e0b', // gold trim
      B: '#1e3a8a', // royal azure battle coat
      R: '#dc2626', // heroic crimson cape
      P: '#fed7aa', // face
      C: '#38bdf8', // heavenly sheen
    },
    rows: [
      '....KSKS....K.K.',
      '...KSSSSK..KSKSK',
      '...KPPYPK...KSK.',
      '...KPKKPK...KGK.',
      '...KPPPPK...KGK.',
      '..KRRSSRRK..KGK.',
      '.KRSSBSSSRKKKGK.',
      '.KRSSCSSSRK.KGK.',
      '.KRRBBBBBRK.KGK.',
      '..KRBGGBRK..KGK.',
      '...KBBKBBK...K..',
      '...KSS.SSK......',
      '...KKK.KKK......',
      '................',
      '................',
      '................',
    ],
  },

  // ==================== F07 幽冥地府 (4) ====================

  // 34 牛头: 幽冥铁青牛头鬼差 + 弯白牛角 + 发光幽蓝鬼眼 + 铁盾钢叉
  guzu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f1f5f9', // white ox horns & steel fork
      S: '#64748b', // grey-blue ox face
      C: '#38bdf8', // glowing ghost eyes
      I: '#4f46e5', // underworld indigo armor
      D: '#1e1b4b', // dark shadow
    },
    rows: [
      '..KK....KK..K.K.',
      '.KWWK..KWWKKWKWK',
      '..KWKSSKWK..KWK.',
      '...KSCWSK...KSK.',
      '...KSSSSK...KSK.',
      '.KKKKIIKKKK.KSK.',
      'KSSSKIIIIKDKKSK.',
      'KSCSKDDDDKDK.K..',
      'KSSSKIIIIKDK....',
      '.KKKKDDDDKK.....',
      '....KDDKDDK.....',
      '....KSS.SSK.....',
      '....KKK.KKK.....',
      '................',
      '................',
      '................',
    ],
  },

  // 35 黑白无常: 标志性高耸白无常尖帽 + 黑白双色袍 + 悬吊发光幽蓝招魂灯!!
  hundeng: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f8fafc', // White Impermanence tall hat & left robe
      D: '#111827', // Black Impermanence right robe
      C: '#38bdf8', // glowing cyan soul lantern & eyes
      I: '#6366f1', // spirit aura
      R: '#fb7185', // iconic ghost tongue!
    },
    rows: [
      '.....KKK........',
      '....KWWWK.......',
      '....KWKWK...KKK.',
      '...KWWWWWK..K.K.',
      '...KWCKCWK.KCCK.',
      '...KWWWRWK.KCWCK',
      '..KKWWKDDKKKCCK.',
      '.KWWWKDDDK..KK..',
      '.KWWWKDDDK......',
      '.KWWWKDDDK......',
      '.KWWIKIDDK......',
      '..KWWKDDK.......',
      '..KW.K.DK.......',
      '................',
      '................',
      '................',
    ],
  },

  // 36 孟婆: 银发发髻奈何桥婆 + 暗紫披肩 + 端着冒紫绿仙烟的孟婆汤碗!!
  zhougu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#e2e8f0', // silver bun hair
      P: '#fed7aa', // elderly face
      V: '#a855f7', // underworld shawl
      D: '#1e1b4b', // dark robe
      G: '#4ade80', // glowing soup steam
      B: '#78350f', // soup bowl
    },
    rows: [
      '.....KKK.....G..',
      '....KWWWK...G.G.',
      '...KWWWWWK..GGG.',
      '...KWPPPWK..KKK.',
      '...KPKKPK..KGGGK',
      '....KPPK...KBBBK',
      '...KKVVVKKK.KKK.',
      '..KVVDDDVVK.....',
      '..KVDDDDDVK.....',
      '..KDDDDDDDK.....',
      '..KDDVVVDDK.....',
      '..KDDDDDDDK.....',
      '...KKD.DKK......',
      '....KK.KK.......',
      '................',
      '................',
    ],
  },

  // 37 阎罗王: 宽展金翅乌纱冕冠 + 威严黑须幽眸 + 帝王暗紫龙袍 + 发光生死簿!!
  minghuang: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // imperial gold crown & Life-Death Book glow
      V: '#a78bfa', // nether violet glow
      P: '#3730a3', // imperial underworld indigo
      D: '#020617', // judge hat & dark beard
      R: '#e11d48', // fierce face & imperial red
      C: '#38bdf8', // piercing soul eyes
    },
    rows: [
      '....KKKKKK......',
      'KKK.KYYYYK.KKK..',
      'KDDDKDDDDKDDDK..',
      '.KK.KRCRCK.KK...',
      '....KDDDDK..KKK.',
      '...KKVVVVKKKYVYK',
      '..KPPYYYYPPKYVYK',
      '.KPPDDDDDDPPKYYK',
      '.KPDVVVVVVDPKKK.',
      '..KPDDDDDDPK....',
      '..KDDPPPPDDK....',
      '..KDDYYYYDDK....',
      '..KDDDDDDDDK....',
      '...KKKKKKKK.....',
      '................',
      '................',
    ],
  },

  // ==================== F08 财神宝阁 (3) ====================

  // 38 招财童子: 红发带双圆髻喜庆幼童 + 红金绣衣 + 怀抱满溢金元宝聚宝盆!!
  shuishou: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      D: '#111827', // twin hair buns
      R: '#dc2626', // festive red tunic & ribbons
      Y: '#fde047', // overflowing gold ingots!
      G: '#ca8a04', // golden treasure bowl
      P: '#ffedd5', // rosy face
      E: '#0f172a', // bright eyes
    },
    rows: [
      '..KK....KK......',
      '.KDDK..KDDK.....',
      '..KDRKKRDK......',
      '...KPPPPK.......',
      '...KPEPEK..KYYK.',
      '....KPPK..KYYYYK',
      '...KRRRRKKKGGGGK',
      '..KRRYRRRKKGGGGK',
      '..KRRRRRRK.KKKK.',
      '..KRRYYRRK......',
      '...KRRKRRK......',
      '...KGG.GGK......',
      '...KKK.KKK......',
      '................',
      '................',
      '................',
    ],
  },

  // 39 赵公明: 金翅财神官帽 + 浓黑须 + 红金财神朝服 + 空中金红蓝三色定海飞钱!!
  dutu: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      Y: '#fde047', // gold coin & crown
      R: '#e11d48', // red coin & auspicious robe
      B: '#38bdf8', // blue sea-calming pearl
      G: '#ca8a04', // gold trim
      H: '#111827', // dark hat & beard
      P: '#fed7aa', // face
    },
    rows: [
      '....KYYK........',
      '.KKKHHHHKKK..KYK',
      '.KGGHHHHGGK.KYYK',
      '...KPPPPK....KK.',
      '...KPHHPK...KRK.',
      '...KHHHHK..KRRK.',
      '..KKRRRRKK..KBK.',
      '.KRRGYYGRRK.KBBK',
      '.KRRRRRRRRK..KK.',
      '..KRGYYGRK......',
      '..KRRRRRRK......',
      '...KHHKHHK......',
      '...KKK.KKK......',
      '................',
      '................',
      '................',
    ],
  },

  // 40 太上老君: 长白须白眉道祖 + 金簪道髻 + 翠金仙袍 + 冒泡九转黄金仙丹葫芦!!
  lianjinshi: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      W: '#f8fafc', // snowy white beard & eyebrows
      Y: '#fde047', // Nine-Turn Golden Elixir glow
      O: '#eab308', // golden gourd
      G: '#065f46', // emerald-gold Daoist robe
      E: '#10b981', // robe highlight
      P: '#fed7aa', // face
    },
    rows: [
      '.....KYYK....Y..',
      '....KWWWWK..W...',
      '...KWWPPWWK..KK.',
      '...KWPEPWK...KYK',
      '...KWWWWWK..KOYK',
      '..KKWWWWWKKKOOOK',
      '..KGGWWWGGKKOYOK',
      '..KGGOOOGGK.KKK.',
      '..KGGEEEGGK.....',
      '..KGGGGGGGK.....',
      '..KGGYGGYGK.....',
      '..KGGGGGGGK.....',
      '...KKG..GKK.....',
      '....KK..KK......',
      '................',
      '................',
    ],
  },

  // ==================== 墨家机关造物 / 幽冥骨墙 / 巡山野怪 (5) ====================

  // 机关玄武: 铜金翡翠龟甲重装机关兽
  heavy_bastion: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      G: '#d97706',
      Y: '#fde047',
      E: '#10b981',
      D: '#334155',
    },
    rows: [
      '...KKKKKKKK.....',
      '..KGGEEEEGGK....',
      '.KGGEDDDDEGGK...',
      '.KGEYYYYYYEGK...',
      '.KGEDDDDDDEGK...',
      '.KGGEYGGYEGGK...',
      '.KGGEGGGGEGGK...',
      '.KGGEYGGYEGGK...',
      '.KDDDDDDDDDDK...',
      '.KGGDDDDDDGGK...',
      '..KDDDDDDDDK....',
      '..KGGKKKKGGK....',
      '..KDD....DDK....',
      '..KKK....KKK....',
      '................',
      '................',
    ],
  },

  // 连弩朱雀: 红金展翼连弩机关炮台
  auto_turret: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      R: '#e11d48',
      G: '#f59e0b',
      Y: '#fef08a',
      D: '#334155',
    },
    rows: [
      '......KK........',
      '.....KYYK.......',
      '....KKRRKK......',
      '...KRRRRRRKKKKK.',
      '...KRYRRGGGGGGYK',
      '...KRRRRRRKKKKK.',
      '...KDDDDDDGGGGYK',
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

  // 八卦灵枢: 浮空金青八卦阵盘法柱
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
      '......KYYK......',
      '.....KCYWCK.....',
      '....KCCWWCCK....',
      '..KKKCCWWCCKKK..',
      '.KGYKCCWWCCKYGK.',
      '..KKKCCCCCCKKK..',
      '.....KCCCCK.....',
      '......KYYK......',
      '.....KDDDDK.....',
      '....KDDGGDDK....',
      '...KDDDDDDDDK...',
      '...KKKKKKKKKK...',
      '................',
      '................',
      '................',
    ],
  },

  // 幽冥白骨阴墙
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

  // 巡山小妖 / 天兵 / 石矶魔像
  pve_guardian: {
    width: 16,
    height: 16,
    palette: {
      K: '#090d16',
      S: '#64748b',
      D: '#334155',
      N: '#1e293b',
      Y: '#f59e0b',
      C: '#38bdf8',
    },
    rows: [
      '....K....K......',
      '...KYKKKKYK.....',
      '...KSDDDDSK.....',
      '...KSDCCDSK.....',
      '..KKSDDDDSKK....',
      '.KSSKSSSSKSSK...',
      'KSSDKSSYSSKDSSK.',
      'KDDDKSCYCSKDDDK.',
      'KNNDKSSYSSKDNNK.',
      '.KKK.KDDDK.KKK..',
      '....KDDKDDK.....',
      '...KSSK.KSSK....',
      '...KNNK.KNNK....',
      '...KKK...KKK....',
      '................',
      '................',
    ],
  },
};
