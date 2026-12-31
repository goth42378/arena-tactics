"""
ArenaTacticsCommentary — Multi-Track Neural TTS & Broadcast Audio Mastering Engine.
Supports:
  1. Microsoft Edge Neural TTS (edge-tts) with emotion + speaker prosody & content-hash caching
  2. Custom Voice-Clone HTTP Adapter (GPT-SoVITS / Fish Speech / CosyVoice / OpenAI TTS compatible)
  3. Procedural Eastern Pentatonic Broadcast BGM synthesis (zero copyrighted assets needed)
  4. FFmpeg broadcast loudness normalization + sidechain BGM ducking -> master_mix.mp3
  5. Exact ffprobe clip duration measurement -> measured timeline manifest JSON
"""

import argparse
import asyncio
import hashlib
import json
import math
import os
import subprocess
import sys
import wave
from pathlib import Path
from typing import Any

import aiohttp
import edge_tts
import numpy as np

EMOTION_PROSODY: dict[str, tuple[int, int]] = {
    "calm": (2, 0),
    "build": (7, 1),
    "banter": (10, 2),
    "hype": (13, 3),
    "climax": (17, 5),
    "tragic": (-4, -3),
    "triumph": (9, 4),
}


def format_rate(base: int, delta: int) -> str:
    val = max(-30, min(40, base + delta))
    return f"+{val}%" if val >= 0 else f"{val}%"


def format_pitch(base: int, delta: int) -> str:
    val = max(-15, min(15, base + delta))
    return f"+{val}Hz" if val >= 0 else f"{val}Hz"


def probe_duration_ms(audio_path: Path) -> int:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(audio_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode == 0:
        try:
            sec = float(proc.stdout.strip())
            if sec > 0:
                return max(250, int(round(sec * 1000)))
        except ValueError:
            pass
    return 2500


async def synth_edge_tts(text: str, voice: str, rate: str, pitch: str, target: Path) -> None:
    tmp = target.with_suffix(".tmp.mp3")
    for attempt in range(3):
        try:
            comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
            await asyncio.wait_for(comm.save(str(tmp)), timeout=30)
            if tmp.exists() and tmp.stat().st_size > 200:
                os.replace(tmp, target)
                return
        except Exception:
            if attempt == 2:
                raise
            await asyncio.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"Edge TTS failed for {target.name}")


async def synth_custom_http_tts(
    session: aiohttp.ClientSession,
    text: str,
    endpoint: str,
    voice: str,
    api_key: str,
    model: str,
    target: Path,
) -> None:
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload = {
        "model": model or "tts-1",
        "input": text,
        "text": text,
        "voice": voice or "default",
        "response_format": "mp3",
    }
    tmp = target.with_suffix(".tmp.audio")
    async with session.post(endpoint, json=payload, headers=headers, timeout=aiohttp.ClientTimeout(total=45)) as resp:
        if resp.status >= 400:
            body = await resp.text()
            raise RuntimeError(f"Custom TTS HTTP {resp.status}: {body[:200]}")
        data = await resp.read()
        if len(data) < 200:
            raise RuntimeError("Custom TTS returned empty audio")
        tmp.write_bytes(data)

    # Transcode cleanly to consistent stereo 44.1kHz mp3
    proc = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-i",
            str(tmp),
            "-ar",
            "44100",
            "-ac",
            "2",
            "-b:a",
            "160k",
            str(target),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if tmp.exists():
        tmp.unlink(missing_ok=True)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg convert custom TTS failed: {proc.stderr[:200]}")


