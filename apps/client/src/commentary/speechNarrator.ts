import type { CommentaryPriority } from './commentaryEngine';
import { formatSpeechText } from './commentaryEngine';
import type { CommentaryEmotion, MatchBroadcastScript } from './storyScriptEngine';

export type SpeechNarrationMode = 'off' | 'highlights' | 'all';

export interface NeuralVoiceOption {
  id: string;
  shortLabel: string;
  fullLabel: string;
  sampleLine: string;
}

export const NEURAL_VOICE_OPTIONS: NeuralVoiceOption[] = [
  {
    id: 'zh-CN-YunxiNeural',
    shortLabel: '云希·吐槽',
    fullLabel: '云希（年轻男UP主 · 吐槽唠嗑风）',
    sampleLine: '兄弟们，我是云希，今天的电子斗蛐蛐咱们马上开整！',
  },
  {
    id: 'zh-CN-YunjianNeural',
    shortLabel: '云健·热血',
    fullLabel: '云健（热血体育解说 · 评书/激情风）',
    sampleLine: '欢迎来到封神演武台，我是云健，巅峰对决一触即发！',
  },
  {
    id: 'zh-CN-XiaoyiNeural',
    shortLabel: '晓伊·灵动',
    fullLabel: '晓伊（灵动活泼女解说）',
    sampleLine: '哈喽大家好呀，我是晓伊，看看今天哪位AI又整大活啦！',
  },
  {
    id: 'zh-CN-XiaoxiaoNeural',
    shortLabel: '晓晓·大气',
    fullLabel: '晓晓（自然温暖女播音）',
    sampleLine: '各位观众好，我是晓晓，带您直击八强封神对决。',
  },
  {
    id: 'zh-CN-liaoning-XiaobeiNeural',
    shortLabel: '小贝·东北',
    fullLabel: '东北小贝（幽默东北方言 · 整活彩蛋）',
    sampleLine: '老铁们瞅瞅这帮AI，今天看谁在牌桌上整出最大乐子！',
  },
];

export interface ClipHint {
  matchId?: string;
  clipKey?: string;
}

const EMOTION_EDGE_PROSODY: Record<CommentaryEmotion, { rate: string; pitch: string }> = {
  calm: { rate: '+4%', pitch: '+0Hz' },
  build: { rate: '+8%', pitch: '+1Hz' },
  hype: { rate: '+13%', pitch: '+3Hz' },
  climax: { rate: '+17%', pitch: '+5Hz' },
  tragic: { rate: '-3%', pitch: '-3Hz' },
  triumph: { rate: '+10%', pitch: '+4Hz' },
};

class CommentarySpeechNarrator {
  private mode: SpeechNarrationMode = 'off';
  private voice = NEURAL_VOICE_OPTIONS[0].id;
  private playbackSpeed = 1;
  private currentAudio: HTMLAudioElement | null = null;
  private speaking = false;
  private requestSeq = 0;
  private lastSpokenKey = '';
  private lastSpokenAt = 0;
  private blobUrlCache = new Map<string, string>();
  private inflightFetch = new Map<string, Promise<string | null>>();
  private idleResolvers: Array<() => void> = [];

  isSupported(): boolean {
    return typeof window !== 'undefined' && typeof Audio !== 'undefined';
  }

  setMode(mode: SpeechNarrationMode): void {
    this.mode = mode;
    if (mode === 'off') {
      this.stop();
    }
  }

  getMode(): SpeechNarrationMode {
    return this.mode;
  }

  setVoice(voiceId: string): void {
    if (NEURAL_VOICE_OPTIONS.some((v) => v.id === voiceId)) {
      this.voice = voiceId;
    }
  }

  getVoice(): string {
    return this.voice;
  }

  setPlaybackSpeed(speed: number): void {
    this.playbackSpeed = Math.max(0.5, Math.min(4, speed));
    if (this.currentAudio) {
      this.currentAudio.playbackRate = this.computeAudioRate();
    }
  }

  isSpeaking(): boolean {
    return this.speaking;
  }

