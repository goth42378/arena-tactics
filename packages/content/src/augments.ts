import type { AugmentDefinition, PlayerStateInternal } from '@arena/shared';

/**
 * 36 Mythological Augments (天命神通) for 《弈境：封神西游》:
 *  - 12 Economy Augments
 *  - 12 Combat Augments
 *  - 12 Trait / Build / Emblem Augments
 */
export const AUGMENTS: AugmentDefinition[] = [
  // ==================== 12 Economy Augments ====================
  { id: 'aug_compound_interest', name: '聚宝生息', tier: 2, category: 'economy', description: '利息上限由5金币提高至7金币，立即获得4金币。', params: { maxInterestBonus: 2, immediateGold: 4 } },
  { id: 'aug_long_termism', name: '静心悟道', tier: 2, category: 'economy', description: '每连续2个回合未主动刷新商店，额外获得4点经验值。', params: { noRollInterval: 2, bonusXp: 4 } },
  { id: 'aug_venture_capital', name: '天庭借贷', tier: 2, category: 'economy', description: '立即获得18金币，但接下来的4个常规经济回合基础收入减少2金币。', params: { immediateGold: 18, penaltyRounds: 4, incomePenalty: 2 } },
  { id: 'aug_clearance_sale', name: '仙市折扣', tier: 1, category: 'economy', description: '每回合首次主动刷新商店仅需1金币(原价2金币)。', params: { firstRollDiscount: 1 } },
  { id: 'aug_royal_treasury', name: '龙宫宝库', tier: 1, category: 'economy', description: '立即获得10金币与1件随机灵材散件。', params: { immediateGold: 10, randomComponents: 1 } },
  { id: 'aug_expedition_supply', name: '西行盘缠', tier: 2, category: 'economy', description: '立即获得10点经验值与4金币。', params: { immediateXp: 10, immediateGold: 4 } },
  { id: 'aug_auction_patron', name: '仙宝阁贵宾', tier: 2, category: 'economy', description: '在公共拍卖中每次成功拍下法宝，返还2金币(最低实付1金币)；立即+5金币。', params: { auctionRebate: 2, immediateGold: 5 } },
  { id: 'aug_golden_ledger', name: '财神金账', tier: 3, category: 'economy', description: '利息上限+3(至8金币)，并立即获得12金币。', params: { maxInterestBonus: 3, immediateGold: 12 } },
  { id: 'aug_forge_windfall', name: '兜率炼宝', tier: 2, category: 'economy', description: '立即获得2件随机灵材散件与1个炼宝炉。', params: { randomComponents: 2, grantsReforger: 1 } },
  { id: 'aug_veteran_pension', name: '化险为夷', tier: 1, category: 'economy', description: '每当玩家战斗失利，额外获得2金币安慰金。', params: { lossBonusGold: 2 } },
  { id: 'aug_conqueror_bounty', name: '封神功勋', tier: 2, category: 'economy', description: '每次玩家战斗获胜额外+1金币与+1经验值。', params: { winBonusGold: 1, winBonusXp: 1 } },
  { id: 'aug_rapid_mobilize', name: '点将封神', tier: 3, category: 'economy', description: '立即获得18点经验值与1件随机神兵成装。', params: { immediateXp: 18, randomCrafted: 1 } },

  // ==================== 12 Combat Augments ====================
  { id: 'aug_close_quarters', name: '短兵相接', tier: 2, category: 'combat', description: '近战单位(射程1)首次接敌获得35%控制抗性与160护盾(持续5秒)。', params: { meleeCcResist: 0.35, meleeShield: 160 } },
  { id: 'aug_last_stand', name: '斗战胜佛', tier: 2, category: 'combat', description: '玩家生命值每低于100点10点，全体棋子+3%攻击力、+3法强与+2.5%攻速。', params: { adPer10MissingHp: 0.03, apPer10MissingHp: 3, asPer10MissingHp: 0.025 } },
  { id: 'aug_field_medic', name: '瑶池甘露', tier: 1, category: 'combat', description: '前排单位(row<=1)每4秒回复7%最大生命值。', params: { frontHealPct: 0.07, intervalSec: 4 } },
  { id: 'aug_blood_frenzy', name: '嗜血妖煞', tier: 2, category: 'combat', description: '全体友军获得+12%全能吸血，生命低于50%时翻倍为24%。', params: { baseOmnivamp: 0.12 } },
  { id: 'aug_iron_phalanx', name: '金刚护法', tier: 1, category: 'combat', description: '全体友军+18护甲与+18魔抗，前排额外+100生命。', params: { teamArmor: 18, teamMr: 18, frontHp: 100 } },
  { id: 'aug_arcane_surge', name: '仙灵涌动', tier: 2, category: 'combat', description: '全体友军开战+15初始法力值与+18法术强度。', params: { startMana: 15, teamAp: 18 } },
  { id: 'aug_keen_focus', name: '火眼金睛', tier: 1, category: 'combat', description: '全体友军+18%攻击速度与+10%暴击率。', params: { teamAs: 0.18, teamCrit: 0.10 } },
  { id: 'aug_titan_vitality', name: '法天象地', tier: 3, category: 'combat', description: '全体友军获得+16%最大生命值与+12%全伤害增幅。', params: { teamHpPct: 0.16, teamDmgAmp: 0.12 } },
  { id: 'aug_first_strike', name: '大闹天宫', tier: 2, category: 'combat', description: '开战前8秒，全体友军+22%伤害增幅与+15%攻速。', params: { earlyDmgAmp: 0.22, earlyAs: 0.15, durationSec: 8 } },
  { id: 'aug_unyielding_will', name: '莲花化身', tier: 2, category: 'combat', description: '全体友军获得25%控制抗性，且免疫重伤效果减半。', params: { teamCcResist: 0.25 } },
  { id: 'aug_lethal_tempo', name: '七十二变', tier: 3, category: 'combat', description: '每次普通攻击叠加+3%攻速与+2%伤害(上限12层)。', params: { asPerAttack: 0.03, dmgPerAttack: 0.02, maxStacks: 12 } },
  { id: 'aug_aegis_blessing', name: '佛光普照', tier: 1, category: 'combat', description: '开战为全体友军提供180点护盾(持续6秒)。', params: { startShield: 180 } },

  // ==================== 12 Trait / Build / Emblem Augments ====================
  { id: 'aug_lone_wolf', name: '散修大能', tier: 2, category: 'trait_build', description: '未激活自身阵营羁绊的友方棋子获得+25%最大生命值与+25%攻击速度。', params: { loneHpPct: 0.25, loneAs: 0.25 } },
  { id: 'aug_low_cost_miracle', name: '凡胎成圣', tier: 2, category: 'trait_build', description: '我方所有1费与2费三星棋子获得+38%最大生命、+38%攻击力与+38法强。', params: { hpPct: 0.38, adPct: 0.38, apBonus: 38 } },
  { id: 'aug_dual_crimson', name: '阵营令牌：花果齐天', tier: 3, category: 'trait_build', grantsTraitEmblem: 'crimson_empire', description: '立即获得1枚【花果齐天令】与1件随机灵材。', params: { randomComponents: 1 } },
  { id: 'aug_dual_astral', name: '阵营令牌：昆仑仙庭', tier: 3, category: 'trait_build', grantsTraitEmblem: 'astral_council', description: '立即获得1枚【昆仑仙门印】与1件随机灵材。', params: { randomComponents: 1 } },
  { id: 'aug_dual_emerald', name: '阵营令牌：四海灵林', tier: 3, category: 'trait_build', grantsTraitEmblem: 'emerald_grove', description: '立即获得1枚【四海灵林珠】与1件随机灵材。', params: { randomComponents: 1 } },
  { id: 'aug_dual_night', name: '阵营令牌：狮驼魔域', tier: 3, category: 'trait_build', grantsTraitEmblem: 'night_pact', description: '立即获得1枚【狮驼魔域令】与1件随机灵材。', params: { randomComponents: 1 } },
  { id: 'aug_dual_clockwork', name: '阵营令牌：墨家天工', tier: 3, category: 'trait_build', grantsTraitEmblem: 'clockwork_forge', description: '立即获得1枚【墨家天工枢】与1件随机灵材。', params: { randomComponents: 1 } },
  { id: 'aug_dual_sky', name: '阵营令牌：天庭神将', tier: 2, category: 'trait_build', grantsTraitEmblem: 'sky_hunters', description: '立即获得1枚【天庭神将符】与4金币。', params: { immediateGold: 4 } },
  { id: 'aug_dual_nether', name: '阵营令牌：幽冥地府', tier: 2, category: 'trait_build', grantsTraitEmblem: 'nether_court', description: '立即获得1枚【幽冥地府牒】与4金币。', params: { immediateGold: 4 } },
  { id: 'aug_united_banners', name: '三界同盟', tier: 2, category: 'trait_build', description: '每激活1个羁绊(阵营或职业)，全体友军获得+4攻击力、+4法强与+35生命值。', params: { adPerTrait: 4, apPerTrait: 4, hpPerTrait: 35 } },
  { id: 'aug_master_armory', name: '百宝法库', tier: 2, category: 'trait_build', description: '每装备1件成装，携带者额外获得+85生命值与+8%攻速；立即获1解宝符。', params: { hpPerCrafted: 85, asPerCrafted: 0.08, grantsRemover: 1 } },
  { id: 'aug_guild_charter', name: '财神敕书', tier: 2, category: 'trait_build', requiresFaction: 'gold_sail_guild', description: '立即获得6点财神宝阁财气与6金币，且每次获胜额外+1财气。', params: { immediateCargo: 6, immediateGold: 6, extraWinCargo: 1 } },
];

export const AUGMENT_BY_ID: Record<string, AugmentDefinition> = Object.fromEntries(
  AUGMENTS.map((a) => [a.id, a])
);

/**
 * Eligibility filter: avoids completely dead/unusable augments for the player's current board & stage.
 */
export function isAugmentEligible(aug: AugmentDefinition, player: PlayerStateInternal, stage: number): boolean {
  if (player.augments.includes(aug.id)) return false;
  if (aug.requiresFaction) {
    const cnt = player.activeTraits[aug.requiresFaction] ?? 0;
    if (cnt === 0 && stage >= 3) return false;
  }
  if (aug.id === 'aug_venture_capital' && stage >= 4 && player.hp < 35) return false;
  if (aug.id === 'aug_low_cost_miracle' && stage >= 4) {
    const lowUnits = [...player.board, ...player.bench].filter((u) => u.star >= 2);
    if (lowUnits.length === 0) return false;
  }
  return true;
}
