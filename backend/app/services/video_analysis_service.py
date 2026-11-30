import json
import math
import subprocess
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from scenedetect import ContentDetector, SceneManager, open_video

from app.core.config import settings
from app.services.ffmpeg_service import FFmpegService


class VideoAnalysisEngine:
    """
    Step 9B Video Analysis Engine powered by FFprobe, FFmpeg, OpenCV, and PySceneDetect:
    1. Metadata extraction (duration, resolution, FPS, video/audio codecs, file size, audio telemetry)
    2. Configurable-timestamp thumbnails via OpenCV
    3. Thumbnail storyboard contact-sheet sprite image via OpenCV/NumPy
    4. Real scene detection via PySceneDetect ContentDetector
    5. Per-scene JPG thumbnail generation
    6. Audio WAV extraction & acoustic waveform computation via FFmpeg
    """

    def __init__(self) -> None:
        self.ffmpeg = FFmpegService()

    def extract_detailed_metadata_sync(self, local_path: Path) -> dict[str, Any]:
        """Extract complete FFprobe stream metadata verified alongside OpenCV dimensions/FPS."""
        cmd = [
            settings.FFPROBE_BINARY,
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            str(local_path),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
        if res.returncode != 0 or not res.stdout:
            raise RuntimeError("FFprobe could not inspect the uploaded video stream.")

        payload = json.loads(res.stdout)
        streams = payload.get("streams", [])
        fmt = payload.get("format", {})

        video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
        audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
        if not video_stream:
            raise RuntimeError("No valid video stream present in file.")

        cap = cv2.VideoCapture(str(local_path))
        cv_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        cv_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        cv_fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        cv_frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        cap.release()

        width = int(video_stream.get("width") or cv_width)
        height = int(video_stream.get("height") or cv_height)

        raw_fps = str(video_stream.get("avg_frame_rate") or video_stream.get("r_frame_rate") or "30/1")
        fps = round(cv_fps, 2) if cv_fps > 0 else 30.0
        if "/" in raw_fps:
            num, den = raw_fps.split("/", 1)
            try:
                parsed = float(num) / max(1.0, float(den))
                if parsed > 0:
                    fps = round(parsed, 2)
            except ValueError:
                pass

        duration = float(fmt.get("duration") or video_stream.get("duration") or 0.0)
        if duration <= 0 and cv_frame_count > 0 and fps > 0:
            duration = cv_frame_count / fps

        file_size = local_path.stat().st_size
        bitrate_kbps = int(int(fmt.get("bit_rate") or 0) / 1000)

        return {
            "duration_seconds": round(duration, 2),
            "width": width,
            "height": height,
            "resolution": f"{width}x{height}",
            "fps": fps,
            "frame_count": cv_frame_count,
            "video_codec": str(video_stream.get("codec_name") or "unknown"),
            "pixel_format": str(video_stream.get("pix_fmt") or "unknown"),
            "has_audio": audio_stream is not None,
            "audio_codec": str(audio_stream.get("codec_name")) if audio_stream else None,
            "audio_sample_rate": int(audio_stream.get("sample_rate") or 0) if audio_stream else None,
            "audio_channels": int(audio_stream.get("channels") or 0) if audio_stream else 0,
            "bitrate_kbps": bitrate_kbps,
            "file_size_bytes": file_size,
        }

    def _capture_frame_jpg(
        self,
        local_path: Path,
        timestamp_sec: float,
        dest_jpg: Path,
        target_width: int = 320,
    ) -> tuple[int, int] | None:
        """Extract a single frame safely via OpenCV (with FFmpeg fallback if needed)."""
        dest_jpg.parent.mkdir(parents=True, exist_ok=True)
        cap = cv2.VideoCapture(str(local_path))
        frame = None
        if cap.isOpened():
            cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, timestamp_sec * 1000.0))
            ok, read_frame = cap.read()
            if ok and read_frame is not None and read_frame.size > 0:
                frame = read_frame
        cap.release()

        if frame is not None:
            h, w = frame.shape[:2]
            if w > 0 and h > 0:
                scale = target_width / float(w)
                new_h = max(2, int(round(h * scale / 2) * 2))
                resized = cv2.resize(frame, (target_width, new_h), interpolation=cv2.INTER_AREA)
                cv2.imwrite(str(dest_jpg), resized, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
                if dest_jpg.exists():
                    return target_width, new_h

        # Safe argument-array FFmpeg fallback
        cmd = [
            settings.FFMPEG_BINARY,
            "-y",
            "-v",
            "error",
            "-ss",
            str(round(max(0.0, timestamp_sec), 3)),
            "-i",
            str(local_path),
            "-frames:v",
            "1",
            "-vf",
            f"scale={target_width}:-2",
            str(dest_jpg),
        ]
        subprocess.run(cmd, capture_output=True, timeout=20)
        if dest_jpg.exists():
            img = cv2.imread(str(dest_jpg))
            if img is not None:
                return int(img.shape[1]), int(img.shape[0])
        return None

    def generate_thumbnails_and_storyboard_sync(
        self,
        *,
        local_path: Path,
        duration_seconds: float,
        out_dir: Path,
        key_prefix: str,
        requested_timestamps: list[float] | None = None,
        count: int = 6,
    ) -> tuple[list[dict[str, Any]], dict[str, Any]]:
        """Generate thumbnails at configurable timestamps and stitch an OpenCV storyboard grid."""
        out_dir.mkdir(parents=True, exist_ok=True)
        dur = max(0.5, duration_seconds)

        if requested_timestamps:
            stamps = sorted({round(min(max(0.0, float(t)), max(0.0, dur - 0.05)), 2) for t in requested_timestamps})
        else:
            n = max(1, min(24, count))
            stamps = [
                round(min(max(0.0, (i + 0.5) * (dur / n)), max(0.0, dur - 0.05)), 2)
                for i in range(n)
            ]

        thumbnails: list[dict[str, Any]] = []
        loaded_tiles: list[np.ndarray] = []
        tile_w, tile_h = 240, 136

        for idx, ts in enumerate(stamps, start=1):
            jpg_name = f"thumb_{idx}.jpg"
            jpg_path = out_dir / jpg_name
            dims = self._capture_frame_jpg(local_path, ts, jpg_path, target_width=320)
            if dims:
                tw, th = dims
                thumbnails.append(
                    {
                        "index": idx,
                        "timestamp_sec": ts,
                        "width": tw,
                        "height": th,
                        "object_key": f"{key_prefix}/{jpg_name}",
                    }
                )
                img = cv2.imread(str(jpg_path))
                if img is not None:
                    tile_h = max(2, int(round(tile_w * (th / max(1, tw)))))
                    loaded_tiles.append(cv2.resize(img, (tile_w, tile_h), interpolation=cv2.INTER_AREA))

        storyboard: dict[str, Any] = {}
        if loaded_tiles:
            cols = min(3, len(loaded_tiles))
            rows = math.ceil(len(loaded_tiles) / cols)
            blank = np.zeros((tile_h, tile_w, 3), dtype=np.uint8)
            row_imgs: list[np.ndarray] = []
            for r in range(rows):
                chunk = loaded_tiles[r * cols : (r + 1) * cols]
                while len(chunk) < cols:
                    chunk.append(blank)
                row_imgs.append(np.hstack(chunk))
            grid = np.vstack(row_imgs)
            sb_path = out_dir / "storyboard.jpg"
            cv2.imwrite(str(sb_path), grid, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
            if sb_path.exists():
                storyboard = {
                    "object_key": f"{key_prefix}/storyboard.jpg",
                    "columns": cols,
                    "rows": rows,
                    "tile_width": tile_w,
                    "tile_height": tile_h,
                    "width": int(grid.shape[1]),
                    "height": int(grid.shape[0]),
                    "frame_count": len(loaded_tiles),
                    "timestamps": [t["timestamp_sec"] for t in thumbnails],
                }

        return thumbnails, storyboard

    def detect_scenes_pyscenedetect_sync(
        self,
        *,
        local_path: Path,
        duration_seconds: float,
        out_dir: Path,
        key_prefix: str,
        threshold: float = 27.0,
    ) -> list[dict[str, Any]]:
        """Detect real scene transitions via PySceneDetect ContentDetector and generate scene thumbnails."""
        out_dir.mkdir(parents=True, exist_ok=True)
        video = open_video(str(local_path))
        scene_manager = SceneManager()
        scene_manager.add_detector(ContentDetector(threshold=threshold, min_scene_len=10))
        scene_manager.detect_scenes(video, show_progress=False)
        scene_list = scene_manager.get_scene_list()

        scenes: list[dict[str, Any]] = []
        if not scene_list:
            end_frame = int(video.duration.get_frames()) if hasattr(video, "duration") else 0
            scene_ranges = [(0.0, round(duration_seconds, 2), 0, end_frame)]
        else:
            scene_ranges = [
                (
                    round(start.get_seconds(), 2),
                    round(end.get_seconds(), 2),
                    int(start.get_frames()),
                    int(end.get_frames()),
                )
                for start, end in scene_list
            ]

        scene_thumbs: list[tuple[int, Path]] = []
        for idx, (start_s, end_s, start_f, end_f) in enumerate(scene_ranges, start=1):
            dur_s = max(0.1, round(end_s - start_s, 2))
            seek_s = min(start_s + min(0.2, dur_s * 0.25), max(0.0, duration_seconds - 0.05))
            thumb_name = f"scene_{idx}.jpg"
            thumb_path = out_dir / thumb_name
            dims = self._capture_frame_jpg(local_path, seek_s, thumb_path, target_width=320)
            q_metrics = self._score_frame_quality_and_hash(thumb_path) if dims else {
                "sharpness_score": 0.5,
                "exposure_score": 0.5,
                "ahash": "",
                "shot_quality_score": 0.5,
            }
            if dims:
                scene_thumbs.append((idx - 1, thumb_path))
            scenes.append(
                {
                    "id": f"scene-{idx}",
                    "index": idx,
                    "start_sec": start_s,
                    "end_sec": end_s,
                    "duration_sec": dur_s,
                    "start_frame": start_f,
                    "end_frame": end_f,
                    "thumbnail_key": f"{key_prefix}/{thumb_name}" if dims else None,
                    "sharpness_score": q_metrics["sharpness_score"],
                    "exposure_score": q_metrics["exposure_score"],
                    "shot_quality_score": q_metrics["shot_quality_score"],
                    "is_duplicate": False,
                    "duplicate_of_scene": None,
                    "_ahash": q_metrics["ahash"],
                    "detector": f"PySceneDetect ContentDetector(threshold={threshold})",
                }
            )

        # Duplicate-shot detection via 64-bit perceptual average hash Hamming distance
        for i in range(len(scenes)):
            h_i = scenes[i].get("_ahash") or ""
            if not h_i:
                continue
            for j in range(i):
                h_j = scenes[j].get("_ahash") or ""
                if not h_j or len(h_i) != len(h_j):
                    continue
                dist = sum(1 for a, b in zip(h_i, h_j) if a != b)
                if dist <= 6:
                    scenes[i]["is_duplicate"] = True
                    scenes[i]["duplicate_of_scene"] = scenes[j]["index"]
                    scenes[i]["shot_quality_score"] = round(scenes[i]["shot_quality_score"] * 0.45, 3)
                    break

        for sc in scenes:
            sc.pop("_ahash", None)

        return scenes

    @staticmethod
    def _score_frame_quality_and_hash(img_path: Path) -> dict[str, Any]:
        """Compute OpenCV Laplacian sharpness, luminance exposure score, and 8x8 perceptual hash."""
        img = cv2.imread(str(img_path))
        if img is None:
            return {"sharpness_score": 0.5, "exposure_score": 0.5, "ahash": "", "shot_quality_score": 0.5}
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        lap_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        sharpness = min(1.0, round(lap_var / 350.0, 3))
        mean_luma = float(np.mean(gray))
        exposure = max(0.0, round(1.0 - abs(mean_luma - 128.0) / 128.0, 3))
        small = cv2.resize(gray, (8, 8), interpolation=cv2.INTER_AREA)
        avg_px = float(np.mean(small))
        ahash = "".join("1" if float(v) >= avg_px else "0" for v in small.flatten())
        quality = round(0.65 * sharpness + 0.35 * exposure, 3)
        return {
            "sharpness_score": sharpness,
            "exposure_score": exposure,
            "ahash": ahash,
            "shot_quality_score": quality,
        }

    @staticmethod
    def detect_beats_from_waveform(samples: list[float], duration_seconds: float) -> tuple[list[float], float]:
        """Identify real audio energy peak/beat timestamps from normalized RMS waveform buckets."""
        if not samples or duration_seconds <= 0.5 or len(samples) < 6:
            return [], 0.0
        arr = np.array(samples, dtype=float)
        mean_val = float(np.mean(arr))
        std_val = float(np.std(arr))
        threshold = max(0.25, mean_val + 0.65 * std_val)
        step = duration_seconds / len(arr)
        beats: list[float] = []
        for idx in range(1, len(arr) - 1):
            if arr[idx] >= threshold and arr[idx] >= arr[idx - 1] and arr[idx] >= arr[idx + 1]:
                ts = round((idx + 0.5) * step, 2)
                if not beats or (ts - beats[-1]) >= 0.32:
                    beats.append(ts)
        bpm = 0.0
        if len(beats) >= 2:
            intervals = [beats[k] - beats[k - 1] for k in range(1, len(beats)) if 0.25 <= (beats[k] - beats[k - 1]) <= 2.0]
            if intervals:
                avg_int = sum(intervals) / len(intervals)
                bpm = round(min(180.0, max(60.0, 60.0 / avg_int)), 1)
        return beats[:60], bpm

    def extract_audio_and_waveform_sync(
        self,
        *,
        local_path: Path,
        has_audio: bool,
        audio_out_path: Path,
        audio_object_key: str,
        buckets: int = 120,
        duration_seconds: float = 0.0,
    ) -> tuple[str | None, dict[str, Any]]:
        """Extract WAV audio track via FFmpeg and compute normalized RMS waveform + beat peaks."""
        if not has_audio:
            return None, {"samples": [0.0] * buckets, "sample_rate": 4000, "bucket_count": buckets, "beat_timestamps": [], "estimated_bpm": 0.0}

        extracted = self.ffmpeg.extract_audio_track_sync(str(local_path), audio_out_path)
        peaks = self.ffmpeg.extract_waveform_peaks_sync(str(local_path), buckets=buckets)
        beats, bpm = self.detect_beats_from_waveform(peaks, duration_seconds)
        return (
            audio_object_key if extracted else None,
            {
                "samples": peaks,
                "sample_rate": 4000,
                "bucket_count": len(peaks),
                "beat_timestamps": beats,
                "estimated_bpm": bpm,
            },
        )
