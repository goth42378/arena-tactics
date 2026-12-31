import type {
  AuctionResult,
  CombatReplayEvent,
  CombatUnitSnapshot,
  ConstructType,
  UnitCombatStats,
} from '@arena/shared';

export type CommentaryStyle = 'douququ' | 'esports' | 'pingshu' | 'short_clip';
export type HostMode = 'duo' | 'solo';
export type SpeakerRole = 'hostA' | 'hostB' | 'announcer';
export type CommentaryEmotion =
  | 'calm'
  | 'build'
  | 'hype'
  | 'climax'
  | 'tragic'
  | 'triumph'
  | 'banter';
export type AiMoodFace =
  | 'smug'
  | 'sweat'
  | 'shock'
  | 'broken'
  | 'greedy'
  | 'clown'
  | 'fire'
  | 'crown';

export type TtsProviderKind = 'edge' | 'custom_http';

export interface SpeakerConfig {
  role: SpeakerRole;
  displayName: string;
  title: string;
  avatarGlyph: string;
  accentColor: string;
  ttsProvider: TtsProviderKind;
  voiceId: string;
  customEndpoint?: string;
  customApiKey?: string;
  customModel?: string;
  rateDelta?: number; // percentage delta e.g. +5 or -5
  pitchDelta?: number; // Hz delta e.g. +2 or -2
}

export interface ComedyBlunder {
  id: string;
  roundIndex: number;
  roundKey: string;
  kind:
    | 'died_rich'
    | 'item_hoarder'
    | 'empty_rolldown'
    | 'zero_dps_carry'
    | 'auction_overpay'
    | 'auction_steal'
    | 'one_sided_bully'
    | 'referee_rejected';
  playerId: string;
  playerName: string;
  summary: string;
  severity: number;
}

export interface StoryArc {
  kind:
    | 'comeback'
    | 'dominance'
    | 'fall'
    | 'three_star'
    | 'rivalry'
    | 'auction'
    | 'showdown'
    | 'blunder'
    | 'clutch';
  title: string;
  summary: string;
  playerIds: string[];
  pivotRoundIndex?: number;
}

export interface FunMatchAward {
  id: string;
  icon: string;
  title: string;
  winnerId: string;
  winnerName: string;
  roast: string;
}

export interface RivalryRecord {
  playerAId: string;
  playerAName: string;
  playerBId: string;
  playerBName: string;
  meetings: number;
  winsA: number;
  winsB: number;
  ties: number;
  lastRoundKey: string;
}

export interface RoundKeyEvent {
  kind:
    | 'three_star'
    | 'elimination'
    | 'streak_snap'
    | 'power_spike'
    | 'clutch'
    | 'buzzer_beater'
    | 'auction_brawl'
    | 'blunder'
    | 'five_cost_hit';
  roundIndex: number;
  roundKey: string;
  playerId: string;
  playerName: string;
  headline: string;
  detail?: string;
  dramaWeight: number;
}

export interface SeatRoundStanding {
  playerId: string;
  seatIndex: number;
  name: string;
  botId: string;
  hp: number;
  hpAfter: number;
  gold: number;
  level: number;
  winStreak: number;
  lossStreak: number;
  alive: boolean;
  aliveAfter: boolean;
  placement: number;
  compLabel: string;
  carrySummary: string;
  carryChampionId: string | null;
  boardPower: number;
  winProb: number; // 0..100
  moodFace: AiMoodFace;
  intentTag: string;
  hoardedItems: number;
  rollsThisRound: number;
}

export interface ClutchMomentInfo {
  unitName: string;
  championId: string;
  star: number;
  ownerId: string;
  ownerName: string;
  remainingHpPct: number;
  kills: number;
  damage: number;
  summary: string;
}

export interface CombatSpotlightDetail {
  pairingIndex: number;
  focusPlayerId: string;
  focusName: string;
  focusComp: string;
  focusHpBefore: number;
  focusWinProbBefore: number;
  opponentPlayerId: string;
  opponentName: string;
  opponentComp: string;
  opponentHpBefore: number;
  opponentWinProbBefore: number;
  isPve: boolean;
  isGhost: boolean;
  badge: string;
  reason: string;
  winnerSide: 0 | 1 | 'tie';
  winnerName: string | null;
  durationSec: number;
  reachedOvertime: boolean;
  survivorsLeft: number;
  damageDealt: number;
  mvpDamage?: { name: string; championId: string; star: number; damage: number; team: 0 | 1 };
  mvpTank?: { name: string; championId: string; star: number; taken: number; team: 0 | 1 };
  slackerUnit?: { name: string; championId: string; star: number; damage: number; ownerName: string };
  clutch?: ClutchMomentInfo;
  priorMeetings: number;
  priorScoreText?: string;
}

