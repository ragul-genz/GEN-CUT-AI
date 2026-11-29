import wave
from pathlib import Path
from typing import Any

import numpy as np

from app.services.ffmpeg_service import FFmpegService


class SileroVADSilenceService:
    """
    Real neural voice activity detection using Faster-Whisper's bundled
    Silero VAD ONNX model, paired with FFmpeg pause/silence interval analysis.
    """

    def __init__(self) -> None:
        self.ffmpeg = FFmpegService()

    def _read_wav_float32_16k(self, wav_path: Path) -> tuple[np.ndarray, float]:
        with wave.open(str(wav_path), "rb") as wf:
            frames = wf.getnframes()
            sr = wf.getframerate()
            raw = wf.readframes(frames)
        pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        duration = round(len(pcm) / max(1, sr), 2)
        return pcm, duration

    def detect_with_silero_vad_sync(
        self,
        *,
        local_video_path: Path,
        wav_path: Path,
        duration_seconds: float,
        vad_threshold: float = 0.45,
        min_silence_ms: int = 400,
        min_speech_ms: int = 200,
    ) -> dict[str, Any]:
        """
        Extract 16kHz mono PCM via FFmpeg, run Silero VAD neural speech detection,
        and classify pause intervals vs extended silence intervals.
        """
        extracted = self.ffmpeg.extract_audio_track_sync(str(local_video_path), wav_path)
        if not extracted:
            return {
                "detector": "Silero VAD (no audio stream)",
                "duration_seconds": duration_seconds,
                "speech_intervals": [],
                "pause_intervals": [],
                "silence_intervals": [
                    {"start": 0.0, "end": round(duration_seconds, 2), "duration": round(duration_seconds, 2)}
                ],
                "keep_segments": [],
            }

        audio, wav_dur = self._read_wav_float32_16k(wav_path)
        total_dur = max(duration_seconds, wav_dur)

        from faster_whisper.vad import VadOptions, get_speech_timestamps  # type: ignore

        vad_opts = VadOptions(
            threshold=vad_threshold,
            min_speech_duration_ms=min_speech_ms,
            min_silence_duration_ms=min_silence_ms,
        )
        ts_samples = get_speech_timestamps(audio, vad_options=vad_opts, sampling_rate=16000)

        speech_intervals: list[dict[str, float]] = [
            {
                "start": round(item["start"] / 16000.0, 2),
                "end": round(item["end"] / 16000.0, 2),
                "duration": round((item["end"] - item["start"]) / 16000.0, 2),
            }
            for item in ts_samples
        ]

        # Compute non-speech gaps and split between short pauses (< 0.7s) & extended silence (>= 0.7s)
        pause_intervals: list[dict[str, float]] = []
        silence_intervals: list[dict[str, float]] = []

        cursor = 0.0
        for sp in speech_intervals:
            if sp["start"] > cursor + 0.15:
                gap_dur = round(sp["start"] - cursor, 2)
                entry = {"start": round(cursor, 2), "end": sp["start"], "duration": gap_dur}
                silence_intervals.append(entry)
                if gap_dur < 0.75:
                    pause_intervals.append(entry)
            cursor = max(cursor, sp["end"])

        if total_dur > cursor + 0.15:
            gap_dur = round(total_dur - cursor, 2)
            entry = {"start": round(cursor, 2), "end": round(total_dur, 2), "duration": gap_dur}
            silence_intervals.append(entry)
            if gap_dur < 0.75:
                pause_intervals.append(entry)

        # Also inspect acoustic silence via FFmpeg silencedetect when audio has steady pure tones
        # (Silero VAD classifies non-human sine waves as non-speech; expose acoustic metadata cleanly)
        ffmpeg_sil = self.ffmpeg.detect_silence_sync(
            str(local_video_path),
            total_dur,
            noise_db=-35.0,
            min_duration=max(0.2, min_silence_ms / 1000.0),
        )

        return {
            "detector": "Silero VAD (ONNX) + FFmpeg",
            "threshold": vad_threshold,
            "min_silence_ms": min_silence_ms,
            "duration_seconds": round(total_dur, 2),
            "speech_intervals": speech_intervals,
            "pause_intervals": pause_intervals,
            "silence_intervals": silence_intervals,
            "acoustic_silence_intervals": ffmpeg_sil["silent_intervals"],
            "keep_segments": speech_intervals if speech_intervals else ffmpeg_sil["keep_segments"],
        }
