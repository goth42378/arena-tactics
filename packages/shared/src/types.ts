/**
 * Authoritative shared types for 《弈境：诸王纷争》 (Project Arena).
 * Strictly separates internal GameState vs sanitized read-only PlayerObservation for AI SDK.
 */

export type FactionId =
  | 'crimson_empire'
  | 'astral_council'
  | 'emerald_grove'
  | 'night_pact'
  | 'clockwork_forge'
  | 'sky_hunters'
  | 'nether_court'
  | 'gold_sail_guild';

export type ClassId =
  | 'vanguard'
  | 'brawler'
  | 'blademaster'
  | 'ranger'
  | 'mage'
  | 'shadowblade'
  | 'priest'
  | 'warlock';

export type TraitId = FactionId | ClassId;

export type UnitRole = 'tank' | 'melee_fighter' | 'assassin' | 'ranged_carry' | 'caster' | 'support';

export type ConstructType = 'heavy_bastion' | 'auto_turret' | 'energy_nexus';

export type ComponentId =
  | 'iron_blade'
  | 'short_bow'
  | 'arcane_crystal'
  | 'spirit_spring'
  | 'iron_plate'
  | 'ward_cloak'
  | 'blood_stone'
  | 'keen_claw';

export type ConsumableId = 'item_remover' | 'item_reforger';

export type ItemKind = 'component' | 'crafted' | 'emblem' | 'consumable';

export type DamageType = 'physical' | 'magic' | 'true';

export interface HexCoord {
  row: number; // In own-board space: 0 (frontline) .. 3 (backline); in full arena: 0..7 (team 1: 0..3, team 0: 4..7)
  col: number; // 0..6
}

export interface ChampionVisualSpec {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  silhouette: 'shield_knight' | 'beast_brawler' | 'twin_blade' | 'gunner' | 'mage_staff' | 'archer' | 'assassin_cloak' | 'mech_frame' | 'priest_orb' | 'necro_crown' | 'alchemist';
  weaponStyle: 'sword' | 'greatsword' | 'shield' | 'bow' | 'rifle' | 'staff' | 'daggers' | 'gauntlets' | 'lantern' | 'flask' | 'banner';
  glyph: string; // Short 1-2 char emblem rune, NEVER emoji
}

export interface ChampionDefinition {
  id: string;
  code: number; // 1..40
  name: string;
  title: string;
  cost: 1 | 2 | 3 | 4 | 5;
  faction: FactionId;
  classes: ClassId[];
  role: UnitRole;
  stats: {
    hp: number;
    ad: number;
    as: number;
    range: number; // 1 = melee, 2..5 = ranged
    armor: number;
    mr: number;
    startMana: number;
    maxMana: number;
    critChance: number;
    critMult: number;
    moveSpeed: number; // hexes per second
  };
  ability: {
    id: string;
    name: string;
    description: string;
    damageType?: DamageType;
    baseValues: [number, number, number]; // 1★ / 2★ / 3★
    secondaryValues?: [number, number, number];
    radius?: number;
    durationSec?: number;
    manaLockSec?: number;
  };
  permanentGrowth?: {
    kind: 'chiyu_takedown_ad' | 'taiwei_pvp_survive_hp';
    description: string;
    maxBonus: number;
  };
  visual: ChampionVisualSpec;
}

export interface TraitBreakpoint {
  count: number;
  summary: string;
  params: Record<string, number>;
}

export interface TraitDefinition {
  id: TraitId;
  name: string;
  kind: 'faction' | 'class';
  color: string;
  description: string;
  breakpoints: TraitBreakpoint[];
}

export interface ItemStats {
  hp?: number;
  ad?: number;
  ap?: number;
  as?: number; // additive fraction e.g. 0.15 = +15%
  armor?: number;
  mr?: number;
  startMana?: number;
  critChance?: number;
  critMult?: number;
  omnivamp?: number;
  damageAmp?: number;
}

export interface ItemDefinition {
  id: string;
  name: string;
  kind: ItemKind;
  recipe?: [ComponentId, ComponentId];
  grantsTrait?: TraitId;
  stats: ItemStats;
  effectId?: string;
  triggerCondition?: string;
  icdSec?: number;
  stackRule: 'stackable' | 'unique_effect_only' | 'unique_per_unit';
  meleeFocused?: boolean;
  description: string;
  color: string;
}

export interface AugmentDefinition {
  id: string;
  name: string;
  tier: 1 | 2 | 3;
  category: 'economy' | 'combat' | 'trait_build';
  grantsTraitEmblem?: TraitId;
  requiresFaction?: FactionId;
  description: string;
  params: Record<string, number>;
}