export interface AuctionDramaDigest {
  roundKey: string;
  mostContestedLot?: {
    lotName: string;
    bidderCount: number;
    winnerName: string;
    paidPrice: number;
    winningBid: number;
    voucherUsed: number;
  };
  biggestSteal?: {
    lotName: string;
    winnerName: string;
    winningBid: number;
    paidPrice: number;
    saved: number;
  };
  highlights: string[];
}

export interface RoundIntelligence {
  roundIndex: number;
  roundKey: string;
  stage: number;
  roundType: 'pve' | 'pvp' | 'auction';
  dramaScore: number; // 0..100
  dramaTags: string[];
  aliveCountBefore: number;
  aliveCountAfter: number;
  standings: SeatRoundStanding[];
  spotlight: CombatSpotlightDetail | null;
  auctionDrama: AuctionDramaDigest | null;
  events: RoundKeyEvent[];
  blunders: ComedyBlunder[];
  eliminations: Array<{
    playerId: string;
    name: string;
    placement: number;
    comp: string;
    goldLeft: number;
    itemsLeft: number;
  }>;
  threeStars: Array<{ playerId: string; name: string; champion: string; championId: string; cost: number }>;
  streakSnaps: Array<{
    breakerId: string;
    breakerName: string;
    victimId: string;
    victimName: string;
    streak: number;
  }>;
  biggestWinProbSwing?: {
    playerId: string;
    playerName: string;
    delta: number;
  };
}

export interface PlayerDossierSummary {
  playerId: string;
  seatIndex: number;
  name: string;
  botId: string;
  placement: number;
  finalHp: number;
  finalGold: number;
  finalLevel: number;
  finalComp: string;
  finalCarry: string;
  personaTag: string;
  totalWins: number;
  totalLosses: number;
  totalGoldRolled: number;
  totalGoldLeveled: number;
  totalAuctionSpent: number;
  auctionWins: number;
  interestEfficiencyPct: number;
  peakBoardPower: number;
  avgBoardPower: number;
  minHpSeen: number;
  minHpRoundIndex: number;
  minHpRoundKey: string;
  maxWinStreak: number;
  maxWinStreakRoundKey: string;
  maxHoardedItems: number;
  maxHoardedItemsRoundKey: string;
  goldAtElimination: number;
  rejectedActionsCount: number;
  clutchWins: number;
  threeStarsHit: Array<{ roundKey: string; champion: string; cost: number }>;
  eliminatedRoundKey: string | null;
}

export interface MatchIntelligenceDossier {
  matchId: string;
  seed: number;
  mode: string;
  gameVersion: string;
  rulesVersion: string;
  verified: boolean;
  totalRounds: number;
  finalRoundKey: string;
  createdAt: string;
  champion: PlayerDossierSummary;
  runnerUp: PlayerDossierSummary | null;
  standings: PlayerDossierSummary[];
  rounds: RoundIntelligence[];
  storyArcs: StoryArc[];
  highlightRoundIndices: number[];
  rivalryMatrix: RivalryRecord[];
  topBlunders: ComedyBlunder[];
  awards: FunMatchAward[];
  hpSeries: Array<{ roundIndex: number; roundKey: string; values: Record<string, number> }>;
  winProbSeries: Array<{ roundIndex: number; roundKey: string; values: Record<string, number> }>;
  nameByPlayerId: Record<string, string>;
}

export type DialogueBeat =
  | 'opening_monologue'
  | 'round_open'
  | 'combat_callout'
  | 'round_close'
  | 'awards'
  | 'closing_monologue';

export interface DialogueLine {
  id: string;
  speaker: SpeakerRole;
  speakerName: string;
  text: string;
  speechText?: string;
  emotion: CommentaryEmotion;
  beat: DialogueBeat;
  roundIndex?: number;
  roundKey?: string;
  cameraFocusPlayerId?: string;
  triggerAtCombatSec?: number;
  pauseAfterMs?: number;
  danmakuBurst?: string[];
}

export interface RoundCalloutCard {
  icon: string;
  title: string;
  subtitle: string;
  tone: 'gold' | 'cinnabar' | 'jade' | 'violet';
}

export interface StudioRoundScript {
  roundIndex: number;
  roundKey: string;
  dramaScore: number;
  includedInHighlight: boolean;
  emotion: CommentaryEmotion;
  moodFace: AiMoodFace;
  moodLabel: string;
  chapterTitle?: string;
  focusPlayerId?: string;
  calloutCard?: RoundCalloutCard;
  lines: DialogueLine[];
  danmaku: string[];
}

