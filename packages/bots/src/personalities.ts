import type { PlayerObservation } from '@arena/shared';
import { SeededRng } from '@arena/shared';
import type { ArenaBot, ArenaBotMetadata, BotActionRunner } from '@arena/ai-sdk';
import {
  BotStyleProfile,
  computeAuctionBidByProfile,
  pickAugmentByProfile,
  pickConstructForBoard,
  runProfiledBotPlanning,
} from './heuristics';

class ProfiledArenaBot implements ArenaBot {
  readonly meta: ArenaBotMetadata;
  private readonly profile: BotStyleProfile;

  constructor(meta: ArenaBotMetadata, profile: BotStyleProfile) {
    this.meta = meta;
    this.profile = profile;
  }

  chooseAugment(obs: PlayerObservation, _rng: SeededRng): string {
    return pickAugmentByProfile(obs, this.profile);
  }

  chooseAuctionBid(obs: PlayerObservation, rng: SeededRng): { lotIndex: number | null; amount: number } {
    return computeAuctionBidByProfile(obs, this.profile, rng);
  }

  planRound(runner: BotActionRunner, _rng: SeededRng): void {
    runProfiledBotPlanning(runner, this.profile);
  }

  chooseMechanicalConstruct(obs: PlayerObservation) {
    return pickConstructForBoard(obs);
  }

  chooseTradeReward(obs: PlayerObservation): number | null {
    const cargo = obs.self.merchantCargo;
    if (obs.self.hp <= 30 && cargo >= 4) {
      if (cargo >= 26) return 5;
      if (cargo >= 18) return 4;
      if (cargo >= 12) return 3;
      if (cargo >= 8) return 2;
      return 1;
    }
    if (cargo >= this.profile.merchantTargetCargo) {
      if (cargo >= 36) return 6;
      if (cargo >= 26) return 5;
      if (cargo >= 18) return 4;
      if (cargo >= 12) return 3;
      if (cargo >= 8) return 2;
      return 1;
    }
    return null;
  }
}

export const ECON_KEEPER_BOT: ArenaBot = new ProfiledArenaBot(
  {
    id: 'econ_keeper',
    code: 'AI-01',
    name: '守财者',
    title: '复利守望者',
    style: '稳健理财 / 高利息运营',
    description: '优先存满 50 金币吃满利息，前期极少主动刷新，中后期凭借雄厚经济稳步拉人口成型。',
    version: '0.4.0',
    accentColor: '#eab308',
  },
  {
    interestFloor: 50,
    levelTargets: { 1: 3, 2: 4, 3: 7, 4: 8, 5: 8, 6: 9, 7: 9 },
    rollAggression: 0.65,
    lowCostThreeStarBias: 0.2,
    highCostBias: 0.72,
    traitWeight: 1.15,
    auctionAggression: 0.88,
    saveForAuction: false,
    itemSlamUrgency: 0.55,
    useCombatRolloutScouting: false,
    augmentBias: { economy: 1.5, combat: 1.0, trait_build: 1.0 },
    merchantTargetCargo: 18,
  }
);

export const CONQUEROR_BOT: ArenaBot = new ProfiledArenaBot(
  {
    id: 'conqueror',
    code: 'AI-02',
    name: '征服者',
    title: '花果节奏手',
    style: '高节奏连胜 / 压血保排',
    description: '前期果断拉人口、立即合成战力装备打连胜，高频压制低血对手并维持高血量容错。',
    version: '0.4.0',
    accentColor: '#ef4444',
  },
  {
    interestFloor: 20,
    levelTargets: { 1: 3, 2: 5, 3: 6, 4: 7, 5: 8, 6: 8, 7: 9 },
    rollAggression: 0.72,
    lowCostThreeStarBias: 0.2,
    highCostBias: 0.5,
    traitWeight: 1.0,
    auctionAggression: 1.0,
    saveForAuction: false,
    itemSlamUrgency: 0.95,
    useCombatRolloutScouting: false,
    augmentBias: { economy: 0.7, combat: 1.55, trait_build: 1.0 },
    merchantTargetCargo: 12,
  }
);

export const STAR_CHASER_BOT: ArenaBot = new ProfiledArenaBot(
  {
    id: 'star_chaser',
    code: 'AI-03',
    name: '追星者',
    title: '低费赌狗大师',
    style: '5/6级慢D / 追三星核心',
    description: '根据同行和来牌在 5~6 人口追一二费核心，接近三星时集中搜牌，成型后转拉人口。',
    version: '0.4.0',
    accentColor: '#f97316',
  },
  {
    rerollFocus: 'low',
    interestFloor: 32,
    levelTargets: { 1: 3, 2: 4, 3: 5, 4: 6, 5: 7, 6: 8, 7: 8 },
    rollAggression: 1.0,
    lowCostThreeStarBias: 1.0,
    highCostBias: 0.25,
    traitWeight: 1.1,
    auctionAggression: 0.92,
    saveForAuction: false,
    itemSlamUrgency: 0.85,
    useCombatRolloutScouting: false,
    augmentBias: { economy: 0.9, combat: 1.35, trait_build: 1.3 },
    merchantTargetCargo: 12,
  }
);