async def synthesize_clip(
    sem: asyncio.Semaphore,
    session: aiohttp.ClientSession,
    cache_dir: Path,
    clips_dir: Path,
    item: dict[str, Any],
    force: bool,
) -> dict[str, Any]:
    clip_key = item["clipKey"]
    text = (item.get("speechText") or item.get("text") or "").strip()
    provider = item.get("ttsProvider", "edge")
    voice = item.get("voiceId", "zh-CN-YunxiNeural")
    emotion = item.get("emotion", "build")
    base_rate, base_pitch = EMOTION_PROSODY.get(emotion, (7, 1))
    rate = format_rate(base_rate, int(item.get("rateDelta", 0) or 0))
    pitch = format_pitch(base_pitch, int(item.get("pitchDelta", 0) or 0))
    endpoint = item.get("customEndpoint", "") or ""
    api_key = item.get("customApiKey", "") or ""
    model = item.get("customModel", "") or ""

    sig = hashlib.sha256(
        f"{provider}|{voice}|{endpoint}|{model}|{rate}|{pitch}|{text}".encode("utf-8")
    ).hexdigest()[:20]
    cached_file = cache_dir / f"{sig}.mp3"
    out_file = clips_dir / f"{clip_key}.mp3"

    async with sem:
        if force or not (cached_file.exists() and cached_file.stat().st_size > 200):
            if provider == "custom_http" and endpoint:
                try:
                    await synth_custom_http_tts(session, text, endpoint, voice, api_key, model, cached_file)
                except Exception as exc:
                    print(f"[dub-tts] Custom TTS failed ({exc}), falling back to Edge TTS", file=sys.stderr)
                    await synth_edge_tts(text, "zh-CN-YunxiNeural", rate, pitch, cached_file)
            else:
                await synth_edge_tts(text, voice, rate, pitch, cached_file)

        # Copy cached file to clip path so URLs are stable by clipKey
        if out_file != cached_file:
            out_file.write_bytes(cached_file.read_bytes())

    dur_ms = probe_duration_ms(out_file)
    return {
        "lineId": item["lineId"],
        "clipKey": clip_key,
        "durationMs": dur_ms,
        "file": str(out_file),
    }


def generate_procedural_bgm(out_wav: Path, duration_sec: float) -> None:
    """
    Generate an original, copyright-free Eastern pentatonic broadcast underscore
    (D-minor pentatonic pulse + subtle bronze chime arpeggio + warm sub drone).
    """
    sr = 44100
    total_sec = max(12.0, duration_sec + 3.0)
    loop_sec = 16.0  # 16-second seamless musical cycle (8 bars @ 120 BPM)
    n_loop = int(sr * loop_sec)
    t = np.linspace(0.0, loop_sec, n_loop, endpoint=False, dtype=np.float64)

    # Warm sub-bass drone (D2 = 73.42 Hz, A2 = 110 Hz)
    drone = 0.22 * np.sin(2 * np.pi * 73.42 * t) + 0.12 * np.sin(2 * np.pi * 110.0 * t)
    drone *= 0.85 + 0.15 * np.sin(2 * np.pi * (t / 8.0))

    # Gentle war-drum rhythmic pulse (120 BPM -> 0.5s beat)
    beat_phase = (t % 0.5) / 0.5
    pulse_env = np.exp(-beat_phase * 9.0)
    accent = np.where((np.floor(t / 0.5).astype(int) % 4) == 0, 1.0, 0.45)
    drum = 0.18 * accent * pulse_env * np.sin(2 * np.pi * (68.0 - 20.0 * beat_phase) * beat_phase)

    # Pentatonic guzheng-like pluck motif (D4, F4, G4, A4, C5, D5)
    notes = [293.66, 349.23, 392.00, 440.00, 523.25, 440.00, 392.00, 349.23,
             293.66, 440.00, 523.25, 587.33, 523.25, 440.00, 392.00, 349.23]
    melody = np.zeros_like(t)
    step = loop_sec / len(notes)
    for idx, freq in enumerate(notes):
        start_i = int(idx * step * sr)
        end_i = min(n_loop, int((idx * step + 1.4) * sr))
        seg_t = np.arange(end_i - start_i, dtype=np.float64) / sr
        env = np.exp(-seg_t * 3.8) * (1.0 - np.exp(-seg_t * 65.0))
        tone = 0.11 * env * (
            np.sin(2 * np.pi * freq * seg_t)
            + 0.35 * np.sin(2 * np.pi * freq * 2.0 * seg_t) * np.exp(-seg_t * 4.0)
        )
        melody[start_i:end_i] += tone

    mix_loop = drone + drum + melody
    peak = np.max(np.abs(mix_loop)) or 1.0
    mix_loop = (mix_loop / peak) * 0.72

    repeats = int(math.ceil(total_sec / loop_sec))
    full = np.tile(mix_loop, repeats)[: int(total_sec * sr)]
    # Gentle fade in & fade out
    fade_in = min(len(full), int(1.5 * sr))
    fade_out = min(len(full), int(2.5 * sr))
    full[:fade_in] *= np.linspace(0.0, 1.0, fade_in)
    full[-fade_out:] *= np.linspace(1.0, 0.0, fade_out)

    pcm = np.clip(full * 32767.0, -32767, 32767).astype(np.int16)
    stereo = np.column_stack((pcm, pcm)).ravel()
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(stereo.tobytes())


