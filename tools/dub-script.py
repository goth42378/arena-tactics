"""
Concurrent neural voice dubbing generator for 《弈境：封神西游》 post-processed scripts.
Uses Microsoft Edge Neural TTS (e.g. zh-CN-YunxiNeural / zh-CN-YunjianNeural)
with emotion-matched rate & pitch modulation so commentary sounds lively and natural.
"""

import argparse
import asyncio
import json
import os
import re
import sys
from pathlib import Path

import edge_tts

EMOTION_PROSODY = {
    "calm": ("+4%", "+0Hz"),
    "build": ("+8%", "+1Hz"),
    "hype": ("+13%", "+3Hz"),
    "climax": ("+17%", "+5Hz"),
    "tragic": ("-3%", "-3Hz"),
    "triumph": ("+10%", "+4Hz"),
}


def clean_speech_text(raw: str) -> str:
    if not raw:
        return ""
    s = raw
    s = s.replace("3★", "三星").replace("2★", "二星").replace("1★", "一星")
    s = re.sub(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]", "", s)
    s = re.sub(r"Lv\.(\d+)", r"\1人口", s, flags=re.IGNORECASE)
    s = re.sub(r"(\d+)\s*g\b", r"\1金币", s, flags=re.IGNORECASE)
    s = re.sub(r"(\d+)\s*HP\b", r"\1血量", s, flags=re.IGNORECASE)
    s = re.sub(r"\bvs\b", "对阵", s, flags=re.IGNORECASE)
    s = re.sub(r"[【】\[\]]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def collect_clips(script: dict) -> list[tuple[str, str, str]]:
    """Return list of (clip_key, text, emotion)."""
    clips: list[tuple[str, str, str]] = []
    if script.get("openingMonologue"):
        clips.append(("opening_monologue", clean_speech_text(script["openingMonologue"]), "hype"))
    if script.get("closingMonologue"):
        clips.append(("closing_monologue", clean_speech_text(script["closingMonologue"]), "triumph"))

    awards = script.get("awardsSummary") or []
    if awards:
        award_text = " ".join(
            f"{a.get('title', '')}颁给{a.get('winnerName', '')}：{a.get('roast', '')}"
            for a in awards
            if a.get("title") and a.get("winnerName")
        )
        if award_text:
            clips.append(("awards_all", clean_speech_text(award_text), "hype"))

    rounds = script.get("rounds")
    round_list = list(rounds.values()) if isinstance(rounds, dict) else (rounds or [])
    for r in round_list:
        if not isinstance(r, dict):
            continue
        r_idx = r.get("roundIndex")
        if r_idx is None:
            continue
        em = r.get("emotion", "build")
        if r.get("openingHook"):
            clips.append((f"r{r_idx}_opening", clean_speech_text(r["openingHook"]), em))
        if r.get("combatCallout"):
            callout_em = "hype" if em == "calm" else em
            clips.append((f"r{r_idx}_callout", clean_speech_text(r["combatCallout"]), callout_em))
        if r.get("closingVerdict"):
            clips.append((f"r{r_idx}_closing", clean_speech_text(r["closingVerdict"]), em))
    return [(k, t, e) for (k, t, e) in clips if t]


async def synth_one(sem: asyncio.Semaphore, voice: str, out_dir: Path, key: str, text: str, emotion: str, force: bool) -> str:
    target = out_dir / f"{key}.mp3"
    if not force and target.exists() and target.stat().st_size > 200:
        return key
    rate, pitch = EMOTION_PROSODY.get(emotion, ("+8%", "+1Hz"))
    async with sem:
        for attempt in range(3):
            try:
                comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
                tmp = out_dir / f"{key}.tmp.mp3"
                await asyncio.wait_for(comm.save(str(tmp)), timeout=20)
                if tmp.exists() and tmp.stat().st_size > 200:
                    os.replace(tmp, target)
                    return key
            except Exception:
                if attempt == 2:
                    raise
                await asyncio.sleep(0.8 * (attempt + 1))
    return key


async def run_dub(script_path: Path, voice: str, out_root: Path, concurrency: int, force: bool) -> None:
    script = json.loads(script_path.read_text(encoding="utf-8"))
    clips = collect_clips(script)
    voice_dir = out_root / voice
    voice_dir.mkdir(parents=True, exist_ok=True)
    sem = asyncio.Semaphore(concurrency)
    tasks = [synth_one(sem, voice, voice_dir, k, t, e, force) for (k, t, e) in clips]
    done = await asyncio.gather(*tasks)
    manifest = {
        "matchId": script.get("matchId", script_path.stem),
        "voice": voice,
        "clipCount": len(done),
        "clips": sorted(done),
    }
    (voice_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[dub-script] Done: {len(done)} clips for voice={voice} -> {voice_dir}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Pre-generate neural TTS dubbing MP3s for a broadcast script.")
    parser.add_argument("script_json", help="Path to *.script.json file")
    parser.add_argument("--voice", default="zh-CN-YunxiNeural", help="Microsoft Edge Neural voice ID")
    parser.add_argument("--out-dir", required=True, help="Output directory for match audio (voice subdir created inside)")
    parser.add_argument("--concurrency", type=int, default=6)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    asyncio.run(run_dub(Path(args.script_json), args.voice, Path(args.out_dir), args.concurrency, args.force))


if __name__ == "__main__":
    main()
