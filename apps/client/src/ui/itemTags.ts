/**
 * Human-facing item role recommendation tags & short tips for 《弈境：封神西游》.
 * Strictly client-side UI assistance — NEVER exposed to AI bots or game-core rules.
 */
export type ItemRoleTag = '射手' | '战士' | '法师' | '坦克' | '刺客' | '辅助' | '通用';

export const ALL_ITEM_ROLE_FILTERS: readonly ItemRoleTag[] = [
  '射手',
  '战士',
  '法师',
  '坦克',
  '刺客',
  '辅助',
];

export const ROLE_TAG_STYLE: Record<ItemRoleTag, { color: string; bg: string; border: string }> = {
  射手: { color: '#fdba74', bg: 'rgba(249, 115, 22, 0.22)', border: 'rgba(249, 115, 22, 0.55)' },
  战士: { color: '#fda4af', bg: 'rgba(244, 63, 94, 0.22)', border: 'rgba(244, 63, 94, 0.55)' },
  法师: { color: '#7dd3fc', bg: 'rgba(56, 189, 248, 0.22)', border: 'rgba(56, 189, 248, 0.55)' },
  坦克: { color: '#6ee7b7', bg: 'rgba(16, 185, 129, 0.22)', border: 'rgba(16, 185, 129, 0.55)' },
  刺客: { color: '#d8b4fe', bg: 'rgba(168, 85, 247, 0.24)', border: 'rgba(168, 85, 247, 0.55)' },
  辅助: { color: '#fef08a', bg: 'rgba(234, 179, 8, 0.22)', border: 'rgba(234, 179, 8, 0.55)' },
  通用: { color: '#cbd5e1', bg: 'rgba(148, 163, 184, 0.20)', border: 'rgba(148, 163, 184, 0.45)' },
};

export interface ItemHumanGuide {
  roles: ItemRoleTag[];
  tip: string;
}

