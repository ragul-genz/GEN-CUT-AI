from typing import Any


class ShortsGeneratorService:
    """
    Identifies high-activity highlight clip candidates using real FFprobe duration,
    FFmpeg acoustic waveform peaks, silence speech windows, and optional transcript segments.
    """

    def suggest_shorts(
        self,
        *,
        duration_seconds: float,
        waveform: list[float],
        speech_segments: list[dict[str, float]],
        transcript_segments: list[dict[str, Any]] | None = None,
        aspect_ratio: str = "9:16",
        max_clips: int = 4,
    ) -> dict[str, Any]:
        dur = max(1.0, float(duration_seconds or 10.0))
        target_ratio = aspect_ratio if aspect_ratio in ("9:16", "16:9", "1:1", "4:5") else "9:16"
        candidates: list[dict[str, Any]] = []

        # 1. Prefer user/STT transcript segments if available (score all before slicing)
        if transcript_segments:
            for idx, seg in enumerate(transcript_segments, start=1):
                s_t = max(0.0, float(seg.get("start", 0.0)))
                e_t = min(dur, max(s_t + 1.0, float(seg.get("end", s_t + 5.0))))
                energy = self._window_energy(waveform, dur, s_t, e_t)
                candidates.append(
                    {
                        "id": f"short-{idx}",
                        "title": f"Speech Highlight #{idx}",
                        "start_sec": round(s_t, 2),
                        "end_sec": round(e_t, 2),
                        "duration_sec": round(e_t - s_t, 2),
                        "aspect_ratio": target_ratio,
                        "energy_score": energy,
                        "excerpt": str(seg.get("text") or "").strip()[:140],
                        "method": "Transcript + Acoustic Energy Alignment",
                    }
                )
        elif speech_segments:
            for idx, seg in enumerate(speech_segments, start=1):
                s_t = max(0.0, float(seg.get("start", 0.0)))
                e_t = min(dur, max(s_t + 1.0, float(seg.get("end", dur))))
                # Clamp short length cleanly (up to 45s per short)
                if e_t - s_t > 45.0:
                    e_t = s_t + 45.0
                energy = self._window_energy(waveform, dur, s_t, e_t)
                candidates.append(
                    {
                        "id": f"short-{idx}",
                        "title": f"Active Speech Clip #{idx}",
                        "start_sec": round(s_t, 2),
                        "end_sec": round(e_t, 2),
                        "duration_sec": round(e_t - s_t, 2),
                        "aspect_ratio": target_ratio,
                        "energy_score": energy,
                        "excerpt": f"Detected active audio window ({round(e_t - s_t, 1)}s)",
                        "method": "FFmpeg Silence-Filtered Speech Window + Waveform Energy",
                    }
                )
        else:
            # Slice source evenly by peak waveform buckets when continuous audio
            chunk_len = min(dur, max(2.0, round(dur / min(max_clips, 3), 2)))
            cursor = 0.0
            idx = 1
            while cursor < dur - 0.4 and len(candidates) < max_clips:
                end_t = min(dur, round(cursor + chunk_len, 2))
                energy = self._window_energy(waveform, dur, cursor, end_t)
                candidates.append(
                    {
                        "id": f"short-{idx}",
                        "title": f"Dynamic Segment #{idx}",
                        "start_sec": round(cursor, 2),
                        "end_sec": end_t,
                        "duration_sec": round(end_t - cursor, 2),
                        "aspect_ratio": target_ratio,
                        "energy_score": energy,
                        "excerpt": f"Auto-window from {round(cursor, 1)}s to {round(end_t, 1)}s",
                        "method": "Waveform Energy Peak Segmentation",
                    }
                )
                cursor = end_t
                idx += 1

        candidates.sort(key=lambda item: item["energy_score"], reverse=True)
        return {
            "aspect_ratio": target_ratio,
            "source_duration_seconds": round(dur, 2),
            "candidates": candidates[:max_clips],
        }

    @staticmethod
    def _window_energy(
        waveform: list[float], duration: float, start: float, end: float
    ) -> float:
        if not waveform or duration <= 0:
            return 0.5
        n = len(waveform)
        i0 = max(0, min(n - 1, int((start / duration) * n)))
        i1 = max(i0 + 1, min(n, int((end / duration) * n)))
        slice_vals = waveform[i0:i1]
        if not slice_vals:
            return 0.5
        return round(min(1.0, sum(slice_vals) / len(slice_vals)), 2)