export interface PermanentGrowthState {
  kind: 'chiyu_takedown_ad' | 'taiwei_pvp_survive_hp';
  progress: number; // e.g., takedown count for chiyu, rounds survived for taiwei
  bonusValue: number; // current bonus AD or bonus MaxHP
  maxBonus: number;
  sourceLog: string;
}

export interface UnitInstance {
  instanceId: string;
  championId: string;
  star: 1 | 2 | 3;
  items: string[]; // up to 3 item IDs (components, crafted, emblems)
  location: 'board' | 'bench';
  row: number; // board: 0 (front) .. 3 (back)
  col: number; // board: 0..6
  benchSlot: number; // bench: 0..9, board: -1
  growth?: PermanentGrowthState;
}

export interface ShopSlot {
  slotIndex: number;
  championId: string;
  cost: 1 | 2 | 3 | 4 | 5;
  purchased: boolean;
}

export interface LedgerEntry {
  roundKey: string;
  seq: number;
  delta: number;
  balanceAfter: number;
  reason: string;
  detail?: string;
}

export interface RoundHistoryEntry {
  stage: number;
  roundInStage: number;
  roundKey: string;
  roundType: 'pve' | 'pvp' | 'auction';
  opponentId: string | null;
  opponentName: string | null;
  isGhost: boolean;
  result: 'win' | 'loss' | 'tie' | 'auction';
  damageTaken: number;
  damageDealt: number;
  hpAfter: number;
  goldAfter: number;
  levelAfter: number;
}

export interface MechanicalConstructChoice {
  type: ConstructType;
  row: number; // 0..3 own-board space
  col: number; // 0..6
}

export interface AuctionLot {
  lotIndex: number;
  id: string;
  kind: 'component' | 'crafted_item' | 'emblem' | 'consumable' | 'champion' | 'xp' | 'augment';
  refId: string; // item id / champion id / augment id / 'xp_pack'
  name: string;
  description: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  reservePrice: number;
  amount: number;
}

export interface AuctionBid {
  playerId: string;
  lotIndex: number | null; // null = pass
  amount: number; // 0 if pass
}

export interface AuctionLotResolution {
  lotIndex: number;
  lot: AuctionLot;
  winnerId: string | null;
  winnerName: string | null;
  winningBid: number;
  paidPrice: number;
  voucherUsed: number;
  cashPaid: number;
  secondHighestBid: number;
  tiedWinnerCount: number;
  tieBreakReason: 'none' | 'lower_hp' | 'random';
  unsold: boolean;
  bids: Array<{ playerId: string; playerName: string; amount: number; hp: number }>;
}

export interface AuctionResult {
  roundKey: string;
  stage: number;
  vouchersByPlayer: Record<string, number>;
  lots: AuctionLotResolution[];
  allBids: Array<{ playerId: string; playerName: string; lotIndex: number | null; amount: number }>;
}

export interface CombatUnitSnapshot {
  uid: string;
  instanceId: string;
  championId: string;
  name: string;
  team: 0 | 1;
  star: 1 | 2 | 3;
  cost: number;
  faction: FactionId;
  classes: ClassId[];
  role: UnitRole;
  isSummon: boolean;
  constructType?: ConstructType;
  row: number; // arena 0..7
  col: number; // arena 0..6
  maxHp: number;
  hp: number;
  shield: number;
  maxMana: number;
  mana: number;
  items: string[];
  alive: boolean;
  reviving: boolean;
}

export type CombatEventKind =
  | 'start'
  | 'move'
  | 'attack'
  | 'projectile'
  | 'damage'
  | 'heal'
  | 'shield'
  | 'cast'
  | 'status'
  | 'summon'
  | 'revive_start'
  | 'revive_complete'
  | 'death'
  | 'trait_proc'
  | 'item_proc'
  | 'overtime'
  | 'end';

export interface CombatReplayEvent {
  t: number; // seconds rounded to 0.05
  kind: CombatEventKind;
  actorUid?: string;
  targetUid?: string;
  fromRow?: number;
  fromCol?: number;
  toRow?: number;
  toCol?: number;
  amount?: number;
  damageType?: DamageType;
  isCrit?: boolean;
  label?: string;
  extra?: Record<string, number | string | boolean>;
}

