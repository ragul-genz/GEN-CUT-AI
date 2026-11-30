import os
import shutil
import subprocess
import tempfile
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from app.core.config import settings
from app.services.ffmpeg_service import FFmpegService
from app.services.transcription_service import generate_srt_content, generate_vtt_content


def _hex_to_ass_color(hex_str: str, alpha_hex: str = "00") -> str:
    """Convert #RRGGBB into ASS &HAABBGGRR color code safely."""
    clean = hex_str.strip().lstrip("#")
    if len(clean) != 6:
        return f"&H{alpha_hex}FFFFFF"
    r, g, b = clean[0:2], clean[2:4], clean[4:6]
    return f"&H{alpha_hex}{b}{g}{r}".upper()


def _bg_to_ass_color(bg_str: str) -> str:
    lower = (bg_str or "").strip().lower()
    if lower == "transparent":
        return "&HFF000000"
    if lower.startswith("#") and len(lower) == 7:
        return _hex_to_ass_color(lower, "10")
    if "75, 77, 255" in lower:
        return "&H26FF4D4B"
    return "&H32090A0F"


def _build_atempo_chain(speed: float) -> str:
    """Chain FFmpeg `atempo` filters cleanly inside 0.5..2.0 bounds for speeds 0.25..4.0."""
    rem = max(0.25, min(4.0, float(speed)))
    filters: list[str] = []
    while rem > 2.0:
        filters.append("atempo=2.0")
        rem /= 2.0
    while rem < 0.5:
        filters.append("atempo=0.5")
        rem /= 0.5
    filters.append(f"atempo={rem:.4f}")
    return ",".join(filters)


def _ass_escape_text(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}").replace("\n", "\\N")