def build_master_audio(
    out_dir: Path,
    measured_clips: list[dict[str, Any]],
    items: list[dict[str, Any]],
    bgm_mode: str,
    custom_bgm_path: str | None,
    bgm_volume: float,
) -> tuple[list[dict[str, Any]], int]:
    """
    Concatenate all voice clips with precise conversational pauses, normalize voice track,
    and optionally duck-mix procedural or custom BGM into master_mix.mp3.
    """
    clips_dir = out_dir / "clips"
    timeline_entries: list[dict[str, Any]] = []
    filter_inputs: list[str] = []
    concat_parts: list[str] = []

    cursor_ms = 350  # 0.35s clean broadcast intro pad
    input_idx = 0

    # Intro silence
    intro_wav = out_dir / "_pad_intro.wav"
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
            "-t", "0.35", str(intro_wav),
        ],
        check=True,
    )
    concat_list_path = out_dir / "_concat.txt"
    concat_lines: list[str] = [f"file '{intro_wav.as_posix()}'"]

    prev_round = None
    norm_dir = out_dir / "_norm"
    norm_dir.mkdir(parents=True, exist_ok=True)

    # Pre-create common silence pads
    pad_cache: dict[int, Path] = {}

    def get_pad(ms: int) -> Path:
        bucket = max(120, int(round(ms / 40.0) * 40))
        if bucket not in pad_cache:
            p = norm_dir / f"pad_{bucket}.wav"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
                    "-t", f"{bucket / 1000.0:.3f}", str(p),
                ],
                check=True,
            )
            pad_cache[bucket] = p
        return pad_cache[bucket]

    for idx, (item, meas) in enumerate(zip(items, measured_clips)):
        cur_round = item.get("roundIndex")
        if idx > 0 and cur_round != prev_round:
            gap_ms = 480
            concat_lines.append(f"file '{get_pad(gap_ms).as_posix()}'")
            cursor_ms += gap_ms
        prev_round = cur_round

        # Convert each clip to uniform 44.1kHz stereo WAV for zero-glitch concatenation
        clip_src = Path(meas["file"])
        clip_wav = norm_dir / f"{meas['clipKey']}.wav"
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-i", str(clip_src),
                "-ar", "44100", "-ac", "2",
                str(clip_wav),
            ],
            check=True,
        )
        exact_ms = probe_duration_ms(clip_wav)
        start_ms = cursor_ms
        end_ms = start_ms + exact_ms
        concat_lines.append(f"file '{clip_wav.as_posix()}'")
        cursor_ms = end_ms

        timeline_entries.append({
            "lineId": item["lineId"],
            "clipKey": item["clipKey"],
            "speaker": item["speaker"],
            "speakerName": item["speakerName"],
            "emotion": item["emotion"],
            "beat": item["beat"],
            "roundIndex": item.get("roundIndex"),
            "roundKey": item.get("roundKey"),
            "text": item["text"],
            "startMs": start_ms,
            "endMs": end_ms,
            "durationMs": exact_ms,
            "cameraFocusPlayerId": item.get("cameraFocusPlayerId"),
            "danmakuBurst": item.get("danmakuBurst"),
        })

        pause_ms = int(item.get("pauseAfterMs", 240) or 240)
        if idx < len(items) - 1:
            concat_lines.append(f"file '{get_pad(pause_ms).as_posix()}'")
            cursor_ms += pause_ms

    # Tail pad
    tail_ms = 700
    concat_lines.append(f"file '{get_pad(tail_ms).as_posix()}'")
    cursor_ms += tail_ms

    concat_list_path.write_text("\n".join(concat_lines), encoding="utf-8")

    voice_only_mp3 = out_dir / "voice_only.mp3"
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "concat", "-safe", "0", "-i", str(concat_list_path),
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-ar", "44100", "-ac", "2", "-b:a", "192k",
            str(voice_only_mp3),
        ],
        check=True,
    )

    master_mp3 = out_dir / "master_mix.mp3"
    total_sec = cursor_ms / 1000.0

    bgm_input: Path | None = None
    if bgm_mode == "custom" and custom_bgm_path and Path(custom_bgm_path).exists():
        bgm_input = Path(custom_bgm_path)
    elif bgm_mode == "procedural":
        bgm_wav = out_dir / "bgm_procedural.wav"
        generate_procedural_bgm(bgm_wav, total_sec)
        bgm_input = bgm_wav

    if bgm_input is not None:
        vol = max(0.03, min(0.55, float(bgm_volume)))
        # Sidechain ducking: voice triggers compression on looped BGM, then mixed cleanly
        filter_complex = (
            f"[0:a]asplit=2[voice_main][voice_sc];"
            f"[1:a]aloop=loop=-1:size=2e+09,atrim=0:{total_sec:.3f},volume={vol:.3f}[bgm_raw];"
            f"[bgm_raw][voice_sc]sidechaincompress=threshold=0.03:ratio=5:attack=40:release=350[bgm_ducked];"
            f"[voice_main][bgm_ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,"
            f"alimiter=limit=0.95[out]"
        )
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-i", str(voice_only_mp3),
                "-i", str(bgm_input),
                "-filter_complex", filter_complex,
                "-map", "[out]",
                "-ar", "44100", "-ac", "2", "-b:a", "192k",
                str(master_mp3),
            ],
            check=True,
        )
    else:
        master_mp3.write_bytes(voice_only_mp3.read_bytes())

    return timeline_entries, cursor_ms


