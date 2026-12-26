import type { ClassId, FactionId, TraitDefinition, TraitId } from '@arena/shared';

export const FACTION_TRAITS: TraitDefinition[] = [
  {
    id: 'crimson_empire',
    name: '花果齐天',
    kind: 'faction',
    color: '#e11d48',
    description: '花果齐天棋子通过普攻与受击(0.5秒冷却)积累斗志，每层+2%攻速与+1%伤害增幅。战斗结束清空。',
    breakpoints: [
      { count: 2, summary: '开启齐天斗志(上限10层)；首次接敌获10%最大生命护盾', params: { maxStacks: 10, contactShieldPct: 0.10, omnivampAtMax: 0, ccResistAtMax: 0, startFull: 0, cheatDeath: 0 } },
      { count: 4, summary: '首次接敌护盾18%；满斗志获12%全能吸血', params: { maxStacks: 10, contactShieldPct: 0.18, omnivampAtMax: 0.12, ccResistAtMax: 0, startFull: 0, cheatDeath: 0 } },
      { count: 6, summary: '首次接敌护盾30%；上限18层；满层获18%吸血与35%免控抗性', params: { maxStacks: 18, contactShieldPct: 0.30, omnivampAtMax: 0.18, ccResistAtMax: 0.35, startFull: 0, cheatDeath: 0 } },
      { count: 8, summary: '开局满斗志(18层)；首次低于30%血触发金刚不坏2秒无敌并回30%血', params: { maxStacks: 18, contactShieldPct: 0.32, omnivampAtMax: 0.22, ccResistAtMax: 0.40, startFull: 1, cheatDeath: 1, healPct: 0.30, invulnSec: 2.0 } },
    ],
  },
  {
    id: 'astral_council',
    name: '昆仑仙庭',
    kind: 'faction',
    color: '#38bdf8',
    description: '昆仑仙庭棋子施法为其他昆仑友军回蓝并积蓄仙灵，达标后向敌方最密集区降下九霄天劫(不二次触发被动)。',
    breakpoints: [
      { count: 2, summary: '施法为其他昆仑友军回4蓝', params: { manaShare: 4, starfallCasts: 0, starfallDmg: 0 } },
      { count: 4, summary: '回6蓝；每累计5次施法降下九霄天劫(320法伤)', params: { manaShare: 6, starfallCasts: 5, starfallDmg: 320 } },
      { count: 6, summary: '回8蓝；每累计4次施法降下封神天劫(540法伤+1.2秒眩晕)', params: { manaShare: 8, starfallCasts: 4, starfallDmg: 540, stunSec: 1.2 } },
    ],
  },
  {
    id: 'emerald_grove',
    name: '四海灵林',
    kind: 'faction',
    color: '#10b981',
    description: '战斗中周期性受仙林甘露滋养，回复生命并成长双攻与生命，至多6层，战后重置。',
    breakpoints: [
      { count: 2, summary: '每4秒回复5%最大生命，+3%攻击与法强(最多6层)', params: { intervalSec: 4, healPct: 0.05, statPct: 0.03, maxHpPct: 0, maxStacks: 6 } },
      { count: 4, summary: '每4秒回复9%最大生命，+7%攻击与法强(最多6层)', params: { intervalSec: 4, healPct: 0.09, statPct: 0.07, maxHpPct: 0, maxStacks: 6 } },
      { count: 6, summary: '每3秒回复12%最大生命，+10%攻击法强与+8%最大生命(最多6层)', params: { intervalSec: 3, healPct: 0.12, statPct: 0.10, maxHpPct: 0.08, maxStacks: 6 } },
    ],
  },
  {
    id: 'night_pact',
    name: '狮驼魔域',
    kind: 'faction',
    color: '#a855f7',
    description: '锁定敌方生命比例最低(相同时取有效生命最低)单位为猎物，狮驼群妖对其造成额外嗜血伤害。',
    breakpoints: [
      { count: 2, summary: '对猎物伤害+28%，猎物阵亡自动重标下一名残血敌军', params: { preyDmgAmp: 0.28, killHealPct: 0, killAsBonus: 0, killDodge: 0, remark: 1 } },
      { count: 3, summary: '对猎物+42%；猎物阵亡时参与者回22%生命', params: { preyDmgAmp: 0.42, killHealPct: 0.22, killAsBonus: 0, killDodge: 0, remark: 1 } },
      { count: 5, summary: '对猎物+62%；击杀回28%血并获4秒+48%攻速与38%闪避且重标猎物', params: { preyDmgAmp: 0.62, killHealPct: 0.28, killAsBonus: 0.48, killDodge: 0.38, remark: 1 } },
    ],
  },
  {
    id: 'clockwork_forge',
    name: '墨家天工',
    kind: 'faction',
    color: '#f59e0b',
    description: '召唤不占人口的墨家机关兽(机关玄武/连弩朱雀/八卦灵枢)，属性随墨家总星级成长，备战期可切换摆位。',
    breakpoints: [
      { count: 2, summary: '召唤基础机关造物(系数1.0)', params: { tier: 1, statMult: 1.0 } },
      { count: 3, summary: '强化机关造物(系数1.50)并解锁进阶神通', params: { tier: 2, statMult: 1.50 } },
      { count: 5, summary: '终极神工机关(系数2.25)与全面强化神通', params: { tier: 3, statMult: 2.25 } },
    ],
  },
  {
    id: 'sky_hunters',
    name: '天庭神将',
    kind: 'faction',
    color: '#06b6d4',
    description: '依据与目标的六边形距离获得天威增伤(最多5层)，高档持续锁敌叠加破甲。',
    breakpoints: [
      { count: 2, summary: '每距目标1格伤害+6%(最多5层=+30%)', params: { dmgPerHex: 0.06, maxHexStacks: 5, focusShredPerHit: 0, maxFocusShred: 0 } },
      { count: 4, summary: '每格+10%(最多50%)；连续攻击同目标每次+8%破甲(最多40%)', params: { dmgPerHex: 0.10, maxHexStacks: 5, focusShredPerHit: 0.08, maxFocusShred: 0.40 } },
    ],
  },
  {
    id: 'nether_court',
    name: '幽冥地府',
    kind: 'faction',
    color: '#6366f1',
    description: '友方非召唤物首次阵亡增强地府单位；4地府使地府神鬼首次死亡3秒后以48%血还魂复生一次(不重复)。',
    breakpoints: [
      { count: 2, summary: '每名友军首死为地府单位+6双攻与+5双抗', params: { deathAdAp: 6, deathResist: 5, revive: 0, reviveHpPct: 0, reviveDelaySec: 3 } },
      { count: 4, summary: '每名友军首死+14双攻与+10双抗；地府首死3秒后48%血还魂复生一次', params: { deathAdAp: 14, deathResist: 10, revive: 1, reviveHpPct: 0.48, reviveDelaySec: 3 } },
    ],
  },
  {
    id: 'gold_sail_guild',
    name: '财神宝阁',
    kind: 'faction',
    color: '#eab308',
    description: '参与玩家战斗在聚宝盆积累财气，可随时按4/8/12/18/26/36档兑换金币、神兵法宝、五费传说或天命神通。',
    breakpoints: [
      { count: 2, summary: 'PvP 胜+1财气 / 负+2财气', params: { winCargo: 1, lossCargo: 2 } },
      { count: 3, summary: 'PvP 胜+2财气 / 负+3财气', params: { winCargo: 2, lossCargo: 3 } },
    ],
  },
];

