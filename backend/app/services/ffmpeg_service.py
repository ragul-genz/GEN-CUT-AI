import asyncio
import json
import math
import re
import subprocess
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from app.core.config import settings


@dataclass
class MediaMetadata:
    """Normalized media stream properties extracted via ffprobe."""

    duration_seconds: float
    width: int
    height: int
    fps: float
    codec: str
    has_audio: bool
    audio_channels: int
    bitrate_kbps: int


class FFmpegService:
    """Abstraction over FFmpeg / FFprobe binaries for video processing pipelines."""

    def __init__(self) -> None:
        self.ffmpeg_bin = settings.FFMPEG_BINARY
        self.ffprobe_bin = settings.FFPROBE_BINARY

    def build_probe_command(self, input_path: str) -> list[str]:
        return [
            self.ffprobe_bin,
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            input_path,
        ]

    async def probe_media(self, input_path: str) -> MediaMetadata | None:
        """Run ffprobe asynchronously and normalize video/audio stream telemetry."""
        try:
            proc = await asyncio.create_subprocess_exec(
                *self.build_probe_command(input_path),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=15.0)
            if proc.returncode != 0 or not stdout:
                return None
            payload = json.loads(stdout.decode("utf-8"))
        except (OSError, TimeoutError, json.JSONDecodeError):
            return None

        streams = payload.get("streams", [])
        fmt = payload.get("format", {})
        video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
        audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

        if not video_stream:
            return None

        raw_fps = str(video_stream.get("avg_frame_rate") or video_stream.get("r_frame_rate") or "30/1")
        fps = 30.0
        if "/" in raw_fps:
            num, den = raw_fps.split("/", 1)
            try:
                fps = round(float(num) / max(1.0, float(den)), 2)
            except ValueError:
                fps = 30.0

        duration = float(fmt.get("duration") or video_stream.get("duration") or 0.0)
        bitrate = int(int(fmt.get("bit_rate") or 0) / 1000)

        return MediaMetadata(
            duration_seconds=round(duration, 2),
            width=int(video_stream.get("width") or 0),
            height=int(video_stream.get("height") or 0),
            fps=fps,
            codec=str(video_stream.get("codec_name") or "unknown"),
            has_audio=audio_stream is not None,
            audio_channels=int(audio_stream.get("channels") or 0) if audio_stream else 0,
            bitrate_kbps=bitrate,
        )

    def build_export_command(self, input_path: str, output_path: str) -> list[str]:
        return [
            self.ffmpeg_bin,
            "-y",
            "-i",
            input_path,
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-c:a",
            "aac",
            output_path,
        ]

    @staticmethod
    def resolve_dimensions(aspect_ratio: str, resolution: str) -> tuple[int, int]:
        base = 720 if resolution == "720p" else 2160 if resolution == "4K" else 1080
        if aspect_ratio == "9:16":
            width = int(round((base * 9 / 16) / 2) * 2)
            height = base if base != 1080 else 1920
            return (base, int(round((base * 16 / 9) / 2) * 2)) if base == 720 else (1080, 1920) if base == 1080 else (2160, 3840)
        if aspect_ratio == "1:1":
            return (base, base)
        if aspect_ratio == "4:5":
            w = base
            h = int(round((base * 5 / 4) / 2) * 2)
            return (w, h)
        # 16:9
        w = int(round((base * 16 / 9) / 2) * 2)
        return (w, base)

    def extract_audio_track_sync(self, input_path: str, output_wav_path: Path) -> bool:
        """Extract 16kHz mono WAV audio track using FFmpeg. Returns False if no audio stream exists."""
        output_wav_path.parent.mkdir(parents=True, exist_ok=True)
        cmd = [
            self.ffmpeg_bin,
            "-y",
            "-v",
            "error",
            "-i",
            input_path,
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "pcm_s16le",
            str(output_wav_path),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        return res.returncode == 0 and output_wav_path.exists() and output_wav_path.stat().st_size > 44

    def extract_waveform_peaks_sync(self, input_path: str, buckets: int = 120) -> list[float]:
        """Compute normalized RMS acoustic waveform peaks directly from FFmpeg decoded PCM."""
        cmd = [
            self.ffmpeg_bin,
            "-v",
            "error",
            "-i",
            input_path,
            "-vn",
            "-f",
            "s16le",
            "-ac",
            "1",
            "-ar",
            "4000",
            "pipe:1",
        ]
        res = subprocess.run(cmd, capture_output=True, timeout=45)
        raw = res.stdout or b""
        sample_count = len(raw) // 2
        if sample_count == 0:
            return [0.0] * buckets

        samples = np.frombuffer(raw[: sample_count * 2], dtype="<i2")
        bucket_size = max(1, sample_count // buckets)
        peaks: list[float] = []
        for idx in range(buckets):
            start = idx * bucket_size
            end = min(sample_count, start + bucket_size)
            chunk = samples[start:end]
            if chunk.size == 0:
                peaks.append(0.0)
                continue
            chunk_f = chunk.astype(np.float32) / 32768.0
            rms = float(np.sqrt(np.mean(chunk_f * chunk_f)))
            peaks.append(round(min(1.0, rms * 2.2), 3))
        return peaks

    def detect_silence_sync(
        self,
        input_path: str,
        duration_seconds: float,
        noise_db: float = -35.0,
        min_duration: float = 0.4,
    ) -> dict[str, object]:
        """Run FFmpeg silencedetect filter and parse genuine silent + speech windows."""
        cmd = [
            self.ffmpeg_bin,
            "-i",
            input_path,
            "-af",
            f"silencedetect=noise={noise_db}dB:d={min_duration}",
            "-f",
            "null",
            "-",
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        stderr = res.stderr or ""

        silent_intervals: list[dict[str, float]] = []
        pending_start: float | None = None

        for line in stderr.splitlines():
            m_start = re.search(r"silence_start:\s*([0-9.]+)", line)
            if m_start:
                pending_start = float(m_start.group(1))
                continue
            m_end = re.search(
                r"silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)",
                line,
            )
            if m_end:
                end_t = float(m_end.group(1))
                dur_t = float(m_end.group(2))
                start_t = pending_start if pending_start is not None else max(0.0, end_t - dur_t)
                silent_intervals.append(
                    {
                        "start": round(start_t, 2),
                        "end": round(end_t, 2),
                        "duration": round(dur_t, 2),
                    }
                )
                pending_start = None

        if pending_start is not None and duration_seconds > pending_start:
            silent_intervals.append(
                {
                    "start": round(pending_start, 2),
                    "end": round(duration_seconds, 2),
                    "duration": round(duration_seconds - pending_start, 2),
                }
            )

        # Build inverse speech/active segments
        keep_segments: list[dict[str, float]] = []
        cursor = 0.0
        for item in silent_intervals:
            if item["start"] > cursor + 0.08:
                keep_segments.append(
                    {
                        "start": round(cursor, 2),
                        "end": round(item["start"], 2),
                        "duration": round(item["start"] - cursor, 2),
                    }
                )
            cursor = max(cursor, item["end"])
        if duration_seconds > cursor + 0.08:
            keep_segments.append(
                {
                    "start": round(cursor, 2),
                    "end": round(duration_seconds, 2),
                    "duration": round(duration_seconds - cursor, 2),
                }
            )

        return {
            "noise_db": noise_db,
            "min_duration": min_duration,
            "silent_intervals": silent_intervals,
            "keep_segments": keep_segments,
            "total_silence_seconds": round(sum(s["duration"] for s in silent_intervals), 2),
        }

    def detect_scenes_sync(
        self,
        input_path: str,
        duration_seconds: float,
        thumbs_dir: Path,
        key_prefix: str,
        threshold: float = 0.28,
        max_scenes: int = 12,
    ) -> list[dict[str, object]]:
        """Detect visual scene transitions via FFmpeg scene filter and render real JPG thumbnails."""
        thumbs_dir.mkdir(parents=True, exist_ok=True)
        cmd = [
            self.ffmpeg_bin,
            "-i",
            input_path,
            "-vf",
            f"select='gt(scene,{threshold})',showinfo",
            "-f",
            "null",
            "-",
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        stderr = res.stderr or ""

        cuts: list[float] = [0.0]
        for line in stderr.splitlines():
            m = re.search(r"pts_time:([0-9.]+)", line)
            if m:
                t = round(float(m.group(1)), 2)
                if t > cuts[-1] + 0.35 and t < max(0.5, duration_seconds - 0.15):
                    cuts.append(t)
                    if len(cuts) >= max_scenes:
                        break

        scenes: list[dict[str, object]] = []
        for idx, start_t in enumerate(cuts):
            end_t = cuts[idx + 1] if idx + 1 < len(cuts) else round(duration_seconds, 2)
            dur_t = max(0.2, round(end_t - start_t, 2))
            thumb_name = f"scene_{idx + 1}.jpg"
            thumb_path = thumbs_dir / thumb_name
            seek_t = min(max(0.0, start_t + min(0.15, dur_t * 0.25)), max(0.0, duration_seconds - 0.05))
            subprocess.run(
                [
                    self.ffmpeg_bin,
                    "-y",
                    "-v",
                    "error",
                    "-ss",
                    str(round(seek_t, 2)),
                    "-i",
                    input_path,
                    "-frames:v",
                    "1",
                    "-q:v",
                    "4",
                    "-vf",
                    "scale=320:-2",
                    str(thumb_path),
                ],
                capture_output=True,
                timeout=20,
            )
            scenes.append(
                {
                    "id": f"scene-{idx + 1}",
                    "index": idx + 1,
                    "start_sec": start_t,
                    "end_sec": end_t,
                    "duration_sec": dur_t,
                    "thumbnail_key": f"{key_prefix}/{thumb_name}" if thumb_path.exists() else None,
                    "transition_score": round(threshold, 2) if idx > 0 else 1.0,
                }
            )
        return scenes

    def render_mp4_sync(
        self,
        *,
        segments: list[dict[str, object]],
        output_path: Path,
        aspect_ratio: str = "16:9",
        resolution: str = "1080p",
        fps: int = 30,
        subtitle_srt_path: Path | None = None,
        denoise: bool = False,
        on_progress: Callable[[int, str], None] | None = None,
    ) -> dict[str, object]:
        """
        Execute deterministic FFmpeg render pipeline:
        - Trim clips (-ss / -t)
        - Scale + center pad/crop to exact target aspect ratio & resolution
        - Apply noise reduction & fade transitions
        - Burn-in subtitles if subtitle_srt_path is supplied
        - Track live FFmpeg encoding progress via `-progress pipe:1`
        """
        if not segments:
            raise ValueError("No valid video clips provided for rendering.")

        output_path.parent.mkdir(parents=True, exist_ok=True)
        width, height = self.resolve_dimensions(aspect_ratio, resolution)

        # Render each trimmed clip segment into normalized intermediate segments to avoid concat filter mismatches
        temp_dir = output_path.parent / f".work_{output_path.stem}"
        temp_dir.mkdir(parents=True, exist_ok=True)
        part_files: list[Path] = []
        total_duration = max(0.5, sum(float(s.get("duration_sec", 1.0)) for s in segments))

        if on_progress:
            on_progress(15, f"Normalizing {len(segments)} clip segment(s) to {width}x{height}...")

        for idx, seg in enumerate(segments):
            src = str(seg["local_path"])
            start_sec = max(0.0, float(seg.get("trim_in_sec", 0.0)))
            dur_sec = max(0.25, float(seg.get("duration_sec", 2.0)))
            vol = max(0.0, min(2.0, float(seg.get("volume", 100)) / 100.0))
            fade = str(seg.get("transition_in", "None")) != "None"

            vf_parts = [
                f"scale={width}:{height}:force_original_aspect_ratio=decrease",
                f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black",
                f"fps={fps}",
                "format=yuv420p",
            ]
            if fade and dur_sec > 0.6:
                vf_parts.append("fade=t=in:st=0:d=0.35")

            part_path = temp_dir / f"part_{idx}.mp4"
            has_audio = bool(seg.get("has_audio", True))

            cmd = [
                self.ffmpeg_bin,
                "-y",
                "-ss",
                str(start_sec),
                "-t",
                str(dur_sec),
                "-i",
                src,
            ]
            if not has_audio:
                cmd.extend(["-f", "lavfi", "-t", str(dur_sec), "-i", "anullsrc=r=44100:cl=stereo"])

            af_parts = [f"volume={vol}"]
            if denoise or bool(seg.get("noise_reduction", False)):
                af_parts.append("highpass=f=85,lowpass=f=12000")

            cmd.extend(
                [
                    "-vf",
                    ",".join(vf_parts),
                    "-af",
                    ",".join(af_parts),
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "23",
                    "-c:a",
                    "aac",
                    "-ar",
                    "44100",
                    "-ac",
                    "2",
                    "-shortest",
                    str(part_path),
                ]
            )
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
            if res.returncode != 0 or not part_path.exists():
                raise RuntimeError(f"FFmpeg segment encode failed: {res.stderr[-400:]}")
            part_files.append(part_path)

            if on_progress:
                pct = min(65, 15 + int(((idx + 1) / len(segments)) * 50))
                on_progress(pct, f"Encoded segment {idx + 1}/{len(segments)}")

        # Concat parts + burn optional SRT subtitles with real `-progress pipe:1`
        concat_file = temp_dir / "concat.txt"
        concat_file.write_text(
            "\n".join(f"file '{p.as_posix()}'" for p in part_files),
            encoding="utf-8",
        )

        final_cmd = [
            self.ffmpeg_bin,
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_file),
            "-progress",
            "pipe:1",
            "-nostats",
        ]
        if subtitle_srt_path and subtitle_srt_path.exists() and subtitle_srt_path.stat().st_size > 0:
            escaped_srt = subtitle_srt_path.as_posix().replace(":", r"\:")
            final_cmd.extend(["-vf", f"subtitles='{escaped_srt}'", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac"])
        else:
            final_cmd.extend(["-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac"])

        final_cmd.extend(["-movflags", "+faststart", str(output_path)])

        proc = subprocess.Popen(
            final_cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        if proc.stdout:
            for raw_line in proc.stdout:
                line = raw_line.strip()
                if line.startswith("out_time_us="):
                    try:
                        us = int(line.split("=", 1)[1])
                        rendered_sec = us / 1_000_000.0
                        pct = min(98, 65 + int((rendered_sec / total_duration) * 33))
                        if on_progress:
                            on_progress(pct, "Muxing final MP4 master...")
                    except ValueError:
                        pass

        _, stderr = proc.communicate(timeout=240)
        if proc.returncode != 0 or not output_path.exists():
            raise RuntimeError(f"FFmpeg final render failed: {stderr[-400:]}")

        # Clean intermediate temp parts
        for p in part_files:
            try:
                p.unlink(missing_ok=True)
            except OSError:
                pass
        try:
            concat_file.unlink(missing_ok=True)
            temp_dir.rmdir()
        except OSError:
            pass

        if on_progress:
            on_progress(100, "Master MP4 ready")

        return {
            "output_bytes": output_path.stat().st_size,
            "width": width,
            "height": height,
            "fps": fps,
        }
