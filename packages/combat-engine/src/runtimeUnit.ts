import type {
  ClassId,
  ConstructType,
  FactionId,
  HexCoord,
  UnitCombatStats,
  UnitRole,
} from '@arena/shared';

export interface TimedShield {
  id: string;
  amount: number;
  expiresAt: number;
}

export interface TimedBuff {
  key: string;
  sourceEffect?: string;
  value: number;
  expiresAt: number;
}

export interface DotEffect {
  sourceUid: string;
  lastPulse: number;
  kind: 'burn' | 'poison';
  dps: number; // magic or true DPS
  isTrue: boolean;
  expiresAt: number;
}

export class CombatUnit {
  uid: string;
  instanceId: string;
  championId: string;
  name: string;
  team: 0 | 1;
  star: 1 | 2 | 3;
  cost: number;
  faction: FactionId;
  classes: ClassId[];
  extraTraits: Set<string> = new Set();
  role: UnitRole;
  isSummon: boolean;
  constructType?: ConstructType;
  constructTier: number = 0;

  // Position
  pos: HexCoord;
  startPos: HexCoord;

  // Base & live stats
  maxHp: number;
  hp: number;
  baseAd: number;
  bonusAd: number = 0;
  ap: number = 0;
  baseAs: number;
  bonusAs: number = 0;
  range: number;
  armor: number;
  mr: number;
  maxMana: number;
  mana: number;
  critChance: number;
  critMult: number;
  moveSpeed: number;
  omnivamp: number = 0;
  damageAmp: number = 0;
  damageReduction: number = 0;
  ccResist: number = 0;
  healShieldAmp: number = 0;
  canAbilityCrit: boolean = false;
  critDmgTakenReduction: number = 0;
  nextCastBonusAmp: number = 0;

  // Items
  items: string[];
  itemIcds = new Map<string, number>();
  triggeredFlags = new Set<string>();

  // Status & combat state
  alive: boolean = true;
  reviving: boolean = false;
  reviveReadyAt: number = 0;
  hasRevived: boolean = false;
  deathCounted: boolean = false;

  stunUntil: number = 0;
  silenceUntil: number = 0;
  disarmUntil: number = 0;
  untargetableUntil: number = 0;
  ccImmuneUntil: number = 0;
  invulnUntil: number = 0;
  manaLockUntil: number = 0;
  grievousUntil: number = 0;
  grievousPct: number = 0;
  sunderUntil: number = 0;
  sunderPct: number = 0;
  shredUntil: number = 0;
  shredPct: number = 0;
  weakenUntil: number = 0;
  weakenPct: number = 0;
  dodgeUntil: number = 0;
  dodgePct: number = 0;
  tauntTargetUid: string | null = null;
  tauntUntil: number = 0;
  linkedAllyUid: string | null = null;
  linkedUntil: number = 0;
  linkDrUntil: number = 0;
  summonExpiresAt: number = Infinity;

  shields: TimedShield[] = [];
  timedBuffs: TimedBuff[] = [];
  dots: DotEffect[] = [];

  // Trait & passive stacks
  crimsonStacks: number = 0;
  crimsonLastHitStackAt: number = -10;
  emeraldStacks: number = 0;
  titanStacks: number = 0;
  titanLastStackAt: number = -10;
  lethalTempoStacks: number = 0;
  chronoAsStacks: number = 0;
  yanmuBarkStacks: number = 0;
  focusTargetUid: string | null = null;
  focusHitStacks: number = 0;

  // Action timers
  attackCooldown: number = 0;
  moveCooldown: number = 0;
  attackWindupRemaining: number = 0;
  pendingAttackTargetUid: string | null = null;
  targetUid: string | null = null;
  lastTargetSwitchAt: number = -10;
  pathBlockedStreakSec: number = 0;