export const CLASS_TRAITS: TraitDefinition[] = [
  {
    id: 'vanguard',
    name: '金刚',
    kind: 'class',
    color: '#64748b',
    description: '金刚单位获得高额护甲与法抗，高档获得金刚不坏减伤。',
    breakpoints: [
      { count: 2, summary: '+16护甲与魔抗', params: { armor: 16, mr: 16, dmgReduction: 0 } },
      { count: 4, summary: '+44护甲与魔抗', params: { armor: 44, mr: 44, dmgReduction: 0 } },
      { count: 6, summary: '+88护甲与魔抗，18%全伤害减免', params: { armor: 88, mr: 88, dmgReduction: 0.18 } },
    ],
  },
  {
    id: 'brawler',
    name: '力士',
    kind: 'class',
    color: '#dc2626',
    description: '力士单位获得额外百分比最大生命值。',
    breakpoints: [
      { count: 2, summary: '+20%最大生命值', params: { hpPct: 0.20 } },
      { count: 4, summary: '+48%最大生命值', params: { hpPct: 0.48 } },
      { count: 6, summary: '+80%最大生命值', params: { hpPct: 0.80 } },
    ],
  },
  {
    id: 'blademaster',
    name: '武圣',
    kind: 'class',
    color: '#f97316',
    description: '武圣获得攻击速度与全能吸血。',
    breakpoints: [
      { count: 2, summary: '+24%攻速，+8%全能吸血', params: { asBonus: 0.24, omnivamp: 0.08 } },
      { count: 4, summary: '+58%攻速，+18%全能吸血', params: { asBonus: 0.58, omnivamp: 0.18 } },
      { count: 6, summary: '+95%攻速，+28%全能吸血', params: { asBonus: 0.95, omnivamp: 0.28 } },
    ],
  },
  {
    id: 'ranger',
    name: '神射',
    kind: 'class',
    color: '#14b8a6',
    description: '神射提升攻击速度并在周期性攻击时触发追加神箭/法光。',
    breakpoints: [
      { count: 2, summary: '+18%攻速', params: { asBonus: 0.18, extraShotEvery: 0 } },
      { count: 4, summary: '+36%攻速，每第4次攻击追加一次射击(95%伤害)', params: { asBonus: 0.36, extraShotEvery: 4, extraShotMult: 0.95 } },
      { count: 6, summary: '+56%攻速，每第3次攻击追加一次射击(112%伤害)', params: { asBonus: 0.56, extraShotEvery: 3, extraShotMult: 1.12 } },
    ],
  },
  {
    id: 'mage',
    name: '仙法',
    kind: 'class',
    color: '#3b82f6',
    description: '仙法获得额外法术强度。',
    breakpoints: [
      { count: 2, summary: '+18法强', params: { ap: 18 } },
      { count: 4, summary: '+38法强', params: { ap: 38 } },
      { count: 6, summary: '+92法强', params: { ap: 92 } },
    ],
  },
  {
    id: 'shadowblade',
    name: '魅影',
    kind: 'class',
    color: '#9333ea',
    description: '魅影获得暴击率、暴击伤害并在高档击杀加速。',
    breakpoints: [
      { count: 2, summary: '+25%暴击率，+12%暴击伤害', params: { critChance: 0.25, critMult: 0.12, killAsBonus: 0 } },
      { count: 4, summary: '+45%暴击率，+38%暴击伤害', params: { critChance: 0.45, critMult: 0.38, killAsBonus: 0 } },
      { count: 6, summary: '+65%暴击率，+60%暴击伤害，击杀获4秒+45%攻速', params: { critChance: 0.65, critMult: 0.60, killAsBonus: 0.45 } },
    ],
  },
  {
    id: 'priest',
    name: '济世',
    kind: 'class',
    color: '#22c55e',
    description: '增强治疗与护盾效果，高档为全队提供慈悲甘露周期恢复。',
    breakpoints: [
      { count: 2, summary: '治疗与护盾效果+14%', params: { healShieldAmp: 0.14, teamHealIntervalSec: 0, teamHealPct: 0 } },
      { count: 4, summary: '治疗与护盾+28%，每5秒全队恢复4%最大生命', params: { healShieldAmp: 0.28, teamHealIntervalSec: 5, teamHealPct: 0.04 } },
      { count: 6, summary: '治疗与护盾+50%，每4秒全队恢复7.5%最大生命', params: { healShieldAmp: 0.50, teamHealIntervalSec: 4, teamHealPct: 0.075 } },
    ],
  },
  {
    id: 'warlock',
    name: '咒师',
    kind: 'class',
    color: '#c026d3',
    description: '延长施加的负面状态持续时间，高档施法破除目标护甲与魔抗。',
    breakpoints: [
      { count: 2, summary: '负面状态持续时间+12%', params: { debuffDurAmp: 0.12, shredPct: 0, shredDurSec: 0 } },
      { count: 4, summary: '负面持续+25%；施法削弱目标22%双抗4秒', params: { debuffDurAmp: 0.25, shredPct: 0.22, shredDurSec: 4 } },
      { count: 6, summary: '负面持续+40%；施法削弱目标35%双抗5秒', params: { debuffDurAmp: 0.40, shredPct: 0.35, shredDurSec: 5 } },
    ],
  },
];

export const ALL_TRAITS: TraitDefinition[] = [...FACTION_TRAITS, ...CLASS_TRAITS];

export const TRAIT_BY_ID: Record<TraitId, TraitDefinition> = Object.fromEntries(
  ALL_TRAITS.map((t) => [t.id, t])
) as Record<TraitId, TraitDefinition>;

export const FACTION_IDS: FactionId[] = FACTION_TRAITS.map((t) => t.id as FactionId);
export const CLASS_IDS: ClassId[] = CLASS_TRAITS.map((t) => t.id as ClassId);

export function getActiveBreakpoint(traitId: TraitId, count: number) {
  const def = TRAIT_BY_ID[traitId];
  if (!def) return null;
  let active = null;
  for (const bp of def.breakpoints) {
    if (count >= bp.count) active = bp;
  }
  return active;
}
