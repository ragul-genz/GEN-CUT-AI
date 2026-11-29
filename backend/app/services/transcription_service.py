import re
import wave
from pathlib import Path
from typing import Any

import httpx
import numpy as np

from app.core.config import settings


class STTNotConfiguredError(RuntimeError):
    """Raised when no real speech-to-text API key or local model is configured."""


TAMIL_AND_MIXED_LIMITATION_NOTE = (
    "Model note: CPU int8 Faster-Whisper provides automatic language detection, sentence/word "
    "timestamps, and strong English accuracy. Tamil (ta) and rapid code-switched Tamil-English "
    "(Tanglish) speech can contain phonetic or spelling errors; review and edit lines before final burn-in. "
    "Speaker tags reflect acoustic pause turn-segmentation rather than biometric voice diarization."
)


def _format_srt_timestamp(seconds: float) -> str:
    safe = max(0.0, seconds)
    hrs = int(safe // 3600)
    mins = int((safe % 3600) // 60)
    secs = int(safe % 60)
    millis = int(round((safe - int(safe)) * 1000))
    if millis == 1000:
        secs += 1
        millis = 0
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{millis:03d}"


def _format_vtt_timestamp(seconds: float) -> str:
    safe = max(0.0, seconds)
    hrs = int(safe // 3600)
    mins = int((safe % 3600) // 60)
    secs = int(safe % 60)
    millis = int(round((safe - int(safe)) * 1000))
    if millis == 1000:
        secs += 1
        millis = 0
    return f"{hrs:02d}:{mins:02d}:{secs:02d}.{millis:03d}"


def _expand_cues(
    segments: list[dict[str, Any]],
    mode: str = "sentence",
    words_per_cue: int = 1,
) -> list[tuple[float, float, str]]:
    cues: list[tuple[float, float, str]] = []
    use_word = mode in ("word", "word-by-word", "Word-by-word", "karaoke", "Karaoke")

    for seg in segments:
        start = float(seg.get("start", 0.0))
        end = max(start + 0.2, float(seg.get("end", start + 2.0)))
        text = str(seg.get("text") or "").strip()
        if not text:
            continue

        words = seg.get("words")
        if use_word and isinstance(words, list) and words:
            step_size = 1 if mode.lower() in ("word", "word-by-word", "karaoke") else max(1, words_per_cue)
            for idx in range(0, len(words), step_size):
                chunk = words[idx : idx + step_size]
                c_start = float(chunk[0].get("start", start))
                c_end = max(c_start + 0.15, float(chunk[-1].get("end", end)))
                c_text = " ".join(str(w.get("word", "")).strip() for w in chunk).strip()
                if c_text:
                    cues.append((c_start, c_end, c_text))
        elif use_word:
            tokens = text.split()
            step = (end - start) / max(1, len(tokens))
            step_size = 1 if mode.lower() in ("word", "word-by-word", "karaoke") else max(1, words_per_cue)
            for i in range(0, len(tokens), step_size):
                group = tokens[i : i + step_size]
                c_start = start + i * step
                c_end = min(end, start + (i + len(group)) * step)
                cues.append((c_start, max(c_start + 0.15, c_end), " ".join(group)))
        else:
            cues.append((start, end, text))
    return cues


def generate_srt_content(
    segments: list[dict[str, Any]],
    mode: str = "sentence",
    words_per_cue: int = 3,
) -> str:
    """Serialize transcript segments into valid UTF-8 SubRip (.srt) format."""
    cues = _expand_cues(segments, mode=mode, words_per_cue=words_per_cue)
    lines: list[str] = []
    for idx, (s, e, text) in enumerate(cues, start=1):
        lines.append(str(idx))
        lines.append(f"{_format_srt_timestamp(s)} --> {_format_srt_timestamp(e)}")
        lines.append(text)
        lines.append("")
    return "\n".join(lines)


def generate_vtt_content(
    segments: list[dict[str, Any]],
    mode: str = "sentence",
    words_per_cue: int = 3,
) -> str:
    """Serialize transcript segments into valid UTF-8 WebVTT (.vtt) format."""
    cues = _expand_cues(segments, mode=mode, words_per_cue=words_per_cue)
    lines: list[str] = ["WEBVTT", ""]
    for idx, (s, e, text) in enumerate(cues, start=1):
        lines.append(str(idx))
        lines.append(f"{_format_vtt_timestamp(s)} --> {_format_vtt_timestamp(e)}")
        lines.append(text)
        lines.append("")
    return "\n".join(lines)


def _parse_time_str(ts: str) -> float:
    cleaned = ts.strip().replace(",", ".")
    parts = cleaned.split(":")
    if len(parts) == 3:
        return float(parts[0]) * 3600 + float(parts[1]) * 60 + float(parts[2])
    if len(parts) == 2:
        return float(parts[0]) * 60 + float(parts[1])
    return float(parts[0])


def parse_subtitle_import(content: str) -> list[dict[str, Any]]:
    """Parse uploaded/pasted UTF-8 SRT or VTT subtitle text into editable segments."""
    normalized = content.replace("\r\n", "\n").lstrip("\ufeff")
    blocks = re.split(r"\n\s*\n", normalized.strip())
    segments: list[dict[str, Any]] = []

    for block in blocks:
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        if not lines or lines[0].upper().startswith("WEBVTT"):
            continue
        ts_idx = next((i for i, ln in enumerate(lines) if "-->" in ln), None)
        if ts_idx is None:
            continue
        left, right = lines[ts_idx].split("-->", 1)
        start = round(_parse_time_str(left.strip().split()[0]), 2)
        end = round(_parse_time_str(right.strip().split()[0]), 2)
        text = " ".join(lines[ts_idx + 1 :]).strip()
        if not text:
            continue
        tokens = text.split()
        step = max(0.1, (max(end, start + 0.3) - start) / max(1, len(tokens)))
        words = [
            {
                "word": tok,
                "start": round(start + i * step, 2),
                "end": round(min(max(end, start + 0.3), start + (i + 1) * step), 2),
            }
            for i, tok in enumerate(tokens)
        ]
        segments.append(
            {
                "id": f"imp-{len(segments) + 1}",
                "start": start,
                "end": max(end, round(start + 0.25, 2)),
                "text": text,
                "speaker": "Speaker 1",
                "words": words,
            }
        )
    return segments


class TranscriptionService:
    """Real speech-to-text using Faster-Whisper (auto / en / ta) with optional OpenAI Whisper fallback."""

    def provider_status(self) -> tuple[bool, str]:
        try:
            import faster_whisper  # type: ignore # noqa: F401

            return True, f"faster_whisper:{settings.WHISPER_MODEL_SIZE}"
        except ImportError:
            pass
        if settings.OPENAI_API_KEY.strip():
            return True, f"openai:{settings.OPENAI_STT_MODEL}"
        return (
            False,
            "Speech-to-text backend not installed. Install faster-whisper or configure OPENAI_API_KEY.",
        )

    def transcribe_sync(
        self,
        audio_wav_path: Path,
        language: str = "auto",
        on_progress=None,
    ) -> dict[str, Any]:
        """Execute real Faster-Whisper transcription with Silero VAD filtering and word timestamps."""
        norm_lang = language.lower().strip()
        lang_arg: str | None = None
        if norm_lang.startswith("ta"):
            lang_arg = "ta"
        elif norm_lang.startswith("en"):
            lang_arg = "en"

        try:
            from faster_whisper import WhisperModel  # type: ignore

            if on_progress:
                on_progress(35, f"Loading Faster-Whisper ({settings.WHISPER_MODEL_SIZE})...")

            model = WhisperModel(settings.WHISPER_MODEL_SIZE, device="cpu", compute_type="int8")

            if on_progress:
                on_progress(55, "Running speech recognition & word alignment...")

            # Read 16 kHz mono PCM WAV directly via stdlib wave + numpy to bypass PyAV open() version mismatch
            with wave.open(str(audio_wav_path), "rb") as wf:
                raw_pcm = wf.readframes(wf.getnframes())
            audio_np = np.frombuffer(raw_pcm, dtype=np.int16).astype(np.float32) / 32768.0

            fw_segments, info = model.transcribe(
                audio_np,
                language=lang_arg,
                word_timestamps=True,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 350, "threshold": 0.45},
            )

            out_segments: list[dict[str, Any]] = []
            prev_end = 0.0
            speaker_idx = 1

            for idx, seg in enumerate(fw_segments):
                start_s = round(float(seg.start), 2)
                end_s = round(float(seg.end), 2)
                # Turn-gap speaker heuristic across pauses > 1.25s
                if idx > 0 and (start_s - prev_end) > 1.25:
                    speaker_idx = 2 if speaker_idx == 1 else 1
                prev_end = end_s

                out_segments.append(
                    {
                        "id": f"seg-{idx + 1}",
                        "start": start_s,
                        "end": end_s,
                        "text": seg.text.strip(),
                        "speaker": f"Speaker {speaker_idx}",
                        "language": info.language,
                        "words": [
                            {
                                "word": w.word.strip(),
                                "start": round(float(w.start), 2),
                                "end": round(float(w.end), 2),
                                "probability": round(float(getattr(w, "probability", 1.0)), 2),
                            }
                            for w in (seg.words or [])
                            if w.word.strip()
                        ],
                    }
                )

            return {
                "provider": f"faster_whisper:{settings.WHISPER_MODEL_SIZE}",
                "language": info.language or (lang_arg or "unknown"),
                "language_probability": round(float(getattr(info, "language_probability", 0.0)), 3),
                "segments": out_segments,
                "model_limitations": TAMIL_AND_MIXED_LIMITATION_NOTE,
            }
        except ImportError:
            if not settings.OPENAI_API_KEY.strip():
                raise STTNotConfiguredError(
                    "faster-whisper is not installed and OPENAI_API_KEY is not configured."
                )

        # OpenAI Whisper API fallback if key configured
        with open(audio_wav_path, "rb") as fp:
            files = {"file": (audio_wav_path.name, fp, "audio/wav")}
            data = [
                ("model", settings.OPENAI_STT_MODEL),
                ("response_format", "verbose_json"),
                ("timestamp_granularities[]", "segment"),
                ("timestamp_granularities[]", "word"),
            ]
            if lang_arg:
                data.append(("language", lang_arg))
            with httpx.Client(timeout=120.0) as client:
                resp = client.post(
                    "https://api.openai.com/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY.strip()}"},
                    files=files,
                    data=data,
                )
            if resp.status_code >= 400:
                raise RuntimeError(f"OpenAI Whisper error ({resp.status_code}): {resp.text[:300]}")
            payload = resp.json()

        raw_segments = payload.get("segments") or []
        raw_words = payload.get("words") or []
        segments = [
            {
                "id": f"seg-{idx + 1}",
                "start": round(float(s.get("start", 0.0)), 2),
                "end": round(float(s.get("end", 0.0)), 2),
                "text": str(s.get("text", "")).strip(),
                "speaker": "Speaker 1",
                "words": [
                    w
                    for w in raw_words
                    if float(w.get("start", -1)) >= float(s.get("start", 0)) - 0.05
                    and float(w.get("end", 1e9)) <= float(s.get("end", 0)) + 0.05
                ],
            }
            for idx, s in enumerate(raw_segments)
        ]
        return {
            "provider": f"openai:{settings.OPENAI_STT_MODEL}",
            "language": payload.get("language") or (lang_arg or "en"),
            "language_probability": 1.0,
            "segments": segments,
            "model_limitations": TAMIL_AND_MIXED_LIMITATION_NOTE,
        }
