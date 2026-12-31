"""
ArenaTacticsCommentary — Deterministic Playwright + FFmpeg Video Export Renderer.
Drives the Studio's /stage?render=1 Broadcast Stage frame-by-frame via window.__STUDIO_SEEK__(ms),
pipes crisp JPEG frames directly into FFmpeg (zero temp frame files on disk), muxes mastered
multi-track TTS + ducked BGM audio, optionally burns color-coded ASS subtitles, and captures
a matching high-impact cover PNG!
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright


def launch_browser(p):
    """Prefer system Chrome or Edge (already installed on Windows) before bundled Chromium."""
    for channel in ("chrome", "msedge", None):
        try:
            kwargs = {
                "headless": True,
                "args": [
                    "--disable-gpu-sandbox",
                    "--enable-webgl",
                    "--font-render-hinting=none",
                    "--hide-scrollbars",
                    "--mute-audio",
                ],
            }
            if channel:
                kwargs["channel"] = channel
            return p.chromium.launch(**kwargs)
        except Exception:
            continue
    raise RuntimeError("未能启动 Chrome / Edge / Chromium 浏览器，无法渲染视频。")


def render_video(spec_path: Path) -> None:
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    stage_url: str = spec["stageUrl"]
    width: int = int(spec["width"])
    height: int = int(spec["height"])
    fps: int = int(spec.get("fps", 24))
    total_ms: int = int(spec["totalDurationMs"])
    audio_path = Path(spec["audioPath"])
    ass_path = Path(spec["assPath"]) if spec.get("assPath") else None
    burn_subtitles = bool(spec.get("burnSubtitles", True)) and ass_path is not None and ass_path.exists()
    out_mp4 = Path(spec["outMp4"])
    out_cover = Path(spec["outCover"])
    out_mp4.parent.mkdir(parents=True, exist_ok=True)

    # Copy ASS file into out_mp4's directory under a pure ASCII filename to avoid Windows FFmpeg filter path issues
    local_ass_name: str | None = None
    if burn_subtitles and ass_path is not None:
        local_ass_name = "_render_subs.ass"
        shutil.copyfile(ass_path, out_mp4.parent / local_ass_name)

    total_frames = max(fps, int(round((total_ms / 1000.0) * fps)))
    print(
        f"PROGRESS 3 启动无头演播渲染引擎（{width}x{height} @ {fps}fps，共 {total_frames} 帧，时长 {total_ms / 1000:.1f}s）...",
        flush=True,
    )

    vf_parts = [f"scale={width}:{height}:flags=lanczos"]
    if local_ass_name:
        vf_parts.append(f"ass={local_ass_name}")
    vf_chain = ",".join(vf_parts)

    ffmpeg_cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "-framerate",
        str(fps),
        "-i",
        "-",
        "-i",
        str(audio_path),
        "-vf",
        vf_chain,
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "19",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        "-movflags",
        "+faststart",
        str(out_mp4.name),
    ]

    t_start = time.time()
    with sync_playwright() as p:
        browser = launch_browser(p)
        context = browser.new_context(
            viewport={"width": width, "height": height},
            device_scale_factor=1,
        )
        page = context.new_page()
        page.goto(stage_url, wait_until="networkidle", timeout=60000)
        page.wait_for_function("() => Boolean(window.__STUDIO_READY__)", timeout=45000)

        # Capture crisp cover thumbnail PNG first
        print("PROGRESS 8 正在生成高能赛事封面图...", flush=True)
        page.evaluate("() => window.__STUDIO_SET_COVER__ && window.__STUDIO_SET_COVER__(true)")
        page.wait_for_timeout(120)
        page.screenshot(path=str(out_cover), type="png")
        page.evaluate("() => window.__STUDIO_SET_COVER__ && window.__STUDIO_SET_COVER__(false)")
        page.wait_for_timeout(80)

        print("PROGRESS 12 开始逐帧确定性渲染并实时封装 MP4...", flush=True)
        ff = subprocess.Popen(
            ffmpeg_cmd,
            cwd=str(out_mp4.parent),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        assert ff.stdin is not None

        try:
            for f_idx in range(total_frames):
                t_ms = int(round((f_idx * 1000.0) / fps))
                page.evaluate("(ms) => window.__STUDIO_SEEK__(ms)", t_ms)
                frame_bytes = page.screenshot(type="jpeg", quality=92)
                ff.stdin.write(frame_bytes)

                if f_idx % max(1, fps) == 0 or f_idx == total_frames - 1:
                    pct = 12 + int(((f_idx + 1) / total_frames) * 84)
                    elapsed = max(0.1, time.time() - t_start)
                    speed = (f_idx + 1) / elapsed
                    eta = max(0, int((total_frames - f_idx - 1) / max(0.1, speed)))
                    print(
                        f"PROGRESS {pct} 渲染进度 {f_idx + 1}/{total_frames} 帧（{speed:.1f} fps，预计剩余 {eta}s）",
                        flush=True,
                    )
        finally:
            try:
                ff.stdin.close()
            except Exception:
                pass

        stderr_bytes = ff.stderr.read() if ff.stderr else b""
        ret = ff.wait()
        browser.close()

    # Clean up temporary ASS copy
    if local_ass_name:
        try:
            (out_mp4.parent / local_ass_name).unlink(missing_ok=True)
        except Exception:
            pass

    if ret != 0 or not out_mp4.exists():
        raise RuntimeError(f"FFmpeg 编码失败 (code={ret}): {stderr_bytes.decode('utf-8', errors='replace')[:500]}")

    size_mb = out_mp4.stat().st_size / (1024 * 1024)
    print(f"PROGRESS 100 MP4 成品渲染完成！文件大小 {size_mb:.2f} MB -> {out_mp4.name}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Render Broadcast Stage MP4 via Playwright + FFmpeg")
    parser.add_argument("spec_json", help="Path to render job specification JSON")
    args = parser.parse_args()
    render_video(Path(args.spec_json))


if __name__ == "__main__":
    main()
