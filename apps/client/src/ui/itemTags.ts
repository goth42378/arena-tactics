/**
 * Human-facing item role recommendation tags & short tips.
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
  // ---- 8 Base Components ----
  iron_blade: { roles: ['射手', '战士', '刺客'], tip: '物理输出核心散件，可合霸王重剑 / 裁决暴击刃 / 战歌回蓝矛' },
  short_bow: { roles: ['射手', '战士'], tip: '攻速核心散件，可合时序加速刃 / 疾风连射弓 / 裂甲精准弩' },
  arcane_crystal: { roles: ['法师', '辅助'], tip: '法强核心散件，可合秘法皇冠 / 星耀法爆手 / 星律成长典' },
  spirit_spring: { roles: ['法师', '辅助'], tip: '启动回蓝散件，可合战歌回蓝矛 / 蔚蓝回响杯 / 澄明回蓝冠' },
  iron_plate: { roles: ['坦克', '战士'], tip: '护甲前排散件，可合孤军固守甲 / 棘刺反伤甲 / 烈阳灼甲' },
  ward_cloak: { roles: ['坦克', '战士'], tip: '魔抗续航散件，可合龙鳞圣袍 / 猩红誓约斧 / 魔抗震荡球' },
  blood_stone: { roles: ['坦克', '战士'], tip: '血量功能散件，可合巨石之心 / 烈阳灼甲 / 圣泉祈愿匣' },
  keen_claw: { roles: ['刺客', '射手', '法师'], tip: '暴击爆发散件，可合裁决暴击刃 / 星耀法爆手 / 裂甲精准弩' },

  // ---- 36 Crafted Items ----
  titans_greatsword: { roles: ['射手', '战士', '刺客'], tip: '纯高额攻击与全增伤，物理主C通用大件' },
  warlord_cleaver: { roles: ['战士', '刺客'], tip: '近战击杀移速攻速爆发，适合赤羽 / 焚锋 / 战王 / 双牙' },
  runeblade_siphon: { roles: ['法师', '战士'], tip: '全能吸血并治疗残血队友，法核与战士续航兼顾' },
  battle_hymn_spear: { roles: ['法师', '辅助', '射手'], tip: '普攻高频回蓝，大招主C与辅助快速启动核心' },
  vanguard_buckler_blade: { roles: ['战士', '坦克'], tip: '近战接敌获高盾与加攻，半肉战士冲阵首选' },
  crimson_vow_axe: { roles: ['战士'], tip: '近战群战吸血续命装，适合战王 / 焚锋 / 赤羽 / 风棘' },
  bloodforged_glaive: { roles: ['战士', '刺客'], tip: '贴身增伤+半血狂暴，近战核心爆发装' },
  executioner_edge: { roles: ['射手', '刺客', '战士'], tip: '物理技能可暴击，穿云 / 夜枭 / 战王核心输出件' },

  tempest_recurve: { roles: ['射手', '战士'], tip: '高攻速+百分比打肉，持续平A物理主C利器' },
  chrono_accelerator: { roles: ['射手'], tip: '普攻无限叠攻速，穿云 / 白翎 / 青枝等射手核心' },
  arc_bolt_bow: { roles: ['辅助', '射手', '法师'], tip: '连锁闪电降魔抗，法系体系工具人或前期打工神器' },
  colossus_harness: { roles: ['战士', '坦克'], tip: '叠满加双攻双抗，能抗能打的半肉前排战士核心' },
  gale_twinbow: { roles: ['射手'], tip: '普攻分裂打双目标，高攻击远程射手清场件' },
  piercing_longbow: { roles: ['射手', '法师', '战士'], tip: '打高血前排增伤22%，克制重卫/斗士通用输出装' },
  sunder_bow: { roles: ['射手', '刺客'], tip: '30%物理破甲，物理输出阵容必备减甲件' },

  sovereign_crown: { roles: ['法师'], tip: '极致高法强+全增伤，星主 / 冥皇 / 月蚀纯爆发装' },
  astral_grimoire: { roles: ['法师', '辅助'], tip: '每4秒永久叠法强，拉长战局后法核越打越痛' },
  aegis_prism: { roles: ['法师', '辅助', '坦克'], tip: '开战高盾+法强，防刺客切后排或法系前排优选' },
  resonance_orb: { roles: ['坦克', '战士'], tip: '2格光环减30%魔抗，法系队前排主坦必备功能装' },
  ember_tome: { roles: ['法师', '辅助'], tip: '群体技能挂灼烧+40%重伤，AOE法师克制回血首选' },
  prism_gauntlet: { roles: ['法师'], tip: '技能可暴击+高法强，法系大核秒人必带装' },

  azure_chalice: { roles: ['法师', '刺客'], tip: '高初始蓝+施法返蓝，低蓝耗高频技能C启动核心' },
  oath_bell: { roles: ['坦克', '辅助'], tip: '半血触发群体大盾+双抗，前排主坦防暴毙保团神器' },
  serene_cowl: { roles: ['坦克', '法师', '辅助'], tip: '前排挨打回蓝加双抗、后排自动回蓝，双形态万金油' },
  sanctuary_relic: { roles: ['坦克', '辅助'], tip: '每5秒群体回血+减伤，森域/扎堆前排续航极强' },
  fortune_gauntlet: { roles: ['刺客', '战士', '法师'], tip: '双攻暴击+全能吸血，刺客/战士/混伤通用件' },

  thorn_bastion: { roles: ['坦克'], tip: '高护甲+减暴伤+反伤，克制物理暴击与刺客主坦装' },
  bulwark_mantle: { roles: ['坦克'], tip: '单顶前排被多人围攻越打越肉，铁垒/铁血/古树神装' },
  sunfire_cuirass: { roles: ['坦克', '战士'], tip: '前排自动灼烧+重伤，前期连胜打工与克制回血神器' },
  ironheart_plate: { roles: ['坦克'], tip: '高血百分比全减伤，通用主坦防装' },

  dragon_ward_robe: { roles: ['坦克'], tip: '超高魔抗+持续回血，克制法师/冥皇/星主核心防装' },
  windstep_sash: { roles: ['战士', '刺客'], tip: '近战首次吃控立即免疫并加攻速，防古树/月蚀控制' },
  quicksilver_veil: { roles: ['射手', '战士', '刺客'], tip: '开战前10秒免控+叠攻速，核心C位防控制必带' },

  heart_of_monolith: { roles: ['坦克'], tip: '极致高生命值，配合护盾或百分比回血前排最佳' },
  breaker_flail: { roles: ['射手', '法师', '战士'], tip: '暴击攻速+打护盾增伤20%，克制重卫/护盾体系输出件' },

  phantom_gloves: { roles: ['刺客', '射手', '战士'], tip: '高额全能暴击输出属性，副C或多余锐爪最佳消化件' },

  // ---- 10 Emblems ----
  emblem_crimson_empire: { roles: ['战士', '坦克'], tip: '赋予【赤锋帝国】羁绊，适合补高赤锋或给强力外援' },
  emblem_astral_council: { roles: ['法师', '辅助'], tip: '赋予【星环议会】羁绊，加快法系大核启动与星落' },
  emblem_emerald_grove: { roles: ['坦克', '辅助'], tip: '赋予【翡翠森域】羁绊，提升全队持续回复' },
  emblem_night_pact: { roles: ['刺客', '战士'], tip: '赋予【夜幕契约】羁绊，强化暴击突袭收割' },
  emblem_clockwork_forge: { roles: ['坦克', '辅助'], tip: '赋予【铸械工坊】羁绊，解锁高阶机械造物' },
  emblem_sky_hunters: { roles: ['射手', '刺客'], tip: '赋予【苍穹猎团】羁绊，提供攻速与远程爆发' },
  emblem_nether_court: { roles: ['法师', '坦克'], tip: '赋予【幽冥王庭】羁绊，助力凑出4幽冥复活' },
  emblem_blademaster: { roles: ['战士', '刺客'], tip: '赋予【剑士】职业羁绊，适合高攻速近战外援' },
  emblem_vanguard: { roles: ['坦克'], tip: '赋予【重卫】职业羁绊，大幅强化前排护甲护盾' },
  emblem_mage: { roles: ['法师'], tip: '赋予【法师】职业羁绊，强化法强与群体输出' },

  // ---- 2 Consumables ----
  item_remover: { roles: ['通用'], tip: '无损拆下友军全部装备，方便后期把过渡装转给4/5费主C' },
  item_reforger: { roles: ['通用'], tip: '卸下并随机重铸为同品阶装备，挽救不契合阵容的成装' },
};

export function getItemHumanGuide(itemId: string): ItemHumanGuide {
  return ITEM_HUMAN_GUIDES[itemId] ?? { roles: ['通用'], tip: '通用战术装备' };
}