export interface UnitCombatStats {
  uid: string;
  instanceId: string;
  championId: string;
  name: string;
  team: 0 | 1;
  star: 1 | 2 | 3;
  role: UnitRole;
  isSummon: boolean;
  items: string[];
  survived: boolean;
  damageDealt: number;
  effectiveDamageDealt?: number;
  physicalDamage: number;
  magicDamage: number;
  trueDamage: number;
  attackDamage?: number;
  abilityDamage?: number;
  damageTaken: number;
  effectiveDamageTaken?: number;
  healingDone: number;
  shieldingDone: number;
  ccDurationSec?: number;
  ownerUid?: string;
  attackCount: number;
  castCount: number;
  kills: number;
  takedowns: number; // kills + assists against non-summons
  // Melee & targeting diagnostic metrics (Section 16.6)
  timeToFirstAttackSec: number | null;
  totalMoveTimeSec: number;
  activeAttackTimeSec: number;
  idleWaitTimeSec: number;
  pathBlockedTimeSec: number;
  targetSwitchCount: number;
  firstEngagePos: HexCoord | null;
  deathTimeSec: number | null;
  survivalTimeSec: number;
  effectiveDpsUptimeRatio: number;
}

export interface CombatResult {
  seed: number;
  stage: number;
  winner: 0 | 1 | 'tie';
  durationSec: number;
  reachedOvertime: boolean;
  survivingTeam0: number;
  survivingTeam1: number;
  playerDamageToTeam0: number;
  playerDamageToTeam1: number;
  initialUnits: CombatUnitSnapshot[];
  unitStats: UnitCombatStats[];
  events: CombatReplayEvent[];
  targetingMode: TargetingMode;
  stateHash: string;
}

export type TargetingMode = 'nearest_only' | 'shortest_travel' | 'with_reservation' | 'full_smart';

export interface PlayerStateInternal {
  playerId: string;
  seatIndex: number;
  name: string;
  isHuman: boolean;
  botId: string;
  hp: number;
  maxHpSeen: number;
  alive: boolean;
  eliminatedRound: number | null;
  placement: number; // 1..8
  gold: number;
  level: number;
  xp: number;
  winStreak: number;
  lossStreak: number;
  totalWins: number;
  totalLosses: number;
  board: UnitInstance[];
  bench: UnitInstance[];
  itemsInventory: string[]; // unequipped components, crafted items, emblems, consumables
  shop: ShopSlot[];
  shopLocked: boolean;
  augments: string[];
  pendingAugmentChoices: string[] | null;
  constructChoice: MechanicalConstructChoice;
  merchantCargo: number;
  pendingMerchantPick: { tier: number; kind: string; options: string[] } | null;
  activeTraits: Record<string, number>;
  recentOpponents: string[];
  ledger: LedgerEntry[];
  history: RoundHistoryEntry[];
  // Tracking stats for augments & tournament analytics
  roundsWithoutRoll: number;
  rollsThisRound: number;
  totalGoldRolled: number;
  totalGoldLeveled: number;
  totalAuctionSpent: number;
  auctionWins: number;
  riskCapitalPenaltyRoundsLeft: number;
  ready: boolean;
}

/** Strict public read-only view of an opponent (NO hidden shop, NO private RNG, NO hidden bench internals if restricted). */
export interface PublicPlayerInfo {
  playerId: string;
  seatIndex: number;
  name: string;
  isHuman: boolean;
  botId: string;
  hp: number;
  alive: boolean;
  placement: number;
  gold: number;
  level: number;
  winStreak: number;
  lossStreak: number;
  board: UnitInstance[];
  benchCount: number;
  benchPreview: Array<{ championId: string; star: 1 | 2 | 3 }>;
  augments: string[];
  activeTraits: Record<string, number>;
  constructChoice: MechanicalConstructChoice;
  merchantCargo: number;
  recentResults: Array<'win' | 'loss' | 'tie' | 'auction'>;
}

/** Strict sanitized observation delivered to AI bots via AI SDK. */
export interface PlayerObservation {
  mode: MatchMode;
  planningActionsLeft: number | null;
  gameVersion: string;
  rulesVersion: string;
  matchId: string;
  stage: number;
  roundInStage: number;
  roundKey: string;
  roundIndex: number;
  phase: MatchPhase;
  roundType: 'pve' | 'pvp' | 'auction';
  self: {
    playerId: string;
    seatIndex: number;
    name: string;
    hp: number;
    alive: boolean;
    gold: number;
    level: number;
    xp: number;
    xpToNext: number;
    winStreak: number;
    lossStreak: number;
    board: UnitInstance[];
    bench: UnitInstance[];
    itemsInventory: string[];
    shop: ShopSlot[];
    shopLocked: boolean;
    augments: string[];
    pendingAugmentChoices: string[] | null;
    constructChoice: MechanicalConstructChoice;
    merchantCargo: number;
    pendingMerchantPick: { tier: number; kind: string; options: string[] } | null;
    activeTraits: Record<string, number>;
    expectedInterest: number;
    maxInterest: number;
    refreshCost: number;
    roundsWithoutRoll: number;
  };
  opponents: PublicPlayerInfo[];
  auctionLots: AuctionLot[] | null;
  auctionVouchers: Record<string, number> | null;
  lastAuctionResult: AuctionResult | null;
  visiblePoolCounts: Record<string, number>; // Computed ONLY from public boards + own bench/shop (NEVER hidden enemy shops!)
}