  // Stats & melee diagnostics (Section 16.6)
  ownerUid?: string;
  damageDealt: number = 0;
  effectiveDamageDealt: number = 0;
  physicalDamage: number = 0;
  magicDamage: number = 0;
  trueDamage: number = 0;
  attackDamage: number = 0;
  abilityDamage: number = 0;
  damageTaken: number = 0;
  effectiveDamageTaken: number = 0;
  healingDone: number = 0;
  shieldingDone: number = 0;
  ccDurationSec: number = 0;
  attackCount: number = 0;
  castCount: number = 0;
  kills: number = 0;
  takedowns: number = 0;
  damagedEnemies = new Set<string>(); // non-summon enemy uids damaged for assist tracking

  timeToFirstAttackSec: number | null = null;
  totalMoveTimeSec: number = 0;
  activeAttackTimeSec: number = 0;
  idleWaitTimeSec: number = 0;
  pathBlockedTimeSec: number = 0;
  targetSwitchCount: number = 0;
  firstEngagePos: HexCoord | null = null;
  deathTimeSec: number | null = null;

  constructor(params: {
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
    pos: HexCoord;
    maxHp: number;
    ad: number;
    as: number;
    range: number;
    armor: number;
    mr: number;
    startMana: number;
    maxMana: number;
    critChance: number;
    critMult: number;
    moveSpeed: number;
    items: string[];
    constructType?: ConstructType;
    constructTier?: number;
  }) {
    this.uid = params.uid;
    this.instanceId = params.instanceId;
    this.championId = params.championId;
    this.name = params.name;
    this.team = params.team;
    this.star = params.star;
    this.cost = params.cost;
    this.faction = params.faction;
    this.classes = [...params.classes];
    this.role = params.role;
    this.isSummon = params.isSummon;
    this.pos = { ...params.pos };
    this.startPos = { ...params.pos };
    this.maxHp = Math.round(params.maxHp);
    this.hp = this.maxHp;
    this.baseAd = params.ad;
    this.baseAs = params.as;
    this.range = params.range;
    this.armor = params.armor;
    this.mr = params.mr;
    this.maxMana = params.maxMana;
    this.mana = Math.min(params.maxMana, params.startMana);
    this.critChance = params.critChance;
    this.critMult = params.critMult;
    this.moveSpeed = params.moveSpeed;
    this.items = [...params.items];
    this.constructType = params.constructType;
    this.constructTier = params.constructTier ?? 0;
  }

  hasTrait(traitId: string): boolean {
    if (this.isSummon) return false;
    return this.faction === traitId || this.classes.includes(traitId as ClassId) || this.extraTraits.has(traitId);
  }

  hasItem(itemId: string): boolean {
    return this.items.includes(itemId);
  }

  countItem(itemId: string): number {
    let n = 0;
    for (const it of this.items) if (it === itemId) n++;
    return n;
  }

  getTotalShield(nowSec: number): number {
    let sum = 0;
    for (const s of this.shields) {
      if (s.expiresAt > nowSec && s.amount > 0) sum += s.amount;
    }
    return sum;
  }

  addShield(amount: number, durationSec: number, nowSec: number, idPrefix: string): number {
    const val = Math.max(0, amount);
    if (val <= 0) return 0;
    this.shields.push({ id: `${idPrefix}_${nowSec.toFixed(2)}`, amount: val, expiresAt: nowSec + durationSec });
    return val;
  }

  pruneExpired(nowSec: number): void {
    if (this.shields.length > 0) {
      this.shields = this.shields.filter((s) => s.expiresAt > nowSec && s.amount > 0.01);
    }
    if (this.timedBuffs.length > 0) {
      this.timedBuffs = this.timedBuffs.filter((b) => b.expiresAt > nowSec);
    }
    if (this.dots.length > 0) {
      this.dots = this.dots.filter((d) => d.expiresAt > nowSec);
    }
  }

  addTimedBuff(key: string, value: number, durationSec: number, nowSec: number): void {
    this.timedBuffs.push({ key, value, expiresAt: nowSec + durationSec });
  }

