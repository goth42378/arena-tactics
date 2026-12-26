import type { ComponentId, ItemDefinition } from '@arena/shared';

export const COMPONENT_IDS: ComponentId[] = [
  'iron_blade',
  'short_bow',
  'arcane_crystal',
  'spirit_spring',
  'iron_plate',
  'ward_cloak',
  'blood_stone',
  'keen_claw',
];

export const BASE_COMPONENTS: ItemDefinition[] = [
  { id: 'iron_blade', name: '玄铁', kind: 'component', stats: { ad: 12 }, stackRule: 'stackable', description: '+12 攻击力。', color: '#f97316' },
  { id: 'short_bow', name: '仙羽', kind: 'component', stats: { as: 0.12 }, stackRule: 'stackable', description: '+12% 攻击速度。', color: '#eab308' },
  { id: 'arcane_crystal', name: '灵珠', kind: 'component', stats: { ap: 12 }, stackRule: 'stackable', description: '+12 法术强度。', color: '#38bdf8' },
  { id: 'spirit_spring', name: '玉露', kind: 'component', stats: { startMana: 15 }, stackRule: 'stackable', description: '+15 初始法力值。', color: '#60a5fa' },
  { id: 'iron_plate', name: '金甲', kind: 'component', stats: { armor: 20 }, stackRule: 'stackable', description: '+20 护甲。', color: '#94a3b8' },
  { id: 'ward_cloak', name: '仙绫', kind: 'component', stats: { mr: 20 }, stackRule: 'stackable', description: '+20 魔法抗性。', color: '#a855f7' },
  { id: 'blood_stone', name: '蟠桃', kind: 'component', stats: { hp: 160 }, stackRule: 'stackable', description: '+160 最大生命值。', color: '#ef4444' },
  { id: 'keen_claw', name: '妖爪', kind: 'component', stats: { critChance: 0.15 }, stackRule: 'stackable', description: '+15% 暴击率。', color: '#22c55e' },
];

/**
 * All 36 Mythological Sacred Artifacts (神兵法宝) from every unordered pair of the 8 components.
 * Exact V0.2 balanced stats & passive triggers preserved.
 */
