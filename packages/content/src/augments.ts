import type { AugmentDefinition, PlayerStateInternal } from '@arena/shared';

/**
 * 36 Original Augments for Season 1:
 *  - 12 Economy Augments
 *  - 12 Combat Augments
 *  - 12 Trait / Build / Emblem Augments
 */
export const AUGMENTS: AugmentDefinition[] = [
  // ==================== 12 Economy Augments ====================
  { id: 'aug_compound_interest', name: '复利投资', tier: 2, category: 'economy', description: '利息上限由5金币提高至7金币，立即获得4金币。', params: { maxInterestBonus: 2, immediateGold: 4 } },
  { id: 'aug_long_termism', name: '长期主义', tier: 2, category: 'economy', description: '每连续2个回合未主动刷新商店，额外获得4点经验值。', params: { noRollInterval: 2, bonusXp: 4 } },
  { id: 'aug_venture_capital', name: '风险资本', tier: 2, category: 'economy', description: '立即获得18金币，但接下来的4个常规经济回合基础收入减少2金币。', params: { immediateGold: 18, penaltyRounds: 4, incomePenalty: 2 } },
  { id: 'aug_clearance_sale', name: '清仓折扣', tier: 1, category: 'economy', description: '每回合首次主动刷新商店仅需1金币(原价2金币)。', params: { firstRollDiscount: 1 } },
  { id: 'aug_royal_treasury', name: '王室国库', tier: 1, category: 'economy', description: '立即获得10金币与1件随机基础散件。', params: { immediateGold: 10, randomComponents: 1 } },
  { id: 'aug_expedition_supply', name: '远征补给', tier: 2, category: 'economy', description: '立即获得10点经验值与4金币。', params: { immediateXp: 10, immediateGold: 4 } },
  { id: 'aug_auction_patron', name: '拍卖行贵宾', tier: 2, category: 'economy', description: '在公共拍卖中每次成功拍下商品，返还2金币(最低实付1金币)；立即+5金币。', params: { auctionRebate: 2, immediateGold: 5 } },
  { id: 'aug_golden_ledger', name: '黄金账簿', tier: 3, category: 'economy', description: '利息上限+3(至8金币)，并立即获得12金币。', params: { maxInterestBonus: 3, immediateGold: 12 } },
  { id: 'aug_forge_windfall', name: '铁匠横财', tier: 2, category: 'economy', description: '立即获得2件随机基础散件与1个装备重铸器。', params: { randomComponents: 2, grantsReforger: 1 } },
  { id: 'aug_veteran_pension', name: '老兵抚恤', tier: 1, category: 'economy', description: '每当玩家战斗失利，额外获得2金币安慰金。', params: { lossBonusGold: 2 } },
  { id: 'aug_conqueror_bounty', name: '胜者赏金', tier: 2, category: 'economy', description: '每次玩家战斗获胜额外+1金币与+1经验值。', params: { winBonusGold: 1, winBonusXp: 1 } },
  { id: 'aug_rapid_mobilize', name: '迅速动员', tier: 3, category: 'economy', description: '立即获得18点经验值与1件随机成装。', params: { immediateXp: 18, randomCrafted: 1 } },

  // ==================== 12 Combat Augments ====================
  { id: 'aug_close_quarters', name: '狭路相逢', tier: 2, category: 'combat', description: '近战单位(射程1)首次接敌获得35%控制抗性与160护盾(持续5秒)。', params: { meleeCcResist: 0.35, meleeShield: 160 } },
  { id: 'aug_last_stand', name: '背水一战', tier: 2, category: 'combat', description: '玩家生命值每低于100点10点，全体棋子+3%攻击力、+3法强与+2.5%攻速。', params: { adPer10MissingHp: 0.03, apPer10MissingHp: 3, asPer10MissingHp: 0.025 } },
  { id: 'aug_field_medic', name: '战地医疗', tier: 1, category: 'combat', description: '前排单位(row<=1)每4秒回复7%最大生命值。', params: { frontHealPct: 0.07, intervalSec: 4 } },
  { id: 'aug_blood_frenzy', name: '嗜血狂热', tier: 2, category: 'combat', description: '全体友军获得+12%全能吸血，生命低于50%时翻倍为24%。', params: { baseOmnivamp: 0.12 } },
  { id: 'aug_iron_phalanx', name: '钢铁方阵', tier: 1, category: 'combat', description: '全体友军+18护甲与+18魔抗，前排额外+100生命。', params: { teamArmor: 18, teamMr: 18, frontHp: 100 } },
  { id: 'aug_arcane_surge', name: '奥术涌动', tier: 2, category: 'combat', description: '全体友军开战+15初始法力值与+18法术强度。', params: { startMana: 15, teamAp: 18 } },
  { id: 'aug_keen_focus', name: '精准聚焦', tier: 1, category: 'combat', description: '全体友军+18%攻击速度与+10%暴击率。', params: { teamAs: 0.18, teamCrit: 0.10 } },
  { id: 'aug_titan_vitality', name: '泰坦体魄', tier: 3, category: 'combat', description: '全体友军获得+16%最大生命值与+12%全伤害增幅。', params: { teamHpPct: 0.16, teamDmgAmp: 0.12 } },
  { id: 'aug_first_strike', name: '先发制人', tier: 2, category: 'combat', description: '开战前8秒，全体友军+22%伤害增幅与+15%攻速。', params: { earlyDmgAmp: 0.22, earlyAs: 0.15, durationSec: 8 } },
  { id: 'aug_unyielding_will', name: '不屈意志', tier: 2, category: 'combat', description: '全体友军获得25%控制抗性，且免疫重伤效果减半。', params: { teamCcResist: 0.25 } },
  { id: 'aug_lethal_tempo', name: '致命节奏', tier: 3, category: 'combat', description: '每次普通攻击叠加+3%攻速与+2%伤害(上限12层)。', params: { asPerAttack: 0.03, dmgPerAttack: 0.02, maxStacks: 12 } },
  { id: 'aug_aegis_blessing', name: '圣盾祝福', tier: 1, category: 'combat', description: '开战为全体友军提供180点护盾(持续6秒)。', params: { startShield: 180 } },

  // ==================== 12 Trait / Build / Emblem Augments ====================
  { id: 'aug_lone_wolf', name: '独行侠', tier: 2, category: 'trait_build', description: '未激活自身阵营羁绊的友方棋子获得+25%最大生命值与+25%攻击速度。', params: { loneHpPct: 0.25, loneAs: 0.25 } },
  { id: 'aug_low_cost_miracle', name: '低费奇迹', tier: 2, category: 'trait_build', description: '我方所有1费与2费三星棋子获得+38%最大生命、+38%攻击力与+38法强。', params: { hpPct: 0.38, adPct: 0.38, apBonus: 38 } },
  { id: 'aug_dual_crimson', name: '双重身份：赤锋', tier: 3, category: 'trait_build', grantsTraitEmblem: 'crimson_empire', description: '立即获得1枚【赤锋帝国纹章】与1件随机散件。', params: { randomComponents: 1 } },
  { id: 'aug_dual_astral', name: '双重身份：星环', tier: 3, category: 'trait_build', grantsTraitEmblem: 'astral_council', description: '立即获得1枚【星环议会纹章】与1件随机散件。', params: { randomComponents: 1 } },
  { id: 'aug_dual_emerald', name: '双重身份：翡翠', tier: 3, category: 'trait_build', grantsTraitEmblem: 'emerald_grove', description: '立即获得1枚【翡翠森域纹章】与1件随机散件。', params: { randomComponents: 1 } },
  { id: 'aug_dual_night', name: '双重身份：夜幕', tier: 3, category: 'trait_build', grantsTraitEmblem: 'night_pact', description: '立即获得1枚【夜幕契约纹章】与1件随机散件。', params: { randomComponents: 1 } },
  { id: 'aug_dual_clockwork', name: '双重身份：铸械', tier: 3, category: 'trait_build', grantsTraitEmblem: 'clockwork_forge', description: '立即获得1枚【铸械工坊纹章】与1件随机散件。', params: { randomComponents: 1 } },
  { id: 'aug_dual_sky', name: '双重身份：苍穹', tier: 2, category: 'trait_build', grantsTraitEmblem: 'sky_hunters', description: '立即获得1枚【苍穹猎团纹章】与4金币。', params: { immediateGold: 4 } },
  { id: 'aug_dual_nether', name: '双重身份：幽冥', tier: 2, category: 'trait_build', grantsTraitEmblem: 'nether_court', description: '立即获得1枚【幽冥王庭纹章】与4金币。', params: { immediateGold: 4 } },
  { id: 'aug_united_banners', name: '诸王同盟', tier: 2, category: 'trait_build', description: '每激活1个羁绊(阵营或职业)，全体友军获得+4攻击力、+4法强与+35生命值。', params: { adPerTrait: 4, apPerTrait: 4, hpPerTrait: 35 } },
  { id: 'aug_master_armory', name: '大师军械库', tier: 2, category: 'trait_build', description: '每装备1件成装，携带者额外获得+85生命值与+8%攻速；立即获1拆卸器。', params: { hpPerCrafted: 85, asPerCrafted: 0.08, grantsRemover: 1 } },
  { id: 'aug_guild_charter', name: '商会特许状', tier: 2, category: 'trait_build', requiresFaction: 'gold_sail_guild', description: '立即获得6点商会货物与6金币，且每次获胜额外+1货物。', params: { immediateCargo: 6, immediateGold: 6, extraWinCargo: 1 } },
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
