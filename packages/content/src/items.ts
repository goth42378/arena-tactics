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
  { id: 'iron_blade', name: '铁刃', kind: 'component', stats: { ad: 12 }, stackRule: 'stackable', description: '+12 攻击力。', color: '#f97316' },
  { id: 'short_bow', name: '短弓', kind: 'component', stats: { as: 0.12 }, stackRule: 'stackable', description: '+12% 攻击速度。', color: '#eab308' },
  { id: 'arcane_crystal', name: '魔晶', kind: 'component', stats: { ap: 12 }, stackRule: 'stackable', description: '+12 法术强度。', color: '#38bdf8' },
  { id: 'spirit_spring', name: '灵泉', kind: 'component', stats: { startMana: 15 }, stackRule: 'stackable', description: '+15 初始法力值。', color: '#60a5fa' },
  { id: 'iron_plate', name: '铁甲', kind: 'component', stats: { armor: 20 }, stackRule: 'stackable', description: '+20 护甲。', color: '#94a3b8' },
  { id: 'ward_cloak', name: '斗篷', kind: 'component', stats: { mr: 20 }, stackRule: 'stackable', description: '+20 魔法抗性。', color: '#a855f7' },
  { id: 'blood_stone', name: '血石', kind: 'component', stats: { hp: 160 }, stackRule: 'stackable', description: '+160 最大生命值。', color: '#ef4444' },
  { id: 'keen_claw', name: '锐爪', kind: 'component', stats: { critChance: 0.15 }, stackRule: 'stackable', description: '+15% 暴击率。', color: '#22c55e' },
];

/**
 * All 36 original crafted items from every unordered pair of the 8 components (8*9/2 = 36).
 * Includes 6 dedicated melee-fighter items marked `meleeFocused: true`.
 */