  /** Wait until current dubbing clip finishes playing (or maxWaitMs elapses) so auto-advance never cuts off speech. */
  waitUntilIdle(maxWaitMs = 4500): Promise<void> {
    if (!this.speaking) return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = window.setTimeout(finish, maxWaitMs);
      this.idleResolvers.push(finish);
    });
  }

  private notifyIdle(): void {
    this.speaking = false;
    const list = this.idleResolvers.splice(0, this.idleResolvers.length);
    for (const fn of list) fn();
  }

  private computeAudioRate(): number {
    // Keep voice crisp and intelligible even at 2x / 4x replay speed
    if (this.playbackSpeed >= 4) return 1.32;
    if (this.playbackSpeed >= 2) return 1.16;
    if (this.playbackSpeed <= 0.5) return 0.92;
    return 1.02;
  }

  private cacheKey(text: string, emotion: CommentaryEmotion, hint?: ClipHint): string {
    if (hint?.matchId && hint?.clipKey) {
      return `clip|${hint.matchId}|${this.voice}|${hint.clipKey}`;
    }
    return `txt|${this.voice}|${emotion}|${text}`;
  }

  private async resolveAudioUrl(
    cleanText: string,
    emotion: CommentaryEmotion,
    hint?: ClipHint
  ): Promise<string | null> {
    const key = this.cacheKey(cleanText, emotion, hint);
    const cached = this.blobUrlCache.get(key);
    if (cached) return cached;
    if (this.inflightFetch.has(key)) return this.inflightFetch.get(key)!;

    const voice = this.voice;
    const prosody = EMOTION_EDGE_PROSODY[emotion] ?? EMOTION_EDGE_PROSODY.build;

    const promise = (async (): Promise<string | null> => {
      try {
        // 1. Try instant pre-dubbed static MP3 first when matchId + clipKey are known
        if (hint?.matchId && hint?.clipKey) {
          const staticUrl = `/replays/audio/${encodeURIComponent(hint.matchId)}/${encodeURIComponent(voice)}/${encodeURIComponent(hint.clipKey)}.mp3`;
          const headResp = await fetch(staticUrl);
          if (headResp.ok && (headResp.headers.get('content-type') ?? '').includes('audio')) {
            const blob = await headResp.blob();
            if (blob.size > 200) {
              const objUrl = URL.createObjectURL(blob);
              this.storeCache(key, objUrl);
              return objUrl;
            }
          }
        }

        // 2. On-demand Neural TTS via local server (auto-cached on disk too!)
        const resp = await fetch('/api/tts/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: cleanText,
            voice,
            rate: prosody.rate,
            pitch: prosody.pitch,
            matchId: hint?.matchId,
            clipKey: hint?.clipKey,
          }),
        });
        if (!resp.ok) return null;
        const blob = await resp.blob();
        if (blob.size <= 200) return null;
        const objUrl = URL.createObjectURL(blob);
        this.storeCache(key, objUrl);
        return objUrl;
      } catch {
        return null;
      }
    })().finally(() => {
      this.inflightFetch.delete(key);
    });

    this.inflightFetch.set(key, promise);
    return promise;
  }

  private storeCache(key: string, url: string): void {
    this.blobUrlCache.set(key, url);
    // Keep memory tidy (cap at 120 audio blobs)
    if (this.blobUrlCache.size > 120) {
      const oldest = this.blobUrlCache.keys().next().value;
      if (oldest) {
        const oldUrl = this.blobUrlCache.get(oldest);
        if (oldUrl) URL.revokeObjectURL(oldUrl);
        this.blobUrlCache.delete(oldest);
      }
    }
  }

  /** Pre-warm upcoming commentary clip in the background so playback starts with zero delay. */
  prefetch(text: string, emotion: CommentaryEmotion = 'build', hint?: ClipHint): void {
    if (this.mode === 'off' || !this.isSupported()) return;
    const clean = formatSpeechText(text);
    if (!clean) return;
    void this.resolveAudioUrl(clean, emotion, hint);
  }

  speak(
    text: string,
    priority: CommentaryPriority = 'normal',
    dedupeKey?: string,
    emotion: CommentaryEmotion = 'build',
    force = false,
    hint?: ClipHint
  ): void {
    if (!this.isSupported()) return;
    if (!force) {
      if (this.mode === 'off') return;
      if (this.mode === 'highlights' && priority === 'normal') return;
    }

    const clean = formatSpeechText(text);
    if (!clean) return;

    const key = dedupeKey ?? clean;
    const now = Date.now();
    if (!force && key === this.lastSpokenKey && now - this.lastSpokenAt < 2200) return;

    // Never interrupt an active narration for a lower-priority filler line
    if (!force && this.speaking && priority === 'normal') return;

    this.lastSpokenKey = key;
    this.lastSpokenAt = now;
    const mySeq = ++this.requestSeq;

    void (async () => {
      const url = await this.resolveAudioUrl(clean, emotion, hint);
      // Stale request superseded by a newer line or stop()
      if (mySeq !== this.requestSeq) return;
      if (!url) return;

      this.stopCurrentAudioOnly();
      try {
        const audio = new Audio(url);
        audio.playbackRate = this.computeAudioRate();
        audio.volume = 0.96;
        this.currentAudio = audio;
        this.speaking = true;

        audio.onended = () => {
          if (this.currentAudio === audio) {
            this.currentAudio = null;
            this.notifyIdle();
          }
        };
        audio.onerror = () => {
          if (this.currentAudio === audio) {
            this.currentAudio = null;
            this.notifyIdle();
          }
        };
        await audio.play();
      } catch {
        this.currentAudio = null;
        this.notifyIdle();
      }
    })();
  }

  /** Batch pre-dub an entire broadcast script on the local server for zero-latency playback. */
  async dubFullScript(script: MatchBroadcastScript, voice = this.voice): Promise<void> {
    const resp = await fetch('/api/tts/dub-script', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ script, voice }),
    });
    if (!resp.ok) {
      let msg = `配音失败 (HTTP ${resp.status})`;
      try {
        const err = await resp.json();
        if (err?.error) msg = err.error;
      } catch { /* ignore */ }
      throw new Error(msg);
    }
  }

  private stopCurrentAudioOnly(): void {
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch { /* ignore */ }
      this.currentAudio = null;
    }
    if (this.speaking) {
      this.notifyIdle();
    }
  }

  stop(): void {
    this.requestSeq++;
    this.stopCurrentAudioOnly();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
  }
}

export const speechNarrator = new CommentarySpeechNarrator();
