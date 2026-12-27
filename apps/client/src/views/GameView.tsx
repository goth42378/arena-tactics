import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AuctionResult, CombatResult, ConstructType, PlayerAction, TraitId, UnitInstance } from '@arena/shared';
import { SeededRng, deriveSeed, MAX_ACTIONS_PER_PLANNING_ROUND, type MatchMode } from '@arena/shared';
import {
  ALL_TRAITS,
  AUGMENT_BY_ID,
  CHAMPION_BY_ID,
  ITEM_BY_ID,
  MECHANICAL_CONSTRUCTS,
  SEASON1_RULES,
  TRAIT_BY_ID,
  combineComponents,
  getActiveBreakpoint,
  getSellValue,
  isComponent,
  isConsumable,
} from '@arena/content';
import { MatchEngine } from '@arena/game-core';
import { runAiTurnsForCurrentPhase, wouldStarUp } from '@arena/ai-sdk';
import { SEVEN_AI_OPPONENTS } from '@arena/bots';
import { exportMatchReplay, MatchReplayFile } from '@arena/replay';
import { ArenaCanvas, ArenaCanvasHandle } from '../pixi/ArenaCanvas';
import { soundEngine } from '../audio/soundEngine';
import { COST_COLORS, ClientSettings, saveReplayToLibrary } from '../state/settings';
import { AudioQuickButtons } from '../ui/AudioQuickButtons';
import { AuctionModal } from '../ui/AuctionModal';
import { AugmentModal } from '../ui/AugmentModal';
import { ChampionArt } from '../ui/ChampionArt';
import { ItemIcon } from '../ui/ItemIcon';
import { CombatStatsDrawer } from '../ui/CombatStatsDrawer';
import { FloatingTooltip, HoverPayload, computeDisplayUnitStats } from '../ui/FloatingTooltip';

interface GameViewProps {
  mode: MatchMode;
  settings: ClientSettings;
  onUpdateSettings: (next: ClientSettings) => void;
  onOpenSettings: () => void;
  onOpenCodex: () => void;
  onExitMenu: () => void;
  onOpenReplay: (replay: MatchReplayFile) => void;
}

const HUMAN_ID = 'human';

function createSoloMatch(mode: MatchMode) {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  const players = [
    { playerId: HUMAN_ID, name: '你 (封神执棋人)', isHuman: true, botId: 'human' },
    ...SEVEN_AI_OPPONENTS.map((bot, i) => ({
      playerId: `ai_${i}`,
      name: `${bot.meta.code} ${bot.meta.name}`,
      isHuman: false,
      botId: bot.meta.id,
    })),
  ];
  const engine = new MatchEngine({
    matchId: `solo_${crypto.getRandomValues(new Uint32Array(1))[0]}`,
    mode,
    seed,
    recordCombatEvents: true,
    players,
  });
  const botMap = new Map(SEVEN_AI_OPPONENTS.map((b, i) => [`ai_${i}`, b]));
  const aiRng = new SeededRng(deriveSeed(seed, 'soloBots'));
  const playBots = (before: boolean) => {
    const split = mode === 'competitive' && engine.getPlayer(HUMAN_ID)?.alive;
    if (engine.isFinished() || (before && !split)) return;
    runAiTurnsForCurrentPhase(engine, botMap, aiRng, undefined, undefined,
      split ? (before ? 'beforeHuman' : 'afterHuman') : 'all');
  };
  playBots(true);
  return { engine, botMap, aiRng, playBots };
}

function flipCombatPerspective(res: CombatResult): CombatResult {
  return {
    ...res,
    winner: res.winner === 0 ? 1 : res.winner === 1 ? 0 : 'tie',
    survivingTeam0: res.survivingTeam1,
    survivingTeam1: res.survivingTeam0,
    playerDamageToTeam0: res.playerDamageToTeam1,
    playerDamageToTeam1: res.playerDamageToTeam0,
    initialUnits: res.initialUnits.map((u) => ({
      ...u,
      team: u.team === 0 ? 1 : 0,
      row: 7 - u.row,
      col: 6 - u.col,
    })),
    unitStats: res.unitStats.map((s) => ({
      ...s,
      team: s.team === 0 ? 1 : 0,
    })),
    events: res.events.map((ev) => ({
      ...ev,
      fromRow: ev.fromRow !== undefined ? 7 - ev.fromRow : undefined,
      fromCol: ev.fromCol !== undefined ? 6 - ev.fromCol : undefined,
      toRow: ev.toRow !== undefined ? 7 - ev.toRow : undefined,
      toCol: ev.toCol !== undefined ? 6 - ev.toCol : undefined,
      extra:
        ev.extra && typeof ev.extra.team === 'number'
          ? { ...ev.extra, team: ev.extra.team === 0 ? 1 : 0 }
          : ev.extra,
    })),
  };
}