  setOrRefreshTimedBuff(key: string, value: number, durationSec: number, nowSec: number, sourceEffect?: string): void {
    const exp = nowSec + durationSec;
    const existing = this.timedBuffs.find((b) => b.key === key && b.sourceEffect === sourceEffect && b.expiresAt > nowSec);
    if (existing) {
      existing.value = Math.max(existing.value, value);
      existing.expiresAt = Math.max(existing.expiresAt, exp);
    } else {
      this.timedBuffs.push({ key, value, expiresAt: exp, sourceEffect });
    }
  }

  sumTimedBuff(key: string, nowSec: number): number {
    let s = 0;
    for (const b of this.timedBuffs) {
      if (b.key === key && b.expiresAt > nowSec) s += b.value;
    }
    return s;
  }

  clearStatusForRevive(): void {
    this.shields = [];
    this.dots = [];
    this.timedBuffs = [];
    this.stunUntil = 0;
    this.silenceUntil = 0;
    this.disarmUntil = 0;
    this.untargetableUntil = 0;
    this.invulnUntil = 0;
    this.manaLockUntil = 0;
    this.grievousUntil = 0;
    this.grievousPct = 0;
    this.sunderUntil = 0;
    this.sunderPct = 0;
    this.shredUntil = 0;
    this.shredPct = 0;
    this.weakenUntil = 0;
    this.weakenPct = 0;
    this.dodgeUntil = 0;
    this.dodgePct = 0;
    this.tauntTargetUid = null;
    this.tauntUntil = 0;
    this.attackWindupRemaining = 0;
    this.pendingAttackTargetUid = null;
    this.targetUid = null;
  }

  getEffectiveAd(nowSec: number): number {
    const mult = 1 + this.sumTimedBuff('ad_pct', nowSec);
    const flat = this.bonusAd + this.sumTimedBuff('ad_flat', nowSec) + this.titanStacks * 2;
    const raw = (this.baseAd + flat) * mult;
    const weak = this.weakenUntil > nowSec ? (1 - this.weakenPct) : 1;
    return Math.max(5, raw * weak);
  }

  getEffectiveAp(nowSec: number): number {
    const flat = this.ap + this.sumTimedBuff('ap_flat', nowSec) + this.titanStacks * 2;
    const mult = 1 + this.sumTimedBuff('ap_pct', nowSec);
    return Math.max(0, flat * mult);
  }

  getEffectiveAs(nowSec: number): number {
    let add =
      this.bonusAs +
      this.sumTimedBuff('as_pct', nowSec) +
      this.sumTimedBuff('cleaver_as', nowSec) +
      this.sumTimedBuff('shadowblade_as', nowSec) +
      this.sumTimedBuff('nightpact_as', nowSec) +
      this.crimsonStacks * 0.02 +
      this.chronoAsStacks * 0.05 +
      this.lethalTempoStacks * 0.025;
    if (this.championId === 'zhanwang') {
      const missingSteps = Math.floor(((1 - this.hp / Math.max(1, this.maxHp)) * 100) / 10);
      add += missingSteps * 0.05;
    }
    const slow = this.sumTimedBuff('as_slow', nowSec);
    return Math.max(0.2, Math.min(5.0, this.baseAs * Math.max(0.25, 1 + add - slow)));
  }

  getEffectiveMoveSpeed(nowSec: number): number {
    return Math.max(0.5, this.moveSpeed * (1 + this.sumTimedBuff('ms_pct', nowSec) + this.sumTimedBuff('cleaver_ms', nowSec)));
  }

  getEffectiveArmor(nowSec: number, attackersTargetingSelf: number): number {
    let a = this.armor + this.sumTimedBuff('armor_flat', nowSec) + this.yanmuBarkStacks * 4;
    if (this.titanStacks >= 20) a += 25;
    if (this.hasItem('bulwark_mantle')) a += Math.min(4, attackersTargetingSelf) * 10;
    if (this.sunderUntil > nowSec) a *= 1 - this.sunderPct;
    return Math.max(0, a);
  }

