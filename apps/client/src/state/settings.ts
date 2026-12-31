import type { MatchReplayFile } from '@arena/replay';

export interface LlmCommentaryConfig {
  providerId: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  customPersona: string;
  autoGenerateOnReplay: boolean;
}

export interface ClientSettings {
  prepTimerMode: 'normal' | 'fast' | 'infinite';
  autoReady: boolean;
  combatSpeed: 1 | 2 | 4;
  simplifiedVfx: boolean;
  soundEnabled: boolean;
  sfxVolume: number; // 0..1
  ambientEnabled: boolean;
  ambientVolume: number; // 0..1
  commentarySpeech: 'off' | 'highlights' | 'all';
  commentaryVoice: string;
  commentaryStyle: 'douququ' | 'esports' | 'pingshu';
  smartDirector: boolean;
  llmCommentary: LlmCommentaryConfig;
  hotkeys: {
    refresh: string;
    buyXp: string;
    sell: string;
    returnHome: string;
    pause: string;
  };
}

export const DEFAULT_LLM_CONFIG: LlmCommentaryConfig = {
  providerId: 'deepseek',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  customPersona: '',
  autoGenerateOnReplay: false,
};

export const DEFAULT_SETTINGS: ClientSettings = {
  prepTimerMode: 'normal',
  autoReady: false,
  combatSpeed: 1,
  simplifiedVfx: false,
  soundEnabled: true,
  sfxVolume: 0.65,
  ambientEnabled: false,
  ambientVolume: 0.25,
  commentarySpeech: 'off',
  commentaryVoice: 'zh-CN-YunxiNeural',
  commentaryStyle: 'douququ',
  smartDirector: true,
  llmCommentary: DEFAULT_LLM_CONFIG,
  hotkeys: {
    refresh: 'KeyD',
    buyXp: 'KeyF',
    sell: 'KeyE',
    returnHome: 'Space',
    pause: 'KeyP',
  },
};

const SETTINGS_KEY = 'arena_tactics_settings_v1';
const REPLAYS_KEY = 'arena_tactics_replays_v1';

export function loadSettings(): ClientSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      llmCommentary: { ...DEFAULT_LLM_CONFIG, ...(parsed.llmCommentary ?? {}) },
      hotkeys: { ...DEFAULT_SETTINGS.hotkeys, ...(parsed.hotkeys ?? {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: ClientSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore quota errors
  }
}

export function loadSavedReplays(): MatchReplayFile[] {
  try {
    const raw = localStorage.getItem(REPLAYS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveReplayToLibrary(replay: MatchReplayFile): void {
  try {
    const cur = loadSavedReplays().filter((r) => r.matchId !== replay.matchId);
    cur.unshift(replay);
    // Keep up to 12 most recent replays in browser storage
    localStorage.setItem(REPLAYS_KEY, JSON.stringify(cur.slice(0, 12)));
  } catch {
    // ignore storage quota overflow
  }
}

export function deleteReplayFromLibrary(matchId: string): void {
  try {
    const cur = loadSavedReplays().filter((r) => r.matchId !== matchId);
    localStorage.setItem(REPLAYS_KEY, JSON.stringify(cur));
  } catch {
    // ignore
  }
}

export const COST_COLORS: Record<number, string> = {
  1: '#94a3b8',
  2: '#10b981',
  3: '#38bdf8',
  4: '#c084fc',
  5: '#f59e0b',
};