export const GameView: React.FC<GameViewProps> = ({
  mode,
  settings,
  onUpdateSettings,
  onOpenSettings,
  onOpenCodex,
  onExitMenu,
  onOpenReplay,
}) => {
  const sessionRef = useRef<ReturnType<typeof createSoloMatch> | null>(null);
  if (!sessionRef.current) {
    sessionRef.current = createSoloMatch(mode);
  }

  const [, setTick] = useState(0);
  const refresh = useCallback(() => setTick((v) => v + 1), []);

  const canvasRef = useRef<ArenaCanvasHandle | null>(null);
  const [viewingPlayerId, setViewingPlayerId] = useState<string>(HUMAN_ID);
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null); // click-move target only (never opens inspector!)
  const [inspectedUnit, setInspectedUnit] = useState<{ unitId: string; snapshot?: UnitInstance; isOwn: boolean } | null>(null); // opened ONLY via Right-Click!
  const [hoverPayload, setHoverPayload] = useState<HoverPayload | null>(null);
  const [selectedItemIndex, setSelectedItemIndex] = useState<number | null>(null);
  const [pointerDrag, setPointerDrag] = useState<
    | { kind: 'item'; itemIndex: number; itemId: string; startX: number; startY: number; x: number; y: number; moved: boolean }
    | { kind: 'bench_unit'; unitId: string; championId: string; star: 1 | 2 | 3; startX: number; startY: number; x: number; y: number; moved: boolean }
    | null
  >(null);
  const [toast, setToast] = useState<string | null>(null);

  // Combat playback & auction reveal overlays
  const [activeCombat, setActiveCombat] = useState<{
    result: CombatResult;
    opponentName: string;
    roundKey: string;
    isPve: boolean;
  } | null>(null);
  const [combatSpeed, setCombatSpeed] = useState<number>(settings.combatSpeed);
  const [combatPaused, setCombatPaused] = useState(false);
  const [combatClock, setCombatClock] = useState({ cur: 0, total: 0 });
  const [auctionReveal, setAuctionReveal] = useState<AuctionResult | null>(null);
  const [savedReplay, setSavedReplay] = useState<MatchReplayFile | null>(null);

  // Prep timer countdown
  const getPrepSeconds = useCallback((stage: number) => {
    if (settings.prepTimerMode === 'infinite') return 999;
    const base = stage === 1 ? 22 : stage <= 3 ? 28 : 34;
    return settings.prepTimerMode === 'fast' ? Math.max(10, Math.round(base * 0.45)) : base;
  }, [settings.prepTimerMode]);

  const [prepSecLeft, setPrepSecLeft] = useState<number>(() => getPrepSeconds(1));

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const engine = sessionRef.current.engine;
  const obs = engine.getObservation(HUMAN_ID);
  const humanInternal = engine.getPlayer(HUMAN_ID)!;
  const viewingPlayer = engine.getPlayer(viewingPlayerId) ?? humanInternal;
  const isViewingSelf = viewingPlayer.playerId === HUMAN_ID;
  const competitive = mode === 'competitive';
  const canShopOrBench = (engine.phase === 'planning' || (!competitive && engine.phase === 'combat')) &&
    humanInternal.alive && obs.planningActionsLeft !== 0 && !auctionReveal;

  // Persist replay once when match ends
  useEffect(() => {
    if (engine.isFinished() && !savedReplay) {
      const rep = exportMatchReplay(engine);
      saveReplayToLibrary(rep);
      setSavedReplay(rep);
    }
  }, [engine, engine.phase, savedReplay]);

  const dispatchAction = useCallback(
    (action: PlayerAction, successNote?: string) => {
      const eng = sessionRef.current!.engine;
      const human = eng.getPlayer(HUMAN_ID);
      if (activeCombat) {
        if (!human?.alive) {
          showToast('你已被淘汰，可观看或点击「快进至终局」');
          return false;
        }
        if (eng.phase !== 'combat' && eng.phase !== 'planning') {
          showToast(
            eng.phase === 'auction'
              ? '本回合战后进入公共拍卖，请稍候或点击「跳过回放」'
              : eng.phase === 'augment_select'
                ? '本回合战后进入强化符文选择，请稍候或点击「跳过回放」'
                : '本局已决出胜负，请点击「跳过回放」查看结算'
          );
          return false;
        }
      }
      const levelBefore = human?.level ?? 1;
      const res = eng.applyAction(HUMAN_ID, action);
      if (!res.ok) {
        showToast(res.reason ?? '操作无效');
        refresh();
        return false;
      }
      const levelAfter = eng.getPlayer(HUMAN_ID)?.level ?? levelBefore;
      const evs = res.events ?? [];
      if (evs.some((e) => e.includes('3★'))) {
        soundEngine.play('star_up_3');
      } else if (evs.some((e) => e.includes('2★'))) {
        soundEngine.play('star_up_2');
      } else if (levelAfter > levelBefore) {
        soundEngine.play('level_up');
      } else if (action.type === 'BUY_SHOP') {
        soundEngine.play('buy_unit');
      } else if (action.type === 'SELL_UNIT') {
        soundEngine.play('sell_unit');
      } else if (action.type === 'REFRESH_SHOP') {
        soundEngine.play('refresh_shop');
      } else if (action.type === 'BUY_XP') {
        soundEngine.play('buy_xp');
      } else if (action.type === 'COMBINE_ITEMS' || action.type === 'USE_CONSUMABLE' || action.type === 'REDEEM_MERCHANT') {
        soundEngine.play('combine_item');
      } else if (action.type === 'EQUIP_ITEM') {
        soundEngine.play(evs.some((e) => e.includes('合成')) ? 'combine_item' : 'equip_item');
      } else if (
        action.type === 'MOVE_TO_BOARD' ||
        action.type === 'MOVE_TO_BENCH' ||
        action.type === 'SWAP_UNITS' ||
        action.type === 'SET_CONSTRUCT'
      ) {
        soundEngine.play('ui_click');
      }
      if (evs.length > 0) {
        showToast(evs.join(' · '));
      } else if (successNote) {
        showToast(successNote);
      }
      refresh();
      return true;
    },
    [activeCombat, refresh, showToast]
  );

  // Trigger combat start (Phase 1): run AI turns & simulate battle WITHOUT refreshing shop or settling HP/gold yet!
  const startCombatRound = useCallback(() => {
    const sess = sessionRef.current!;
    const eng = sess.engine;
    if (eng.isFinished() || activeCombat || eng.phase === 'auction' || eng.phase === 'combat') return;

    if (eng.phase === 'augment_select') {
      sess.playBots(false);
      eng.resolveAugmentPhase();
      sess.playBots(true);
    }

    sess.playBots(false);
    const roundKeyNow = eng.roundKey;
    const pairings = eng.beginCombatPhase();

    // Find human's combat pairing (or first pairing if human already eliminated & spectating!)
    const pairing =
      pairings.find((p) => p.team0PlayerId === HUMAN_ID || p.team1PlayerId === HUMAN_ID) ??
      pairings[0];

    setSelectedUnitId(null);
    setSelectedItemIndex(null);
    setInspectedUnit(null);
    setHoverPayload(null);
    setViewingPlayerId(HUMAN_ID);

    if (pairing) {
      // Always orient combat perspective so Human is visually bottom (Team 0)!
      const isHumanTeam1 = pairing.team1PlayerId === HUMAN_ID && !pairing.isGhost;
      const orientedResult = isHumanTeam1 ? flipCombatPerspective(pairing.result) : pairing.result;
      const oppName = isHumanTeam1
        ? (eng.getPlayer(pairing.team0PlayerId)?.name ?? '对手')
        : pairing.team1Name;
      setCombatPaused(false);
      setActiveCombat({
        result: orientedResult,
        opponentName: oppName,
        roundKey: roundKeyNow,
        isPve: pairing.isPve,
      });
    } else {
      eng.finishCombatPhase();
      sess.playBots(true);
      setPrepSecLeft(getPrepSeconds(eng.stage));
    }
    refresh();
  }, [activeCombat, getPrepSeconds, refresh]);

  // Trigger combat end (Phase 2): NOW apply damage, PvE loot, economy settlement, pending star-ups & auto-refresh shop!
  const finishCombatPlayback = useCallback(() => {
    setActiveCombat(null);
    setCombatPaused(false);
    setCombatClock({ cur: 0, total: 0 });
    const eng = sessionRef.current!.engine;
    if (eng.phase === 'combat') {
      const summary = eng.finishCombatPhase();
      sessionRef.current!.playBots(true);
      const starUps = summary.postCombatStarUps?.[HUMAN_ID];
      if (starUps && starUps.length > 0) {
        if (starUps.some((e) => e.includes('3★'))) soundEngine.play('star_up_3');
        else soundEngine.play('star_up_2');
        showToast(starUps.join(' · '));
      }
    }
    setPrepSecLeft(getPrepSeconds(eng.stage));
    refresh();
  }, [getPrepSeconds, refresh, showToast]);

  // Prep timer ticker (pauses during combat, auction, augment_select, finished, or infinite mode)
  useEffect(() => {
    if (
      activeCombat ||
      auctionReveal ||
      combatPaused ||
      engine.phase !== 'planning' ||
      !humanInternal.alive ||
      settings.prepTimerMode === 'infinite'
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setPrepSecLeft((prev) => {
        if (prev <= 1) {
          window.setTimeout(() => startCombatRound(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCombat, auctionReveal, combatPaused, engine.phase, humanInternal.alive, settings.prepTimerMode, startCombatRound]);

  // Handle Stage 2/3/4 Augment Selection
  const handleChooseAugment = useCallback(
    (augmentId: string) => {
      const sess = sessionRef.current!;
      const eng = sess.engine;
      if (!eng.applyAction(HUMAN_ID, { type: 'CHOOSE_AUGMENT', augmentId }).ok) return;
      soundEngine.play('augment_pick');
      sess.playBots(false);
      eng.resolveAugmentPhase();
      sess.playBots(true);
      showToast(`已选择强化符文：${AUGMENT_BY_ID[augmentId]?.name ?? augmentId}`);
      setPrepSecLeft(getPrepSeconds(eng.stage));
      refresh();
    },
    [getPrepSeconds, refresh, showToast]
  );

  // Handle Stage X-4 Sealed-Bid Second-Price Auction
  const handleSubmitAuctionBid = useCallback(
    (lotIndex: number | null, amount: number) => {
      const sess = sessionRef.current!;
      const eng = sess.engine;
      if (!eng.applyAction(HUMAN_ID, { type: 'SUBMIT_AUCTION_BID', lotIndex, amount }).ok) return;
      soundEngine.play('auction_bid');
      sess.playBots(false);
      const res = eng.resolveAuctionPhase();
      sess.playBots(true);
      setAuctionReveal(res);
      window.setTimeout(() => soundEngine.play('auction_gavel'), 160);
      refresh();
    },
    [refresh]
  );

  const handleQuickDeployUnit = useCallback(
    (unit: UnitInstance) => {
      const def = CHAMPION_BY_ID[unit.championId];
      const rows = def && def.stats.range <= 1 ? [0, 1, 2, 3] : [3, 2, 1, 0];
      const cols = [3, 2, 4, 1, 5, 0, 6];
      for (const r of rows) {
        for (const c of cols) {
          if (!humanInternal.board.some((b) => b.row === r && b.col === c)) {
            if (dispatchAction({ type: 'MOVE_TO_BOARD', instanceId: unit.instanceId, row: r, col: c })) {
              setSelectedUnitId(null);
            }
            return;
          }
        }
      }
      showToast('棋盘已无空位，请拖到已有棋子上替换');
    },
    [dispatchAction, humanInternal.board, showToast]
  );

  // Keyboard hotkeys (TFT / Golden Spatula PC style: W=hover deploy/recall, E=hover sell, D=roll, F=XP, 1-5=buy, Space=home, Esc=close, P=pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Escape') {
        setInspectedUnit(null);
        setSelectedUnitId(null);
        setSelectedItemIndex(null);
        return;
      }
      if (e.code === settings.hotkeys.pause) {
        if (activeCombat) setCombatPaused((p) => !p);
        return;
      }
      if (e.code === settings.hotkeys.returnHome) {
        e.preventDefault();
        setViewingPlayerId(HUMAN_ID);
        return;
      }
      if (!canShopOrBench) return;

      // Determine active target unit for W/E: hovered own unit first (TFT feel!), else right-clicked inspected unit or selected unit
      const hoveredOwnUnit = hoverPayload?.kind === 'unit' && hoverPayload.isOwn ? hoverPayload.unit : null;
      const targetUnit =
        hoveredOwnUnit ??
        (inspectedUnit?.isOwn
          ? [...humanInternal.board, ...humanInternal.bench].find((u) => u.instanceId === inspectedUnit.unitId) ?? null
          : null) ??
        (selectedUnitId
          ? [...humanInternal.board, ...humanInternal.bench].find((u) => u.instanceId === selectedUnitId) ?? null
          : null);

      if (e.code === settings.hotkeys.refresh) {
        dispatchAction({ type: 'REFRESH_SHOP' });
      } else if (e.code === settings.hotkeys.buyXp) {
        dispatchAction({ type: 'BUY_XP' });
      } else if (e.code === 'KeyW' && targetUnit) {
        if (activeCombat) {
          showToast('战斗中暂不可上下阵，可继续买牌(1-5)、卖备战席(E)、刷新(D)与升级(F)');
          return;
        }
        if (targetUnit.location === 'bench') {
          handleQuickDeployUnit(targetUnit);
        } else {
          dispatchAction({ type: 'MOVE_TO_BENCH', instanceId: targetUnit.instanceId });
        }
        setHoverPayload(null);
      } else if (e.code === settings.hotkeys.sell && targetUnit) {
        if (dispatchAction({ type: 'SELL_UNIT', instanceId: targetUnit.instanceId }, '已出售棋子')) {
          if (selectedUnitId === targetUnit.instanceId) setSelectedUnitId(null);
          if (inspectedUnit?.unitId === targetUnit.instanceId) setInspectedUnit(null);
          setHoverPayload(null);
        }
      } else if (e.key >= '1' && e.key <= '5') {
        dispatchAction({ type: 'BUY_SHOP', slotIndex: Number(e.key) - 1 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeCombat,
    canShopOrBench,
    dispatchAction,
    engine.phase,
    handleQuickDeployUnit,
    hoverPayload,
    humanInternal.alive,
    humanInternal.bench,
    humanInternal.board,
    inspectedUnit,
    selectedUnitId,
    settings.hotkeys,
  ]);

  // Right-click pinned unit detail lookup
  const inspectedUnitLive: { unit: UnitInstance; isOwn: boolean } | null = useMemo(() => {
    if (!inspectedUnit) return null;
    const live = [...viewingPlayer.board, ...viewingPlayer.bench].find((u) => u.instanceId === inspectedUnit.unitId);
    if (live) return { unit: live, isOwn: viewingPlayer.playerId === HUMAN_ID };
    if (inspectedUnit.snapshot) return { unit: inspectedUnit.snapshot, isOwn: inspectedUnit.isOwn };
    return null;
  }, [inspectedUnit, viewingPlayer]);

  // Move-selection unit lookup (purely for click-to-place highlight, never opens inspector)
  const selectedUnit: UnitInstance | null = useMemo(() => {
    if (!selectedUnitId) return null;
    return [...humanInternal.board, ...humanInternal.bench].find((u) => u.instanceId === selectedUnitId) ?? null;
  }, [selectedUnitId, humanInternal.board, humanInternal.bench]);

  // Live item combine preview helper
  const getCombinePreview = (itemIndex: number | null, unit: UnitInstance): string | null => {
    if (itemIndex === null) return null;
    const itemId = humanInternal.itemsInventory[itemIndex];
    if (!itemId || !isComponent(itemId)) return null;
    const existingComp = unit.items.find((id) => isComponent(id));
    if (!existingComp) return null;
    const crafted = combineComponents(existingComp, itemId);
    return crafted ? `合成 → ${crafted.name}` : null;
  };

  const handleDragBoardUnitOutside = useCallback(
    (instanceId: string, clientX: number, clientY: number) => {
      const els = document.elementsFromPoint(clientX, clientY);
      for (const el of els) {
        if (el.getAttribute('data-sell-zone') === 'true') {
          if (dispatchAction({ type: 'SELL_UNIT', instanceId }, '已出售棋子')) {
            setSelectedUnitId(null);
          }
          return;
        }
        const slotAttr = el.getAttribute('data-bench-slot');
        if (slotAttr !== null) {
          if (dispatchAction({ type: 'MOVE_TO_BENCH', instanceId, benchSlot: Number(slotAttr) })) {
            setSelectedUnitId(null);
          }
          return;
        }
      }
    },
    [dispatchAction]
  );

  const handleEquipOrConsume = useCallback(
    (itemIndex: number, targetInstanceId: string) => {
      const iid = humanInternal.itemsInventory[itemIndex];
      if (!iid) return;
      if (isConsumable(iid)) {
        if (dispatchAction({ type: 'USE_CONSUMABLE', itemIndex, targetInstanceId }, `使用了 ${ITEM_BY_ID[iid]?.name}`)) {
          setSelectedItemIndex(null);
        }
      } else {
        if (dispatchAction({ type: 'EQUIP_ITEM', itemIndex, targetInstanceId })) {
          setSelectedItemIndex(null);
        }
      }
    },
    [dispatchAction, humanInternal.itemsInventory]
  );

  // Unified window-level Pointer Drag handler for Items (drag onto board unit, bench unit, OR another component in tray!) AND Bench Units!
  useEffect(() => {
    if (!pointerDrag) return;
    const onMove = (e: PointerEvent) => {
      setPointerDrag((prev) => {
        if (!prev) return null;
        const moved = prev.moved || Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY) > 5;
        if (moved) setHoverPayload(null);
        return { ...prev, x: e.clientX, y: e.clientY, moved };
      });
    };
    const onUp = (e: PointerEvent) => {
      const drag = pointerDrag;
      setPointerDrag(null);
      const moved = drag.moved || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 5;

      if (!moved) {
        // Short click fallback: toggle click-to-equip or click-to-move
        if (drag.kind === 'item') {
          setSelectedItemIndex((cur) => {
            if (cur === drag.itemIndex) return null;
            // If clicking second component while holding a component -> combine them directly!
            if (
              cur !== null &&
              cur !== drag.itemIndex &&
              isComponent(humanInternal.itemsInventory[cur] ?? '') &&
              isComponent(drag.itemId)
            ) {
              dispatchAction({ type: 'COMBINE_ITEMS', itemIndexA: cur, itemIndexB: drag.itemIndex });
              return null;
            }
            return drag.itemIndex;
          });
        }
        return;
      }

      const els = document.elementsFromPoint(e.clientX, e.clientY);

      if (drag.kind === 'item') {
        // 1. Check drop onto another component inside Item Tray -> direct combine!
        for (const el of els) {
          const otherIdxAttr = el.getAttribute('data-item-index');
          if (otherIdxAttr !== null) {
            const otherIdx = Number(otherIdxAttr);
            if (otherIdx !== drag.itemIndex) {
              dispatchAction({ type: 'COMBINE_ITEMS', itemIndexA: drag.itemIndex, itemIndexB: otherIdx });
              return;
            }
          }
          // 2. Check drop onto a Bench Unit
          const benchUid = el.getAttribute('data-bench-unit-id');
          if (benchUid) {
            handleEquipOrConsume(drag.itemIndex, benchUid);
            return;
          }
        }
        // 3. Check generous snap drop onto a Board Unit on the Canvas2D!
        const hit = canvasRef.current?.hitTestClientPoint(e.clientX, e.clientY);
        if (hit?.friendlyUnit) {
          handleEquipOrConsume(drag.itemIndex, hit.friendlyUnit.instanceId);
          return;
        }
      } else if (drag.kind === 'bench_unit') {
        // 1. Check drop onto Sell Zone or another Bench Slot
        for (const el of els) {
          if (el.getAttribute('data-sell-zone') === 'true') {
            dispatchAction({ type: 'SELL_UNIT', instanceId: drag.unitId }, '已出售棋子');
            return;
          }
          const slotAttr = el.getAttribute('data-bench-slot');
          if (slotAttr !== null) {
            dispatchAction({ type: 'MOVE_TO_BENCH', instanceId: drag.unitId, benchSlot: Number(slotAttr) });
            return;
          }
        }
        // 2. Check drop onto bottom 4x7 Hex Board (deploy or swap!)
        const hit = canvasRef.current?.hitTestClientPoint(e.clientX, e.clientY);
        if (hit?.hex && hit.hex.row >= 4) {
          dispatchAction({ type: 'MOVE_TO_BOARD', instanceId: drag.unitId, row: hit.hex.row - 4, col: hit.hex.col });
          return;
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dispatchAction, handleEquipOrConsume, humanInternal.itemsInventory, pointerDrag]);

  const handleRestartMatch = () => {
    sessionRef.current = createSoloMatch(mode);
    setActiveCombat(null);
    setAuctionReveal(null);
    setSavedReplay(null);
    setSelectedUnitId(null);
    setSelectedItemIndex(null);
    setInspectedUnit(null);
    setHoverPayload(null);
    setViewingPlayerId(HUMAN_ID);
    setPrepSecLeft(getPrepSeconds(1));
    refresh();
  };

  const fastFinishAfterElimination = () => {
    const sess = sessionRef.current!;
    const eng = sess.engine;
    setActiveCombat(null);
    if (eng.phase === 'combat') eng.finishCombatPhase();
    while (!eng.isFinished()) {
      runAiTurnsForCurrentPhase(eng, sess.botMap, sess.aiRng);
      if (eng.phase === 'augment_select') eng.resolveAugmentPhase();
      else if (eng.phase === 'auction') eng.resolveAuctionPhase();
      else eng.resolveCombatPhase();
    }
    refresh();
  };

  // Sorted traits for Left Rail
  const traitRows = useMemo(() => {
    const counts = viewingPlayer.activeTraits;
    return ALL_TRAITS.filter((t) => (counts[t.id] ?? 0) > 0)
      .map((t) => {
        const cnt = counts[t.id] ?? 0;
        const bp = getActiveBreakpoint(t.id as TraitId, cnt);
        return { trait: t, count: cnt, activeBp: bp };
      })
      .sort((a, b) => (b.activeBp ? 1 : 0) - (a.activeBp ? 1 : 0) || b.count - a.count);
  }, [viewingPlayer.activeTraits]);

  const sortedStandings = useMemo(
    () =>
      [...engine.players].sort((a, b) => {
        if (a.alive !== b.alive) return a.alive ? -1 : 1;
        if (!a.alive) return a.placement - b.placement;
        return b.hp - a.hp || b.gold - a.gold;
      }),
    [engine.players, engine.roundIndex, engine.phase]
  );

  const clockworkCount = viewingPlayer.activeTraits.clockwork_forge ?? 0;
  const merchantActive = (viewingPlayer.activeTraits.gold_sail_guild ?? 0) >= 2 || viewingPlayer.merchantCargo >= 4;

  return (
    <div className="game-layout solo-layout">
      {toast && <div className="toast-banner">{toast}</div>}

      {/* ==================== TOP HUD ==================== */}
      <header className="top-hud">
        <div className="hud-group">
          <button className="btn btn-sm" onClick={onExitMenu}>
            ← 主菜单
          </button>
          <span className="round-pill">回合 {activeCombat ? activeCombat.roundKey : engine.roundKey}</span>
          <span className={`phase-badge ${activeCombat ? 'combat' : engine.phase === 'auction' ? 'auction' : ''}`}>
            {activeCombat
              ? `战斗中 · vs ${activeCombat.opponentName} (${combatClock.cur.toFixed(1)}s / ${combatClock.total.toFixed(1)}s)`
              : engine.phase === 'auction'
                ? '公共暗标拍卖'
                : engine.phase === 'augment_select'
                  ? '选择强化符文'
                  : engine.getRoundType() === 'pve'
                    ? '备战 · 野怪资源回合'
                    : '备战 · 玩家对抗'}
          </span>
        </div>

        <div className="hud-group">
          {!activeCombat && engine.phase === 'planning' && humanInternal.alive && (
            <>
              <span style={{ fontSize: 13, fontWeight: 700, color: prepSecLeft <= 6 ? '#fb7185' : '#fef08a' }}>
                {settings.prepTimerMode === 'infinite' ? '无限备战' : `倒计时 ${prepSecLeft}s`}
              </span>
              <button className="btn btn-gold btn-sm" onClick={startCombatRound}>
                立即开战 ▶
              </button>
            </>
          )}
          {activeCombat && (
            <>
              <button className="btn btn-sm" onClick={() => setCombatPaused((p) => !p)}>
                {combatPaused ? '继续 (P)' : '暂停 (P)'}
              </button>
              {([1, 2, 4] as const).map((spd) => (
                <button
                  key={spd}
                  className={`btn btn-sm ${combatSpeed === spd ? 'btn-cyan' : ''}`}
                  onClick={() => setCombatSpeed(spd)}
                >
                  {spd}x
                </button>
              ))}
              <button className="btn btn-gold btn-sm" onClick={finishCombatPlayback}>
                跳过回放 ⏭
              </button>
            </>
          )}
          {!humanInternal.alive && !engine.isFinished() && (
            <button className="btn btn-gold btn-sm" onClick={fastFinishAfterElimination}>
              快进至终局 ⏭
            </button>
          )}
        </div>

        <div className="hud-group">
          <AudioQuickButtons settings={settings} onChange={onUpdateSettings} />
          {competitive && !engine.isFinished() ? (
            <span className="pill" title="每席备战最多提交 48 次，提交后被拒也计次。查看信息不计次。">
              公平竞技{engine.phase === 'planning' ? ` · ${obs.planningActionsLeft}/${MAX_ACTIONS_PER_PLANNING_ROUND} 步` : ''}
            </span>
          ) : <span className="pill" title="本局确定性随机种子">Seed #{engine.seed}</span>}
          <button className="btn btn-sm" onClick={() => { soundEngine.play('ui_click'); onOpenCodex(); }}>
            图鉴
          </button>
          <button className="btn btn-sm" onClick={() => { soundEngine.play('ui_click'); onOpenSettings(); }}>
            设置
          </button>
        </div>
      </header>

      {/* ==================== MIDDLE: TRAITS | ARENA | STANDINGS ==================== */}
      <div className="middle-grid">
        {/* Left Rail: Traits, Construct, Merchant Cargo, Augments */}
        <aside className="panel left-rail">
          <div className="rail-title">
            <span>{isViewingSelf ? '己方羁绊' : `${viewingPlayer.name} 羁绊`}</span>
            <span style={{ color: 'var(--cyan)' }}>
              人口 {viewingPlayer.board.length}/{viewingPlayer.level}
            </span>
          </div>

          {traitRows.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '6px 2px' }}>上阵棋子即可激活羁绊</div>
          )}
          {traitRows.map(({ trait, count, activeBp }) => (
            <div
              key={trait.id}
              className={`trait-row ${activeBp ? 'active' : ''}`}
              style={{ borderLeftColor: activeBp ? trait.color : '#475569' }}
              onMouseMove={(e) => setHoverPayload({ kind: 'trait', traitId: trait.id as TraitId, count, x: e.clientX, y: e.clientY })}
              onMouseLeave={() => setHoverPayload(null)}
            >
              <div>
                <div style={{ fontWeight: 700, color: activeBp ? '#f8fafc' : '#94a3b8' }}>{trait.name}</div>
                <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                  {trait.breakpoints.map((b) => b.count).join(' / ')}
                </div>
              </div>
              <span
                className="pill"
                style={{
                  background: activeBp ? `${trait.color}33` : undefined,
                  color: activeBp ? '#fef08a' : '#94a3b8',
                  border: activeBp ? `1px solid ${trait.color}` : undefined,
                }}
              >
                {count}
              </span>
            </div>
          ))}

          {/* Clockwork Forge Mechanical Construct Control */}
          {isViewingSelf && clockworkCount >= 2 && (
            <div style={{ marginTop: 6, padding: 8, borderRadius: 7, background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.45)' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#fde047', marginBottom: 5 }}>
                墨家天工 · 机关兽选择
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {(['heavy_bastion', 'auto_turret', 'energy_nexus'] as ConstructType[]).map((ct) => {
                  const spec = MECHANICAL_CONSTRUCTS[ct];
                  const active = humanInternal.constructChoice.type === ct;
                  return (
                    <button
                      key={ct}
                      disabled={!canShopOrBench || Boolean(activeCombat)}
                      className={`btn btn-sm ${active ? 'btn-gold' : ''}`}
                      style={{ justifyContent: 'flex-start', fontSize: 11 }}
                      onClick={() =>
                        dispatchAction(
                          {
                            type: 'SET_CONSTRUCT',
                            constructType: ct,
                            row: ct === 'heavy_bastion' ? 0 : ct === 'energy_nexus' ? 2 : 3,
                            col: 3,
                          },
                          `切换机关兽：${spec.name}`
                        )
                      }
                    >
                      {spec.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Gold Sail Guild Cargo & 6-Tier Cashout */}
          {isViewingSelf && merchantActive && (
            <div style={{ marginTop: 6, padding: 8, borderRadius: 7, background: 'rgba(234,179,8,0.12)', border: '1px solid rgba(234,179,8,0.45)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 800, color: '#fde047', marginBottom: 5 }}>
                <span>财神宝阁财气</span>
                <span>{humanInternal.merchantCargo} 点</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                {SEASON1_RULES.merchantRewards.map((r) => (
                  <button
                    key={r.tier}
                    className="btn btn-sm"
                    disabled={!canShopOrBench || humanInternal.merchantCargo < r.costCargo || Boolean(activeCombat)}
                    title={r.label}
                    style={{ fontSize: 10, padding: '3px 4px' }}
                    onClick={() => dispatchAction({ type: 'REDEEM_MERCHANT', tier: r.tier })}
                  >
                    {r.costCargo}货·T{r.tier}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Augments */}
          <div className="rail-title" style={{ marginTop: 8 }}>
            <span>已选强化符文 ({viewingPlayer.augments.length}/3)</span>
          </div>
          {viewingPlayer.augments.length === 0 && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>2-1 / 3-1 / 4-1 解锁强化符文</div>
          )}
          {viewingPlayer.augments.map((aid) => {
            const aug = AUGMENT_BY_ID[aid];
            return (
              <div
                key={aid}
                style={{ padding: '5px 7px', borderRadius: 6, background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.3)', fontSize: 11 }}
                title={aug?.description}
              >
                <div style={{ fontWeight: 700, color: '#7dd3fc' }}>{aug?.name ?? aid}</div>
                <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2 }}>{aug?.description}</div>
              </div>
            );
          })}
        </aside>

        {/* Center: PixiJS 8 8x7 Hex Arena */}
        <main className="arena-stage">
          {activeCombat && competitive && (
            <div className="arena-stage-header">公平竞技 · 全员操作已锁定，战斗结束后继续备战</div>
          )}
          {activeCombat && canShopOrBench && (
            <div className="arena-stage-header" style={{ color: '#a7f3d0', borderBottomColor: 'rgba(16,185,129,0.35)' }}>
              <span>战斗进行中 · 当前仍为本回合商店（战后自动刷新），可同步买牌(1-5)、卖备战席(E)、刷新(D)、买经验(F)或锁店</span>
            </div>
          )}

          {!isViewingSelf && !activeCombat && (
            <div className="arena-stage-header">
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {viewingPlayer.name} · 备战席 {obs.opponents.find((o) => o.playerId === viewingPlayerId)?.benchPreview
                  .map((u) => `${CHAMPION_BY_ID[u.championId]?.name ?? u.championId}${u.star}★`).join('、') || '空'}
              </span>
              <button className="btn btn-sm btn-cyan" onClick={() => setViewingPlayerId(HUMAN_ID)}>
                返回己方棋盘 (Space)
              </button>
            </div>
          )}

          {selectedItemIndex !== null && isViewingSelf && !activeCombat && (
            <div className="arena-stage-header" style={{ color: '#fef08a', borderBottomColor: 'rgba(253,224,71,0.4)' }}>
              <span>
                已选中装备【{ITEM_BY_ID[humanInternal.itemsInventory[selectedItemIndex]]?.name}】— 点击发光友军即可穿戴/合成
              </span>
              <button className="btn btn-sm" onClick={() => setSelectedItemIndex(null)}>
                取消
              </button>
            </div>
          )}

          {selectedUnit && selectedItemIndex === null && isViewingSelf && !activeCombat && (
            <div className="arena-stage-header" style={{ color: '#7dd3fc', borderBottomColor: 'rgba(56,189,248,0.4)' }}>
              <span>
                已选中【{CHAMPION_BY_ID[selectedUnit.championId]?.name} {selectedUnit.star}★】— 点击下方任意蓝格放置/换位（或直接拖拽，右键查看完整详情）
              </span>
              <button className="btn btn-sm" onClick={() => setSelectedUnitId(null)}>
                取消
              </button>
            </div>
          )}

          <ArenaCanvas
            ref={canvasRef}
            mode={activeCombat ? 'combat' : 'planning'}
            friendlyUnits={viewingPlayer.board}
            constructChoice={viewingPlayer.constructChoice}
            showConstruct={clockworkCount >= 2}
            combatResult={activeCombat?.result ?? null}
            combatSpeed={combatSpeed}
            combatPaused={combatPaused}
            simplifiedVfx={settings.simplifiedVfx}
            selectedUnitId={selectedUnitId}
            selectedItemId={
              isViewingSelf
                ? pointerDrag?.kind === 'item' && pointerDrag.moved
                  ? pointerDrag.itemId
                  : selectedItemIndex !== null
                    ? humanInternal.itemsInventory[selectedItemIndex] ?? null
                    : null
                : null
            }
            selectedItemIndex={isViewingSelf ? selectedItemIndex : null}
            externalDragKind={
              pointerDrag?.moved ? (pointerDrag.kind === 'item' ? 'item' : 'unit') : null
            }
            externalDragPoint={pointerDrag?.moved ? { x: pointerDrag.x, y: pointerDrag.y } : null}
            allowDrag={isViewingSelf && !activeCombat && canShopOrBench}
            onHoverUnit={(info) => {
              if (!info) {
                setHoverPayload((prev) => (prev?.kind === 'unit' ? null : prev));
                return;
              }
              const heldItemId =
                isViewingSelf && !activeCombat && selectedItemIndex !== null
                  ? humanInternal.itemsInventory[selectedItemIndex] ?? null
                  : null;
              setHoverPayload({
                kind: 'unit',
                unit: info.unit,
                team: info.team,
                isOwn: isViewingSelf && info.team === 0 && !activeCombat,
                heldItemId,
                liveStats: info.liveStats,
                hintText: activeCombat ? '战斗中 · 右键固定查看该棋子装备与技能详情' : undefined,
                x: info.clientX,
                y: info.clientY,
              });
            }}
            onSelectUnit={(u, team) => {
              // Left click ONLY handles movement/dismissal — NEVER pops up blocking detail panel!
              setInspectedUnit(null);
              if (!u) {
                setSelectedUnitId(null);
                return;
              }
              if (team === 0 && isViewingSelf) {
                setSelectedUnitId((prev) => (prev === u.instanceId ? null : u.instanceId));
              }
            }}
            onRightClickUnit={(u, team) => {
              // TFT / Golden Spatula style: Right-click pins the complete Unit Detail Panel!
              setHoverPayload(null);
              setInspectedUnit({ unitId: u.instanceId, snapshot: u, isOwn: isViewingSelf && team === 0 && !activeCombat });
            }}
            onHexClick={(arenaRow, col) => {
              setInspectedUnit(null);
              if (!isViewingSelf || activeCombat || engine.phase !== 'planning') return;
              if (arenaRow >= 4 && selectedUnitId) {
                if (dispatchAction({ type: 'MOVE_TO_BOARD', instanceId: selectedUnitId, row: arenaRow - 4, col })) {
                  setSelectedUnitId(null);
                }
              }
            }}
            onMoveUnit={(instanceId, ownRow, col) => {
              setInspectedUnit(null);
              setSelectedUnitId(null);
              if (!isViewingSelf || activeCombat) return;
              dispatchAction({ type: 'MOVE_TO_BOARD', instanceId, row: ownRow, col });
            }}
            onDropBenchUnit={(instanceId, ownRow, col) => {
              setInspectedUnit(null);
              setSelectedUnitId(null);
              if (!isViewingSelf || activeCombat) return;
              dispatchAction({ type: 'MOVE_TO_BOARD', instanceId, row: ownRow, col });
            }}
            onDropItemOnUnit={(itemIndex, targetInstanceId) => {
              if (!isViewingSelf || activeCombat) return;
              handleEquipOrConsume(itemIndex, targetInstanceId);
            }}
            onDragUnitOutside={handleDragBoardUnitOutside}
            onCombatProgress={(cur, total) => setCombatClock({ cur, total })}
            onCombatComplete={finishCombatPlayback}
          />

          {/* Right-Click Pinned Unit Detail Panel (TFT / Golden Spatula convention) */}
          {inspectedUnitLive && (
            <div className="panel unit-inspector" style={{ width: 288 }}>
              {(() => {
                const u = inspectedUnitLive.unit;
                const def = CHAMPION_BY_ID[u.championId];
                const stats = computeDisplayUnitStats(u);
                if (!def || !stats) return null;
                const combineHint = inspectedUnitLive.isOwn ? getCombinePreview(selectedItemIndex, u) : null;
                return (
                  <>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                      <ChampionArt championId={def.id} size={44} star={u.star} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 800, color: '#fef08a', fontSize: 14 }}>
                          {def.name} {'★'.repeat(u.star)} <span style={{ fontSize: 11, color: COST_COLORS[def.cost] }}>{def.cost}费</span>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--cyan)' }}>
                          {TRAIT_BY_ID[def.faction]?.name} · {def.classes.map((c) => TRAIT_BY_ID[c]?.name).join('/')}
                        </div>
                      </div>
                      <button className="btn btn-sm" onClick={() => setInspectedUnit(null)}>
                        ×
                      </button>
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: '3px 6px',
                        padding: '5px 7px',
                        borderRadius: 6,
                        background: 'rgba(30, 41, 59, 0.72)',
                        fontSize: 11,
                        marginBottom: 6,
                      }}
                    >
                      <span>生命 <b style={{ color: '#34d399' }}>{stats.hp}</b></span>
                      <span>攻击 <b style={{ color: '#fb923c' }}>{stats.ad}</b></span>
                      <span>攻速 <b>{stats.as}</b></span>
                      <span>护甲 <b>{stats.armor}</b></span>
                      <span>魔抗 <b>{stats.mr}</b></span>
                      <span>射程 <b>{stats.range}格</b></span>
                    </div>
                    <div style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.45, marginBottom: 6 }}>
                      <b style={{ color: '#fde047' }}>{def.ability.name}</b>（蓝耗 {stats.startMana}/{stats.maxMana}）：
                      {def.ability.description}
                    </div>
                    {u.growth && (
                      <div style={{ padding: '4px 6px', borderRadius: 5, background: 'rgba(245,158,11,0.15)', color: '#fde047', fontSize: 11, marginBottom: 6 }}>
                        永久成长：+{u.growth.bonusValue} / +{u.growth.maxBonus} (累计 {u.growth.progress})
                      </div>
                    )}
                    {u.items.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 6 }}>
                        {u.items.map((iid, idx) => {
                          const it = ITEM_BY_ID[iid];
                          return (
                            <div
                              key={`${iid}_${idx}`}
                              style={{
                                fontSize: 10,
                                padding: '4px 6px',
                                borderRadius: 5,
                                background: 'rgba(15,23,42,0.85)',
                                borderLeft: `3px solid ${it?.color}`,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              <ItemIcon itemId={iid} size={24} />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <b style={{ color: '#fef08a' }}>{it?.name ?? iid}</b>：{it?.description}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {combineHint && (
                      <div style={{ fontSize: 11, color: '#34d399', fontWeight: 700, marginBottom: 6 }}>{combineHint}</div>
                    )}
                    {inspectedUnitLive.isOwn && humanInternal.itemsInventory.length > 0 && (
                      <div style={{ marginBottom: 6 }}>
                        <div style={{ fontSize: 10, color: 'var(--gold)', marginBottom: 4 }}>点击法宝图标快捷穿戴：</div>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          {humanInternal.itemsInventory.map((iid, iIdx) => {
                            const existingComp = isComponent(iid) ? u.items.find((x) => isComponent(x)) : undefined;
                            const crafted = existingComp ? combineComponents(existingComp, iid) : null;
                            return (
                              <button
                                key={`${iid}_${iIdx}`}
                                className="btn btn-sm"
                                style={{
                                  padding: 2,
                                  position: 'relative',
                                  borderColor: crafted ? '#34d399' : undefined,
                                }}
                                onMouseMove={(e) => setHoverPayload({ kind: 'item', itemId: iid, x: e.clientX, y: e.clientY })}
                                onMouseLeave={() => setHoverPayload(null)}
                                onClick={() => handleEquipOrConsume(iIdx, u.instanceId)}
                              >
                                <ItemIcon itemId={iid} size={30} highlightColor={crafted ? '#34d399' : undefined} />
                                {crafted && (
                                  <span style={{ position: 'absolute', right: -4, bottom: -4, pointerEvents: 'none' }}>
                                    <ItemIcon itemId={crafted.id} size={16} highlightColor="#34d399" />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {inspectedUnitLive.isOwn && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {u.location === 'board' ? (
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              if (dispatchAction({ type: 'MOVE_TO_BENCH', instanceId: u.instanceId })) {
                                setInspectedUnit(null);
                              }
                            }}
                          >
                            移回备战席 (W)
                          </button>
                        ) : (
                          <button
                            className="btn btn-sm btn-cyan"
                            onClick={() => {
                              handleQuickDeployUnit(u);
                              setInspectedUnit(null);
                            }}
                          >
                            一键上阵 (W)
                          </button>
                        )}
                        <button
                          className="btn btn-sm btn-crimson"
                          onClick={() => {
                            if (dispatchAction({ type: 'SELL_UNIT', instanceId: u.instanceId }, '已出售')) {
                              setInspectedUnit(null);
                            }
                          }}
                        >
                          出售 +{getSellValue(def.cost, u.star)}g (E)
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* Live Combat Stats Drawer */}
          <CombatStatsDrawer
            combatResult={activeCombat?.result ?? engine.lastCombatPairings.find((p) => p.team0PlayerId === HUMAN_ID)?.result ?? null}
            team0Label="我方阵容"
            team1Label={activeCombat?.opponentName ?? '上轮对手'}
          />
        </main>

        {/* Right Rail: 8-Player Standings & Scouting */}
        <aside className="panel right-rail">
          <div className="rail-title">
            <span>八人积分榜 (点击侦察)</span>
            <span>存活 {engine.getAlivePlayers().length}/8</span>
          </div>
          {sortedStandings.map((pl, idx) => {
            const hpPct = Math.max(0, Math.min(100, pl.hp));
            const topTraits = Object.entries(pl.activeTraits)
              .filter(([tid, c]) => getActiveBreakpoint(tid as TraitId, c) !== null)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 2)
              .map(([tid, c]) => `${TRAIT_BY_ID[tid as TraitId]?.name}${c}`);
            return (
              <div
                key={pl.playerId}
                className={`standings-card ${pl.playerId === HUMAN_ID ? 'is-self' : ''} ${pl.playerId === viewingPlayerId ? 'is-viewing' : ''} ${!pl.alive ? 'is-dead' : ''}`}
                onClick={() => setViewingPlayerId(pl.playerId)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                  <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    #{pl.alive ? idx + 1 : pl.placement} {pl.name}
                  </span>
                  <span style={{ fontWeight: 800, color: pl.hp <= 25 ? '#fb7185' : '#fef08a' }}>
                    {pl.alive ? `${pl.hp} HP` : '已淘汰'}
                  </span>
                </div>
                <div className="hp-bar-track">
                  <div className={`hp-bar-fill ${pl.hp <= 25 ? 'low' : pl.hp <= 55 ? 'mid' : ''}`} style={{ width: `${hpPct}%` }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-dim)' }}>
                  <span>
                    Lv.{pl.level} · {pl.gold}g
                    {pl.winStreak >= 2 ? ` · ${pl.winStreak}连胜` : pl.lossStreak >= 2 ? ` · ${pl.lossStreak}连败` : ''}
                  </span>
                  <span>{topTraits.join(' ')}</span>
                </div>
              </div>
            );
          })}
        </aside>
      </div>

      {/* ==================== BOTTOM DOCK: ITEMS + BENCH + ECON + SHOP ==================== */}
      <footer className="bottom-dock">
        {/* Row 1: Item Inventory | 10-Slot Bench | Sell Zone */}
        <div className="bench-and-items">
          <div className="panel items-tray">
            {humanInternal.itemsInventory.length === 0 ? (
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>装备栏空闲（击败野怪或拍卖获取）</span>
            ) : (
              humanInternal.itemsInventory.map((iid, idx) => {
                const it = ITEM_BY_ID[iid];
                const activeDragItemId =
                  pointerDrag?.kind === 'item' && pointerDrag.moved
                    ? pointerDrag.itemId
                    : selectedItemIndex !== null && selectedItemIndex !== idx
                      ? humanInternal.itemsInventory[selectedItemIndex]
                      : null;
                const trayCombine =
                  activeDragItemId && isComponent(activeDragItemId) && isComponent(iid)
                    ? combineComponents(activeDragItemId, iid)
                    : null;
                const isBeingDragged = pointerDrag?.kind === 'item' && pointerDrag.moved && pointerDrag.itemIndex === idx;
                return (
                  <div
                    key={`${iid}_${idx}`}
                    data-item-index={idx}
                    onPointerDown={(e) => {
                      if (e.button !== 0 || !canShopOrBench) return;
                      e.preventDefault();
                      setPointerDrag({
                        kind: 'item',
                        itemIndex: idx,
                        itemId: iid,
                        startX: e.clientX,
                        startY: e.clientY,
                        x: e.clientX,
                        y: e.clientY,
                        moved: false,
                      });
                    }}
                    onMouseMove={(e) => {
                      if (!pointerDrag) setHoverPayload({ kind: 'item', itemId: iid, x: e.clientX, y: e.clientY });
                    }}
                    onMouseLeave={() => setHoverPayload(null)}
                    className={`item-chip ${selectedItemIndex === idx || Boolean(trayCombine) ? 'selected' : ''}`}
                    style={{
                      borderColor: trayCombine ? '#34d399' : 'transparent',
                      opacity: isBeingDragged ? 0.35 : 1,
                      touchAction: 'none',
                      position: 'relative',
                    }}
                  >
                    <ItemIcon
                      itemId={iid}
                      size={40}
                      highlightColor={trayCombine ? '#34d399' : selectedItemIndex === idx ? '#fde047' : undefined}
                    />
                    {trayCombine && (
                      <span
                        style={{
                          position: 'absolute',
                          right: -3,
                          bottom: -3,
                          borderRadius: 4,
                          boxShadow: '0 2px 6px rgba(0,0,0,0.85)',
                          pointerEvents: 'none',
                        }}
                      >
                        <ItemIcon itemId={trayCombine.id} size={19} highlightColor="#34d399" />
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="panel bench-strip">
            {Array.from({ length: SEASON1_RULES.board.benchSize }, (_, slot) => {
              const unit = humanInternal.bench.find((u) => u.benchSlot === slot);
              const def = unit ? CHAMPION_BY_ID[unit.championId] : null;
              const activeItemIdx = pointerDrag?.kind === 'item' && pointerDrag.moved ? pointerDrag.itemIndex : selectedItemIndex;
              const combineHint = unit ? getCombinePreview(activeItemIdx, unit) : null;
              const isDraggingThisBench = pointerDrag?.kind === 'bench_unit' && pointerDrag.moved && unit && pointerDrag.unitId === unit.instanceId;
              return (
                <div
                  key={slot}
                  data-bench-slot={slot}
                  data-bench-unit-id={unit?.instanceId}
                  className={`bench-slot ${unit ? 'occupied' : ''} ${unit && (selectedUnitId === unit.instanceId || (pointerDrag?.kind === 'item' && pointerDrag.moved)) ? 'selected' : ''}`}
                  style={{
                    borderColor: combineHint ? '#34d399' : def ? COST_COLORS[def.cost] : undefined,
                    opacity: isDraggingThisBench ? 0.35 : 1,
                    touchAction: 'none',
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0 || !unit || !canShopOrBench) return;
                    if (selectedItemIndex !== null) return; // let click equip the selected item!
                    e.preventDefault();
                    setPointerDrag({
                      kind: 'bench_unit',
                      unitId: unit.instanceId,
                      championId: unit.championId,
                      star: unit.star,
                      startX: e.clientX,
                      startY: e.clientY,
                      x: e.clientX,
                      y: e.clientY,
                      moved: false,
                    });
                  }}
                  onMouseMove={(e) => {
                    if (unit && !pointerDrag) {
                      const heldItemId = selectedItemIndex !== null ? humanInternal.itemsInventory[selectedItemIndex] ?? null : null;
                      setHoverPayload({ kind: 'unit', unit, team: 0, isOwn: true, heldItemId, x: e.clientX, y: e.clientY });
                    }
                  }}
                  onMouseLeave={() => setHoverPayload(null)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (unit) {
                      setHoverPayload(null);
                      setInspectedUnit({ unitId: unit.instanceId, snapshot: unit, isOwn: true });
                    }
                  }}
                  onDoubleClick={() => {
                    if (unit && !activeCombat && canShopOrBench) {
                      handleQuickDeployUnit(unit);
                    }
                  }}
                  onClick={() => {
                    setInspectedUnit(null);
                    if (unit && selectedItemIndex !== null) {
                      handleEquipOrConsume(selectedItemIndex, unit.instanceId);
                      return;
                    }
                    // If a board unit is currently selected and user clicks a bench unit -> instant swap!
                    if (unit && selectedUnitId && selectedUnitId !== unit.instanceId) {
                      const selIsBoard = humanInternal.board.some((b) => b.instanceId === selectedUnitId);
                      if (selIsBoard) {
                        if (dispatchAction({ type: 'SWAP_UNITS', instanceIdA: selectedUnitId, instanceIdB: unit.instanceId }, '已互换上阵')) {
                          setSelectedUnitId(null);
                        }
                        return;
                      }
                    }
                    if (unit) {
                      setSelectedUnitId(selectedUnitId === unit.instanceId ? null : unit.instanceId);
                    } else if (selectedUnitId) {
                      dispatchAction({ type: 'MOVE_TO_BENCH', instanceId: selectedUnitId, benchSlot: slot });
                      setSelectedUnitId(null);
                    }
                  }}
                >
                  {unit && def ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '0 3px', width: '100%' }}>
                      <ChampionArt championId={def.id} size={34} star={unit.star} />
                      <div style={{ minWidth: 0, overflow: 'hidden', flex: 1 }}>
                        <div style={{ fontSize: 10, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {def.name}
                        </div>
                        {combineHint ? (
                          <div style={{ fontSize: 9, color: '#34d399', fontWeight: 700 }}>可合成!</div>
                        ) : unit.items.length > 0 ? (
                          <div style={{ display: 'flex', gap: 1, marginTop: 1 }}>
                            {unit.items.map((iid, ii) => (
                              <ItemIcon key={`${iid}_${ii}`} itemId={iid} size={14} />
                            ))}
                          </div>
                        ) : (
                          <div style={{ fontSize: 9, color: 'var(--text-dim)' }}>{def.cost}g</div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <span style={{ fontSize: 10, color: 'rgba(148,163,184,0.28)' }}>{slot + 1}</span>
                  )}
                </div>
              );
            })}
          </div>

          <div
            data-sell-zone="true"
            className="sell-zone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const dragUid = e.dataTransfer.getData('application/x-arena-unit');
              if (dragUid) dispatchAction({ type: 'SELL_UNIT', instanceId: dragUid }, '已出售棋子');
            }}
            onClick={() => {
              if (selectedUnitId && isViewingSelf) {
                if (dispatchAction({ type: 'SELL_UNIT', instanceId: selectedUnitId }, '已出售棋子')) {
                  setSelectedUnitId(null);
                }
              }
            }}
          >
            <span>出售区 (E)</span>
            <span style={{ fontSize: 10, fontWeight: 500 }}>拖拽或点选出售</span>
          </div>
        </div>

        {/* Row 2: Economy Controls | 5-Card Shop */}
        <div className="shop-and-econ">
          <div className="panel econ-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span style={{ fontSize: 15, fontWeight: 900, color: '#7dd3fc' }}>Lv.{obs.self.level}</span>
                <span style={{ fontSize: 11, color: 'var(--text-dim)', marginLeft: 6 }}>
                  {obs.self.level >= 9 ? '满级' : `${obs.self.xp}/${obs.self.xpToNext} XP`}
                </span>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: 18, fontWeight: 900, color: 'var(--gold-bright)' }}>{obs.self.gold}g</span>
                <span
                  style={{ fontSize: 11, color: '#34d399', marginLeft: 5 }}
                  title={`下回合利息 +${obs.self.expectedInterest}g (上限 ${obs.self.maxInterest}g)`}
                >
                  +{obs.self.expectedInterest}息
                </span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, marginTop: 6 }}>
              <button
                className="btn btn-cyan btn-sm"
                disabled={!canShopOrBench || obs.self.level >= 9 || obs.self.gold < 4}
                onClick={() => dispatchAction({ type: 'BUY_XP' })}
              >
                买经验 4g (F)
              </button>
              <button
                className="btn btn-gold btn-sm"
                disabled={!canShopOrBench || obs.self.gold < obs.self.refreshCost}
                title="每回合 5 至 7 人口首次主动刷新减 1 金币，仙市折扣额外减 1。商店自动换牌不消耗优惠。"
                onClick={() => dispatchAction({ type: 'REFRESH_SHOP' })}
              >
                {obs.self.refreshCost < SEASON1_RULES.economy.shopRefreshCost ? '首刷' : '刷新'} {obs.self.refreshCost}g (D)
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
              <button
                className={`btn btn-sm ${obs.self.shopLocked ? 'btn-gold' : ''}`}
                style={{ padding: '2px 8px', fontSize: 11 }}
                disabled={!canShopOrBench}
                onClick={() => dispatchAction({ type: 'TOGGLE_LOCK_SHOP' })}
              >
                {obs.self.shopLocked ? '已锁定商店' : '锁定商店'}
              </button>
              <span style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                {obs.self.winStreak >= 2 ? `${obs.self.winStreak}连胜` : obs.self.lossStreak >= 2 ? `${obs.self.lossStreak}连败` : '正常节奏'}
              </span>
            </div>
          </div>

          <div className="panel shop-strip">
            {obs.self.shop.map((slot) => {
              const def = slot.championId ? CHAMPION_BY_ID[slot.championId] : null;
              const preview = def ? wouldStarUp(obs, def.id) : null;
              const owned1 = preview?.owned1StarInScope ?? 0;
              const canAfford = obs.self.gold >= slot.cost;
              const willUpgrade = canShopOrBench && preview?.upgrades;
              return (
                <div
                  key={slot.slotIndex}
                  aria-disabled={!canShopOrBench || slot.purchased || !def}
                  className={`shop-card ${slot.purchased || !def ? 'purchased' : ''} ${!canAfford ? 'unaffordable' : ''} ${willUpgrade && !slot.purchased ? 'upgrade-glow' : ''}`}
                  style={{ borderColor: def ? COST_COLORS[def.cost] : '#334155',
                    ...(!canShopOrBench ? { opacity: 0.56, cursor: 'not-allowed' } : {}) }}
                  onMouseMove={(e) => {
                    if (def && !slot.purchased) {
                      setHoverPayload({ kind: 'shop', championId: def.id, x: e.clientX, y: e.clientY });
                    }
                  }}
                  onMouseLeave={() => setHoverPayload(null)}
                  onClick={() => {
                    if (!slot.purchased && def && canShopOrBench) {
                      setHoverPayload(null);
                      dispatchAction({ type: 'BUY_SHOP', slotIndex: slot.slotIndex });
                    }
                  }}
                >
                  {def && !slot.purchased ? (
                    <>
                      <div className="solo-shop-hero">
                        <ChampionArt championId={def.id} size={42} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <b style={{ fontSize: 13, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {def.name}
                            </b>
                            <span style={{ fontSize: 12, fontWeight: 900, color: 'var(--gold-bright)' }}>{def.cost}g</span>
                          </div>
                          <div className="solo-shop-traits" style={{ fontSize: 10, color: 'var(--cyan)', marginTop: 2 }}>
                            {TRAIT_BY_ID[def.faction]?.name} · {def.classes.map((c) => TRAIT_BY_ID[c]?.name).join('/')}
                          </div>
                          <div className="solo-shop-skill" style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {def.ability.name}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, fontSize: 10 }}>
                        <span style={{ color: willUpgrade ? '#fde047' : owned1 === 1 ? '#38bdf8' : 'var(--text-muted)', fontWeight: 700 }}>
                          {!canShopOrBench ? '暂停交易' : willUpgrade ? `购入升至 ${preview?.targetStar}★` : owned1 === 1 ? '已有 1 张 (凑对)' : `快捷键 ${slot.slotIndex + 1}`}
                        </span>
                        {def.permanentGrowth && <span className="growth-hint" style={{ color: '#f59e0b', fontWeight: 700 }}>永久成长</span>}
                      </div>
                    </>
                  ) : (
                    <div style={{ margin: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>已售罄</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </footer>

      {/* ==================== MODALS: AUGMENT / AUCTION / VICTORY ==================== */}
      {!activeCombat && engine.phase === 'augment_select' && obs.self.pendingAugmentChoices && (
        <AugmentModal
          stage={engine.stage}
          choices={obs.self.pendingAugmentChoices}
          onChoose={handleChooseAugment}
        />
      )}

      {!activeCombat && ((engine.phase === 'auction' && humanInternal.alive) || auctionReveal) && (
        <AuctionModal
          roundKey={auctionReveal?.roundKey ?? engine.roundKey}
          lots={obs.auctionLots}
          playerId={HUMAN_ID}
          playerGold={obs.self.gold}
          playerVoucher={obs.auctionVouchers?.[HUMAN_ID] ?? 0}
          vouchersByPlayer={obs.auctionVouchers}
          maxInterest={obs.self.maxInterest}
          opponents={obs.opponents}
          revealResult={auctionReveal}
          onSubmitBid={handleSubmitAuctionBid}
          onCloseReveal={() => {
            setAuctionReveal(null);
            setPrepSecLeft(getPrepSeconds(engine.stage));
          }}
        />
      )}

      {engine.isFinished() && !activeCombat && (
        <div className="modal-backdrop">
          <div className="modal-card" style={{ maxWidth: 640 }}>
            <div style={{ textAlign: 'center', marginBottom: 16 }}>
              <span className="round-pill">对局结束 · 第 {humanInternal.placement} 名</span>
              <h2 style={{ margin: '10px 0 4px', color: humanInternal.placement === 1 ? '#fde047' : '#f8fafc' }}>
                {humanInternal.placement === 1 ? '登顶封神 · 齐天之冠！' : `最终排名：第 ${humanInternal.placement} 名`}
              </h2>
              <div style={{ fontSize: 12, color: '#34d399' }}>
                本局完整确定性回放已自动保存至回放库（Seed #{engine.seed}）
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 18 }}>
              {[...engine.players]
                .sort((a, b) => a.placement - b.placement)
                .map((p) => (
                  <div
                    key={p.playerId}
                    className="panel"
                    style={{
                      padding: '8px 12px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      borderColor: p.playerId === HUMAN_ID ? 'var(--gold)' : undefined,
                    }}
                  >
                    <span>
                      <b style={{ color: p.placement === 1 ? '#fde047' : 'var(--cyan)' }}>#{p.placement}</b> {p.name}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                      Lv.{p.level} · {p.totalWins}胜 {p.totalLosses}负 · 拍卖耗资 {p.totalAuctionSpent}g
                    </span>
                  </div>
                ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              <button className="btn btn-gold" onClick={handleRestartMatch}>
                再来一局
              </button>
              {savedReplay && (
                <button className="btn btn-cyan" onClick={() => onOpenReplay(savedReplay)}>
                  观看本局回放
                </button>
              )}
              <button className="btn" onClick={onExitMenu}>
                返回主菜单
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Silky floating cursor ghost for custom Pointer Drag (Items + Bench Units) */}
      {pointerDrag?.moved && (
        <div
          style={{
            position: 'fixed',
            left: pointerDrag.x,
            top: pointerDrag.y,
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
            zIndex: 120,
          }}
        >
          {pointerDrag.kind === 'item' ? (
            (() => {
              let previewText: string | null = null;
              let previewCraftedId: string | null = null;
              const els = document.elementsFromPoint(pointerDrag.x, pointerDrag.y);
              for (const el of els) {
                const oi = el.getAttribute('data-item-index');
                if (oi !== null && Number(oi) !== pointerDrag.itemIndex) {
                  const otherId = humanInternal.itemsInventory[Number(oi)];
                  if (otherId && isComponent(pointerDrag.itemId) && isComponent(otherId)) {
                    const crafted = combineComponents(pointerDrag.itemId, otherId);
                    if (crafted) {
                      previewText = `松手合成：${crafted.name}`;
                      previewCraftedId = crafted.id;
                    }
                  }
                  break;
                }
                const buid = el.getAttribute('data-bench-unit-id');
                if (buid) {
                  const bu = humanInternal.bench.find((u) => u.instanceId === buid);
                  if (bu) {
                    const existingComp = isComponent(pointerDrag.itemId) ? bu.items.find((x) => isComponent(x)) : undefined;
                    const crafted = existingComp ? combineComponents(existingComp, pointerDrag.itemId) : null;
                    if (crafted) previewCraftedId = crafted.id;
                    previewText = crafted
                      ? `合成→${crafted.name}`
                      : `穿戴给 ${CHAMPION_BY_ID[bu.championId]?.name ?? ''}`;
                  }
                  break;
                }
              }
              if (!previewText) {
                const hit = canvasRef.current?.hitTestClientPoint(pointerDrag.x, pointerDrag.y);
                if (hit?.friendlyUnit) {
                  const fu = hit.friendlyUnit;
                  const existingComp = isComponent(pointerDrag.itemId) ? fu.items.find((x) => isComponent(x)) : undefined;
                  const crafted = existingComp ? combineComponents(existingComp, pointerDrag.itemId) : null;
                  if (crafted) previewCraftedId = crafted.id;
                  previewText = crafted
                    ? `合成→${crafted.name}`
                    : `穿戴给 ${CHAMPION_BY_ID[fu.championId]?.name ?? ''}`;
                }
              }
              return (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                  <div
                    style={{
                      boxShadow: '0 8px 24px rgba(0,0,0,0.8)',
                      transform: 'scale(1.12)',
                      borderRadius: 7,
                    }}
                  >
                    <ItemIcon itemId={pointerDrag.itemId} size={44} highlightColor={previewCraftedId ? '#34d399' : '#fde047'} />
                  </div>
                  {previewText && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '3px 8px',
                        borderRadius: 6,
                        background: 'rgba(16, 185, 129, 0.96)',
                        color: '#05080f',
                        fontSize: 11,
                        fontWeight: 900,
                        whiteSpace: 'nowrap',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.6)',
                      }}
                    >
                      {previewCraftedId && <ItemIcon itemId={previewCraftedId} size={18} highlightColor="#05080f" />}
                      <span>{previewText}</span>
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            <div style={{ filter: 'drop-shadow(0 8px 18px rgba(0,0,0,0.75))', transform: 'scale(1.12)' }}>
              <ChampionArt championId={pointerDrag.championId} size={46} star={pointerDrag.star} />
            </div>
          )}
        </div>
      )}

      <FloatingTooltip payload={hoverPayload} />
    </div>
  );
};
