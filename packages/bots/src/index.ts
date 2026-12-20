import { BotRegistry } from '@arena/ai-sdk';
import {
  AUCTION_MASTER_BOT,
  BASELINE_BALANCED_BOT,
  COLLECTOR_BOT,
  CONQUEROR_BOT,
  ECON_KEEPER_BOT,
  EIGHT_ARENA_BOTS,
  EXPEDITION_BOT,
  SEVEN_AI_OPPONENTS,
  STAR_CHASER_BOT,
  TACTICIAN_BOT,
} from './personalities';
import { RANDOM_LEGAL_BOT } from './randomLegalBot';

export * from './heuristics';
export * from './personalities';
export * from './randomLegalBot';

export function createDefaultBotRegistry(): BotRegistry {
  const reg = new BotRegistry();
  for (const bot of EIGHT_ARENA_BOTS) reg.register(bot);
  reg.register(RANDOM_LEGAL_BOT);
  return reg;
}

export {
  ECON_KEEPER_BOT,
  CONQUEROR_BOT,
  STAR_CHASER_BOT,
  EXPEDITION_BOT,
  COLLECTOR_BOT,
  AUCTION_MASTER_BOT,
  TACTICIAN_BOT,
  BASELINE_BALANCED_BOT,
  SEVEN_AI_OPPONENTS,
  EIGHT_ARENA_BOTS,
  RANDOM_LEGAL_BOT,
};