  getEffectiveMr(nowSec: number, attackersTargetingSelf: number): number {
    let m = this.mr + this.sumTimedBuff('mr_flat', nowSec) + this.yanmuBarkStacks * 4;
    if (this.titanStacks >= 20) m += 25;
    if (this.hasItem('bulwark_mantle')) m += Math.min(4, attackersTargetingSelf) * 10;
    if (this.shredUntil > nowSec) m *= 1 - this.shredPct;
    return Math.max(0, m);
  }

  getEffectiveDamageReduction(nowSec: number, attackersTargetingSelf: number): number {
    let dr = this.damageReduction + this.sumTimedBuff('dr_pct', nowSec) + this.sumTimedBuff('sanctuary_dr', nowSec);
    if (this.linkDrUntil > nowSec) dr += 0.15;
    if (this.hasItem('bulwark_mantle')) dr += Math.min(4, attackersTargetingSelf) * 0.045;
    if (this.hasItem('ironheart_plate')) dr += this.hp > this.maxHp * 0.5 ? 0.15 : 0.08;
    return Math.min(0.75, Math.max(0, dr));
  }

  isTargetable(nowSec: number): boolean {
    return this.alive && !this.reviving && this.untargetableUntil <= nowSec;
  }

  canAct(nowSec: number): boolean {
    return this.alive && !this.reviving && this.stunUntil <= nowSec;
  }

  toStats(totalDurationSec: number): UnitCombatStats {
    const survSec = this.deathTimeSec !== null ? this.deathTimeSec : totalDurationSec;
    const denom = Math.max(0.05, survSec);
    return {
      uid: this.uid,
      instanceId: this.instanceId,
      championId: this.championId,
      name: this.name,
      team: this.team,
      star: this.star,
      role: this.role,
      isSummon: this.isSummon,
      items: [...this.items],
      survived: this.alive && !this.reviving,
      damageDealt: Math.round(this.damageDealt),
      effectiveDamageDealt: Math.round(this.effectiveDamageDealt),
      physicalDamage: Math.round(this.physicalDamage),
      magicDamage: Math.round(this.magicDamage),
      trueDamage: Math.round(this.trueDamage),
      attackDamage: Math.round(this.attackDamage),
      abilityDamage: Math.round(this.abilityDamage),
      damageTaken: Math.round(this.damageTaken),
      effectiveDamageTaken: Math.round(this.effectiveDamageTaken),
      healingDone: Math.round(this.healingDone),
      shieldingDone: Math.round(this.shieldingDone),
      ccDurationSec: Number(this.ccDurationSec.toFixed(2)),
      ownerUid: this.ownerUid,
      attackCount: this.attackCount,
      castCount: this.castCount,
      kills: this.kills,
      takedowns: this.takedowns,
      timeToFirstAttackSec: this.timeToFirstAttackSec !== null ? Number(this.timeToFirstAttackSec.toFixed(2)) : null,
      totalMoveTimeSec: Number(this.totalMoveTimeSec.toFixed(2)),
      activeAttackTimeSec: Number(this.activeAttackTimeSec.toFixed(2)),
      idleWaitTimeSec: Number(this.idleWaitTimeSec.toFixed(2)),
      pathBlockedTimeSec: Number(this.pathBlockedTimeSec.toFixed(2)),
      targetSwitchCount: this.targetSwitchCount,
      firstEngagePos: this.firstEngagePos ? { ...this.firstEngagePos } : null,
      deathTimeSec: this.deathTimeSec !== null ? Number(this.deathTimeSec.toFixed(2)) : null,
      survivalTimeSec: Number(survSec.toFixed(2)),
      effectiveDpsUptimeRatio: Number(Math.min(1, this.activeAttackTimeSec / denom).toFixed(3)),
    };
  }
}