export const CRAFTED_ITEMS: ItemDefinition[] = [
  // --- 玄铁 (8 pairs) ---
  {
    id: 'titans_greatsword', name: '定海神针', kind: 'crafted', recipe: ['iron_blade', 'iron_blade'],
    stats: { ad: 42, damageAmp: 0.06 }, effectId: 'item_titans_greatsword', triggerCondition: '常驻',
    stackRule: 'stackable', description: '+42攻击力，+6%全伤害增幅。', color: '#ea580c',
  },
  {
    id: 'warlord_cleaver', name: '风火轮', kind: 'crafted', recipe: ['iron_blade', 'short_bow'],
    stats: { ad: 24, as: 0.22 }, effectId: 'item_kill_haste', triggerCondition: '参与击杀', icdSec: 0.5,
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战推荐] 参与击杀后4秒内+40%移动速度与+25%攻速。', color: '#f97316',
  },
  {
    id: 'runeblade_siphon', name: '阴阳二气瓶', kind: 'crafted', recipe: ['iron_blade', 'arcane_crystal'],
    stats: { ad: 22, ap: 22, omnivamp: 0.18 }, effectId: 'item_siphon_ally', triggerCondition: '造成伤害',
    stackRule: 'stackable', description: '+18%全能吸血，同时为生命比例最低的友军治疗造成伤害的10%。', color: '#0ea5e9',
  },
  {
    id: 'battle_hymn_spear', name: '打神鞭', kind: 'crafted', recipe: ['iron_blade', 'spirit_spring'],
    stats: { ad: 22, startMana: 20, ap: 10 }, effectId: 'item_attack_mana', triggerCondition: '普攻命中',
    stackRule: 'stackable', description: '每次普攻额外回复5点法力值。', color: '#3b82f6',
  },
  {
    id: 'vanguard_buckler_blade', name: '三尖两刃刀', kind: 'crafted', recipe: ['iron_blade', 'iron_plate'],
    stats: { ad: 20, armor: 30, hp: 120 }, effectId: 'item_first_contact_shield', triggerCondition: '首次接敌',
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战专属] 首次攻击或受击接敌时，立即获得22%最大生命值护盾(持续5秒)并+12%攻击力。', color: '#94a3b8',
  },
  {
    id: 'crimson_vow_axe', name: '混天绫', kind: 'crafted', recipe: ['iron_blade', 'ward_cloak'],
    stats: { ad: 22, mr: 28, omnivamp: 0.20 }, effectId: 'item_cleave_heal', triggerCondition: '攻击相邻多目标/低血', icdSec: 1.0,
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战专属] +20%吸血；周围1格有>=2名敌人时，每次攻击额外回复4%最大生命值。', color: '#dc2626',
  },
  {
    id: 'bloodforged_glaive', name: '九齿钉耙', kind: 'crafted', recipe: ['iron_blade', 'blood_stone'],
    stats: { ad: 24, hp: 280 }, effectId: 'item_close_range_bonus', triggerCondition: '距离<=1格攻击',
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战专属] 对距离<=1格的目标造成额外+18%伤害，血量首次跌破50%时获得+25%攻击力。', color: '#b91c1c',
  },
  {
    id: 'executioner_edge', name: '诛仙剑', kind: 'crafted', recipe: ['iron_blade', 'keen_claw'],
    stats: { ad: 32, critChance: 0.35, critMult: 0.15 }, effectId: 'item_ability_crit', triggerCondition: '施法与普攻',
    stackRule: 'unique_effect_only', description: '+35%暴击率，+15%暴击伤害，携带者技能可以暴击。', color: '#facc15',
  },

  // --- 仙羽 (7 remaining pairs) ---
  {
    id: 'tempest_recurve', name: '穿云弓', kind: 'crafted', recipe: ['short_bow', 'short_bow'],
    stats: { as: 0.35, ad: 12 }, effectId: 'item_range_bonus', triggerCondition: '常驻',
    stackRule: 'stackable', description: '+35%攻速，普攻附加目标最大生命3%额外物理伤害。', color: '#eab308',
  },
  {
    id: 'chrono_accelerator', name: '缩地风羽', kind: 'crafted', recipe: ['short_bow', 'arcane_crystal'],
    stats: { as: 0.20, ap: 18 }, effectId: 'item_stacking_as', triggerCondition: '普攻命中',
    stackRule: 'stackable', description: '每次普攻叠加+5%攻速(无上限，上限5.0攻速)。', color: '#f59e0b',
  },
  {
    id: 'arc_bolt_bow', name: '雷公凿', kind: 'crafted', recipe: ['short_bow', 'spirit_spring'],
    stats: { as: 0.22, startMana: 20, ap: 12 }, effectId: 'item_chain_lightning', triggerCondition: '每3次普攻',
    stackRule: 'stackable', description: '每第3次普攻释放九天连锁闪电，对至多3名敌人造成65法伤并削弱15%魔抗3秒。', color: '#38bdf8',
  },
  {
    id: 'colossus_harness', name: '锁子黄金甲', kind: 'crafted', recipe: ['short_bow', 'iron_plate'],
    stats: { as: 0.16, armor: 28, ad: 10 }, effectId: 'item_titan_stacks', triggerCondition: '攻击或受击', icdSec: 0.25,
    stackRule: 'stackable', description: '攻击或受击叠加层数(上限20层)，每层+2攻击与+2法强，满层+25双抗。', color: '#78716c',
  },
  {
    id: 'gale_twinbow', name: '芭蕉扇', kind: 'crafted', recipe: ['short_bow', 'ward_cloak'],
    stats: { as: 0.22, mr: 25, ad: 16 }, effectId: 'item_split_bolt', triggerCondition: '普攻命中',
    stackRule: 'stackable', description: '普攻扇出分裂狂风向附近另一名敌人造成55%攻击力的物理伤害。', color: '#14b8a6',
  },
  {
    id: 'piercing_longbow', name: '落日神弓', kind: 'crafted', recipe: ['short_bow', 'blood_stone'],
    stats: { as: 0.20, hp: 220, ad: 16 }, effectId: 'item_giant_slayer', triggerCondition: '攻击高血量目标',
    stackRule: 'stackable', description: '对最大生命值>=1400的高血大妖造成+22%额外伤害。', color: '#f43f5e',
  },
  {
    id: 'sunder_bow', name: '降魔杵', kind: 'crafted', recipe: ['short_bow', 'keen_claw'],
    stats: { as: 0.22, critChance: 0.25, ad: 15 }, effectId: 'item_crit_sunder', triggerCondition: '暴击/普攻',
    stackRule: 'unique_effect_only', description: '造成物理伤害时削弱目标30%护甲，持续4秒。', color: '#22c55e',
  },

  // --- 灵珠 (6 remaining pairs) ---
  {
    id: 'sovereign_crown', name: '太极图', kind: 'crafted', recipe: ['arcane_crystal', 'arcane_crystal'],
    stats: { ap: 52, damageAmp: 0.10 }, effectId: 'item_sovereign_crown', triggerCondition: '常驻',
    stackRule: 'stackable', description: '+52法术强度，+10%全伤害增幅。', color: '#2563eb',
  },
  {
    id: 'astral_grimoire', name: '封神残卷', kind: 'crafted', recipe: ['arcane_crystal', 'spirit_spring'],
    stats: { ap: 24, startMana: 20 }, effectId: 'item_scaling_ap', triggerCondition: '每4秒',
    stackRule: 'stackable', description: '战斗中每4秒永久获得+18法术强度(本场有效)。', color: '#6366f1',
  },
  {
    id: 'aegis_prism', name: '玲珑宝塔', kind: 'crafted', recipe: ['arcane_crystal', 'iron_plate'],
    stats: { ap: 22, armor: 28, hp: 120 }, effectId: 'item_start_shield_ap', triggerCondition: '开战',
    stackRule: 'stackable', description: '开战获280宝塔护盾(持续6秒)，护盾存在或结束后额外+20法强。', color: '#60a5fa',
  },
  {
    id: 'resonance_orb', name: '照妖镜', kind: 'crafted', recipe: ['arcane_crystal', 'ward_cloak'],
    stats: { ap: 22, mr: 30, hp: 140 }, effectId: 'item_aura_shred', triggerCondition: '光环(2格)',
    stackRule: 'unique_effect_only', description: '削弱周围2格敌人30%魔抗；敌人施法时照妖反震75点法术伤害。', color: '#a855f7',
  },
  {
    id: 'ember_tome', name: '三昧真火炉', kind: 'crafted', recipe: ['arcane_crystal', 'blood_stone'],
    stats: { ap: 28, hp: 220 }, effectId: 'item_spell_burn', triggerCondition: '技能命中',
    stackRule: 'unique_effect_only', description: '技能命中附加5秒真火灼烧(每秒2%最大生命真伤)与40%重伤。', color: '#f97316',
  },
  {
    id: 'prism_gauntlet', name: '番天印', kind: 'crafted', recipe: ['arcane_crystal', 'keen_claw'],
    stats: { ap: 34, critChance: 0.35, critMult: 0.15 }, effectId: 'item_ability_crit', triggerCondition: '技能施放',
    stackRule: 'unique_effect_only', description: '+34法强，+35%暴击率，仙法技能可以暴击。', color: '#38bdf8',
  },

  // --- 玉露 (5 remaining pairs) ---
  {
    id: 'azure_chalice', name: '玉净瓶', kind: 'crafted', recipe: ['spirit_spring', 'spirit_spring'],
    stats: { startMana: 35, ap: 18 }, effectId: 'item_cast_refund', triggerCondition: '施法结束',
    stackRule: 'unique_effect_only', description: '施法后立即返还15点法力，击杀后3秒内伤害+12%。', color: '#0284c7',
  },
  {
    id: 'oath_bell', name: '东皇混沌钟', kind: 'crafted', recipe: ['spirit_spring', 'iron_plate'],
    stats: { startMana: 30, armor: 28, hp: 120 }, effectId: 'item_low_hp_ally_shield', triggerCondition: '首次生命<=45%',
    stackRule: 'unique_effect_only', description: '携带者首次低于45%生命时，钟声响起为自身与周围2格友军施加22%血护盾并+20双抗。', color: '#64748b',
  },
  {
    id: 'serene_cowl', name: '紫金冠', kind: 'crafted', recipe: ['spirit_spring', 'ward_cloak'],
    stats: { startMana: 20, mr: 24, ap: 12 }, effectId: 'item_adaptive_mana', triggerCondition: '周期回蓝/承伤',
    stackRule: 'stackable', description: '前排(row<=1)每受击额外+2.5蓝与+18双抗；后排(row>=2)每3秒额外回复10法力。', color: '#818cf8',
  },
  {
    id: 'sanctuary_relic', name: '人参灵果', kind: 'crafted', recipe: ['spirit_spring', 'blood_stone'],
    stats: { startMana: 20, hp: 280 }, effectId: 'item_aoe_heal', triggerCondition: '每5秒',
    stackRule: 'stackable', description: '每5秒治疗周围2格友军14%已损失生命值，并赋予8%群体减伤。', color: '#22c55e',
  },
  {
    id: 'fortune_gauntlet', name: '聚宝金手', kind: 'crafted', recipe: ['spirit_spring', 'keen_claw'],
    stats: { startMana: 15, critChance: 0.20, ad: 18, ap: 18, omnivamp: 0.14 }, effectId: 'item_fortune_dual', triggerCondition: '常驻',
    stackRule: 'stackable', description: '均衡强化双攻、暴击与+14%全能吸血，适合混伤或爆发刺客。', color: '#eab308',
  },

  // --- 金甲 (4 remaining pairs) ---
  {
    id: 'thorn_bastion', name: '金刚袈裟', kind: 'crafted', recipe: ['iron_plate', 'iron_plate'],
    stats: { armor: 55, hp: 140 }, effectId: 'item_thorns', triggerCondition: '受到攻击', icdSec: 1.5,
    stackRule: 'unique_effect_only', description: '降低受到的暴击额外伤害45%；每1.5秒受击对周围1格敌人反弹85法术伤害。', color: '#94a3b8',
  },
  {
    id: 'bulwark_mantle', name: '杏黄旗', kind: 'crafted', recipe: ['iron_plate', 'ward_cloak'],
    stats: { armor: 28, mr: 28, hp: 120 }, effectId: 'item_surrounded_dr', triggerCondition: '被多名敌人攻击',
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战专属] 每有1名敌人以自己为目标，获得+10双抗与+4.5%伤害减免(上限4层=+18%减伤)。', color: '#475569',
  },
  {
    id: 'sunfire_cuirass', name: '八卦炼丹炉', kind: 'crafted', recipe: ['iron_plate', 'blood_stone'],
    stats: { armor: 30, hp: 320 }, effectId: 'item_sunfire_aura', triggerCondition: '每2秒(2格)', icdSec: 2.0,
    stackRule: 'unique_effect_only', description: '每2秒丹火灼烧周围2格内1名敌人(4秒每秒2%最大生命真伤)并施加40%重伤。', color: '#f97316',
  },
  {
    id: 'ironheart_plate', name: '乾坤圈', kind: 'crafted', recipe: ['iron_plate', 'keen_claw'],
    stats: { armor: 32, hp: 220, critChance: 0.15 }, effectId: 'item_ironheart_dr', triggerCondition: '生命>50%',
    stackRule: 'stackable', description: '生命值高于50%时获得15%全伤害减免，否则获得8%减免。', color: '#64748b',
  },

  // --- 仙绫 (3 remaining pairs) ---
  {
    id: 'dragon_ward_robe', name: '避水金睛袍', kind: 'crafted', recipe: ['ward_cloak', 'ward_cloak'],
    stats: { mr: 65, hp: 200 }, effectId: 'item_regen_hp', triggerCondition: '每2秒',
    stackRule: 'stackable', description: '+65魔抗，每2秒回复4%最大生命值。', color: '#a855f7',
  },
  {
    id: 'windstep_sash', name: '筋斗云履', kind: 'crafted', recipe: ['ward_cloak', 'blood_stone'],
    stats: { mr: 28, hp: 280, as: 0.12 }, effectId: 'item_cc_cleanse_shield', triggerCondition: '首次受到控制',
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战专属] 首次受到眩晕/沉默/缴械时立即免控4秒并+20%攻速。', color: '#06b6d4',
  },
  {
    id: 'quicksilver_veil', name: '紧箍清心带', kind: 'crafted', recipe: ['ward_cloak', 'keen_claw'],
    stats: { mr: 25, critChance: 0.25, as: 0.20 }, effectId: 'item_start_cc_immune', triggerCondition: '开战前10秒',
    stackRule: 'unique_effect_only', description: '开战前10秒完全免疫控制，且每2秒获得+4%攻速。', color: '#67e8f9',
  },

  // --- 蟠桃 (2 remaining pairs) ---
  {
    id: 'heart_of_monolith', name: '九千年蟠桃', kind: 'crafted', recipe: ['blood_stone', 'blood_stone'],
    stats: { hp: 680 }, effectId: 'item_monolith_hp', triggerCondition: '常驻',
    stackRule: 'stackable', description: '+680最大生命值，且额外获得+8%最大生命值加成。', color: '#dc2626',
  },
  {
    id: 'breaker_flail', name: '开山巨斧', kind: 'crafted', recipe: ['blood_stone', 'keen_claw'],
    stats: { hp: 200, critChance: 0.22, as: 0.12, damageAmp: 0.06 }, effectId: 'item_shield_breaker', triggerCondition: '攻击有护盾敌人',
    stackRule: 'stackable', description: '攻击拥有护盾的敌人后3秒内伤害额外+18%(刷新持续时间，不叠加)。', color: '#ef4444',
  },

  // --- 妖爪 (1 remaining pair) ---
  {
    id: 'phantom_gloves', name: '七十二变宝匣', kind: 'crafted', recipe: ['keen_claw', 'keen_claw'],
    stats: { critChance: 0.40, critMult: 0.20, ad: 18, ap: 18, as: 0.15 }, effectId: 'item_phantom_versatile', triggerCondition: '常驻',
    stackRule: 'unique_per_unit', description: '高额全能暴击神宝：+40%暴击率、+20%爆伤、+18双攻与+15%攻速。', color: '#10b981',
  },
];