export const CRAFTED_ITEMS: ItemDefinition[] = [
  // --- iron_blade (8 pairs) ---
  {
    id: 'titans_greatsword', name: '霸王重剑', kind: 'crafted', recipe: ['iron_blade', 'iron_blade'],
    stats: { ad: 45, damageAmp: 0.08 }, effectId: 'item_titans_greatsword', triggerCondition: '常驻',
    stackRule: 'stackable', description: '+45攻击力，+8%全伤害增幅。', color: '#ea580c',
  },
  {
    id: 'warlord_cleaver', name: '征伐破阵斧', kind: 'crafted', recipe: ['iron_blade', 'short_bow'],
    stats: { ad: 24, as: 0.22 }, effectId: 'item_kill_haste', triggerCondition: '参与击杀', icdSec: 0.5,
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战推荐] 参与击杀后4秒内+40%移动速度与+25%攻速。', color: '#f97316',
  },
  {
    id: 'runeblade_siphon', name: '符文虹吸刃', kind: 'crafted', recipe: ['iron_blade', 'arcane_crystal'],
    stats: { ad: 22, ap: 22, omnivamp: 0.18 }, effectId: 'item_siphon_ally', triggerCondition: '造成伤害',
    stackRule: 'stackable', description: '+18%全能吸血，同时为生命比例最低的友军治疗造成伤害的10%。', color: '#0ea5e9',
  },
  {
    id: 'battle_hymn_spear', name: '战歌回蓝矛', kind: 'crafted', recipe: ['iron_blade', 'spirit_spring'],
    stats: { ad: 22, startMana: 20, ap: 10 }, effectId: 'item_attack_mana', triggerCondition: '普攻命中',
    stackRule: 'stackable', description: '每次普攻额外回复5点法力值。', color: '#3b82f6',
  },
  {
    id: 'vanguard_buckler_blade', name: '破阵接敌刃', kind: 'crafted', recipe: ['iron_blade', 'iron_plate'],
    stats: { ad: 20, armor: 30, hp: 120 }, effectId: 'item_first_contact_shield', triggerCondition: '首次接敌',
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战专属] 首次攻击或受击接敌时，立即获得22%最大生命值护盾(持续5秒)并+12%攻击力。', color: '#94a3b8',
  },
  {
    id: 'crimson_vow_axe', name: '猩红誓约斧', kind: 'crafted', recipe: ['iron_blade', 'ward_cloak'],
    stats: { ad: 22, mr: 28, omnivamp: 0.20 }, effectId: 'item_cleave_heal', triggerCondition: '攻击相邻多目标/低血', icdSec: 1.0,
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战专属] +20%吸血；周围1格有>=2名敌人时，每次攻击额外回复4%最大生命值。', color: '#dc2626',
  },
  {
    id: 'bloodforged_glaive', name: '血铸长戟', kind: 'crafted', recipe: ['iron_blade', 'blood_stone'],
    stats: { ad: 24, hp: 280 }, effectId: 'item_close_range_bonus', triggerCondition: '距离<=1格攻击',
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战专属] 对距离<=1格的目标造成额外+18%伤害，血量首次跌破50%时获得+25%攻击力。', color: '#b91c1c',
  },
  {
    id: 'executioner_edge', name: '裁决暴击刃', kind: 'crafted', recipe: ['iron_blade', 'keen_claw'],
    stats: { ad: 32, critChance: 0.35, critMult: 0.15 }, effectId: 'item_ability_crit', triggerCondition: '施法与普攻',
    stackRule: 'unique_effect_only', description: '+35%暴击率，+15%暴击伤害，携带者技能可以暴击。', color: '#facc15',
  },

  // --- short_bow (7 remaining pairs) ---
  {
    id: 'tempest_recurve', name: '疾风连射弓', kind: 'crafted', recipe: ['short_bow', 'short_bow'],
    stats: { as: 0.35, ad: 12 }, effectId: 'item_range_bonus', triggerCondition: '常驻',
    stackRule: 'stackable', description: '+35%攻速，普攻附加目标最大生命3%额外物理伤害。', color: '#eab308',
  },
  {
    id: 'chrono_accelerator', name: '时序加速刃', kind: 'crafted', recipe: ['short_bow', 'arcane_crystal'],
    stats: { as: 0.20, ap: 18 }, effectId: 'item_stacking_as', triggerCondition: '普攻命中',
    stackRule: 'stackable', description: '每次普攻叠加+5%攻速(无上限，上限5.0攻速)。', color: '#f59e0b',
  },
  {
    id: 'arc_bolt_bow', name: '电弧连锁弓', kind: 'crafted', recipe: ['short_bow', 'spirit_spring'],
    stats: { as: 0.22, startMana: 20, ap: 12 }, effectId: 'item_chain_lightning', triggerCondition: '每3次普攻',
    stackRule: 'stackable', description: '每第3次普攻释放连锁闪电，对至多3名敌人造成65魔法伤害并削弱15%魔抗3秒。', color: '#38bdf8',
  },
  {
    id: 'colossus_harness', name: '巨神铁骑甲', kind: 'crafted', recipe: ['short_bow', 'iron_plate'],
    stats: { as: 0.16, armor: 28, ad: 10 }, effectId: 'item_titan_stacks', triggerCondition: '攻击或受击', icdSec: 0.25,
    stackRule: 'stackable', description: '攻击或受击叠加层数(上限20层)，每层+2攻击与+2法强，满层+25双抗。', color: '#78716c',
  },
  {
    id: 'gale_twinbow', name: '双风分裂弓', kind: 'crafted', recipe: ['short_bow', 'ward_cloak'],
    stats: { as: 0.22, mr: 25, ad: 16 }, effectId: 'item_split_bolt', triggerCondition: '普攻命中',
    stackRule: 'stackable', description: '普攻向附近另一名敌人射出分裂箭造成55%攻击力的物理伤害。', color: '#14b8a6',
  },
  {
    id: 'piercing_longbow', name: '碎岩穿甲弓', kind: 'crafted', recipe: ['short_bow', 'blood_stone'],
    stats: { as: 0.20, hp: 220, ad: 16 }, effectId: 'item_giant_slayer', triggerCondition: '攻击高血量目标',
    stackRule: 'stackable', description: '对最大生命值>=1400的目标造成+22%额外伤害。', color: '#f43f5e',
  },
  {
    id: 'sunder_bow', name: '裂甲精准弩', kind: 'crafted', recipe: ['short_bow', 'keen_claw'],
    stats: { as: 0.22, critChance: 0.25, ad: 15 }, effectId: 'item_crit_sunder', triggerCondition: '暴击/普攻',
    stackRule: 'unique_effect_only', description: '造成物理伤害时削弱目标30%护甲，持续4秒。', color: '#22c55e',
  },

  // --- arcane_crystal (6 remaining pairs) ---
  {
    id: 'sovereign_crown', name: '秘法皇冠', kind: 'crafted', recipe: ['arcane_crystal', 'arcane_crystal'],
    stats: { ap: 52, damageAmp: 0.10 }, effectId: 'item_sovereign_crown', triggerCondition: '常驻',
    stackRule: 'stackable', description: '+52法术强度，+10%全伤害增幅。', color: '#2563eb',
  },
  {
    id: 'astral_grimoire', name: '星律成长典', kind: 'crafted', recipe: ['arcane_crystal', 'spirit_spring'],
    stats: { ap: 24, startMana: 20 }, effectId: 'item_scaling_ap', triggerCondition: '每4秒',
    stackRule: 'stackable', description: '战斗中每4秒永久获得+18法术强度(本场有效)。', color: '#6366f1',
  },
  {
    id: 'aegis_prism', name: '棱镜护盾杖', kind: 'crafted', recipe: ['arcane_crystal', 'iron_plate'],
    stats: { ap: 22, armor: 28, hp: 120 }, effectId: 'item_start_shield_ap', triggerCondition: '开战',
    stackRule: 'stackable', description: '开战获280护盾(持续6秒)，护盾存在或结束后额外+20法强。', color: '#60a5fa',
  },
  {
    id: 'resonance_orb', name: '魔抗震荡球', kind: 'crafted', recipe: ['arcane_crystal', 'ward_cloak'],
    stats: { ap: 22, mr: 30, hp: 140 }, effectId: 'item_aura_shred', triggerCondition: '光环(2格)',
    stackRule: 'unique_effect_only', description: '削弱周围2格敌人30%魔抗；敌人施法时对其造成75点魔法反震。', color: '#a855f7',
  },
  {
    id: 'ember_tome', name: '炽烬灼烧典', kind: 'crafted', recipe: ['arcane_crystal', 'blood_stone'],
    stats: { ap: 28, hp: 220 }, effectId: 'item_spell_burn', triggerCondition: '技能命中',
    stackRule: 'unique_effect_only', description: '技能命中附加5秒灼烧(每秒2%最大生命真伤)与40%重伤。', color: '#f97316',
  },
  {
    id: 'prism_gauntlet', name: '星耀法爆手', kind: 'crafted', recipe: ['arcane_crystal', 'keen_claw'],
    stats: { ap: 34, critChance: 0.35, critMult: 0.15 }, effectId: 'item_ability_crit', triggerCondition: '技能施放',
    stackRule: 'unique_effect_only', description: '+34法强，+35%暴击率，技能可以暴击。', color: '#38bdf8',
  },

  // --- spirit_spring (5 remaining pairs) ---
  {
    id: 'azure_chalice', name: '蔚蓝回响杯', kind: 'crafted', recipe: ['spirit_spring', 'spirit_spring'],
    stats: { startMana: 35, ap: 18 }, effectId: 'item_cast_refund', triggerCondition: '施法结束',
    stackRule: 'unique_effect_only', description: '施法后立即返还15点法力，击杀后3秒内伤害+12%。', color: '#0284c7',
  },
  {
    id: 'oath_bell', name: '守护誓言钟', kind: 'crafted', recipe: ['spirit_spring', 'iron_plate'],
    stats: { startMana: 30, armor: 28, hp: 120 }, effectId: 'item_low_hp_ally_shield', triggerCondition: '首次生命<=45%',
    stackRule: 'unique_effect_only', description: '携带者首次低于45%生命时，为自身与周围2格友军施加22%最大生命护盾并+20双抗。', color: '#64748b',
  },
  {
    id: 'serene_cowl', name: '澄明回蓝冠', kind: 'crafted', recipe: ['spirit_spring', 'ward_cloak'],
    stats: { startMana: 20, mr: 30, ap: 15 }, effectId: 'item_adaptive_mana', triggerCondition: '周期回蓝/承伤',
    stackRule: 'stackable', description: '前排(row<=1)每受击额外+4蓝与+25双抗；后排(row>=2)每3秒额外回复12法力。', color: '#818cf8',
  },
  {
    id: 'sanctuary_relic', name: '圣泉祈愿匣', kind: 'crafted', recipe: ['spirit_spring', 'blood_stone'],
    stats: { startMana: 20, hp: 280 }, effectId: 'item_aoe_heal', triggerCondition: '每5秒',
    stackRule: 'stackable', description: '每5秒治疗周围2格友军14%已损失生命值，并赋予8%群体减伤。', color: '#22c55e',
  },
  {
    id: 'fortune_gauntlet', name: '双生机遇手', kind: 'crafted', recipe: ['spirit_spring', 'keen_claw'],
    stats: { startMana: 15, critChance: 0.20, ad: 18, ap: 18, omnivamp: 0.14 }, effectId: 'item_fortune_dual', triggerCondition: '常驻',
    stackRule: 'stackable', description: '均衡强化双攻、暴击与+14%全能吸血，适合混伤或爆发刺客。', color: '#eab308',
  },

  // --- iron_plate (4 remaining pairs) ---
  {
    id: 'thorn_bastion', name: '棘刺反伤甲', kind: 'crafted', recipe: ['iron_plate', 'iron_plate'],
    stats: { armor: 65, hp: 160 }, effectId: 'item_thorns', triggerCondition: '受到攻击', icdSec: 1.5,
    stackRule: 'unique_effect_only', description: '降低受到的暴击额外伤害50%；每1.5秒受击对周围1格敌人反弹110魔法伤害。', color: '#94a3b8',
  },
  {
    id: 'bulwark_mantle', name: '孤军固守甲', kind: 'crafted', recipe: ['iron_plate', 'ward_cloak'],
    stats: { armor: 35, mr: 35, hp: 150 }, effectId: 'item_surrounded_dr', triggerCondition: '被多名敌人攻击',
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战专属] 每有1名敌人以自己为目标，获得+12双抗与+6%伤害减免(上限4层=+24%减伤)。', color: '#475569',
  },
  {
    id: 'sunfire_cuirass', name: '烈阳灼甲', kind: 'crafted', recipe: ['iron_plate', 'blood_stone'],
    stats: { armor: 30, hp: 320 }, effectId: 'item_sunfire_aura', triggerCondition: '每2秒(2格)', icdSec: 2.0,
    stackRule: 'unique_effect_only', description: '每2秒灼烧周围2格内1名敌人(4秒每秒2%最大生命真伤)并施加40%重伤。', color: '#f97316',
  },
  {
    id: 'ironheart_plate', name: '铁心坚盾', kind: 'crafted', recipe: ['iron_plate', 'keen_claw'],
    stats: { armor: 32, hp: 220, critChance: 0.15 }, effectId: 'item_ironheart_dr', triggerCondition: '生命>50%',
    stackRule: 'stackable', description: '生命值高于50%时获得15%全伤害减免，否则获得8%减免。', color: '#64748b',
  },

  // --- ward_cloak (3 remaining pairs) ---
  {
    id: 'dragon_ward_robe', name: '龙鳞圣袍', kind: 'crafted', recipe: ['ward_cloak', 'ward_cloak'],
    stats: { mr: 65, hp: 200 }, effectId: 'item_regen_hp', triggerCondition: '每2秒',
    stackRule: 'stackable', description: '+65魔抗，每2秒回复4%最大生命值。', color: '#a855f7',
  },
  {
    id: 'windstep_sash', name: '疾风解控带', kind: 'crafted', recipe: ['ward_cloak', 'blood_stone'],
    stats: { mr: 28, hp: 280, as: 0.12 }, effectId: 'item_cc_cleanse_shield', triggerCondition: '首次受到控制',
    stackRule: 'unique_effect_only', meleeFocused: true,
    description: '[近战专属] 首次受到眩晕/沉默/缴械时立即免疫并获得4秒免控与+20%攻速。', color: '#06b6d4',
  },
  {
    id: 'quicksilver_veil', name: '水银迅捷披风', kind: 'crafted', recipe: ['ward_cloak', 'keen_claw'],
    stats: { mr: 25, critChance: 0.25, as: 0.20 }, effectId: 'item_start_cc_immune', triggerCondition: '开战前10秒',
    stackRule: 'unique_effect_only', description: '开战前10秒完全免疫控制，且每2秒获得+4%攻速。', color: '#67e8f9',
  },

  // --- blood_stone (2 remaining pairs) ---
  {
    id: 'heart_of_monolith', name: '巨石之心', kind: 'crafted', recipe: ['blood_stone', 'blood_stone'],
    stats: { hp: 680 }, effectId: 'item_monolith_hp', triggerCondition: '常驻',
    stackRule: 'stackable', description: '+680最大生命值，且额外获得+8%最大生命值加成。', color: '#dc2626',
  },
  {
    id: 'breaker_flail', name: '破盾战锤', kind: 'crafted', recipe: ['blood_stone', 'keen_claw'],
    stats: { hp: 220, critChance: 0.25, as: 0.15, damageAmp: 0.08 }, effectId: 'item_shield_breaker', triggerCondition: '攻击有护盾敌人',
    stackRule: 'stackable', description: '攻击拥有护盾的敌人后3秒内伤害额外+20%。', color: '#ef4444',
  },

  // --- keen_claw (1 remaining pair) ---
  {
    id: 'phantom_gloves', name: '幻影秘宝手套', kind: 'crafted', recipe: ['keen_claw', 'keen_claw'],
    stats: { critChance: 0.40, critMult: 0.20, ad: 18, ap: 18, as: 0.15 }, effectId: 'item_phantom_versatile', triggerCondition: '常驻',
    stackRule: 'unique_per_unit', description: '高额全能暴击输出装：+40%暴击率、+20%爆伤、+18双攻与+15%攻速。', color: '#10b981',
  },
];