export type MatchMode = 'casual' | 'competitive';
export type MatchPhase = 'augment_select' | 'planning' | 'auction' | 'combat' | 'finished';

export type PlayerAction =
  | { type: 'BUY_SHOP'; slotIndex: number }
  | { type: 'REFRESH_SHOP' }
  | { type: 'TOGGLE_LOCK_SHOP' }
  | { type: 'BUY_XP' }
  | { type: 'SELL_UNIT'; instanceId: string }
  | { type: 'MOVE_TO_BOARD'; instanceId: string; row: number; col: number }
  | { type: 'MOVE_TO_BENCH'; instanceId: string; benchSlot?: number }
  | { type: 'SWAP_UNITS'; instanceIdA: string; instanceIdB: string }
  | { type: 'EQUIP_ITEM'; itemIndex: number; targetInstanceId: string }
  | { type: 'COMBINE_ITEMS'; itemIndexA: number; itemIndexB: number }
  | { type: 'USE_CONSUMABLE'; itemIndex: number; targetInstanceId: string }
  | { type: 'CHOOSE_AUGMENT'; augmentId: string }
  | { type: 'SUBMIT_AUCTION_BID'; lotIndex: number | null; amount: number }
  | { type: 'SET_CONSTRUCT'; constructType: ConstructType; row: number; col: number }
  | { type: 'REDEEM_MERCHANT'; tier: number; choiceId?: string }
  | { type: 'SET_READY'; ready: boolean };

export interface ActionValidationResult {
  ok: boolean;
  reason?: string;
  events?: string[];
}

export interface SeasonRulesConfig {
  gameVersion: string;
  rulesVersion: string;
  seasonId: string;
  seasonName: string;
  playersCount: number;
  board: {
    playerRows: number;
    totalRows: number;
    cols: number;
    benchSize: number;
    maxItemsPerUnit: number;
  };
  playerDefaults: {
    startingHp: number;
    startingGold: number;
    startingLevel: number;
    startingXp: number;
    minLevel: number;
    maxLevel: number;
  };
  economy: {
    baseIncome: number;
    stage1BaseIncome: number[];
    winBonus: number;
    shopRefreshCost: number;
    firstRefreshDiscountByLevel?: Record<string, number>;
    buyXpCost: number;
    buyXpAmount: number;
    naturalXpPerRound: number;
    interestStep: number;
    baseMaxInterest: number;
    streakBonuses: Array<{ minStreak: number; bonus: number }>;
    levelXp: Record<string, number>;
  };
  poolSizesByCost: Record<string, number>;
  shopSlots: number;
  shopOddsByLevel: Record<string, Record<string, number>>;
  combat: {
    threeStarByCost: Record<string, { hp: number; ad: number; ap: number }>;
    tickSec: number;
    baseDurationSec: number;
    rampStartSec: number;
    damageRampPerSec: number;
    overtimeMaxSec: number;
    overtimeDamageRampPerSec: number;
    overtimeHealReductionPerSec: number;
    stageBaseDamage: Record<string, number>;
    damagePerSurvivingUnitByStar: Record<string, number>;
    tieBothTakeBaseDamage: boolean;
    maxStagesHardCap: number;
  };
  pacing: {
    stage1Rounds: number;
    roundsPerStage: number;
    auctionRoundInStage: number;
    pveRoundInStage: number;
    augmentStages: number[];
    finalShowdownStartStage: number;
    prepTimersSec: Record<string, number>;
  };
  auction: {
    lotsPerAuction: number;
    durationSec: number;
    grantRoundIncomeOnAuction: boolean;
    grantNaturalXpOnAuction: boolean;
  };
  permanentGrowth: {
    chiyu: { takedownsPerStack: number; adPerStack: number; maxBonusAd: number };
    taiwei: { hpPerSurvivedPvp: number; maxBonusHp: number };
  };
  merchantRewards: Array<{
    tier: number;
    costCargo: number;
    kind: string;
    amount?: number;
    options?: number;
    label: string;
  }>;
}
