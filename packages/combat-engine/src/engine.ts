import type {
  CombatReplayEvent,
  CombatResult,
  CombatUnitSnapshot,
  ConstructType,
  DamageType,
  HexCoord,
  MechanicalConstructChoice,
  TargetingMode,
  TraitId,
  UnitInstance,
} from '@arena/shared';
import { SeededRng, canonicalHash } from '@arena/shared';
import {
  AUGMENT_BY_ID,
  CHAMPION_BY_ID,
  ITEM_BY_ID,
  MECHANICAL_CONSTRUCTS,
  PveCreepSpec,
  SEASON1_RULES,
  getActiveBreakpoint,
  getStageBaseDamage,
  getUnitStarDamage,
  starStats,
  combatDamageMultiplier,
} from '@arena/content';
import { CombatHost, executeChampionAbility } from './abilities';
import { HexGrid, hexDistance, ownToArena } from './hexGrid';
import { CombatUnit } from './runtimeUnit';
import { selectTargetAndPath } from './targeting';

export interface CombatTeamInput {
  playerId: string;
  playerHp: number;
  units: UnitInstance[];
  augments: string[];
  constructChoice?: MechanicalConstructChoice;
  pveCreeps?: PveCreepSpec[];
}

export interface CombatOptions {
  seed: number;
  stage: number;
  targetingMode?: TargetingMode;
  recordEvents?: boolean;
}

interface TeamCombatState {
  traits: Record<string, number>;
  augments: Set<string>;
  playerHp: number;
  astralCastCounter: number;
  preyUid: string | null;
  nonSummonDeaths: number;
  lastEmeraldTick: number;
  lastPriestTick: number;
  lastFieldMedicTick: number;
}

export function computeBoardTraits(units: readonly UnitInstance[]): Record<string, number> {
  const seenChamps = new Set<string>();
  const counts: Record<string, number> = {};
  for (const u of units) {
    const def = CHAMPION_BY_ID[u.championId];
    if (!def) continue;
    if (!seenChamps.has(u.championId)) {
      seenChamps.add(u.championId);
      counts[def.faction] = (counts[def.faction] ?? 0) + 1;
      for (const cls of def.classes) {
        counts[cls] = (counts[cls] ?? 0) + 1;
      }
    }
    for (const iid of u.items) {
      const it = ITEM_BY_ID[iid];
      if (it?.grantsTrait) {
        counts[it.grantsTrait] = (counts[it.grantsTrait] ?? 0) + 1;
      }
    }
  }
  return counts;
}