export interface StudioBroadcastScript {
  schemaVersion: '2.0';
  matchId: string;
  style: CommentaryStyle;
  hostMode: HostMode;
  source: 'local_intelligence' | 'llm_polished' | 'user_edited';
  modelLabel?: string;
  generatedAt: string;
  matchTitle: string;
  subtitle: string;
  coverHeadline: string;
  coverTagline: string;
  hosts: {
    hostA: SpeakerConfig;
    hostB: SpeakerConfig;
    announcer: SpeakerConfig;
  };
  storyArcsSummary: string[];
  awardsSummary: FunMatchAward[];
  openingLines: DialogueLine[];
  rounds: Record<number, StudioRoundScript>;
  awardsLines: DialogueLine[];
  closingLines: DialogueLine[];
}

/** Upstream Arena-Tactics compatible *.script.json schema */
export interface UpstreamBroadcastScript {
  matchId: string;
  style: 'douququ' | 'esports' | 'pingshu';
  source: 'llm' | 'curated' | 'local_story';
  modelLabel?: string;
  generatedAt: string;
  matchTitle: string;
  openingMonologue: string;
  storyArcsSummary: string[];
  awardsSummary: Array<{
    id: string;
    icon: string;
    title: string;
    winnerId: string;
    winnerName: string;
    roast: string;
  }>;
  rounds: Array<{
    roundIndex: number;
    roundKey: string;
    emotion: 'calm' | 'build' | 'hype' | 'climax' | 'tragic' | 'triumph';
    moodFace: AiMoodFace;
    moodLabel: string;
    chapterTitle?: string;
    focusPlayerId?: string;
    openingHook: string;
    combatCallout?: string;
    closingVerdict: string;
    keyPlayers: string[];
  }>;
  closingMonologue: string;
}

export interface LlmSettings {
  enabled: boolean;
  providerId: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature: number;
  customPromptHint?: string;
}

export interface AudioTimelineClip {
  lineId: string;
  clipKey: string;
  speaker: SpeakerRole;
  speakerName: string;
  emotion: CommentaryEmotion;
  beat: DialogueBeat;
  roundIndex?: number;
  roundKey?: string;
  text: string;
  startMs: number;
  endMs: number;
  durationMs: number;
  audioUrl: string;
  cameraFocusPlayerId?: string;
  danmakuBurst?: string[];
}

export interface AudioTimelineManifest {
  matchId: string;
  cutMode: 'full' | 'highlights';
  generatedAt: string;
  totalDurationMs: number;
  masterAudioUrl: string;
  voiceOnlyAudioUrl: string;
  srtUrl: string;
  assUrl: string;
  bgmMode: 'procedural' | 'custom' | 'none';
  clips: AudioTimelineClip[];
}

export interface VideoExportConfig {
  aspect: '16:9' | '9:16';
  resolution: '720p' | '1080p';
  cutMode: 'full' | 'highlights';
  fps: 24 | 30;
  burnSubtitles: boolean;
  includeBgm: boolean;
  bgmVolume: number;
  showDanmaku: boolean;
  showWinProb: boolean;
  showHosts: boolean;
}

export interface VideoExportResult {
  jobId: string;
  matchId: string;
  mp4Url: string;
  mp4Path: string;
  coverUrl: string;
  coverPath: string;
  srtUrl: string;
  assUrl: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  sizeBytes: number;
  createdAt: string;
}

export interface StageCombatPairingData {
  pairingIndex: number;
  team0PlayerId: string;
  team0Name: string;
  team1PlayerId: string;
  team1Name: string;
  isPve: boolean;
  isGhost: boolean;
  winner: 0 | 1 | 'tie';
  durationSec: number;
  reachedOvertime: boolean;
  initialUnits: CombatUnitSnapshot[];
  events: CombatReplayEvent[];
  unitStats: UnitCombatStats[];
}

export interface StageRoundVisualData {
  roundIndex: number;
  roundKey: string;
  roundType: 'pve' | 'pvp' | 'auction';
  spotlightPairingIndex: number;
  pairings: StageCombatPairingData[];
  auctionResult: AuctionResult | null;
  boardsByPlayerId: Record<
    string,
    Array<{
      instanceId: string;
      championId: string;
      name: string;
      star: 1 | 2 | 3;
      cost: number;
      row: number;
      col: number;
      items: string[];
      constructType?: ConstructType;
    }>
  >;
}

export interface MatchWorkspaceBundle {
  matchId: string;
  sourceLabel: string;
  dossier: MatchIntelligenceDossier;
  visuals: StageRoundVisualData[];
  script: StudioBroadcastScript;
  audioTimeline?: AudioTimelineManifest | null;
  latestVideo?: VideoExportResult | null;
}