export const EMBLEM_ITEMS: ItemDefinition[] = [
  { id: 'emblem_crimson_empire', name: '赤锋帝国纹章', kind: 'emblem', grantsTrait: 'crimson_empire', stats: { hp: 160, ad: 12 }, stackRule: 'unique_per_unit', description: '携带者获得【赤锋帝国】阵营羁绊(可借此达成8赤锋)。', color: '#e11d48' },
  { id: 'emblem_astral_council', name: '星环议会纹章', kind: 'emblem', grantsTrait: 'astral_council', stats: { ap: 18, startMana: 15 }, stackRule: 'unique_per_unit', description: '携带者获得【星环议会】阵营羁绊。', color: '#38bdf8' },
  { id: 'emblem_emerald_grove', name: '翡翠森域纹章', kind: 'emblem', grantsTrait: 'emerald_grove', stats: { hp: 200 }, stackRule: 'unique_per_unit', description: '携带者获得【翡翠森域】阵营羁绊。', color: '#10b981' },
  { id: 'emblem_night_pact', name: '夜幕契约纹章', kind: 'emblem', grantsTrait: 'night_pact', stats: { critChance: 0.15, ad: 12 }, stackRule: 'unique_per_unit', description: '携带者获得【夜幕契约】阵营羁绊。', color: '#a855f7' },
  { id: 'emblem_clockwork_forge', name: '铸械工坊纹章', kind: 'emblem', grantsTrait: 'clockwork_forge', stats: { armor: 20, mr: 20 }, stackRule: 'unique_per_unit', description: '携带者获得【铸械工坊】阵营羁绊。', color: '#f59e0b' },
  { id: 'emblem_sky_hunters', name: '苍穹猎团纹章', kind: 'emblem', grantsTrait: 'sky_hunters', stats: { as: 0.18 }, stackRule: 'unique_per_unit', description: '携带者获得【苍穹猎团】阵营羁绊。', color: '#06b6d4' },
  { id: 'emblem_nether_court', name: '幽冥王庭纹章', kind: 'emblem', grantsTrait: 'nether_court', stats: { hp: 150, ap: 15 }, stackRule: 'unique_per_unit', description: '携带者获得【幽冥王庭】阵营羁绊。', color: '#6366f1' },
  { id: 'emblem_blademaster', name: '剑士职业徽章', kind: 'emblem', grantsTrait: 'blademaster', stats: { as: 0.15, ad: 10 }, stackRule: 'unique_per_unit', description: '携带者获得【剑士】职业羁绊。', color: '#f97316' },
  { id: 'emblem_vanguard', name: '重卫职业徽章', kind: 'emblem', grantsTrait: 'vanguard', stats: { armor: 25 }, stackRule: 'unique_per_unit', description: '携带者获得【重卫】职业羁绊。', color: '#64748b' },
  { id: 'emblem_mage', name: '法师职业徽章', kind: 'emblem', grantsTrait: 'mage', stats: { ap: 20 }, stackRule: 'unique_per_unit', description: '携带者获得【法师】职业羁绊。', color: '#3b82f6' },
];

export const CONSUMABLE_ITEMS: ItemDefinition[] = [
  { id: 'item_remover', name: '装备拆卸器', kind: 'consumable', stats: {}, stackRule: 'stackable', description: '对友方棋子使用，将其身上全部装备无损卸回装备栏。', color: '#38bdf8' },
  { id: 'item_reforger', name: '装备重铸器', kind: 'consumable', stats: {}, stackRule: 'stackable', description: '对友方棋子使用，将其装备卸下并随机重铸为同品阶的其他装备。', color: '#f59e0b' },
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