export const ITEM_HUMAN_GUIDES: Record<string, ItemHumanGuide> = {
  // ---- 8 Base Components (灵材) ----
  iron_blade: { roles: ['射手', '战士', '刺客'], tip: '物理输出核心灵材，可合定海神针 / 诛仙剑 / 打神鞭' },
  short_bow: { roles: ['射手', '战士'], tip: '攻速核心灵材，可合缩地风羽 / 穿云弓 / 降魔杵' },
  arcane_crystal: { roles: ['法师', '辅助'], tip: '仙法核心灵材，可合太极图 / 番天印 / 封神残卷' },
  spirit_spring: { roles: ['法师', '辅助'], tip: '启动回蓝灵材，可合打神鞭 / 玉净瓶 / 紫金冠' },
  iron_plate: { roles: ['坦克', '战士'], tip: '护甲前排灵材，可合杏黄旗 / 金刚袈裟 / 八卦炼丹炉' },
  ward_cloak: { roles: ['坦克', '战士'], tip: '魔抗续航灵材，可合避水金睛袍 / 混天绫 / 照妖镜' },
  blood_stone: { roles: ['坦克', '战士'], tip: '生命功能灵材，可合九千年蟠桃 / 八卦炼丹炉 / 人参灵果' },
  keen_claw: { roles: ['刺客', '射手', '法师'], tip: '暴击爆发灵材，可合诛仙剑 / 番天印 / 降魔杵' },

  // ---- 36 Crafted Sacred Artifacts (神兵法宝) ----
  titans_greatsword: { roles: ['射手', '战士', '刺客'], tip: '纯高额攻击与全增伤，孙悟空 / 二郎神 / 金翅大鹏通用神兵' },
  warlord_cleaver: { roles: ['战士', '刺客'], tip: '近战击杀移速攻速爆发，适合哪吒 / 孙悟空 / 六耳猕猴 / 九尾妲己' },
  runeblade_siphon: { roles: ['法师', '战士'], tip: '全能吸血并治疗残血队友，阎罗王 / 姜子牙与战士续航兼顾' },
  battle_hymn_spear: { roles: ['法师', '辅助', '射手'], tip: '普攻高频回蓝，姜子牙 / 嫦娥 / 阎罗王 / 太上老君启动核心' },
  vanguard_buckler_blade: { roles: ['战士', '坦克'], tip: '近战接敌获高盾与加攻，半肉前排冲阵首选（哪吒 / 牛魔王）' },
  crimson_vow_axe: { roles: ['战士'], tip: '近战群战吸血续命神宝，适合孙悟空 / 哪吒 / 六耳猕猴 / 敖丙' },
  bloodforged_glaive: { roles: ['战士', '刺客'], tip: '贴身增伤+半血狂暴，近战主C核心输出（猪八戒 / 悟空 / 大鹏）' },
  executioner_edge: { roles: ['射手', '刺客', '战士'], tip: '物理技能可暴击，二郎神 / 金翅大鹏 / 孙悟空核心爆发件' },

  tempest_recurve: { roles: ['射手', '战士'], tip: '高攻速+百分比打肉，持续平A物理主C利器' },
  chrono_accelerator: { roles: ['射手'], tip: '普攻无限叠攻速，二郎神 / 玉兔精 / 小龙女等神射核心' },
  arc_bolt_bow: { roles: ['辅助', '射手', '法师'], tip: '九天连锁闪电降魔抗，仙法体系工具人或前期打工神器' },
  colossus_harness: { roles: ['战士', '坦克'], tip: '叠满加双攻双抗，能抗能打的半肉前排战士核心（悟空 / 牛魔王）' },
  gale_twinbow: { roles: ['射手'], tip: '普攻分裂狂风打双目标，高攻击远程物理清场件' },
  piercing_longbow: { roles: ['射手', '法师', '战士'], tip: '打高血大妖增伤22%，克制金刚/力士通用输出法宝' },
  sunder_bow: { roles: ['射手', '刺客'], tip: '30%物理破甲，物理输出阵容必备减甲件' },

  sovereign_crown: { roles: ['法师'], tip: '极致高法强+全增伤，姜子牙 / 阎罗王 / 嫦娥纯爆发神宝' },
  astral_grimoire: { roles: ['法师', '辅助'], tip: '每4秒永久叠法强，拉长战局后仙法大核越打越痛' },
  aegis_prism: { roles: ['法师', '辅助', '坦克'], tip: '开战宝塔高盾+法强，防金翅大鹏切后排或法系前排优选' },
  resonance_orb: { roles: ['坦克', '战士'], tip: '2格光环减30%魔抗+照妖反震，仙法队前排主坦必备功能装' },
  ember_tome: { roles: ['法师', '辅助'], tip: '群体技能挂真火灼烧+40%重伤，AOE法师克制四海回血首选' },
  prism_gauntlet: { roles: ['法师'], tip: '仙法技能可暴击+高法强，阎罗王 / 姜子牙 / 嫦娥秒人必带' },

  azure_chalice: { roles: ['法师', '刺客'], tip: '高初始蓝+施法返蓝，申公豹 / 赵公明等低蓝耗高频技能C核心' },
  oath_bell: { roles: ['坦克', '辅助'], tip: '半血触发群体大盾+双抗，东海龙王 / 牛魔王保团神器' },
  serene_cowl: { roles: ['坦克', '法师', '辅助'], tip: '前排挨打回蓝加双抗、后排自动回蓝，双形态万金油' },
  sanctuary_relic: { roles: ['坦克', '辅助'], tip: '每5秒群体回血+减伤，四海灵林 / 扎堆前排续航极强' },
  fortune_gauntlet: { roles: ['刺客', '战士', '法师'], tip: '双攻暴击+全能吸血，刺客 / 战士 / 混伤通用件' },

  thorn_bastion: { roles: ['坦克'], tip: '高护甲+减暴伤+反伤，克制物理暴击与金翅大鹏主坦装' },
  bulwark_mantle: { roles: ['坦克'], tip: '单顶前排被围攻越打越肉，沙僧 / 牛魔王 / 东海龙王神装' },
  sunfire_cuirass: { roles: ['坦克', '战士'], tip: '前排自动丹火灼烧+重伤，前期连胜打工与克制回血必合' },
  ironheart_plate: { roles: ['坦克'], tip: '高血百分比全减伤，通用主坦防装' },

  dragon_ward_robe: { roles: ['坦克'], tip: '超高魔抗+每2秒回血，克制昆仑仙法 / 阎罗王核心防装' },
  windstep_sash: { roles: ['战士', '刺客'], tip: '近战首次吃控立即免控+攻速，防东海龙王 / 嫦娥 / 李靖控制' },
  quicksilver_veil: { roles: ['射手', '战士', '刺客'], tip: '开战前10秒免控+叠攻速，核心输出防控制必带' },

  heart_of_monolith: { roles: ['坦克'], tip: '极致高生命值，配合护盾或百分比回血主坦最佳' },
  breaker_flail: { roles: ['射手', '法师', '战士'], tip: '暴击攻速+打护盾增伤20%，克制金刚/护盾体系输出件' },

  phantom_gloves: { roles: ['刺客', '射手', '战士'], tip: '高额全能暴击属性，副C或多余妖爪最佳消化法宝' },

  // ---- 10 Emblems (阵营法印) ----
  emblem_crimson_empire: { roles: ['战士', '坦克'], tip: '赋予【花果齐天】羁绊，助力凑齐8花果触发金刚不坏' },
  emblem_astral_council: { roles: ['法师', '辅助'], tip: '赋予【昆仑仙庭】羁绊，加快仙法大核启动与九霄天劫' },
  emblem_emerald_grove: { roles: ['坦克', '辅助'], tip: '赋予【四海灵林】羁绊，提升全队仙林甘露持续回复' },
  emblem_night_pact: { roles: ['刺客', '战士'], tip: '赋予【狮驼魔域】羁绊，强化暴击突袭残血收割' },
  emblem_clockwork_forge: { roles: ['坦克', '辅助'], tip: '赋予【墨家天工】羁绊，解锁高阶机关玄武/朱雀/八卦枢' },
  emblem_sky_hunters: { roles: ['射手', '刺客'], tip: '赋予【天庭神将】羁绊，提供远程增伤与破甲' },
  emblem_nether_court: { roles: ['法师', '坦克'], tip: '赋予【幽冥地府】羁绊，助力凑出4幽冥地府还魂复活' },
  emblem_blademaster: { roles: ['战士', '刺客'], tip: '赋予【武圣】职业羁绊，适合高攻速近战外援' },
  emblem_vanguard: { roles: ['坦克'], tip: '赋予【金刚】职业羁绊，大幅强化前排护甲与减伤' },
  emblem_mage: { roles: ['法师'], tip: '赋予【仙法】职业羁绊，强化法强与群体仙术输出' },

  // ---- 2 Consumables (消耗法宝) ----
  item_remover: { roles: ['通用'], tip: '无损拆下友军全部神兵，方便后期把过渡装转给悟空/姜子牙/阎罗王' },
  item_reforger: { roles: ['通用'], tip: '卸下并随机重炼为同品阶法宝，挽救不契合阵容的成装' },
};

export function getItemHumanGuide(itemId: string): ItemHumanGuide {
  return ITEM_HUMAN_GUIDES[itemId] ?? { roles: ['通用'], tip: '通用神话法宝' };
}