export function simulateCombat(
  team0Input: CombatTeamInput,
  team1Input: CombatTeamInput,
  options: CombatOptions
): CombatResult {
  const rules = SEASON1_RULES.combat;
  const dt = rules.tickSec; // 0.05s
  const maxDuration = rules.baseDurationSec + rules.overtimeMaxSec; // 40s
  const targetingMode: TargetingMode = options.targetingMode ?? 'full_smart';
  const recordEvents = options.recordEvents !== false;
  const rng = new SeededRng(options.seed);
  const grid = new HexGrid();
  const units: CombatUnit[] = [];
  const events: CombatReplayEvent[] = [];
  let nowSec = 0;
  let reachedOvertime = false;
  let uidSeq = 1;

  const teamStates: [TeamCombatState, TeamCombatState] = [
    {
      traits: computeBoardTraits(team0Input.units),
      augments: new Set(team0Input.augments),
      playerHp: team0Input.playerHp,
      astralCastCounter: 0,
      preyUid: null,
      nonSummonDeaths: 0,
      lastEmeraldTick: 0,
      lastPriestTick: 0,
      lastFieldMedicTick: 0,
    },
    {
      traits: computeBoardTraits(team1Input.units),
      augments: new Set(team1Input.augments),
      playerHp: team1Input.playerHp,
      astralCastCounter: 0,
      preyUid: null,
      nonSummonDeaths: 0,
      lastEmeraldTick: 0,
      lastPriestTick: 0,
      lastFieldMedicTick: 0,
    },
  ];

  const pushEvent = (ev: Omit<CombatReplayEvent, 't'>) => {
    if (!recordEvents) return;
    events.push({ t: Number(nowSec.toFixed(2)), ...ev });
  };

  // ==================== 1. Build Units & Apply Pre-Combat Stats ====================
  const spawnTeam = (team: 0 | 1, input: CombatTeamInput) => {
    const ts = teamStates[team];

    // Spawn PvE creeps if provided
    if (input.pveCreeps && input.pveCreeps.length > 0) {
      for (let i = 0; i < input.pveCreeps.length; i++) {
        const c = input.pveCreeps[i];
        const rawPos = ownToArena(c.row, c.col, team);
        const pos = grid.findNearestFreeHex(rawPos, 4) ?? rawPos;
        const u = new CombatUnit({
          uid: `t${team}_pve_${uidSeq++}`,
          instanceId: `pve_${i}`,
          championId: 'pve_creep',
          name: c.name,
          team,
          star: 1,
          cost: 1,
          faction: 'clockwork_forge',
          classes: ['vanguard'],
          role: c.range > 1 ? 'ranged_carry' : 'melee_fighter',
          isSummon: false,
          pos,
          maxHp: c.hp,
          ad: c.ad,
          as: c.as,
          range: c.range,
          armor: c.armor,
          mr: c.mr,
          startMana: 0,
          maxMana: 999,
          critChance: 0.1,
          critMult: 1.3,
          moveSpeed: 1.5,
          items: [],
        });
        grid.place(u.uid, pos);
        units.push(u);
      }
      return;
    }

    // Active trait count for aug_united_banners
    const activeTraitCount = Object.entries(ts.traits).filter(([tid, cnt]) => getActiveBreakpoint(tid as TraitId, cnt) !== null).length;

    for (const inst of input.units) {
      const def = CHAMPION_BY_ID[inst.championId];
      if (!def) continue;
      const rawPos = ownToArena(inst.row, inst.col, team);
      const pos = grid.findNearestFreeHex(rawPos, 4) ?? rawPos;

      const scaling = starStats(def.cost, inst.star);
      let maxHp = def.stats.hp * scaling.hp;
      let ad = def.stats.ad * scaling.ad;
      let as = def.stats.as;
      let armor = def.stats.armor;
      let mr = def.stats.mr;
      let startMana = def.stats.startMana;
      let critChance = def.stats.critChance;
      let critMult = def.stats.critMult;
      let ap = scaling.ap;
      let bonusAs = 0;
      let omnivamp = 0;
      let dmgAmp = 0;
      let dmgRed = 0;
      let ccResist = 0;
      let healShieldAmp = 0;
      let canAbilityCrit = false;
      let critDmgTakenRed = 0;
      const extraTraits = new Set<string>();

      // Single-match permanent growth bonuses (03 赤羽 & 14 苔卫)
      if (inst.growth) {
        if (inst.growth.kind === 'chiyu_takedown_ad') ad += inst.growth.bonusValue;
        if (inst.growth.kind === 'taiwei_pvp_survive_hp') maxHp += inst.growth.bonusValue;
      }

      // Item static stats
      let craftedCount = 0;
      let hpMultPct = 0;
      for (const iid of inst.items) {
        const it = ITEM_BY_ID[iid];
        if (!it) continue;
        if (it.kind === 'crafted') craftedCount++;
        if (it.grantsTrait) extraTraits.add(it.grantsTrait);
        if (it.stats.hp) maxHp += it.stats.hp;
        if (it.stats.ad) ad += it.stats.ad;
        if (it.stats.ap) ap += it.stats.ap;
        if (it.stats.as) bonusAs += it.stats.as;
        if (it.stats.armor) armor += it.stats.armor;
        if (it.stats.mr) mr += it.stats.mr;
        if (it.stats.startMana) startMana += it.stats.startMana;
        if (it.stats.critChance) critChance += it.stats.critChance;
        if (it.stats.critMult) critMult += it.stats.critMult;
        if (it.stats.omnivamp) omnivamp += it.stats.omnivamp;
        if (it.stats.damageAmp) dmgAmp += it.stats.damageAmp;
        if (it.effectId === 'item_ability_crit') canAbilityCrit = true;
        if (it.effectId === 'item_thorns') critDmgTakenRed = Math.max(critDmgTakenRed, 0.45);
        if (it.effectId === 'item_monolith_hp') hpMultPct += 0.08;
      }

      const hasT = (tid: TraitId) => def.faction === tid || def.classes.includes(tid as any) || extraTraits.has(tid);

      // Class trait static bonuses
      const vanBp = hasT('vanguard') ? getActiveBreakpoint('vanguard', ts.traits.vanguard ?? 0) : null;
      if (vanBp) {
        armor += vanBp.params.armor ?? 0;
        mr += vanBp.params.mr ?? 0;
        dmgRed += vanBp.params.dmgReduction ?? 0;
      }
      const brawBp = hasT('brawler') ? getActiveBreakpoint('brawler', ts.traits.brawler ?? 0) : null;
      if (brawBp) hpMultPct += brawBp.params.hpPct ?? 0;
      const bladeBp = hasT('blademaster') ? getActiveBreakpoint('blademaster', ts.traits.blademaster ?? 0) : null;
      if (bladeBp) {
        bonusAs += bladeBp.params.asBonus ?? 0;
        omnivamp += bladeBp.params.omnivamp ?? 0;
      }
      const rangBp = hasT('ranger') ? getActiveBreakpoint('ranger', ts.traits.ranger ?? 0) : null;
      if (rangBp) bonusAs += rangBp.params.asBonus ?? 0;
      const mageBp = hasT('mage') ? getActiveBreakpoint('mage', ts.traits.mage ?? 0) : null;
      if (mageBp) ap += mageBp.params.ap ?? 0;
      const shadBp = hasT('shadowblade') ? getActiveBreakpoint('shadowblade', ts.traits.shadowblade ?? 0) : null;
      if (shadBp) {
        critChance += shadBp.params.critChance ?? 0;
        critMult += shadBp.params.critMult ?? 0;
      }
      const priestBp = hasT('priest') ? getActiveBreakpoint('priest', ts.traits.priest ?? 0) : null;
      if (priestBp) healShieldAmp += priestBp.params.healShieldAmp ?? 0;

      // Combat & trait augments
      if (ts.augments.has('aug_last_stand')) {
        const missingTens = Math.max(0, Math.floor((100 - ts.playerHp) / 10));
        ad *= 1 + missingTens * 0.03;
        ap += missingTens * 3;
        bonusAs += missingTens * 0.025;
      }
      if (ts.augments.has('aug_blood_frenzy')) omnivamp += 0.12;
      if (ts.augments.has('aug_iron_phalanx')) {
        armor += 18;
        mr += 18;
        if (inst.row <= 1) maxHp += 100;
      }
      if (ts.augments.has('aug_arcane_surge')) {
        startMana += 15;
        ap += 18;
      }
      if (ts.augments.has('aug_keen_focus')) {
        bonusAs += 0.18;
        critChance += 0.10;
      }
      if (ts.augments.has('aug_titan_vitality')) {
        hpMultPct += 0.16;
        dmgAmp += 0.12;
      }
      if (ts.augments.has('aug_unyielding_will')) ccResist += 0.25;
      if (ts.augments.has('aug_field_medic')) {
        maxHp += 60;
      }
      if (ts.augments.has('aug_lone_wolf')) {
        if (!getActiveBreakpoint(def.faction, ts.traits[def.faction] ?? 0)) {
          hpMultPct += 0.18;
          bonusAs += 0.18;
        }
      }
      if (ts.augments.has('aug_low_cost_miracle') && def.cost <= 3 && inst.star === 3) {
        hpMultPct += 0.42;
        ad *= 1.42;
        ap += 42;
      }
      if (ts.augments.has('aug_united_banners')) {
        ad += activeTraitCount * 4;
        ap += activeTraitCount * 4;
        maxHp += activeTraitCount * 35;
      }
      if (ts.augments.has('aug_master_armory') && craftedCount > 0) {
        maxHp += craftedCount * 85;
        bonusAs += craftedCount * 0.08;
      }

      maxHp = Math.round(maxHp * (1 + hpMultPct));

      const u = new CombatUnit({
        uid: `t${team}_u${uidSeq++}`,
        instanceId: inst.instanceId,
        championId: def.id,
        name: def.name,
        team,
        star: inst.star,
        cost: def.cost,
        faction: def.faction,
        classes: def.classes,
        role: def.role,
        isSummon: false,
        pos,
        maxHp,
        ad,
        as,
        range: def.stats.range,
        armor,
        mr,
        startMana,
        maxMana: def.stats.maxMana,
        critChance,
        critMult,
        moveSpeed: def.stats.moveSpeed,
        items: inst.items,
      });
      u.ap = ap;
      u.bonusAs = bonusAs;
      u.omnivamp = omnivamp;
      u.damageAmp = dmgAmp;
      u.damageReduction = dmgRed;
      u.ccResist = ccResist;
      u.healShieldAmp = healShieldAmp;
      u.canAbilityCrit = canAbilityCrit;
      u.critDmgTakenReduction = critDmgTakenRed;
      for (const et of extraTraits) u.extraTraits.add(et);

      // Crimson Empire 8-piece starts at full battle spirit (15 stacks)
      const crimBp = u.hasTrait('crimson_empire') ? getActiveBreakpoint('crimson_empire', ts.traits.crimson_empire ?? 0) : null;
      if (crimBp && crimBp.params.startFull) {
        u.crimsonStacks = crimBp.params.maxStacks;
      }

      // Start-of-combat item & augment effects
      if (u.hasItem('aegis_prism')) {
        const sh = u.addShield(280 * (1 + u.healShieldAmp), 6, 0, 'aegis_prism');
        u.shieldingDone += sh;
        u.ap += 20;
      }
      if (u.hasItem('quicksilver_veil')) {
        u.ccImmuneUntil = 10;
      }
      if (u.hasItem('serene_cowl') && inst.row <= 1) {
        u.armor += 18;
        u.mr += 18;
      }
      if (ts.augments.has('aug_first_strike')) {
        u.addTimedBuff('dmg_amp', 0.22, 8, 0);
        u.addTimedBuff('as_pct', 0.15, 8, 0);
      }
      if (ts.augments.has('aug_aegis_blessing')) {
        const sh = u.addShield((220 + Math.round(u.maxHp * 0.08)) * (1 + u.healShieldAmp), 7, 0, 'aug_aegis');
        u.shieldingDone += sh;
      }

      grid.place(u.uid, pos);
      units.push(u);
    }

    // F05 Clockwork Forge Mechanical Construct spawn (does NOT count toward traits or population!)
    const forgeBp = getActiveBreakpoint('clockwork_forge', ts.traits.clockwork_forge ?? 0);
    if (forgeBp) {
      const choice: MechanicalConstructChoice = input.constructChoice ?? { type: 'heavy_bastion', row: 0, col: 3 };
      const cSpec = MECHANICAL_CONSTRUCTS[choice.type];
      const totalForgeStars = input.units
        .filter((u) => CHAMPION_BY_ID[u.championId]?.faction === 'clockwork_forge' || u.items.includes('emblem_clockwork_forge'))
        .reduce((acc, u) => acc + u.star, 0);
      const starMult = 1 + Math.max(0, totalForgeStars - 2) * 0.16;
      const tierMult = forgeBp.params.statMult ?? 1.0;
      const rawPos = ownToArena(choice.row, choice.col, team);
      const pos = grid.findNearestFreeHex(rawPos, 4) ?? rawPos;
      const construct = new CombatUnit({
        uid: `t${team}_construct_${uidSeq++}`,
        instanceId: `construct_${team}`,
        championId: `construct_${choice.type}`,
        name: cSpec.name,
        team,
        star: (forgeBp.params.tier as 1 | 2 | 3) ?? 1,
        cost: 0,
        faction: 'clockwork_forge',
        classes: [],
        role: cSpec.role,
        isSummon: true,
        pos,
        maxHp: Math.round(cSpec.baseHp * tierMult * starMult),
        ad: Math.round(cSpec.baseAd * tierMult * starMult),
        as: cSpec.as,
        range: cSpec.range,
        armor: cSpec.armor + 10 * (forgeBp.params.tier ?? 1),
        mr: cSpec.mr + 10 * (forgeBp.params.tier ?? 1),
        startMana: 20,
        maxMana: cSpec.maxMana,
        critChance: 0.15,
        critMult: 1.4,
        moveSpeed: choice.type === 'auto_turret' ? 1.0 : 1.4,
        items: [],
        constructType: choice.type as ConstructType,
        constructTier: forgeBp.params.tier ?? 1,
      });
      grid.place(construct.uid, pos);
      units.push(construct);
    }
  };

  spawnTeam(0, team0Input);
  spawnTeam(1, team1Input);

  // Snapshot initial units for client replay rendering
  const initialUnits: CombatUnitSnapshot[] = units.map((u) => ({
    uid: u.uid,
    instanceId: u.instanceId,
    championId: u.championId,
    name: u.name,
    team: u.team,
    star: u.star,
    cost: u.cost,
    faction: u.faction,
    classes: [...u.classes],
    role: u.role,
    isSummon: u.isSummon,
    constructType: u.constructType,
    row: u.pos.row,
    col: u.pos.col,
    maxHp: u.maxHp,
    hp: u.hp,
    shield: Math.round(u.getTotalShield(0)),
    maxMana: u.maxMana,
    mana: Math.round(u.mana),
    items: [...u.items],
    alive: true,
    reviving: false,
  }));

  pushEvent({ kind: 'start', label: `stage_${options.stage}` });

  // ==================== 2. Helper Systems (Damage, Heal, CC, Death, Traits) ====================
  const getAliveEnemies = (team: 0 | 1) => units.filter((u) => u.team !== team && u.alive && !u.reviving);
  const getAliveAllies = (team: 0 | 1) => units.filter((u) => u.team === team && u.alive && !u.reviving);
  const getTeamActiveOrReviving = (team: 0 | 1) => units.filter((u) => u.team === team && (u.alive || u.reviving));

  const pickNightPactPrey = (team: 0 | 1): string | null => {
    const enemies = getAliveEnemies(team);
    if (enemies.length === 0) return null;
    enemies.sort((a, b) => {
      const ra = a.hp / Math.max(1, a.maxHp);
      const rb = b.hp / Math.max(1, b.maxHp);
      if (Math.abs(ra - rb) > 0.005) return ra - rb;
      // Tie-break: lower effective HP (hp * (1 + avgResist/100))
      const ehpA = a.hp * (1 + (a.armor + a.mr) / 200);
      const ehpB = b.hp * (1 + (b.armor + b.mr) / 200);
      return ehpA - ehpB;
    });
    return enemies[0].uid;
  };

  for (const t of [0, 1] as const) {
    if (getActiveBreakpoint('night_pact', teamStates[t].traits.night_pact ?? 0)) {
      teamStates[t].preyUid = pickNightPactPrey(t);
    }
  }

  const getOvertimeHealMult = () =>
    nowSec <= rules.baseDurationSec ? 1.0 : Math.max(0.15, 1.0 - (nowSec - rules.baseDurationSec) * rules.overtimeHealReductionPerSec);

  const countAttackersOn = (targetUid: string): number => {
    let n = 0;
    for (const u of units) {
      if (u.alive && !u.reviving && u.targetUid === targetUid) n++;
    }
    return n;
  };

  const triggerFirstContactHooks = (unit: CombatUnit) => {
    if (unit.triggeredFlags.has('first_contact')) return;
    unit.triggeredFlags.add('first_contact');
    const ts = teamStates[unit.team];
    // F01 花果齐天 first-contact shield
    const crimBp = unit.hasTrait('crimson_empire') ? getActiveBreakpoint('crimson_empire', ts.traits.crimson_empire ?? 0) : null;
    if (crimBp && crimBp.params.contactShieldPct > 0) {
      host.shieldUnit(unit, unit, unit.maxHp * crimBp.params.contactShieldPct, 5, '齐天护盾');
    }
    // Dedicated melee item: vanguard_buckler_blade
    if (unit.hasItem('vanguard_buckler_blade')) {
      host.shieldUnit(unit, unit, unit.maxHp * 0.22, 5, '破阵接敌盾');
      unit.addTimedBuff('ad_pct', 0.12, 8, nowSec);
    }
    // Melee augment: aug_close_quarters
    if (ts.augments.has('aug_close_quarters') && unit.range === 1) {
      unit.ccResist = Math.min(0.85, unit.ccResist + 0.35);
      host.shieldUnit(unit, unit, 160, 5, '狭路相逢');
    }
  };

  const handleUnitDeath = (victim: CombatUnit, killer: CombatUnit | null) => {
    if (!victim.alive) return;
    victim.alive = false;
    victim.deathTimeSec = nowSec;
    grid.remove(victim.uid, victim.pos);
    grid.releaseReservationsForTarget(victim.uid);
    pushEvent({ kind: 'death', actorUid: victim.uid, targetUid: killer?.uid, fromRow: victim.pos.row, fromCol: victim.pos.col, label: victim.name });

    const killerTeam = killer ? killer.team : (victim.team === 0 ? 1 : 0);
    const victimTeam = victim.team;

    // Takedown tracking (non-summon victims, and never double-counted after Nether revival!)
    if (!victim.isSummon && !victim.hasRevived) {
      if (killer) killer.kills++;
      for (const u of units) {
        if (u.team === killerTeam && (u.uid === killer?.uid || u.damagedEnemies.has(victim.uid))) {
          u.takedowns++;
          // Warlord Cleaver kill haste (refreshing non-stacking unique effect)
          if (u.alive && u.hasItem('warlord_cleaver')) {
            const cd = u.itemIcds.get('warlord_cleaver') ?? -10;
            if (nowSec >= cd) {
              u.itemIcds.set('warlord_cleaver', nowSec + 0.5);
              u.setOrRefreshTimedBuff('cleaver_ms', 0.40, 4, nowSec);
              u.setOrRefreshTimedBuff('cleaver_as', 0.25, 4, nowSec);
            }
          }
          // Shadowblade 6 kill haste (refreshing)
          const shadBp = u.hasTrait('shadowblade') ? getActiveBreakpoint('shadowblade', teamStates[u.team].traits.shadowblade ?? 0) : null;
          if (u.alive && shadBp && shadBp.params.killAsBonus > 0) {
            u.setOrRefreshTimedBuff('shadowblade_as', shadBp.params.killAsBonus, 4, nowSec);
          }
          // Azure Chalice kill amp (refreshing unique effect)
          if (u.alive && u.hasItem('azure_chalice')) {
            u.setOrRefreshTimedBuff('chalice_amp', 0.12, 3, nowSec);
          }
        }
      }
    }

    // F04 Night Pact prey death trigger
    const kState = teamStates[killerTeam];
    const nightBp = getActiveBreakpoint('night_pact', kState.traits.night_pact ?? 0);
    if (nightBp && kState.preyUid === victim.uid) {
      for (const u of getAliveAllies(killerTeam)) {
        if (u.hasTrait('night_pact') && (u.uid === killer?.uid || u.damagedEnemies.has(victim.uid))) {
          if (nightBp.params.killHealPct > 0) {
            host.healUnit(u, u, u.maxHp * nightBp.params.killHealPct, '妖域噬魂');
          }
          if (nightBp.params.killAsBonus > 0) {
            u.setOrRefreshTimedBuff('nightpact_as', nightBp.params.killAsBonus, 4, nowSec);
            u.dodgePct = Math.max(u.dodgePct, nightBp.params.killDodge);
            u.dodgeUntil = Math.max(u.dodgeUntil, nowSec + 4);
          }
        }
      }
      if (nightBp.params.remark) {
        kState.preyUid = pickNightPactPrey(killerTeam);
      }
    }

    // 34 牛头 (guzu) first death spawns destroyable bone wall blocker (5s, summon, no traits)
    if (victim.championId === 'guzu' && !victim.triggeredFlags.has('guzu_wall')) {
      victim.triggeredFlags.add('guzu_wall');
      const def = CHAMPION_BY_ID.guzu;
      const wallHp = def.ability.secondaryValues?.[victim.star - 1] ?? 320;
      host.spawnSummon(victim, {
        name: '幽冥骨墙',
        pos: victim.pos,
        hp: wallHp,
        ad: 10,
        armor: 35,
        mr: 35,
        durationSec: 5,
      });
    }

    // F07 Nether Court: each original non-summon ally grants death stats ONCE + 4-piece revival ONCE
    if (!victim.isSummon && !victim.deathCounted) {
      victim.deathCounted = true;
      teamStates[victimTeam].nonSummonDeaths++;
      const netherBp = getActiveBreakpoint('nether_court', teamStates[victimTeam].traits.nether_court ?? 0);
      if (netherBp) {
        for (const a of getAliveAllies(victimTeam)) {
          if (a.hasTrait('nether_court')) {
            a.bonusAd += netherBp.params.deathAdAp ?? 6;
            a.ap += netherBp.params.deathAdAp ?? 6;
            a.armor += netherBp.params.deathResist ?? 5;
            a.mr += netherBp.params.deathResist ?? 5;
          }
        }
        // 4 Nether Court revival (3s delay, 35% maxHP, strictly once!)
        if (netherBp.params.revive && victim.hasTrait('nether_court') && !victim.hasRevived) {
          victim.hasRevived = true;
          victim.reviving = true;
          victim.reviveReadyAt = nowSec + (netherBp.params.reviveDelaySec ?? 3);
          pushEvent({ kind: 'revive_start', actorUid: victim.uid, fromRow: victim.pos.row, fromCol: victim.pos.col, label: '幽冥复生中' });
        }
      }
    }
  };

  const host: CombatHost = {
    get nowSec() {
      return nowSec;
    },
    rng,
    grid,
    units,
    getAliveEnemies,
    getAliveAllies,
    getNonSummonDeathCount: (team?: 0 | 1) => {
      if (team === 0) return teamStates[0].nonSummonDeaths;
      if (team === 1) return teamStates[1].nonSummonDeaths;
      return teamStates[0].nonSummonDeaths + teamStates[1].nonSummonDeaths;
    },
    dealDamage(attacker, target, rawAmount, damageType, opts = {}) {
      if (!target.alive || target.reviving) return 0;
      const triggerDepth = opts.triggerDepth ?? 0;
      if (target.invulnUntil > nowSec) return 0;

      // Dodge check (auto attacks only)
      if (!opts.isAbility && target.dodgeUntil > nowSec && rng.chance(target.dodgePct)) {
        pushEvent({ kind: 'status', actorUid: target.uid, label: '闪避' });
        return 0;
      }

      const ats = teamStates[attacker.team];

      // Damage amplification stack
      let amp =
        1 +
        attacker.damageAmp +
        attacker.sumTimedBuff('dmg_amp', nowSec) +
        attacker.sumTimedBuff('breaker_amp', nowSec) +
        attacker.sumTimedBuff('chalice_amp', nowSec) +
        attacker.crimsonStacks * 0.01 +
        attacker.lethalTempoStacks * 0.015;
      if (attacker.championId === 'zhanwang') {
        const missingSteps = Math.floor(((1 - attacker.hp / Math.max(1, attacker.maxHp)) * 100) / 10);
        amp += missingSteps * 0.05;
      }
      // F04 Night Pact prey amp
      const nightBp = attacker.hasTrait('night_pact') ? getActiveBreakpoint('night_pact', ats.traits.night_pact ?? 0) : null;
      if (nightBp && ats.preyUid === target.uid) {
        amp += nightBp.params.preyDmgAmp ?? 0.2;
      }
      // F06 Sky Hunters distance amp
      const skyBp = attacker.hasTrait('sky_hunters') ? getActiveBreakpoint('sky_hunters', ats.traits.sky_hunters ?? 0) : null;
      if (skyBp) {
        const d = Math.min(skyBp.params.maxHexStacks ?? 5, hexDistance(attacker.pos, target.pos));
        amp += d * (skyBp.params.dmgPerHex ?? 0.04);
      }
      // Close-range melee item: bloodforged_glaive
      if (attacker.hasItem('bloodforged_glaive') && hexDistance(attacker.pos, target.pos) <= 1) {
        amp += 0.18;
      }
      // Giant slayer item
      if (attacker.hasItem('piercing_longbow') && target.maxHp >= 1400) {
        amp += 0.22;
      }
      // Shield breaker item (refreshing non-stacking +18% amp for 3s)
      if (attacker.hasItem('breaker_flail') && target.getTotalShield(nowSec) > 0) {
        attacker.setOrRefreshTimedBuff('breaker_amp', 0.18, 3, nowSec);
      }

      // Crit roll
      const canCrit = opts.canCrit ?? (!opts.isAbility || attacker.canAbilityCrit);
      let isCrit = false;
      let critScale = 1.0;
      if (canCrit && rng.chance(Math.min(1.0, attacker.critChance))) {
        isCrit = true;
        const extraCrit = (attacker.critMult - 1) * (1 - target.critDmgTakenReduction);
        critScale = 1 + Math.max(0.1, extraCrit);
      }

      const preMit = Math.max(1, rawAmount * amp * critScale * combatDamageMultiplier(nowSec));

      // Armor / MR mitigation
      const attackersOnTarget = countAttackersOn(target.uid);
      let postMit = preMit;
      if (damageType === 'physical') {
        const effArmor = target.getEffectiveArmor(nowSec, attackersOnTarget);
        postMit = preMit * (100 / (100 + effArmor));
      } else if (damageType === 'magic') {
        const effMr = target.getEffectiveMr(nowSec, attackersOnTarget);
        postMit = preMit * (100 / (100 + effMr));
      }
      const dr = target.getEffectiveDamageReduction(nowSec, attackersOnTarget);
      const finalDmg = Math.max(1, postMit * (1 - dr));

      // Apply shield absorption first
      let rem = finalDmg;
      let shieldAbsorbed = 0;
      for (const sh of target.shields) {
        if (sh.expiresAt <= nowSec || sh.amount <= 0) continue;
        const absorbed = Math.min(sh.amount, rem);
        sh.amount -= absorbed;
        shieldAbsorbed += absorbed;
        rem -= absorbed;
        if (rem <= 0) break;
      }

      const hpLoss = Math.min(target.hp, rem);
      target.hp -= hpLoss;
      const effDmg = shieldAbsorbed + hpLoss;

      // Record stats (preserve raw damageDealt + track non-overkill effective damage & attack/ability split)
      attacker.damageDealt += finalDmg;
      attacker.effectiveDamageDealt += effDmg;
      if (damageType === 'physical') attacker.physicalDamage += finalDmg;
      else if (damageType === 'magic') attacker.magicDamage += finalDmg;
      else attacker.trueDamage += finalDmg;
      if (opts.isAbility) attacker.abilityDamage += effDmg;
      else attacker.attackDamage += effDmg;
      target.damageTaken += finalDmg;
      target.effectiveDamageTaken += effDmg;
      if (!target.isSummon) attacker.damagedEnemies.add(target.uid);

      // Mana gained from taking damage (s1-v0.2: capped at 16 per hit so late-game AOE doesn't chain-wipe in 4s)
      if (target.manaLockUntil <= nowSec && target.maxMana < 900) {
        let manaGain = Math.min(16, preMit * 0.008 + finalDmg * 0.042);
        const isFrontRow = target.team === 0 ? target.startPos.row <= 5 : target.startPos.row >= 2;
        if (target.hasItem('serene_cowl') && isFrontRow) {
          manaGain += 2.5;
        }
        target.mana = Math.min(target.maxMana, target.mana + manaGain);
      }

      // First-contact triggers
      triggerFirstContactHooks(attacker);
      triggerFirstContactHooks(target);

      // Defender on-damaged triggers (strict triggerDepth guard against recursion!)
      if (triggerDepth === 0) {
        // Crimson Empire on-damaged battle spirit (0.5s ICD)
        const defCrim = target.hasTrait('crimson_empire') ? getActiveBreakpoint('crimson_empire', teamStates[target.team].traits.crimson_empire ?? 0) : null;
        if (defCrim && nowSec - target.crimsonLastHitStackAt >= 0.5) {
          target.crimsonLastHitStackAt = nowSec;
          target.crimsonStacks = Math.min(defCrim.params.maxStacks, target.crimsonStacks + 1);
        }
        // Yanmu passive bark hardening
        if (target.championId === 'yanmu' && target.yanmuBarkStacks < 12) {
          target.yanmuBarkStacks++;
        }
        // Colossus Harness stacking on damage taken
        if (target.hasItem('colossus_harness') && target.titanStacks < 20 && nowSec - target.titanLastStackAt >= 0.25) {
          target.titanLastStackAt = nowSec;
          target.titanStacks++;
        }
        // Thorn Bastion reflect (ICD 1.5s, triggerDepth = 1 prevents recursion!)
        if (!opts.isAbility && target.hasItem('thorn_bastion')) {
          const readyAt = target.itemIcds.get('thorn_bastion') ?? -10;
          if (nowSec >= readyAt) {
            target.itemIcds.set('thorn_bastion', nowSec + 1.5);
            for (const e of getAliveEnemies(target.team)) {
              if (hexDistance(target.pos, e.pos) <= 1) {
                host.dealDamage(target, e, 85, 'magic', { isAbility: true, canCrit: false, triggerDepth: 1, label: '反伤' });
              }
            }
          }
        }
        // Sunder bow & ember tome triggers
        if (damageType === 'physical' && attacker.hasItem('sunder_bow')) {
          host.applyResistShred(attacker, target, 0.30, 0, 4);
        }
        if (opts.isAbility && attacker.hasItem('ember_tome')) {
          host.addDot(attacker, target, 'burn', target.maxHp * 0.10, 5, true);
          host.applyGrievous(attacker, target, 0.40, 5);
        }
        // Omnivamp healing
        let effVamp = attacker.omnivamp;
        const atkCrim = attacker.hasTrait('crimson_empire') ? getActiveBreakpoint('crimson_empire', ats.traits.crimson_empire ?? 0) : null;
        if (atkCrim && attacker.crimsonStacks >= atkCrim.params.maxStacks) {
          effVamp += atkCrim.params.omnivampAtMax ?? 0;
        }
        if (ats.augments.has('aug_blood_frenzy') && attacker.hp < attacker.maxHp * 0.5) {
          effVamp += 0.12;
        }
        if (effVamp > 0 && attacker.alive) {
          host.healUnit(attacker, attacker, finalDmg * effVamp, '吸血');
        }
        if (attacker.hasItem('runeblade_siphon')) {
          const lowAlly = [...getAliveAllies(attacker.team)].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
          if (lowAlly) host.healUnit(attacker, lowAlly, finalDmg * 0.10, '符文虹吸');
        }
      }

      pushEvent({
        kind: 'damage',
        actorUid: attacker.uid,
        targetUid: target.uid,
        toRow: target.pos.row,
        toCol: target.pos.col,
        amount: Math.round(finalDmg),
        damageType,
        isCrit,
        label: opts.label,
      });

      // Low-HP threshold triggers
      const hpRatio = target.hp / Math.max(1, target.maxHp);
      if (target.hp > 0) {
        if (hpRatio <= 0.50 && target.championId === 'maoding' && !target.triggeredFlags.has('maoding_low')) {
          target.triggeredFlags.add('maoding_low');
          const d = CHAMPION_BY_ID.maoding;
          host.shieldUnit(target, target, d.ability.baseValues[target.star - 1], 4, '应急装甲');
        }
        if (hpRatio <= 0.50 && target.hasItem('bloodforged_glaive') && !target.triggeredFlags.has('glaive_50')) {
          target.triggeredFlags.add('glaive_50');
          target.addTimedBuff('ad_pct', 0.25, 10, nowSec);
        }
        if (hpRatio <= 0.45 && target.hasItem('oath_bell') && !target.triggeredFlags.has('oath_bell')) {
          target.triggeredFlags.add('oath_bell');
          for (const a of getAliveAllies(target.team)) {
            if (hexDistance(target.pos, a.pos) <= 2) {
              host.shieldUnit(target, a, a.maxHp * 0.22, 5, '守护誓言');
              a.addTimedBuff('armor_flat', 20, 5, nowSec);
              a.addTimedBuff('mr_flat', 20, 5, nowSec);
            }
          }
        }
        // F01 花果齐天 8-piece cheat death invuln
        const crim8 = target.hasTrait('crimson_empire') ? getActiveBreakpoint('crimson_empire', teamStates[target.team].traits.crimson_empire ?? 0) : null;
        if (crim8 && crim8.params.cheatDeath && hpRatio <= 0.30 && !target.triggeredFlags.has('crimson_8_invuln')) {
          target.triggeredFlags.add('crimson_8_invuln');
          target.invulnUntil = nowSec + (crim8.params.invulnSec ?? 1.5);
          host.healUnit(target, target, target.maxHp * (crim8.params.healPct ?? 0.20), '金刚不坏');
          pushEvent({ kind: 'trait_proc', actorUid: target.uid, label: '齐天不屈!' });
        }
      }

      if (target.hp <= 0) {
        target.hp = 0;
        handleUnitDeath(target, attacker);
      }

      return finalDmg;
    },

    healUnit(source, target, amount, label) {
      if (!target.alive || target.reviving || amount <= 0) return 0;
      let eff = amount * (1 + source.healShieldAmp) * getOvertimeHealMult();
      if (target.grievousUntil > nowSec) {
        const gPct = teamStates[target.team].augments.has('aug_unyielding_will') ? target.grievousPct * 0.5 : target.grievousPct;
        eff *= 1 - gPct;
      }
      const healed = Math.min(target.maxHp - target.hp, Math.max(0, eff));
      if (healed <= 0.5) return 0;
      target.hp += healed;
      source.healingDone += healed;
      pushEvent({ kind: 'heal', actorUid: source.uid, targetUid: target.uid, toRow: target.pos.row, toCol: target.pos.col, amount: Math.round(healed), label });

      // 17 鹿鸣 Life Link shares 40% healing (one-hop guarded by label check)
      if (label !== '链接共享' && target.linkedUntil > nowSec && target.linkedAllyUid) {
        const partner = units.find((u) => u.uid === target.linkedAllyUid && u.alive);
        if (partner) host.healUnit(source, partner, healed * 0.4, '链接共享');
      }
      return healed;
    },

    shieldUnit(source, target, amount, durationSec, label) {
      if (!target.alive || target.reviving || amount <= 0) return 0;
      const val = target.addShield(amount * (1 + source.healShieldAmp), durationSec, nowSec, label ?? 'shield');
      source.shieldingDone += val;
      pushEvent({ kind: 'shield', actorUid: source.uid, targetUid: target.uid, toRow: target.pos.row, toCol: target.pos.col, amount: Math.round(val), label });
      return val;
    },

    applyStun(source, target, durationSec) {
      if (!target.alive || target.reviving) return false;
      // Dedicated melee item: windstep_sash cleanses first CC + 4s immune
      if (target.hasItem('windstep_sash') && !target.triggeredFlags.has('windstep_sash')) {
        target.triggeredFlags.add('windstep_sash');
        target.ccImmuneUntil = Math.max(target.ccImmuneUntil, nowSec + 4);
        target.addTimedBuff('as_pct', 0.20, 4, nowSec);
        pushEvent({ kind: 'item_proc', actorUid: target.uid, label: '疾风解控!' });
        return false;
      }
      if (target.ccImmuneUntil > nowSec) return false;
      const warlockBp = source.hasTrait('warlock') ? getActiveBreakpoint('warlock', teamStates[source.team].traits.warlock ?? 0) : null;
      const durAmp = 1 + (warlockBp?.params.debuffDurAmp ?? 0);
      const defCrim = target.hasTrait('crimson_empire') ? getActiveBreakpoint('crimson_empire', teamStates[target.team].traits.crimson_empire ?? 0) : null;
      const crimCcRes = defCrim && target.crimsonStacks >= defCrim.params.maxStacks ? (defCrim.params.ccResistAtMax ?? 0) : 0;
      const resist = Math.min(0.8, target.ccResist + crimCcRes);
      const effDur = Math.max(0.25, durationSec * durAmp * (1 - resist));
      target.stunUntil = Math.max(target.stunUntil, nowSec + effDur);
      target.attackWindupRemaining = 0;
      target.pendingAttackTargetUid = null;
      source.ccDurationSec += effDur;
      grid.releaseAttackSlotForUnit(target.uid);
      pushEvent({ kind: 'status', actorUid: source.uid, targetUid: target.uid, label: `眩晕${effDur.toFixed(1)}s` });
      return true;
    },

    applySilence(source, target, durationSec) {
      if (!target.alive || target.reviving) return;
      if (target.hasItem('windstep_sash') && !target.triggeredFlags.has('windstep_sash')) {
        target.triggeredFlags.add('windstep_sash');
        target.ccImmuneUntil = Math.max(target.ccImmuneUntil, nowSec + 4);
        target.addTimedBuff('as_pct', 0.20, 4, nowSec);
        pushEvent({ kind: 'item_proc', actorUid: target.uid, label: '疾风解控!' });
        return;
      }
      if (target.ccImmuneUntil > nowSec) return;
      const warlockBp = source.hasTrait('warlock') ? getActiveBreakpoint('warlock', teamStates[source.team].traits.warlock ?? 0) : null;
      const defCrim = target.hasTrait('crimson_empire') ? getActiveBreakpoint('crimson_empire', teamStates[target.team].traits.crimson_empire ?? 0) : null;
      const crimCcRes = defCrim && target.crimsonStacks >= defCrim.params.maxStacks ? (defCrim.params.ccResistAtMax ?? 0) : 0;
      const resist = Math.min(0.8, target.ccResist + crimCcRes);
      const effDur = durationSec * (1 + (warlockBp?.params.debuffDurAmp ?? 0)) * (1 - resist);
      target.silenceUntil = Math.max(target.silenceUntil, nowSec + effDur);
      source.ccDurationSec += effDur;
      pushEvent({ kind: 'status', actorUid: source.uid, targetUid: target.uid, label: '沉默' });
    },

    applyGrievous(source, target, pct, durationSec) {
      if (!target.alive) return;
      const warlockBp = source.hasTrait('warlock') ? getActiveBreakpoint('warlock', teamStates[source.team].traits.warlock ?? 0) : null;
      const effDur = durationSec * (1 + (warlockBp?.params.debuffDurAmp ?? 0));
      target.grievousPct = Math.max(target.grievousPct, pct);
      target.grievousUntil = Math.max(target.grievousUntil, nowSec + effDur);
    },

    applyWeaken(source, target, pct, durationSec) {
      if (!target.alive) return;
      const warlockBp = source.hasTrait('warlock') ? getActiveBreakpoint('warlock', teamStates[source.team].traits.warlock ?? 0) : null;
      const effDur = durationSec * (1 + (warlockBp?.params.debuffDurAmp ?? 0));
      target.weakenPct = Math.max(target.weakenPct, pct);
      target.weakenUntil = Math.max(target.weakenUntil, nowSec + effDur);
    },

    applyResistShred(source, target, armorPct, mrPct, durationSec) {
      if (!target.alive) return;
      const warlockBp = source.hasTrait('warlock') ? getActiveBreakpoint('warlock', teamStates[source.team].traits.warlock ?? 0) : null;
      const effDur = durationSec * (1 + (warlockBp?.params.debuffDurAmp ?? 0));
      if (armorPct > 0) {
        target.sunderPct = Math.max(target.sunderPct, armorPct);
        target.sunderUntil = Math.max(target.sunderUntil, nowSec + effDur);
      }
      if (mrPct > 0) {
        target.shredPct = Math.max(target.shredPct, mrPct);
        target.shredUntil = Math.max(target.shredUntil, nowSec + effDur);
      }
    },

    addDot(source, target, kind, totalDmg, durationSec, isTrue) {
      if (!target.alive || durationSec <= 0) return;
      const dps = totalDmg / durationSec;
      const expiresAt = nowSec + durationSec;
      // Burn effects refresh (take max DPS & extend duration) instead of stacking infinitely;
      // Poison effects (e.g. 小龙女 stackable poison) explicitly stack as designed.
      if (kind === 'burn') {
        const existing = target.dots.find((d) => d.kind === 'burn' && d.expiresAt > nowSec);
        if (existing) {
          existing.dps = Math.max(existing.dps, dps);
          existing.isTrue = existing.isTrue || isTrue;
          existing.expiresAt = Math.max(existing.expiresAt, expiresAt);
          existing.sourceUid = source.uid;
          return;
        }
      }
      target.dots.push({
        sourceUid: source.uid,
        lastPulse: nowSec,
        kind,
        dps,
        isTrue,
        expiresAt,
      });
    },

    repositionUnit(unit, dest, label) {
      if (!unit.alive || !grid.isFree(dest, unit.uid)) return false;
      const from = { ...unit.pos };
      if (!grid.move(unit.uid, from, dest)) return false;
      unit.pos = { ...dest };
      grid.releaseAttackSlotForUnit(unit.uid);
      pushEvent({ kind: 'move', actorUid: unit.uid, fromRow: from.row, fromCol: from.col, toRow: dest.row, toCol: dest.col, label });
      return true;
    },

    spawnSummon(owner, spec) {
      const cell = grid.findNearestFreeHex(spec.pos, 2);
      if (!cell) return null;
      const s = new CombatUnit({
        uid: `t${owner.team}_sum_${uidSeq++}`,
        instanceId: `sum_${owner.uid}_${uidSeq}`,
        championId: 'summon_bone_wall',
        name: spec.name,
        team: owner.team,
        star: 1,
        cost: 0,
        faction: owner.faction,
        classes: [],
        role: 'tank',
        isSummon: true,
        pos: cell,
        maxHp: spec.hp,
        ad: spec.ad,
        as: 0.5,
        range: 1,
        armor: spec.armor,
        mr: spec.mr,
        startMana: 0,
        maxMana: 999,
        critChance: 0,
        critMult: 1.0,
        moveSpeed: 0.5,
        items: [],
      });
      s.ownerUid = owner.uid;
      s.summonExpiresAt = nowSec + spec.durationSec;
      grid.place(s.uid, cell);
      units.push(s);
      pushEvent({ kind: 'summon', actorUid: owner.uid, targetUid: s.uid, toRow: cell.row, toCol: cell.col, label: spec.name });
      return s;
    },

    emit(ev) {
      pushEvent(ev);
    },
  };

  // ==================== 3. Main Fixed-Timestep Simulation Loop (20 Hz) ====================
  const performBasicAttack = (attacker: CombatUnit, target: CombatUnit, isExtraShot = false, extraShotMult = 0.78) => {
    if (!attacker.alive || !target.alive) return;
    attacker.attackCount++;
    if (attacker.timeToFirstAttackSec === null) {
      attacker.timeToFirstAttackSec = nowSec;
      attacker.firstEngagePos = { ...attacker.pos };
    }

    const ad = attacker.getEffectiveAd(nowSec);
    const dmgScale = isExtraShot ? extraShotMult : 1.0;

    pushEvent({
      kind: attacker.range > 1 ? 'projectile' : 'attack',
      actorUid: attacker.uid,
      targetUid: target.uid,
      fromRow: attacker.pos.row,
      fromCol: attacker.pos.col,
      toRow: target.pos.row,
      toCol: target.pos.col,
    });

    // Focus tracking (Sky Hunters 4 + 30 白翎)
    if (attacker.focusTargetUid === target.uid) {
      attacker.focusHitStacks++;
    } else {
      attacker.focusTargetUid = target.uid;
      attacker.focusHitStacks = 1;
    }

    const skyBp = attacker.hasTrait('sky_hunters') ? getActiveBreakpoint('sky_hunters', teamStates[attacker.team].traits.sky_hunters ?? 0) : null;
    if (skyBp && skyBp.params.focusShredPerHit > 0) {
      const shPct = Math.min(skyBp.params.maxFocusShred, attacker.focusHitStacks * skyBp.params.focusShredPerHit);
      host.applyResistShred(attacker, target, shPct, 0, 3);
    }

    let extraPhys = 0;
    if (attacker.hasItem('tempest_recurve')) extraPhys += target.maxHp * 0.03;
    host.dealDamage(attacker, target, ad * dmgScale + extraPhys, 'physical', { isAbility: false, label: isExtraShot ? '追加射击' : undefined });

    // Mana gain on basic attack (+10 base, +5 per battle_hymn_spear)
    if (attacker.manaLockUntil <= nowSec && attacker.maxMana < 900) {
      attacker.mana = Math.min(attacker.maxMana, attacker.mana + 10 + attacker.countItem('battle_hymn_spear') * 5);
    }

    // Crimson Empire on-attack battle spirit
    const crimBp = attacker.hasTrait('crimson_empire') ? getActiveBreakpoint('crimson_empire', teamStates[attacker.team].traits.crimson_empire ?? 0) : null;
    if (crimBp) {
      attacker.crimsonStacks = Math.min(crimBp.params.maxStacks, attacker.crimsonStacks + 1);
    }

    // Chiyu passive every 3rd basic attack cleave!
    if (attacker.championId === 'chiyu' && attacker.attackCount % 3 === 0) {
      const enemies = getAliveEnemies(attacker.team).filter((e) => hexDistance(attacker.pos, e.pos) <= 1);
      for (const e of enemies) {
        if (e.uid !== target.uid) {
          host.dealDamage(attacker, e, ad * 0.75, 'physical', { isAbility: true, triggerDepth: 1, label: '连斩被动' });
        }
      }
    }

    // On-attack items & augments
    if (attacker.hasItem('chrono_accelerator')) attacker.chronoAsStacks += attacker.countItem('chrono_accelerator');
    if (attacker.hasItem('colossus_harness') && attacker.titanStacks < 20 && nowSec - attacker.titanLastStackAt >= 0.25) {
      attacker.titanLastStackAt = nowSec;
      attacker.titanStacks++;
    }
    if (teamStates[attacker.team].augments.has('aug_lethal_tempo') && attacker.lethalTempoStacks < 12) {
      attacker.lethalTempoStacks++;
    }
    // Crimson Vow Axe melee cleave heal when >= 2 adjacent enemies
    if (attacker.hasItem('crimson_vow_axe')) {
      const adj = getAliveEnemies(attacker.team).filter((e) => hexDistance(attacker.pos, e.pos) <= 1).length;
      const cd = attacker.itemIcds.get('crimson_vow_axe') ?? -10;
      if (adj >= 2 && nowSec >= cd) {
        attacker.itemIcds.set('crimson_vow_axe', nowSec + 1.0);
        host.healUnit(attacker, attacker, attacker.maxHp * 0.04, '誓约斧回血');
      }
    }
    // Arc Bolt Bow every 3rd attack chain lightning
    if (attacker.hasItem('arc_bolt_bow') && attacker.attackCount % 3 === 0) {
      const targets = getAliveEnemies(attacker.team)
        .sort((a, b) => hexDistance(target.pos, a.pos) - hexDistance(target.pos, b.pos))
        .slice(0, 3);
      for (const e of targets) {
        host.applyResistShred(attacker, e, 0, 0.15, 3);
        host.dealDamage(attacker, e, 65, 'magic', { isAbility: true, triggerDepth: 1, label: '连锁闪电' });
      }
    }
    // Gale Twinbow split bolt
    if (!isExtraShot && attacker.hasItem('gale_twinbow')) {
      const secondary = getAliveEnemies(attacker.team).find((e) => e.uid !== target.uid && hexDistance(attacker.pos, e.pos) <= attacker.range + 1);
      if (secondary) {
        host.dealDamage(attacker, secondary, ad * 0.55, 'physical', { isAbility: false, triggerDepth: 1, label: '分裂箭' });
      }
    }
    // Ranger 4/6 extra shot
    if (!isExtraShot) {
      const rangBp = attacker.hasTrait('ranger') ? getActiveBreakpoint('ranger', teamStates[attacker.team].traits.ranger ?? 0) : null;
      if (rangBp && rangBp.params.extraShotEvery > 0 && attacker.attackCount % rangBp.params.extraShotEvery === 0 && target.alive) {
        performBasicAttack(attacker, target, true, rangBp.params.extraShotMult ?? 0.78);
      }
    }
  };

  const triggerOnCastHooks = (caster: CombatUnit, primaryTarget: CombatUnit | null) => {
    const ts = teamStates[caster.team];
    // Warlock 4/6 shred on cast
    const warlockBp = caster.hasTrait('warlock') ? getActiveBreakpoint('warlock', ts.traits.warlock ?? 0) : null;
    if (warlockBp && warlockBp.params.shredPct > 0 && primaryTarget && primaryTarget.alive) {
      host.applyResistShred(caster, primaryTarget, warlockBp.params.shredPct, warlockBp.params.shredPct, warlockBp.params.shredDurSec ?? 4);
    }
    // Azure Chalice mana refund
    if (caster.hasItem('azure_chalice')) {
      caster.mana = Math.min(caster.maxMana, caster.mana + 15);
    }
    // Enemy Resonance Orb magic punish within 2 hexes
    for (const e of getAliveEnemies(caster.team)) {
      if (e.hasItem('resonance_orb') && hexDistance(e.pos, caster.pos) <= 2) {
        host.dealDamage(e, caster, 75, 'magic', { isAbility: true, canCrit: false, triggerDepth: 1, label: '震荡反击' });
      }
    }
    // F02 Astral Council mana share & Starfall (Starfall does NOT increment counter -> zero infinite loop!)
    const astralBp = caster.hasTrait('astral_council') ? getActiveBreakpoint('astral_council', ts.traits.astral_council ?? 0) : null;
    if (astralBp) {
      for (const a of getAliveAllies(caster.team)) {
        if (a.uid !== caster.uid && a.hasTrait('astral_council') && a.maxMana < 900) {
          a.mana = Math.min(a.maxMana, a.mana + (astralBp.params.manaShare ?? 3));
        }
      }
      if (astralBp.params.starfallCasts > 0) {
        ts.astralCastCounter++;
        if (ts.astralCastCounter >= astralBp.params.starfallCasts) {
          ts.astralCastCounter = 0;
          const enemies = getAliveEnemies(caster.team);
          if (enemies.length > 0) {
            let bestCenter = enemies[0];
            let bestCnt = -1;
            for (const e of enemies) {
              const c = enemies.filter((o) => hexDistance(e.pos, o.pos) <= 1).length;
              if (c > bestCnt) {
                bestCnt = c;
                bestCenter = e;
              }
            }
            pushEvent({ kind: 'trait_proc', actorUid: caster.uid, toRow: bestCenter.pos.row, toCol: bestCenter.pos.col, label: '昆仑星落天劫!' });
            for (const e of enemies) {
              if (hexDistance(bestCenter.pos, e.pos) <= 1) {
                host.dealDamage(caster, e, astralBp.params.starfallDmg, 'magic', { isAbility: true, triggerDepth: 1, label: '星落天劫' });
                if (astralBp.params.stunSec > 0) host.applyStun(caster, e, astralBp.params.stunSec);
              }
            }
          }
        }
      }
    }
  };

  // Fixed-timestep tick loop
  const totalTicks = Math.round(maxDuration / dt);
  for (let tick = 1; tick <= totalTicks; tick++) {
    nowSec = Number((tick * dt).toFixed(2));
    grid.purgeExpiredReservations(nowSec);

    if (!reachedOvertime && nowSec >= rules.baseDurationSec) {
      reachedOvertime = true;
      pushEvent({ kind: 'overtime', label: '加时赛开启' });
    }

    // 1. Check summon expiration & Nether Court revivals
    for (const u of units) {
      if (u.alive && u.isSummon && nowSec >= u.summonExpiresAt) {
        u.hp = 0;
        handleUnitDeath(u, null);
      }
      if (u.reviving && nowSec >= u.reviveReadyAt) {
        const cell = grid.findNearestFreeHex(u.pos, 3) ?? grid.findNearestFreeHex({ row: u.team === 0 ? 5 : 2, col: 3 }, 4);
        u.reviving = false;
        if (cell) {
          const netherBp = getActiveBreakpoint('nether_court', teamStates[u.team].traits.nether_court ?? 0);
          const revPct = netherBp?.params.reviveHpPct ?? 0.45;
          u.clearStatusForRevive();
          u.alive = true;
          u.hp = Math.max(1, Math.round(u.maxHp * revPct));
          u.mana = Math.min(u.maxMana, u.maxMana * 0.3);
          u.pos = cell;
          grid.place(u.uid, cell);
          pushEvent({ kind: 'revive_complete', actorUid: u.uid, toRow: cell.row, toCol: cell.col, amount: u.hp, label: '幽冥复生!' });
        }
      }
    }

    // Victory check (only ends when a team has ZERO alive AND ZERO reviving units!)
    const t0Rem = getTeamActiveOrReviving(0).length;
    const t1Rem = getTeamActiveOrReviving(1).length;
    if (t0Rem === 0 || t1Rem === 0) break;

    // 2. Periodic team traits & augments (Emerald Grove, Priest 4/6, Field Medic)
    for (const team of [0, 1] as const) {
      const ts = teamStates[team];
      const allies = getAliveAllies(team);
      const emBp = getActiveBreakpoint('emerald_grove', ts.traits.emerald_grove ?? 0);
      if (emBp && nowSec - ts.lastEmeraldTick >= emBp.params.intervalSec) {
        ts.lastEmeraldTick = nowSec;
        for (const a of allies) {
          if (a.hasTrait('emerald_grove') && a.emeraldStacks < (emBp.params.maxStacks ?? 6)) {
            a.emeraldStacks++;
            if (emBp.params.maxHpPct > 0) {
              const gain = Math.round(a.maxHp * emBp.params.maxHpPct);
              a.maxHp += gain;
              a.hp += gain;
            }
            a.bonusAd += a.baseAd * (emBp.params.statPct ?? 0.03);
            a.ap += 5 * (emBp.params.statPct ? emBp.params.statPct * 100 : 3) * 0.2;
          }
          if (a.hasTrait('emerald_grove')) {
            host.healUnit(a, a, a.maxHp * (emBp.params.healPct ?? 0.05), '森域回复');
          }
        }
      }
      const prBp = getActiveBreakpoint('priest', ts.traits.priest ?? 0);
      if (prBp && prBp.params.teamHealIntervalSec > 0 && nowSec - ts.lastPriestTick >= prBp.params.teamHealIntervalSec) {
        ts.lastPriestTick = nowSec;
        const healer = allies.find((a) => a.hasTrait('priest')) ?? allies[0];
        if (healer) {
          for (const a of allies) host.healUnit(healer, a, a.maxHp * prBp.params.teamHealPct, '祭司圣愈');
        }
      }
      if (ts.augments.has('aug_field_medic') && nowSec - ts.lastFieldMedicTick >= 3.5) {
        ts.lastFieldMedicTick = nowSec;
        for (const a of allies) {
          const isFront = team === 0 ? a.startPos.row <= 5 : a.startPos.row >= 2;
          if (isFront) host.healUnit(a, a, a.maxHp * 0.09, '瑶池甘露');
        }
      }
    }

    // 3. Per-unit periodic effects (DoTs, item ticks, prune expired)
    const tickOrder = rng.shuffle(units.filter((u) => u.alive && !u.reviving));
    for (const u of tickOrder) {
      if (!u.alive) continue;
      // Pulse relative to application. A refresh extends the deadline without
      // resetting the next pulse. Pay any fractional tail before pruning.
      if (u.dots.length > 0) {
        for (const dot of [...u.dots]) {
          if (!u.alive || u.reviving) break;
          const due = Math.min(dot.lastPulse + 0.5, dot.expiresAt);
          if (nowSec + 1e-8 < due || due <= dot.lastPulse) continue;
          const damage = dot.dps * (due - dot.lastPulse);
          dot.lastPulse = due;
          const src = units.find((x) => x.uid === dot.sourceUid) ?? u;
          host.dealDamage(src, u, damage, dot.isTrue ? 'true' : 'magic', { isAbility: true, canCrit: false, triggerDepth: 1, label: dot.kind === 'burn' ? '灼烧' : '毒素' });
        }
      }
      u.pruneExpired(nowSec);
      if (!u.alive || u.reviving) continue;

      // Item periodic pulses
      if (tick % 40 === 0) {
        // Every 2s
        if (u.hasItem('dragon_ward_robe')) host.healUnit(u, u, u.maxHp * 0.04, '龙鳞回复');
        if (u.hasItem('quicksilver_veil') && nowSec <= 10) u.bonusAs += 0.04;
        if (u.hasItem('sunfire_cuirass')) {
          const foe = getAliveEnemies(u.team).find((e) => hexDistance(u.pos, e.pos) <= 2);
          if (foe) {
            host.addDot(u, foe, 'burn', foe.maxHp * 0.08, 4, true);
            host.applyGrievous(u, foe, 0.40, 4);
          }
        }
        if (u.hasItem('resonance_orb')) {
          for (const e of getAliveEnemies(u.team)) {
            if (hexDistance(u.pos, e.pos) <= 2) host.applyResistShred(u, e, 0, 0.30, 2.5);
          }
        }
      }
      if (tick % 60 === 0 && u.hasItem('serene_cowl')) {
        const isBack = u.team === 0 ? u.startPos.row >= 6 : u.startPos.row <= 1;
        if (isBack && u.maxMana < 900) u.mana = Math.min(u.maxMana, u.mana + 10);
      }
      if (tick % 80 === 0 && u.hasItem('astral_grimoire')) {
        u.ap += 18 * u.countItem('astral_grimoire');
      }
      if (tick % 100 === 0 && u.hasItem('sanctuary_relic')) {
        for (const a of getAliveAllies(u.team)) {
          if (hexDistance(u.pos, a.pos) <= 2) {
            host.healUnit(u, a, (a.maxHp - a.hp) * 0.14, '圣泉祈愿');
            a.setOrRefreshTimedBuff('sanctuary_dr', 0.08, 5, nowSec);
          }
        }
      }
    }

    // 4. Unit Action Step (Targeting, Casting, Attacking, Moving)
    for (const u of tickOrder) {
      if (!u.alive || u.reviving) continue;
      // Carry the sub-tick remainder only for uninterrupted basic attacks.
      u.attackCooldown = u.attackCooldown > 0 ? u.attackCooldown - dt : 0;
      if (u.moveCooldown > 0) u.moveCooldown = Math.max(0, u.moveCooldown - dt);

      if (!u.canAct(nowSec)) {
        u.idleWaitTimeSec += dt;
        continue;
      }

      // Resolve in-progress attack windup
      if (u.attackWindupRemaining > 0) {
        u.attackWindupRemaining -= dt;
        u.activeAttackTimeSec += dt;
        if (u.attackWindupRemaining <= 1e-8) {
          u.attackWindupRemaining = 0;
          const tgt = units.find((e) => e.uid === u.pendingAttackTargetUid && e.alive && !e.reviving);
          u.pendingAttackTargetUid = null;
          if (tgt && hexDistance(u.pos, tgt.pos) <= u.range + 1) {
            performBasicAttack(u, tgt);
          }
        }
        continue;
      }

      const decision = selectTargetAndPath(u, units, grid, nowSec, targetingMode);
      u.targetUid = decision.target?.uid ?? null;

      if (!decision.target) {
        u.idleWaitTimeSec += dt;
        continue;
      }

      // Cast ability immediately if mana full & not silenced (even if slightly outside melee range for ranged/utility casts)
      if (u.mana >= u.maxMana && u.maxMana < 900 && u.silenceUntil <= nowSec && (decision.inRange || u.role === 'support' || u.role === 'tank')) {
        u.mana = 0;
        u.manaLockUntil = nowSec + 0.65;
        u.castCount++;
        u.activeAttackTimeSec += dt;
        executeChampionAbility(u, decision.target, host);
        triggerOnCastHooks(u, decision.target);
        u.attackCooldown = Math.max(u.attackCooldown, 0.35);
        continue;
      }

      if (decision.inRange) {
        u.pathBlockedStreakSec = 0;
        u.activeAttackTimeSec += dt;
        if (u.attackCooldown <= 1e-8 && u.disarmUntil <= nowSec) {
          const effAs = u.getEffectiveAs(nowSec);
          const period = 1 / effAs;
          const windup = Math.min(0.22, period * 0.25);
          u.attackWindupRemaining = windup;
          u.pendingAttackTargetUid = decision.target.uid;
          // The windup is already inside the start-to-start period.
          u.attackCooldown += period;
        }
      } else if (decision.nextStep && !decision.blocked) {
        u.pathBlockedStreakSec = 0;
        u.totalMoveTimeSec += dt;
        if (u.moveCooldown <= 0 && grid.isFree(decision.nextStep, u.uid)) {
          const from = { ...u.pos };
          if (grid.move(u.uid, from, decision.nextStep)) {
            u.pos = { ...decision.nextStep };
            u.moveCooldown = 1 / u.getEffectiveMoveSpeed(nowSec);
            pushEvent({
              kind: 'move',
              actorUid: u.uid,
              fromRow: from.row,
              fromCol: from.col,
              toRow: u.pos.row,
              toCol: u.pos.col,
            });
          }
        }
      } else {
        // Path blocked: accumulate blocked diagnostics so full_smart retargets quickly!
        u.pathBlockedStreakSec += dt;
        u.pathBlockedTimeSec += dt;
        u.idleWaitTimeSec += dt;
      }
    }
  }

  // ==================== 4. Final Outcome & Player Damage Resolution ====================
  const aliveT0 = units.filter((u) => u.team === 0 && (u.alive || u.reviving));
  const aliveT1 = units.filter((u) => u.team === 1 && (u.alive || u.reviving));
  const nonSummonAlive0 = aliveT0.filter((u) => !u.isSummon);
  const nonSummonAlive1 = aliveT1.filter((u) => !u.isSummon);

  let winner: 0 | 1 | 'tie';
  if (aliveT0.length > 0 && aliveT1.length === 0) {
    winner = 0;
  } else if (aliveT1.length > 0 && aliveT0.length === 0) {
    winner = 1;
  } else {
    winner = 'tie';
  }

  const stageBase = getStageBaseDamage(options.stage);
  let dmgTo0 = 0;
  let dmgTo1 = 0;
  if (winner === 0) {
    const unitDmg = nonSummonAlive0.reduce((sum, u) => sum + getUnitStarDamage(u.star), 0);
    dmgTo1 = stageBase + Math.max(1, unitDmg);
  } else if (winner === 1) {
    const unitDmg = nonSummonAlive1.reduce((sum, u) => sum + getUnitStarDamage(u.star), 0);
    dmgTo0 = stageBase + Math.max(1, unitDmg);
  } else {
    // Explicit tie rule (Section 6): both sides take stage base damage
    dmgTo0 = stageBase;
    dmgTo1 = stageBase;
  }

  pushEvent({ kind: 'end', label: winner === 0 ? 'TEAM0_WIN' : winner === 1 ? 'TEAM1_WIN' : 'TIE' });

  const unitStats = units.map((u) => u.toStats(nowSec));
  const hashPayload = {
    seed: options.seed,
    stage: options.stage,
    winner,
    durationSec: Number(nowSec.toFixed(2)),
    dmgTo0,
    dmgTo1,
    stats: unitStats.map((s) => [s.uid, s.survived, s.damageDealt, s.damageTaken, s.castCount, s.attackCount]),
  };

  return {
    seed: options.seed,
    stage: options.stage,
    winner,
    durationSec: Number(nowSec.toFixed(2)),
    reachedOvertime,
    survivingTeam0: aliveT0.length,
    survivingTeam1: aliveT1.length,
    playerDamageToTeam0: dmgTo0,
    playerDamageToTeam1: dmgTo1,
    initialUnits,
    unitStats,
    events,
    targetingMode,
    stateHash: canonicalHash(hashPayload),
  };
}