export const EXPEDITION_BOT: ArenaBot = new ProfiledArenaBot(
  {
    id: 'expedition',
    code: 'AI-04',
    name: '远征者',
    title: '速八速九大亨',
    style: '卖血跳本 / 高费传说阵容',
    description: '前期接受可控卖血、克制刷新，全力买经验冲刺 8~9 人口组建 4~5 费高阶核心阵容。',
    version: '0.4.0',
    accentColor: '#38bdf8',
  },
  {
    interestFloor: 30,
    levelTargets: { 1: 3, 2: 5, 3: 7, 4: 8, 5: 9, 6: 9, 7: 9 },
    rollAggression: 0.52,
    lowCostThreeStarBias: 0.05,
    highCostBias: 1.0,
    traitWeight: 0.9,
    auctionAggression: 0.9,
    saveForAuction: false,
    itemSlamUrgency: 0.5,
    useCombatRolloutScouting: false,
    augmentBias: { economy: 1.4, combat: 0.95, trait_build: 0.95 },
    merchantTargetCargo: 26,
  }
);

export const COLLECTOR_BOT: ArenaBot = new ProfiledArenaBot(
  {
    id: 'collector',
    code: 'AI-05',
    name: '收藏家',
    title: '羁绊织网者',
    style: '高羁绊纵深 / 纹章构筑',
    description: '以阵营和职业羁绊为主，三费牌充足且同行少时留在七人口追三，借纹章补足羁绊。',
    version: '0.4.0',
    accentColor: '#10b981',
  },
  {
    rerollFocus: 'mid',
    interestFloor: 35,
    levelTargets: { 1: 3, 2: 4, 3: 6, 4: 7, 5: 8, 6: 8, 7: 9 },
    rollAggression: 0.65,
    lowCostThreeStarBias: 0.35,
    highCostBias: 0.55,
    traitWeight: 1.65,
    auctionAggression: 1.05,
    saveForAuction: false,
    itemSlamUrgency: 0.65,
    useCombatRolloutScouting: false,
    augmentBias: { economy: 0.85, combat: 0.9, trait_build: 1.65 },
    merchantTargetCargo: 18,
  }
);

export const AUCTION_MASTER_BOT: ArenaBot = new ProfiledArenaBot(
  {
    id: 'auction_master',
    code: 'AI-06',
    name: '竞拍大师',
    title: '暗标博弈家',
    style: '拍卖预留资金 / 精准次价出价',
    description: '围绕每阶段第 4 回合公共拍卖提前留钱，结合公开对手金币与拍品价值精准竞拍关键装与纹章。',
    version: '0.4.0',
    accentColor: '#a855f7',
  },
  {
    interestFloor: 35,
    levelTargets: { 1: 3, 2: 5, 3: 6, 4: 8, 5: 8, 6: 8, 7: 9 },
    rollAggression: 0.58,
    lowCostThreeStarBias: 0.3,
    highCostBias: 0.62,
    traitWeight: 1.1,
    auctionAggression: 1.22,
    saveForAuction: true,
    itemSlamUrgency: 0.65,
    useCombatRolloutScouting: false,
    augmentBias: { economy: 1.35, combat: 0.95, trait_build: 1.1 },
    merchantTargetCargo: 18,
  }
);

export const TACTICIAN_BOT: ArenaBot = new ProfiledArenaBot(
  {
    id: 'tactician',
    code: 'AI-07',
    name: '战术家',
    title: '微推演棋圣',
    style: '公开侦察 / 战斗评估 / 反制站位',
    description: '侦察存活对手公开阵容防刺客与群伤，并用内置战力微推演比较候选上阵与出装方案。',
    version: '0.4.0',
    accentColor: '#06b6d4',
  },
  {
    interestFloor: 36,
    levelTargets: { 1: 3, 2: 5, 3: 6, 4: 7, 5: 8, 6: 8, 7: 9 },
    rollAggression: 0.68,
    lowCostThreeStarBias: 0.35,
    highCostBias: 0.72,
    traitWeight: 1.25,
    auctionAggression: 1.05,
    saveForAuction: false,
    itemSlamUrgency: 0.78,
    useCombatRolloutScouting: true,
    augmentBias: { economy: 1.05, combat: 1.25, trait_build: 1.15 },
    merchantTargetCargo: 18,
  }
);

export const BASELINE_BALANCED_BOT: ArenaBot = new ProfiledArenaBot(
  {
    id: 'baseline_balanced',
    code: 'AI-BASE',
    name: '均衡基准',
    title: '对称评测基准',
    style: '均衡标准策略',
    description: '用于 8 席对称公平性评测与 8AI 竞技场第 8 席的标准均衡策略。',
    version: '0.4.0',
    accentColor: '#94a3b8',
  },
  {
    interestFloor: 40,
    levelTargets: { 1: 3, 2: 4, 3: 6, 4: 7, 5: 8, 6: 8, 7: 9 },
    rollAggression: 0.6,
    lowCostThreeStarBias: 0.35,
    highCostBias: 0.55,
    traitWeight: 1.1,
    auctionAggression: 0.95,
    saveForAuction: false,
    itemSlamUrgency: 0.65,
    useCombatRolloutScouting: false,
    augmentBias: { economy: 1.0, combat: 1.0, trait_build: 1.0 },
    merchantTargetCargo: 18,
  }
);

export const SEVEN_AI_OPPONENTS: ArenaBot[] = [
  ECON_KEEPER_BOT,
  CONQUEROR_BOT,
  STAR_CHASER_BOT,
  EXPEDITION_BOT,
  COLLECTOR_BOT,
  AUCTION_MASTER_BOT,
  TACTICIAN_BOT,
];

export const EIGHT_ARENA_BOTS: ArenaBot[] = [...SEVEN_AI_OPPONENTS, BASELINE_BALANCED_BOT];
