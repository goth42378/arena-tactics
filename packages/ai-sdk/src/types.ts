import type { ActionValidationResult, ConstructType, PlayerAction, PlayerObservation } from '@arena/shared';
import { SeededRng } from '@arena/shared';

export interface ArenaBotMetadata {
  id: string;
  code: string;
  name: string;
  title?: string;
  style: string;
  description: string;
  version: string;
  accentColor: string;
}

/**
 * Sandboxed action runner passed to bots during planning.
 * Bots can ONLY inspect sanitized PlayerObservation and submit rule-validated PlayerActions.
 */
export interface BotActionRunner {
  getObservation(): PlayerObservation;
  act(action: PlayerAction): ActionValidationResult;
  actionsRemaining(): number;
}

export interface ArenaBot {
  readonly meta: ArenaBotMetadata;

  /** Choose one augment from `obs.self.pendingAugmentChoices`. */
  chooseAugment(obs: PlayerObservation, rng: SeededRng): string;

  /** Submit a sealed bid on Stage X-4 public auction (`lotIndex: null, amount: 0` = pass). */
  chooseAuctionBid(obs: PlayerObservation, rng: SeededRng): { lotIndex: number | null; amount: number };

  /** Execute planning-phase decisions (shop buy/roll/lock, XP, sell, board/bench positioning, items, construct, merchant). */
  planRound(runner: BotActionRunner, rng: SeededRng): void;

  /** Optional hook to pick Clockwork Forge mechanical construct & coordinate. */
  chooseMechanicalConstruct?(obs: PlayerObservation, rng: SeededRng): { constructType: ConstructType; row: number; col: number } | null;

  /** Optional hook to decide whether to cash out Gold Sail Guild cargo. */
  chooseTradeReward?(obs: PlayerObservation, rng: SeededRng): number | null;

  /** Optional round-end notification hook. */
  onRoundEnd?(obs: PlayerObservation): void;
}

export interface BotDecisionStats {
  botId: string;
  decisions: number;
  totalDecisionMs: number;
  illegalAttempts: number;
  fallbackCount: number;
}