async def run_batch(job_file: Path) -> None:
    spec = json.loads(job_file.read_text(encoding="utf-8"))
    out_dir = Path(spec["outDir"])
    cache_dir = Path(spec["cacheDir"])
    clips_dir = out_dir / "clips"
    out_dir.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)
    clips_dir.mkdir(parents=True, exist_ok=True)

    items: list[dict[str, Any]] = spec["lines"]
    force = bool(spec.get("force", False))
    concurrency = int(spec.get("concurrency", 6))

    print(f"PROGRESS 5 正在并发合成 {len(items)} 条多角色神经语音...", flush=True)
    sem = asyncio.Semaphore(concurrency)
    measured: list[dict[str, Any]] = [None] * len(items)  # type: ignore

    async with aiohttp.ClientSession() as session:
        completed = 0

        async def worker(idx: int, item: dict[str, Any]) -> None:
            nonlocal completed
            res = await synthesize_clip(sem, session, cache_dir, clips_dir, item, force)
            measured[idx] = res
            completed += 1
            if completed % 4 == 0 or completed == len(items):
                pct = 5 + int((completed / max(1, len(items))) * 65)
                print(f"PROGRESS {pct} 语音合成进度 {completed}/{len(items)}...", flush=True)

        await asyncio.gather(*(worker(i, it) for i, it in enumerate(items)))

    print("PROGRESS 78 正在进行广播响度标准化与 BGM 自动闪避混音...", flush=True)
    timeline, total_ms = build_master_audio(
        out_dir=out_dir,
        measured_clips=measured,
        items=items,
        bgm_mode=spec.get("bgmMode", "procedural"),
        custom_bgm_path=spec.get("customBgmPath"),
        bgm_volume=float(spec.get("bgmVolume", 0.16)),
    )

    result_path = out_dir / "clips_measured.json"
    result_path.write_text(
        json.dumps({"totalDurationMs": total_ms, "clips": timeline}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"PROGRESS 100 音频母带制作完成（总时长 {total_ms / 1000:.1f}s）", flush=True)


async def run_single(args: argparse.Namespace) -> None:
    out_file = Path(args.out)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    base_rate, base_pitch = EMOTION_PROSODY.get(args.emotion, (7, 1))
    rate = format_rate(base_rate, args.rate_delta)
    pitch = format_pitch(base_pitch, args.pitch_delta)
    if args.provider == "custom_http" and args.endpoint:
        async with aiohttp.ClientSession() as session:
            await synth_custom_http_tts(
                session, args.text, args.endpoint, args.voice, args.api_key or "", args.model or "", out_file
            )
    else:
        await synth_edge_tts(args.text, args.voice, rate, pitch, out_file)
    dur_ms = probe_duration_ms(out_file)
    print(json.dumps({"ok": True, "durationMs": dur_ms, "file": str(out_file)}, ensure_ascii=False))


def main() -> None:
    parser = argparse.ArgumentParser(description="ArenaTacticsCommentary Multi-Track TTS & Audio Master")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_batch = sub.add_parser("batch")
    p_batch.add_argument("job_json")

    p_single = sub.add_parser("single")
    p_single.add_argument("--text", required=True)
    p_single.add_argument("--voice", default="zh-CN-YunxiNeural")
    p_single.add_argument("--emotion", default="hype")
    p_single.add_argument("--provider", default="edge")
    p_single.add_argument("--endpoint", default="")
    p_single.add_argument("--api-key", default="")
    p_single.add_argument("--model", default="")
    p_single.add_argument("--rate-delta", type=int, default=0)
    p_single.add_argument("--pitch-delta", type=int, default=0)
    p_single.add_argument("--out", required=True)

    args = parser.parse_args()
    if args.cmd == "batch":
        asyncio.run(run_batch(Path(args.job_json)))
    else:
        asyncio.run(run_single(args))


if __name__ == "__main__":
    main()