export const EMBLEM_ITEMS: ItemDefinition[] = [
  { id: 'emblem_crimson_empire', name: '花果齐天令', kind: 'emblem', grantsTrait: 'crimson_empire', stats: { hp: 160, ad: 12 }, stackRule: 'unique_per_unit', description: '携带者获得【花果齐天】阵营羁绊(可借此达成8花果齐天)。', color: '#e11d48' },
  { id: 'emblem_astral_council', name: '昆仑仙门印', kind: 'emblem', grantsTrait: 'astral_council', stats: { ap: 18, startMana: 15 }, stackRule: 'unique_per_unit', description: '携带者获得【昆仑仙庭】阵营羁绊。', color: '#38bdf8' },
  { id: 'emblem_emerald_grove', name: '四海灵林珠', kind: 'emblem', grantsTrait: 'emerald_grove', stats: { hp: 200 }, stackRule: 'unique_per_unit', description: '携带者获得【四海灵林】阵营羁绊。', color: '#10b981' },
  { id: 'emblem_night_pact', name: '狮驼魔域令', kind: 'emblem', grantsTrait: 'night_pact', stats: { critChance: 0.15, ad: 12 }, stackRule: 'unique_per_unit', description: '携带者获得【狮驼魔域】阵营羁绊。', color: '#a855f7' },
  { id: 'emblem_clockwork_forge', name: '墨家天工枢', kind: 'emblem', grantsTrait: 'clockwork_forge', stats: { armor: 20, mr: 20 }, stackRule: 'unique_per_unit', description: '携带者获得【墨家天工】阵营羁绊。', color: '#f59e0b' },
  { id: 'emblem_sky_hunters', name: '天庭神将符', kind: 'emblem', grantsTrait: 'sky_hunters', stats: { as: 0.18 }, stackRule: 'unique_per_unit', description: '携带者获得【天庭神将】阵营羁绊。', color: '#06b6d4' },
  { id: 'emblem_nether_court', name: '幽冥地府牒', kind: 'emblem', grantsTrait: 'nether_court', stats: { hp: 150, ap: 15 }, stackRule: 'unique_per_unit', description: '携带者获得【幽冥地府】阵营羁绊。', color: '#6366f1' },
  { id: 'emblem_blademaster', name: '武圣战印', kind: 'emblem', grantsTrait: 'blademaster', stats: { as: 0.15, ad: 10 }, stackRule: 'unique_per_unit', description: '携带者获得【武圣】职业羁绊。', color: '#f97316' },
  { id: 'emblem_vanguard', name: '金刚法印', kind: 'emblem', grantsTrait: 'vanguard', stats: { armor: 25 }, stackRule: 'unique_per_unit', description: '携带者获得【金刚】职业羁绊。', color: '#64748b' },
  { id: 'emblem_mage', name: '仙法道印', kind: 'emblem', grantsTrait: 'mage', stats: { ap: 20 }, stackRule: 'unique_per_unit', description: '携带者获得【仙法】职业羁绊。', color: '#3b82f6' },
];