def _format_ass_time(sec: float) -> str:
    safe = max(0.0, sec)
    h = int(safe // 3600)
    m = int((safe % 3600) // 60)
    s = int(safe % 60)
    cs = int(round((safe - int(safe)) * 100))
    if cs == 100:
        s += 1
        cs = 0
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def build_styled_ass_subtitles(
    *,
    cues: list[dict[str, Any]],
    style: dict[str, Any],
    width: int,
    height: int,
) -> str:
    """Generate ASS subtitle document encoding font, size, colors, stroke, shadow & position."""
    pos = str(style.get("position") or "bottom")
    align = 2 if pos == "bottom" else 5 if pos == "middle" else 8
    font_name = str(style.get("font_family") or "DejaVu Sans")
    raw_size = int(style.get("font_size") or 28)
    scaled_size = max(18, int(round(raw_size * (height / 720.0))))
    primary = _hex_to_ass_color(str(style.get("text_color") or "#FFFFFF"), "00")
    outline = _hex_to_ass_color(str(style.get("stroke_color") or "#000000"), "00")
    back = _bg_to_ass_color(str(style.get("background_color") or "rgba(9,10,15,0.82)"))
    border_style = 3 if back != "&HFF000000" else 1
    outline_w = int(style.get("stroke_width") or 1)
    shadow_d = 0 if str(style.get("shadow") or "").lower() == "none" else 2
    margin_v = 48 if align in (2, 8) else 20

    header = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {width}",
        f"PlayResY: {height}",
        "WrapStyle: 0",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, "
        "Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Default,{font_name},{scaled_size},{primary},&H0000FFFF,{outline},{back},"
        f"1,0,0,0,100,100,0,0,{border_style},{outline_w},{shadow_d},{align},36,36,{margin_v},1",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    events = []
    for cue in cues:
        s = float(cue.get("start", 0.0))
        e = max(s + 0.2, float(cue.get("end", s + 2.0)))
        txt = _ass_escape_text(str(cue.get("text") or "").strip())
        if txt:
            events.append(f"Dialogue: 0,{_format_ass_time(s)},{_format_ass_time(e)},Default,,0,0,0,,{txt}")
    return "\n".join(header + events) + "\n"


def check_4k_support(
    *,
    max_source_width: int,
    max_source_height: int,
) -> tuple[bool, str]:
    """Allow 4K rendering only when source media & host memory support it cleanly."""
    mem_gb = 0.0
    try:
        with open("/proc/meminfo", encoding="utf-8") as fp:
            for line in fp:
                if line.startswith("MemTotal:"):
                    mem_gb = int(line.split()[1]) / (1024 * 1024)
                    break
    except Exception:
        pass

    has_4k_source = max(max_source_width, max_source_height) >= 3840 or (
        max_source_width >= 2160 and max_source_height >= 3840
    )
    if not has_4k_source:
        return (
            False,
            f"4K export requires >=3840px source footage (highest uploaded source is {max_source_width}x{max_source_height}).",
        )
    if mem_gb > 0 and mem_gb < 5.5:
        return (
            False,
            f"4K encoding disabled on this worker due to insufficient RAM headroom ({mem_gb:.1f} GB available).",
        )
    return True, "4K supported by source footage and hardware."


class RenderEngineService:
    """
    Step 9E Professional FFmpeg Rendering Engine:
    - Trimming, splitting, reordering & merging multiple clips
    - Cropping & aspect ratio conversion (9:16, 16:9, 1:1)
    - Speed adjustment (0.25x..4.0x synced video + atempo audio)
    - Transitions (xfade Cross Dissolve, Whip Pan, Dip to Black, J-Cut)
    - Multi-track audio mixing, BGM placement, volume & fade in/out
    - Styled ASS subtitle burn-in + SRT & WebVTT export
    - Isolated TemporaryDirectory + safe cancel & progress tracking
    """

    def __init__(self) -> None:
        self.ffmpeg = FFmpegService()

    @staticmethod
    def resolve_dimensions(aspect_ratio: str, resolution: str) -> tuple[int, int]:
        base = 720 if resolution == "720p" else 2160 if resolution == "4K" else 1080
        if aspect_ratio == "9:16":
            return (720, 1280) if base == 720 else (2160, 3840) if base == 2160 else (1080, 1920)
        if aspect_ratio == "1:1":
            return (base, base)
        if aspect_ratio == "4:5":
            w = base
            h = int(round((base * 5 / 4) / 2) * 2)
            return (w, h)
        # 16:9
        w = int(round((base * 16 / 9) / 2) * 2)
        return (w, base)

    @staticmethod
    def _xfade_name(transition_type: str) -> str | None:
        mapping = {
            "Cross Dissolve": "fade",
            "Whip Pan": "slideleft",
            "Dip to Black": "fadeblack",
            "J-Cut": "dissolve",
        }
        return mapping.get(transition_type)

    def render_timeline_sync(
        self,
        *,
        video_clips: list[dict[str, Any]],
        audio_clips: list[dict[str, Any]],
        caption_cues: list[dict[str, Any]],
        subtitle_style: dict[str, Any],
        output_mp4_path: Path,
        output_srt_path: Path | None,
        output_vtt_path: Path | None,
        aspect_ratio: str = "16:9",
        resolution: str = "1080p",
        fps: int = 30,
        burn_subtitles: bool = True,
        denoise: bool = False,
        on_progress: Callable[[int, str], None] | None = None,
        is_cancelled: Callable[[], bool] | None = None,
        render_timeout_seconds: int | None = None,
    ) -> dict[str, Any]:
        if not video_clips:
            raise ValueError("No renderable video clips supplied.")

        width, height = self.resolve_dimensions(aspect_ratio, resolution)
        output_mp4_path.parent.mkdir(parents=True, exist_ok=True)

        # Preserve sequence order by timeline startSec so reordering works naturally
        ordered_videos = sorted(video_clips, key=lambda c: float(c.get("startSec", 0.0)))

        filter_summary: dict[str, Any] = {
            "video_clip_count": len(ordered_videos),
            "audio_clip_count": len(audio_clips),
            "caption_cue_count": len(caption_cues),
            "dimensions": f"{width}x{height}",
            "fps": fps,
            "operations": [],
        }

        with tempfile.TemporaryDirectory(prefix="gencut_step9e_") as tmp_root:
            work_dir = Path(tmp_root)
            normalized_parts: list[dict[str, Any]] = []

            if on_progress:
                on_progress(10, f"Preparing {len(ordered_videos)} trimmed/cropped clip(s)...")

            # 1. Render each video clip into isolated normalized intermediate MP4
            for idx, clip in enumerate(ordered_videos):
                if is_cancelled and is_cancelled():
                    raise RuntimeError("Render cancelled by user.")

                local_path = Path(str(clip["local_path"]))
                trim_in = max(0.0, float(clip.get("trimInSec", 0.0)))
                raw_dur = max(0.25, float(clip.get("durationSec", 2.0)))
                speed = max(0.25, min(4.0, float(clip.get("speed", 1.0))))
                effective_dur = max(0.25, round(raw_dur / speed, 3))
                vol = max(0.0, min(2.0, float(clip.get("volume", 100.0)) / 100.0))
                fade_in = max(0.0, float(clip.get("fadeInSec", 0.0)))
                fade_out = max(0.0, float(clip.get("fadeOutSec", 0.0)))
                has_audio = bool(clip.get("has_audio", True))

                # Video filter chain: trim/speed -> crop/aspect conversion -> color -> fade -> fps/format
                vf: list[str] = []
                if abs(speed - 1.0) > 0.01:
                    vf.append(f"setpts=PTS/{speed:.4f}")
                    filter_summary["operations"].append(f"speed:{speed}x")

                if (
                    clip.get("cropWidth")
                    and clip.get("cropHeight")
                ):
                    cw = float(clip["cropWidth"])
                    ch = float(clip["cropHeight"])
                    cx = float(clip.get("cropX") or 0.0)
                    cy = float(clip.get("cropY") or 0.0)
                    vf.append(f"crop=iw*{cw:.4f}:ih*{ch:.4f}:iw*{cx:.4f}:ih*{cy:.4f}")
                    filter_summary["operations"].append("explicit_crop")

                zoom = max(1.0, float(clip.get("scale", 100.0)) / 100.0)
                if zoom > 1.02 or aspect_ratio in ("9:16", "1:1", "4:5"):
                    # Fill target frame then crop cleanly without black bars for vertical/square or zoomed clips
                    sw = int(round((width * zoom) / 2) * 2)
                    sh = int(round((height * zoom) / 2) * 2)
                    pos_x_norm = max(-1.0, min(1.0, float(clip.get("positionX", 0.0)) / 100.0))
                    pos_y_norm = max(-1.0, min(1.0, float(clip.get("positionY", 0.0)) / 100.0))
                    vf.append(f"scale={sw}:{sh}:force_original_aspect_ratio=increase")
                    vf.append(
                        f"crop={width}:{height}:(iw-{width})/2+(iw-{width})/2*{pos_x_norm:.3f}:(ih-{height})/2+(ih-{height})/2*{pos_y_norm:.3f}"
                    )
                    filter_summary["operations"].append(f"aspect_crop:{aspect_ratio}")
                else:
                    vf.append(f"scale={width}:{height}:force_original_aspect_ratio=decrease")
                    vf.append(f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black")

                color = clip.get("color") or {}
                br = (float(color.get("brightness", 100.0)) - 100.0) / 200.0
                ct = float(color.get("contrast", 100.0)) / 100.0
                sat = float(color.get("saturation", 100.0)) / 100.0
                if abs(br) > 0.01 or abs(ct - 1.0) > 0.01 or abs(sat - 1.0) > 0.01:
                    vf.append(f"eq=brightness={br:.3f}:contrast={ct:.3f}:saturation={sat:.3f}")
                    filter_summary["operations"].append("color_grade")

                tr_in = str((clip.get("transitionIn") or {}).get("type") or "None")
                tr_out = str((clip.get("transitionOut") or {}).get("type") or "None")
                if idx == 0 and tr_in in ("Dip to Black", "Cross Dissolve") and effective_dur > 0.6:
                    vf.append("fade=t=in:st=0:d=0.35")
                if idx == len(ordered_videos) - 1 and tr_out in ("Dip to Black", "Cross Dissolve") and effective_dur > 0.6:
                    fade_st = max(0.0, effective_dur - 0.35)
                    vf.append(f"fade=t=out:st={fade_st:.2f}:d=0.35")
                    filter_summary["operations"].append("fade_out_video")

                vf.extend([f"fps={fps}", "format=yuv420p", "setsar=1"])

                # Audio filter chain: atempo + volume + denoise + fadeIn + fadeOut
                af: list[str] = []
                if abs(speed - 1.0) > 0.01:
                    af.append(_build_atempo_chain(speed))
                af.append(f"volume={vol:.3f}")
                if denoise or bool(clip.get("noiseReduction", False)):
                    af.append("highpass=f=85,lowpass=f=12000")
                    filter_summary["operations"].append("audio_denoise")
                if fade_in > 0.05 and effective_dur > fade_in + 0.1:
                    af.append(f"afade=t=in:st=0:d={fade_in:.2f}")
                    filter_summary["operations"].append(f"audio_fade_in:{fade_in}s")
                if fade_out > 0.05 and effective_dur > fade_out + 0.1:
                    fade_st = max(0.0, effective_dur - fade_out)
                    af.append(f"afade=t=out:st={fade_st:.2f}:d={fade_out:.2f}")
                    filter_summary["operations"].append(f"audio_fade_out:{fade_out}s")

                part_path = work_dir / f"part_{idx:03d}.mp4"
                cmd = [
                    self.ffmpeg.ffmpeg_bin,
                    "-y",
                    "-v",
                    "error",
                    "-ss",
                    str(trim_in),
                    "-t",
                    str(raw_dur),
                    "-i",
                    str(local_path),
                ]
                if not has_audio:
                    cmd.extend(["-f", "lavfi", "-t", str(effective_dur), "-i", "anullsrc=r=44100:cl=stereo"])
                    cmd.extend(["-map", "0:v:0", "-map", "1:a:0"])
                else:
                    cmd.extend(["-map", "0:v:0", "-map", "0:a:0"])

                cmd.extend(
                    [
                        "-vf",
                        ",".join(vf),
                        "-af",
                        ",".join(af),
                        "-c:v",
                        "libx264",
                        "-preset",
                        "veryfast",
                        "-crf",
                        "22",
                        "-c:a",
                        "aac",
                        "-ar",
                        "44100",
                        "-ac",
                        "2",
                        "-t",
                        str(effective_dur),
                        str(part_path),
                    ]
                )
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
                if proc.returncode != 0 or not part_path.exists():
                    raise RuntimeError(f"FFmpeg clip render failed on clip {idx + 1}: {proc.stderr[-350:]}")

                normalized_parts.append(
                    {
                        "path": part_path,
                        "duration": effective_dur,
                        "transition_in": tr_in,
                        "transition_dur": min(
                            float((clip.get("transitionIn") or {}).get("durationSec") or 0.35),
                            max(0.15, effective_dur * 0.35),
                        ),
                    }
                )
                if on_progress:
                    on_progress(15 + int(((idx + 1) / len(ordered_videos)) * 35), f"Encoded clip {idx + 1}/{len(ordered_videos)}")

            if is_cancelled and is_cancelled():
                raise RuntimeError("Render cancelled by user.")

            # 2. Merge video segments via filter_complex (with xfade transitions where requested!)
            merged_video_path = work_dir / "merged_video.mp4"
            use_xfade = len(normalized_parts) > 1 and any(
                self._xfade_name(p["transition_in"]) is not None for p in normalized_parts[1:]
            )

            expected_total_dur = 0.0
            if len(normalized_parts) == 1:
                shutil.copy2(normalized_parts[0]["path"], merged_video_path)
                expected_total_dur = normalized_parts[0]["duration"]
            elif use_xfade:
                inputs: list[str] = []
                for p in normalized_parts:
                    inputs.extend(["-i", str(p["path"])])
                fc_lines: list[str] = []
                cur_v = "[0:v]"
                cur_a = "[0:a]"
                cur_len = normalized_parts[0]["duration"]
                for i in range(1, len(normalized_parts)):
                    nxt = normalized_parts[i]
                    t_name = self._xfade_name(nxt["transition_in"]) or "fade"
                    t_dur = min(nxt["transition_dur"], cur_len * 0.4, nxt["duration"] * 0.4)
                    offset = max(0.05, round(cur_len - t_dur, 3))
                    out_v = f"[vx{i}]"
                    out_a = f"[ax{i}]"
                    fc_lines.append(f"{cur_v}[{i}:v]xfade=transition={t_name}:duration={t_dur:.3f}:offset={offset:.3f}{out_v}")
                    fc_lines.append(f"{cur_a}[{i}:a]acrossfade=d={t_dur:.3f}{out_a}")
                    cur_v = out_v
                    cur_a = out_a
                    cur_len = round(cur_len + nxt["duration"] - t_dur, 3)
                    filter_summary["operations"].append(f"xfade:{t_name}")

                expected_total_dur = cur_len
                fc_script = work_dir / "merge_xfade.ffscript"
                fc_script.write_text(";\n".join(fc_lines), encoding="utf-8")
                merge_cmd = [
                    self.ffmpeg.ffmpeg_bin,
                    "-y",
                    "-v",
                    "error",
                    *inputs,
                    "-filter_complex_script",
                    str(fc_script),
                    "-map",
                    cur_v,
                    "-map",
                    cur_a,
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "22",
                    "-c:a",
                    "aac",
                    "-ar",
                    "44100",
                    "-ac",
                    "2",
                    str(merged_video_path),
                ]
                mres = subprocess.run(merge_cmd, capture_output=True, text=True, timeout=240)
                if mres.returncode != 0 or not merged_video_path.exists():
                    raise RuntimeError(f"FFmpeg xfade merge failed: {mres.stderr[-350:]}")
            else:
                concat_list = work_dir / "concat.txt"
                concat_list.write_text(
                    "\n".join(f"file '{p['path'].as_posix()}'" for p in normalized_parts),
                    encoding="utf-8",
                )
                expected_total_dur = round(sum(p["duration"] for p in normalized_parts), 3)
                mres = subprocess.run(
                    [
                        self.ffmpeg.ffmpeg_bin,
                        "-y",
                        "-v",
                        "error",
                        "-f",
                        "concat",
                        "-safe",
                        "0",
                        "-i",
                        str(concat_list),
                        "-c:v",
                        "libx264",
                        "-preset",
                        "veryfast",
                        "-c:a",
                        "aac",
                        str(merged_video_path),
                    ],
                    capture_output=True,
                    text=True,
                    timeout=240,
                )
                if mres.returncode != 0 or not merged_video_path.exists():
                    raise RuntimeError(f"FFmpeg concat merge failed: {mres.stderr[-350:]}")

            if on_progress:
                on_progress(62, "Mixing multi-track audio & styled ASS captions...")

            # 3. Final pass: Mix external audio/BGM tracks + Styled ASS Subtitles + `-progress pipe:1`
            final_inputs = ["-i", str(merged_video_path)]
            audio_filter_lines: list[str] = []
            mix_labels = ["[0:a]"]

            valid_audio_clips = [a for a in audio_clips if a.get("local_path") and Path(str(a["local_path"])).exists()]
            for a_idx, aclip in enumerate(valid_audio_clips, start=1):
                final_inputs.extend(
                    [
                        "-ss",
                        str(max(0.0, float(aclip.get("trimInSec", 0.0)))),
                        "-t",
                        str(max(0.25, float(aclip.get("durationSec", expected_total_dur)))),
                        "-i",
                        str(aclip["local_path"]),
                    ]
                )
                a_vol = max(0.0, min(2.0, float(aclip.get("volume", 50.0)) / 100.0))
                a_delay_ms = max(0, int(round(float(aclip.get("startSec", 0.0)) * 1000)))
                a_dur = max(0.25, float(aclip.get("durationSec", expected_total_dur)))
                a_fin = max(0.0, float(aclip.get("fadeInSec", 0.0)))
                a_fout = max(0.0, float(aclip.get("fadeOutSec", 0.0)))

                chain = [f"[{a_idx}:a]aformat=sample_rates=44100:channel_layouts=stereo", f"volume={a_vol:.3f}"]
                if a_fin > 0.05 and a_dur > a_fin + 0.1:
                    chain.append(f"afade=t=in:st=0:d={a_fin:.2f}")
                if a_fout > 0.05 and a_dur > a_fout + 0.1:
                    chain.append(f"afade=t=out:st={max(0.0, a_dur - a_fout):.2f}:d={a_fout:.2f}")
                if a_delay_ms > 0:
                    chain.append(f"adelay={a_delay_ms}|{a_delay_ms}")

                lbl = f"[amix_{a_idx}]"
                audio_filter_lines.append(",".join(chain) + lbl)
                mix_labels.append(lbl)
                filter_summary["operations"].append(f"audio_mix:{aclip.get('kind', 'music')}")

            video_map = "0:v"
            vf_final_filter: str | None = None
            if burn_subtitles and caption_cues:
                ass_path = work_dir / "captions.ass"
                ass_path.write_text(
                    build_styled_ass_subtitles(
                        cues=caption_cues,
                        style=subtitle_style,
                        width=width,
                        height=height,
                    ),
                    encoding="utf-8",
                )
                escaped_ass = ass_path.as_posix().replace(":", r"\:")
                vf_final_filter = f"[0:v]ass='{escaped_ass}'[vout]"
                video_map = "[vout]"
                filter_summary["operations"].append("ass_subtitles")

            audio_map = "0:a"
            fc_final_lines = list(audio_filter_lines)
            if vf_final_filter:
                fc_final_lines.append(vf_final_filter)
            if len(mix_labels) > 1:
                fc_final_lines.append(
                    f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0[aout]"
                )
                audio_map = "[aout]"

            final_cmd = [
                self.ffmpeg.ffmpeg_bin,
                "-y",
                *final_inputs,
                "-progress",
                "pipe:1",
                "-nostats",
            ]
            if fc_final_lines:
                final_script = work_dir / "final_mux.ffscript"
                final_script.write_text(";\n".join(fc_final_lines), encoding="utf-8")
                final_cmd.extend(["-filter_complex_script", str(final_script), "-map", video_map, "-map", audio_map])
            else:
                final_cmd.extend(["-map", "0:v", "-map", "0:a"])

            final_cmd.extend(
                [
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "21",
                    "-pix_fmt",
                    "yuv420p",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "192k",
                    "-ar",
                    "44100",
                    "-ac",
                    "2",
                    "-movflags",
                    "+faststart",
                    str(output_mp4_path),
                ]
            )

            stderr_log_path = work_dir / "ffmpeg_master_stderr.log"
            timeout_sec = max(
                1,
                int(render_timeout_seconds)
                if render_timeout_seconds is not None
                else max(240, int(expected_total_dur * 15) + 120),
            )
            timed_out = threading.Event()
            deadline = time.monotonic() + timeout_sec

            def _terminate_proc(p: subprocess.Popen[str]) -> None:
                if p.poll() is not None:
                    return
                try:
                    p.terminate()
                    p.wait(timeout=5)
                except Exception:
                    try:
                        p.kill()
                        p.wait(timeout=5)
                    except Exception:
                        pass

            with open(stderr_log_path, "w+", encoding="utf-8", errors="replace") as stderr_fh:
                proc = subprocess.Popen(
                    final_cmd,
                    stdout=subprocess.PIPE,
                    stderr=stderr_fh,
                    text=True,
                )
                timer = threading.Timer(
                    timeout_sec,
                    lambda: (timed_out.set(), _terminate_proc(proc)),
                )
                timer.daemon = True
                timer.start()
                try:
                    if proc.stdout:
                        for raw_line in proc.stdout:
                            if timed_out.is_set() or time.monotonic() > deadline:
                                timed_out.set()
                                _terminate_proc(proc)
                                raise TimeoutError(
                                    f"FFmpeg final master encode exceeded timeout of {timeout_sec}s."
                                )
                            if is_cancelled and is_cancelled():
                                _terminate_proc(proc)
                                raise RuntimeError("Render cancelled by user.")
                            line = raw_line.strip()
                            if line.startswith("out_time_us="):
                                try:
                                    us = int(line.split("=", 1)[1])
                                    pct = min(
                                        98,
                                        62 + int(((us / 1_000_000.0) / max(0.5, expected_total_dur)) * 36),
                                    )
                                    if on_progress:
                                        on_progress(pct, "Encoding final H.264 MP4 master...")
                                except ValueError:
                                    pass

                    remaining = max(1.0, deadline - time.monotonic())
                    proc.wait(timeout=remaining)
                except subprocess.TimeoutExpired as exc:
                    timed_out.set()
                    _terminate_proc(proc)
                    raise TimeoutError(
                        f"FFmpeg final master encode exceeded timeout of {timeout_sec}s."
                    ) from exc
                except Exception:
                    _terminate_proc(proc)
                    if output_mp4_path.exists():
                        output_mp4_path.unlink(missing_ok=True)
                    raise
                finally:
                    timer.cancel()
                    if proc.stdout:
                        try:
                            proc.stdout.close()
                        except Exception:
                            pass
                    if proc.poll() is None:
                        _terminate_proc(proc)

            if timed_out.is_set():
                if output_mp4_path.exists():
                    output_mp4_path.unlink(missing_ok=True)
                raise TimeoutError(f"FFmpeg final master encode exceeded timeout of {timeout_sec}s.")

            stderr_tail = ""
            if stderr_log_path.exists():
                stderr_tail = stderr_log_path.read_text(encoding="utf-8", errors="replace")[-800:]

            if proc.returncode != 0 or not output_mp4_path.exists():
                if output_mp4_path.exists():
                    output_mp4_path.unlink(missing_ok=True)
                raise RuntimeError(f"FFmpeg final master encode failed: {stderr_tail[-400:]}")

        # Write SRT and VTT exports only after MP4 render succeeds cleanly
        if output_srt_path and caption_cues:
            output_srt_path.parent.mkdir(parents=True, exist_ok=True)
            output_srt_path.write_text(generate_srt_content(caption_cues, mode="sentence"), encoding="utf-8")
        if output_vtt_path and caption_cues:
            output_vtt_path.parent.mkdir(parents=True, exist_ok=True)
            output_vtt_path.write_text(generate_vtt_content(caption_cues, mode="sentence"), encoding="utf-8")

        # Verify actual rendered duration via ffprobe
        probe_cmd = [
            self.ffmpeg.ffprobe_bin,
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            str(output_mp4_path),
        ]
        probe_res = subprocess.run(probe_cmd, capture_output=True, text=True, timeout=15)
        actual_dur = expected_total_dur
        video_codec: str | None = None
        audio_codec: str | None = None
        probed_w, probed_h = 0, 0
        if probe_res.returncode == 0 and probe_res.stdout:
            try:
                import json

                pdata = json.loads(probe_res.stdout)
                actual_dur = round(float((pdata.get("format") or {}).get("duration") or expected_total_dur), 2)
                for stream in pdata.get("streams") or []:
                    stype = stream.get("codec_type")
                    cname = stream.get("codec_name")
                    if stype == "video" and not video_codec and cname:
                        video_codec = str(cname)
                        probed_w = int(stream.get("width") or 0)
                        probed_h = int(stream.get("height") or 0)
                    elif stype == "audio" and not audio_codec and cname:
                        audio_codec = str(cname)
            except Exception:
                pass

        out_bytes = output_mp4_path.stat().st_size
        filter_summary["video_codec"] = video_codec
        filter_summary["audio_codec"] = audio_codec
        filter_summary["quality_checks"] = {
            "resolution_match": (probed_w == width and probed_h == height),
            "probed_dimensions": f"{probed_w}x{probed_h}",
            "video_codec_h264": video_codec == "h264",
            "audio_codec_aac": audio_codec == "aac",
            "duration_valid": actual_dur > 0.2,
            "file_size_valid": out_bytes > 1024,
        }

        if on_progress:
            on_progress(100, "Master MP4 rendered and verified")

        return {
            "output_bytes": out_bytes,
            "rendered_duration_seconds": actual_dur,
            "output_width": width,
            "output_height": height,
            "fps": fps,
            "video_codec": video_codec,
            "audio_codec": audio_codec,
            "filter_graph_summary": filter_summary,
        }