export const CONSUMABLE_ITEMS: ItemDefinition[] = [
  { id: 'item_remover', name: '解宝符', kind: 'consumable', stats: {}, stackRule: 'stackable', description: '对友方棋子使用，将其身上全部神兵法宝无损卸回装备栏。', color: '#38bdf8' },
  { id: 'item_reforger', name: '炼宝炉', kind: 'consumable', stats: {}, stackRule: 'stackable', description: '对友方棋子使用，将其装备卸下并随机重炼为同品阶的其他法宝。', color: '#f59e0b' },
];

export const ALL_ITEMS: ItemDefinition[] = [
  ...BASE_COMPONENTS,
  ...CRAFTED_ITEMS,
  ...EMBLEM_ITEMS,
  ...CONSUMABLE_ITEMS,
];

export const ITEM_BY_ID: Record<string, ItemDefinition> = Object.fromEntries(
  ALL_ITEMS.map((it) => [it.id, it])
);

const RECIPE_MAP: Record<string, string> = {};
for (const item of CRAFTED_ITEMS) {
  if (item.recipe) {
    const [a, b] = item.recipe;
    RECIPE_MAP[`${a}+${b}`] = item.id;
    RECIPE_MAP[`${b}+${a}`] = item.id;
  }
}

export function isComponent(itemId: string): itemId is ComponentId {
  return ITEM_BY_ID[itemId]?.kind === 'component';
}

export function isConsumable(itemId: string): boolean {
  return ITEM_BY_ID[itemId]?.kind === 'consumable';
}

export function combineComponents(a: string, b: string): ItemDefinition | null {
  const craftedId = RECIPE_MAP[`${a}+${b}`];
  return craftedId ? ITEM_BY_ID[craftedId] : null;
}
