import base64
import json
import logging
import os
import subprocess
from pathlib import Path
from typing import Any

import httpx
from pydantic import ValidationError

from app.core.config import settings
from app.schemas.ai_edit_brain import (
    SHELL_INJECTION_PATTERN,
    AiModelStructuredPlan,
)
from app.services.ffmpeg_service import FFmpegService
from app.services.video_analysis_service import VideoAnalysisEngine

logger = logging.getLogger("gencut.ai_brain")


class LocalModelUnavailableError(RuntimeError):
    """Raised when Ollama is unreachable or no compatible local Qwen model is installed."""


class InvalidAIOutputError(ValueError):
    """Raised when raw LLM output violates strict schema, allowlist, or temporal bounds."""


def read_host_memory_gb() -> float:
    try:
        with open("/proc/meminfo", encoding="utf-8") as fp:
            for line in fp:
                if line.startswith("MemTotal:"):
                    kb = int(line.split()[1])
                    return round(kb / (1024 * 1024), 2)
    except Exception:
        pass
    return 0.0


def inspect_capabilities_sync() -> dict[str, Any]:
    """
    Live probe of Ollama server, installed Qwen text & vision models, and runtime hardware.
    Never assumes any model is pre-installed.
    """
    base_url = settings.OLLAMA_BASE_URL.rstrip("/")
    target_text = settings.OLLAMA_MODEL.strip()
    target_vision = settings.OLLAMA_VISION_MODEL.strip()
    ram_gb = read_host_memory_gb()
    cpu_cores = os.cpu_count() or 4

    try:
        with httpx.Client(timeout=3.0) as client:
            tags_resp = client.get(f"{base_url}/api/tags")
            ver_resp = client.get(f"{base_url}/api/version")
        if tags_resp.status_code != 200:
            cloud_model = (
                f"gemini:{settings.GEMINI_MODEL}"
                if settings.GEMINI_API_KEY.strip()
                else (f"groq:{settings.GROQ_MODEL}" if settings.GROQ_API_KEY.strip() else None)
            )
            return {
                "ollama_connected": bool(cloud_model),
                "base_url": base_url,
                "ollama_version": None,
                "installed_models": [cloud_model] if cloud_model else [],
                "selected_text_model": cloud_model,
                "selected_vision_model": None,
                "configured_text_model": target_text,
                "configured_vision_model": target_vision,
                "hardware": {"cpu_cores": cpu_cores, "container_ram_gb": ram_gb},
                "detail": (
                    f"Cloud Free AI Brain active ({cloud_model})."
                    if cloud_model
                    else f"Ollama returned HTTP {tags_resp.status_code}."
                ),
            }
        models = [
            str(m.get("name", ""))
            for m in (tags_resp.json().get("models") or [])
            if m.get("name")
        ]
        version = ver_resp.json().get("version") if ver_resp.status_code == 200 else None
    except Exception as exc:
        cloud_model = (
            f"gemini:{settings.GEMINI_MODEL}"
            if settings.GEMINI_API_KEY.strip()
            else (f"groq:{settings.GROQ_MODEL}" if settings.GROQ_API_KEY.strip() else None)
        )
        return {
            "ollama_connected": bool(cloud_model),
            "base_url": base_url,
            "ollama_version": None,
            "installed_models": [cloud_model] if cloud_model else [],
            "selected_text_model": cloud_model,
            "selected_vision_model": None,
            "configured_text_model": target_text,
            "configured_vision_model": target_vision,
            "hardware": {"cpu_cores": cpu_cores, "container_ram_gb": ram_gb},
            "detail": (
                f"Cloud Free AI Brain active ({cloud_model})."
                if cloud_model
                else (
                    f"Ollama unreachable at {base_url} ({exc}). "
                    f"Start Ollama and pull {target_text}, or set GEMINI_API_KEY / GROQ_API_KEY."
                )
            ),
        }

    def _match_model(preferred: str, candidates: list[str]) -> str | None:
        if not preferred:
            return None
        base_name = preferred.split(":")[0].lower()
        for m in candidates:
            if m.lower() == preferred.lower():
                return m
        for m in candidates:
            if m.split(":")[0].lower() == base_name:
                return m
        return None

    non_vision = [m for m in models if "-vl" not in m.lower() and "llava" not in m.lower()]
    vision_candidates = [
        m for m in models if "qwen3-vl" in m.lower() or "qwen2.5vl" in m.lower() or "-vl" in m.lower()
    ]

    selected_text = _match_model(target_text, non_vision) or next(
        (m for m in non_vision if "qwen" in m.lower()), None
    )
    selected_vision = _match_model(target_vision, vision_candidates) or (
        vision_candidates[0] if vision_candidates else None
    )

    detail_parts = []
    if selected_text:
        detail_parts.append(f"Text Brain: {selected_text}")
    else:
        detail_parts.append(f"Missing text model '{target_text}' (run: ollama pull {target_text})")

    if selected_vision:
        detail_parts.append(f"Vision Model: {selected_vision}")
    else:
        detail_parts.append(
            f"Vision model '{target_vision}' not installed (frame scene sampling will run metadata-only)"
        )

    return {
        "ollama_connected": True,
        "base_url": base_url,
        "ollama_version": version,
        "installed_models": models,
        "selected_text_model": selected_text,
        "selected_vision_model": selected_vision,
        "configured_text_model": target_text,
        "configured_vision_model": target_vision,
        "hardware": {"cpu_cores": cpu_cores, "container_ram_gb": ram_gb},
        "detail": " | ".join(detail_parts),
    }


def validate_and_parse_ai_json(
    raw_text: str,
    *,
    duration_seconds: float,
) -> AiModelStructuredPlan:
    """
    Strictly parse raw model output into AiModelStructuredPlan:
    - Strips accidental markdown code fences
    - Rejects shell injection strings, extra fields, non-allowlisted operations
    - Rejects inverted or out-of-range timestamps (> duration + tolerance)
    """
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`").strip()
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:].strip()

    if SHELL_INJECTION_PATTERN.search(cleaned):
        raise InvalidAIOutputError("Rejected AI response containing unsafe command/code syntax.")

    try:
        raw_obj = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise InvalidAIOutputError(f"Malformed JSON returned by model: {exc}") from exc

    if not isinstance(raw_obj, dict):
        raise InvalidAIOutputError("Top-level AI output must be a JSON object.")

    try:
        plan = AiModelStructuredPlan.model_validate(raw_obj)
    except ValidationError as exc:
        raise InvalidAIOutputError(f"Strict schema validation failed: {exc}") from exc

    max_allowed = max(1.0, float(duration_seconds or 0.0) + 0.75)

    for op in [*plan.operations, *plan.highlights]:
        if op.end_sec > max_allowed:
            raise InvalidAIOutputError(
                f"Operation '{op.id}' end_sec ({op.end_sec}) exceeds media duration ({duration_seconds:.2f}s)."
            )

    for sec in [*plan.hooks, *plan.sections]:
        if sec.end_sec > max_allowed:
            raise InvalidAIOutputError(
                f"Section '{sec.label}' end_sec ({sec.end_sec}) exceeds media duration ({duration_seconds:.2f}s)."
            )

    for clip in plan.clips:
        if clip.source_end_sec > max_allowed:
            raise InvalidAIOutputError(
                f"Clip '{clip.id}' source_end_sec ({clip.source_end_sec}) exceeds media duration ({duration_seconds:.2f}s)."
            )

    return plan


class AiEditingBrainService:
    """
    Step 9D AI Editing Brain powered locally by Ollama (Qwen + Qwen3-VL vision),
    combining Step 9B scenes, Step 9C Faster-Whisper transcripts & Silero VAD silence
    into validated, non-destructive multi-track editing plans and timeline JSON.
    """

    def __init__(self) -> None:
        self.ffmpeg = FFmpegService()
        self.video_engine = VideoAnalysisEngine()

    def sample_frames_sync(
        self,
        *,
        local_video_path: Path,
        duration_seconds: float,
        scenes: list[dict[str, Any]],
        output_dir: Path,
        object_key_prefix: str,
        max_frames: int = 4,
    ) -> list[dict[str, Any]]:
        if max_frames <= 0 or duration_seconds <= 0:
            return []

        output_dir.mkdir(parents=True, exist_ok=True)
        timestamps: list[float] = []
        if scenes:
            for sc in scenes[:max_frames]:
                s_t = float(sc.get("start_sec", 0.0))
                e_t = float(sc.get("end_sec", duration_seconds))
                mid = round(max(0.05, min(duration_seconds - 0.05, (s_t + e_t) / 2.0)), 2)
                if not any(abs(mid - prev) < 0.4 for prev in timestamps):
                    timestamps.append(mid)
        while len(timestamps) < max_frames:
            slot = len(timestamps) + 1
            t = round(min(max(0.05, duration_seconds * (slot / (max_frames + 1))), max(0.05, duration_seconds - 0.05)), 2)
            if not any(abs(t - prev) < 0.3 for prev in timestamps):
                timestamps.append(t)
            else:
                break

        frames: list[dict[str, Any]] = []
        for idx, ts in enumerate(sorted(timestamps)[:max_frames], start=1):
            fname = f"frame_{idx:02d}.jpg"
            out_file = output_dir / fname
            dims = self.video_engine._capture_frame_jpg(
                local_video_path, ts, out_file, target_width=640
            )
            if dims and out_file.exists():
                b64 = base64.b64encode(out_file.read_bytes()).decode("ascii")
                frames.append(
                    {
                        "index": idx,
                        "timestamp_sec": ts,
                        "object_key": f"{object_key_prefix}/{fname}",
                        "base64_jpeg": b64,
                    }
                )
        return frames

    def analyze_frames_with_vision_sync(
        self,
        *,
        frames: list[dict[str, Any]],
        vision_model: str,
        command: str,
    ) -> dict[str, Any]:
        if not frames or not vision_model:
            return {"vision_used": False, "observations": [], "subject_focus_x_percent": 50.0}

        base_url = settings.OLLAMA_BASE_URL.rstrip("/")
        prompt = (
            "You are inspecting sampled video frames for a professional video editor. "
            f"User request: {command}. "
            "Identify the primary subject focal point, scene mood, and B-roll cutaway opportunities. "
            "Return strict JSON ONLY with keys: "
            '{"visual_summary": str, "subject_focus_x_percent": number (0..100), '
            '"subject_focus_y_percent": number (0..100), '
            '"recommended_aspect_ratio": "16:9"|"9:16"|"1:1"|"4:5", '
            '"scene_tags": [str], "visual_hooks": [str], '
            '"broll_opportunities": [{"timestamp_sec": float, "topic": str, "visual_suggestion": str}], '
            '"observations": [{"frame_index": int, "timestamp_sec": float, "description": str, "interest_score": float (0..1)}]}'
        )
        images = [f["base64_jpeg"] for f in frames if f.get("base64_jpeg")]
        payload = {
            "model": vision_model,
            "stream": False,
            "think": False,
            "format": "json",
            "options": {"temperature": 0.1, "num_predict": 450},
            "messages": [{"role": "user", "content": prompt, "images": images}],
        }
        try:
            with httpx.Client(timeout=settings.OLLAMA_TIMEOUT_SECONDS) as client:
                resp = client.post(f"{base_url}/api/chat", json=payload)
            if resp.status_code != 200:
                return {"vision_used": False, "error": f"HTTP {resp.status_code}", "observations": []}
            content = str(resp.json().get("message", {}).get("content", "")).strip()
            parsed = json.loads(content)
            parsed["vision_used"] = True
            return parsed
        except Exception as exc:
            logger.warning("Vision model analysis failed gracefully: %s", exc)
            return {"vision_used": False, "error": str(exc), "observations": []}

    def run_qwen_planner_sync(
        self,
        *,
        text_model: str,
        command: str,
        mode: str,
        duration_seconds: float,
        metadata: dict[str, Any],
        scenes: list[dict[str, Any]],
        transcript_segments: list[dict[str, Any]],
        silence_data: dict[str, Any],
        vision_summary: dict[str, Any],
        requested_aspect_ratio: str | None = None,
        target_duration_sec: int | None = None,
        platform: str | None = None,
        beat_timestamps: list[float] | None = None,
        estimated_bpm: float = 0.0,
        reference_analysis: dict[str, Any] | None = None,
        project_instructions: dict[str, Any] | None = None,
    ) -> AiModelStructuredPlan:
        base_url = settings.OLLAMA_BASE_URL.rstrip("/")
        dur = max(0.5, round(float(duration_seconds or 10.0), 2))
        effective_short_dur = (
            round(min(float(target_duration_sec), dur), 2) if target_duration_sec else None
        )

        context_bundle = {
            "user_command": command,
            "mode": mode,
            "requested_aspect_ratio": requested_aspect_ratio,
            "target_short_duration_sec": effective_short_dur,
            "max_valid_timestamp_sec": dur,
            "target_platform": platform,
            "video_metadata": {
                "duration_seconds": dur,
                "width": metadata.get("width", 1280),
                "height": metadata.get("height", 720),
                "fps": metadata.get("fps", 30),
                "has_audio": metadata.get("has_audio", True),
            },
            "scenes": scenes[:20],
            "transcript_segments": [
                {
                    "start": s.get("start"),
                    "end": s.get("end"),
                    "speaker": s.get("speaker"),
                    "language": s.get("language"),
                    "text": s.get("text"),
                }
                for s in transcript_segments[:35]
            ],
            "silence_and_speech": {
                "speech_intervals": silence_data.get("speech_intervals", [])[:20],
                "silence_intervals": silence_data.get("silence_intervals", [])[:20],
                "pause_intervals": silence_data.get("pause_intervals", [])[:20],
            },
            "beat_sync": {
                "estimated_bpm": estimated_bpm,
                "beat_timestamps": (beat_timestamps or [])[:30],
            },
            "reference_editing_analysis": reference_analysis or {},
            "project_instructions": project_instructions or {},
            "vision_frame_analysis": vision_summary,
        }

        system_prompt = (
            "You are GEN CUT AI's local Editing Brain. Analyze transcript, scene quality scores, duplicate-shot flags, "
            "Silero VAD speech/silence, audio beat timestamps, reference editing style, and Qwen3-VL vision frames "
            "to output ONLY strict, valid JSON matching the exact schema below. NO markdown prose, NO extra top-level keys, NO shell commands.\n\n"
            "QUALITY & EDITING RULES:\n"
            "1. Best-shot & duplicate avoidance: Prefer scenes with higher shot_quality_score and skip is_duplicate=true shots.\n"
            "2. Dead-air removal: Trim out silence_intervals/pause_intervals >0.4s and keep speech_intervals.\n"
            "3. Beat sync & reference pacing: Align cut boundaries near beat_timestamps and honor reference_editing_analysis pacing when present.\n"
            "4. Smart reframe & B-roll: Set suggested_crop focus_x_percent/focus_y_percent from vision_frame_analysis, and emit broll clip suggestions on key topic shifts.\n"
            "5. Captions: Sync captions to transcript_segments.\n\n"
            "ALLOWLISTED operation_type values ONLY:\n"
            '["remove_silence","extract_highlight","create_short_30s","create_short_60s",'
            '"generate_tamil_captions","generate_english_captions","create_instagram_reel",'
            '"create_youtube_short","mark_important_moments","clean_professional_edit",'
            '"suggest_background_music","apply_crop_aspect","emphasize_captions","add_section_marker"]\n\n'
            "ALLOWLISTED clip.kind values ONLY: [\"main\",\"broll\",\"overlay\",\"text\",\"captions\",\"music\",\"voice\",\"sfx\"]\n"
            f"STRICT TEMPORAL RULE: Every start_sec >= 0, every end_sec > start_sec, and EVERY end_sec/source_end_sec MUST BE <= {dur} (actual source duration is {dur}s). "
            f"NEVER output 30.0 or 60.0 if {dur}s is shorter than 30s!\n"
            "EXACT JSON SCHEMA REQUIRED:\n"
            "{\n"
            '  "summary": "concise editing plan summary",\n'
            '  "overall_confidence": 0.0_to_1.0,\n'
            '  "suggested_crop": {"aspect_ratio":"16:9"|"9:16"|"1:1"|"4:5","focus_x_percent":50,"focus_y_percent":50,"scale_percent":100,"rationale":"why","confidence":0.9},\n'
            '  "operations": [{"id":"op-1","operation_type":"...","title":"...","description":"...","start_sec":0.0,"end_sec":'
            + f"{dur}"
            + ',"confidence":0.9,"params":{}}],\n'
            '  "clips": [{"id":"clip-ai-1","kind":"main","title":"...","source_start_sec":0.0,"source_end_sec":'
            + f"{dur}"
            + ',"timeline_start_sec":0.0,"duration_sec":'
            + f"{dur}"
            + ',"operation_type":"clean_professional_edit","subtitle_text":null,"confidence":0.9}],\n'
            '  "highlights": [{"id":"hl-1","operation_type":"extract_highlight","title":"...","description":"...","start_sec":0.0,"end_sec":'
            + f"{min(dur, 4.0)}"
            + ',"confidence":0.88,"params":{}}],\n'
            '  "hooks": [{"label":"Opening Hook","start_sec":0.0,"end_sec":'
            + f"{min(dur, 3.0)}"
            + ',"section_type":"hook","confidence":0.85}],\n'
            '  "sections": [{"label":"Main Section","start_sec":0.0,"end_sec":'
            + f"{dur}"
            + ',"section_type":"body","confidence":0.9}],\n'
            '  "captions": [{"start_sec":0.0,"end_sec":'
            + f"{min(dur, 3.0)}"
            + ',"text":"...","emphasis_words":["..."],"language":"auto","confidence":0.85}],\n'
            '  "music_placements": [{"start_sec":0.0,"end_sec":'
            + f"{dur}"
            + ',"mood":"Clean Modern Underscore","volume_percent":30,"duck_under_speech":true,"rationale":"...","confidence":0.8}]\n'
            "}"
        )

        messages: list[dict[str, str]] = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": json.dumps(context_bundle, ensure_ascii=False)},
        ]

        last_err = ""
        for attempt in range(2):
            raw_content = ""
            if text_model.startswith("gemini:") or (settings.GEMINI_API_KEY.strip() and not text_model):
                gem_key = settings.GEMINI_API_KEY.strip()
                gem_model = settings.GEMINI_MODEL.strip() or "gemini-2.5-flash"
                gem_url = f"https://generativelanguage.googleapis.com/v1beta/models/{gem_model}:generateContent?key={gem_key}"
                convo = "\n\n".join(f"[{m['role'].upper()}]\n{m['content']}" for m in messages[1:])
                with httpx.Client(timeout=60.0) as client:
                    resp = client.post(
                        gem_url,
                        json={
                            "systemInstruction": {"parts": [{"text": system_prompt}]},
                            "contents": [{"role": "user", "parts": [{"text": convo}]}],
                            "generationConfig": {"temperature": 0.15, "responseMimeType": "application/json"},
                        },
                    )
                if resp.status_code != 200:
                    raise LocalModelUnavailableError(f"Gemini returned HTTP {resp.status_code}: {resp.text[:250]}")
                raw_content = str(
                    resp.json().get("candidates", [{}])[0].get("content", {}).get("parts", [{}])[0].get("text", "")
                ).strip()
            elif text_model.startswith("groq:") or (settings.GROQ_API_KEY.strip() and not text_model):
                groq_key = settings.GROQ_API_KEY.strip()
                groq_model = settings.GROQ_MODEL.strip() or "llama-3.3-70b-versatile"
                with httpx.Client(timeout=45.0) as client:
                    resp = client.post(
                        "https://api.groq.com/openai/v1/chat/completions",
                        headers={"Authorization": f"Bearer {groq_key}"},
                        json={
                            "model": groq_model,
                            "temperature": 0.15,
                            "response_format": {"type": "json_object"},
                            "messages": messages,
                        },
                    )
                if resp.status_code != 200:
                    raise LocalModelUnavailableError(f"Groq returned HTTP {resp.status_code}: {resp.text[:250]}")
                raw_content = str(resp.json().get("choices", [{}])[0].get("message", {}).get("content", "")).strip()
            else:
                with httpx.Client(timeout=settings.OLLAMA_TIMEOUT_SECONDS) as client:
                    resp = client.post(
                        f"{base_url}/api/chat",
                        json={
                            "model": text_model,
                            "stream": False,
                            "format": "json",
                            "options": {"temperature": 0.15, "num_ctx": 4096},
                            "messages": messages,
                        },
                    )
                if resp.status_code != 200:
                    raise LocalModelUnavailableError(
                        f"Ollama returned HTTP {resp.status_code}: {resp.text[:250]}"
                    )
                raw_content = str(resp.json().get("message", {}).get("content", "")).strip()
            try:
                return validate_and_parse_ai_json(raw_content, duration_seconds=dur)
            except InvalidAIOutputError as exc:
                last_err = str(exc)
                if attempt == 0:
                    messages.append({"role": "assistant", "content": raw_content})
                    messages.append(
                        {
                            "role": "user",
                            "content": (
                                f"Your JSON failed strict schema validation: {last_err}. "
                                f"Fix ALL violations (all timestamps <= {dur}, use ONLY allowlisted operation_type and clip.kind, NO extra keys) and return ONLY valid JSON."
                            ),
                        }
                    )
        raise InvalidAIOutputError(f"Model failed strict validation after retry: {last_err}")

    def compile_timeline_json(
        self,
        *,
        plan: AiModelStructuredPlan,
        base_timeline: dict[str, Any],
        primary_object_key: str | None,
        source_duration: float,
        selected_operation_ids: list[str] | None = None,
        beat_timestamps: list[float] | None = None,
    ) -> dict[str, Any]:
        """
        Compile validated AI operations + clips into an immutable, non-destructive
        ProjectTimeline JSON document preserving raw source media paths.
        """
        next_doc = json.loads(json.dumps(base_timeline or {}))
        settings_block = dict(next_doc.get("settings") or {})
        tracks = list(next_doc.get("tracks") or [])
        existing_clips = list(next_doc.get("clips") or [])

        if not tracks:
            tracks = [
                {"id": "trk-main", "name": "V1 Main Footage", "kind": "main", "visible": True, "locked": False, "muted": False},
                {"id": "trk-broll", "name": "V2 B-Roll", "kind": "broll", "visible": True, "locked": False, "muted": False},
                {"id": "trk-overlay", "name": "V3 Overlay", "kind": "overlay", "visible": True, "locked": False, "muted": False},
                {"id": "trk-text", "name": "T1 Text", "kind": "text", "visible": True, "locked": False, "muted": False},
                {"id": "trk-captions", "name": "C1 Captions", "kind": "captions", "visible": True, "locked": False, "muted": False},
                {"id": "trk-music", "name": "A1 Music", "kind": "music", "visible": True, "locked": False, "muted": False},
                {"id": "trk-voice", "name": "A2 Voice", "kind": "voice", "visible": True, "locked": False, "muted": False},
                {"id": "trk-sfx", "name": "A3 SFX", "kind": "sfx", "visible": True, "locked": False, "muted": False},
            ]

        track_map = {t.get("kind"): t.get("id") for t in tracks if t.get("kind")}

        if plan.suggested_crop.aspect_ratio:
            settings_block["aspectRatio"] = plan.suggested_crop.aspect_ratio

        allowed_op_ids = set(selected_operation_ids) if selected_operation_ids else None
        active_ops = [
            op for op in plan.operations if allowed_op_ids is None or op.id in allowed_op_ids
        ]
        active_op_types = {op.operation_type for op in active_ops}

        def _resolve_broll_object_key(title: str, op_type: str) -> str:
            from app.services.broll_service import CURATED_BROLL_CATALOG, _render_studio_broll_mp4
            from app.services.storage_service import StorageService

            tokens = {
                w.strip(".,!?;:\"'()[]{}").lower()
                for w in f"{title} {op_type}".split()
                if len(w.strip(".,!?;:\"'()[]{}")) >= 3
            }
            best_spec = CURATED_BROLL_CATALOG[0]
            best_score = -1
            for spec in CURATED_BROLL_CATALOG:
                spec_tokens = {
                    w.lower()
                    for w in [spec["title"], spec["category"], spec["mood"], *(spec.get("tags") or [])]
                }
                score = len(tokens & spec_tokens)
                if score > best_score:
                    best_score = score
                    best_spec = spec

            obj_key = f"broll/{best_spec['slug']}.mp4"
            local_path = StorageService().local_root / obj_key
            if not local_path.exists():
                _render_studio_broll_mp4(local_path, best_spec)
            return obj_key

        compiled_clips: list[dict[str, Any]] = []
        cursor = 0.0
        for idx, c in enumerate(plan.clips, start=1):
            if allowed_op_ids is not None and c.operation_type not in active_op_types and idx > 1:
                continue
            track_id = track_map.get(c.kind, "trk-main")
            src_start = round(c.source_start_sec, 2)
            dur = round(max(0.25, c.duration_sec), 2)
            if c.kind == "main" and beat_timestamps and dur > 0.8:
                target_end = src_start + dur
                nearest = min(beat_timestamps, key=lambda b: abs(b - target_end))
                if abs(nearest - target_end) <= 0.18 and (nearest - src_start) >= 0.4 and nearest <= source_duration:
                    dur = round(nearest - src_start, 2)
            start_pos = round(c.timeline_start_sec, 2) if c.kind != "main" else round(cursor, 2)
            if c.kind == "main":
                cursor = round(cursor + dur, 2)

            scale_val = int(round(plan.suggested_crop.scale_percent)) if c.kind in ("main", "broll") else 100
            pos_x = round((plan.suggested_crop.focus_x_percent - 50.0) * 1.2, 1) if c.kind == "main" else 0
            pos_y = round((plan.suggested_crop.focus_y_percent - 50.0) * 1.2, 1) if c.kind == "main" else 0

            compiled_clips.append(
                {
                    "id": c.id,
                    "trackId": track_id,
                    "kind": c.kind,
                    "title": c.title,
                    "objectKey": (
                        primary_object_key
                        if c.kind in ("main", "voice")
                        else (_resolve_broll_object_key(c.title, c.operation_type) if c.kind == "broll" else None)
                    ),
                    "startSec": start_pos,
                    "trimInSec": src_start,
                    "durationSec": dur,
                    "sourceDurationSec": round(max(source_duration, c.source_end_sec), 2),
                    "positionX": pos_x,
                    "positionY": pos_y,
                    "scale": scale_val,
                    "rotation": 0,
                    "speed": 1,
                    "volume": 100,
                    "noiseReduction": "clean_professional_edit" in active_op_types or "remove_silence" in active_op_types,
                    "voiceClarity": "clean_professional_edit" in active_op_types,
                    "subtitleText": c.subtitle_text,
                    "color": {
                        "brightness": 100,
                        "contrast": 108 if "clean_professional_edit" in active_op_types else 100,
                        "saturation": 104 if "clean_professional_edit" in active_op_types else 100,
                        "warmth": 4 if "clean_professional_edit" in active_op_types else 0,
                        "lutPreset": "Neutral Rec.709",
                    },
                    "effects": [c.operation_type],
                    "transitionIn": {"type": "Cross Dissolve" if idx > 1 else "None", "durationSec": 0.25},
                    "transitionOut": {"type": "None", "durationSec": 0.25},
                }
            )

        # Include caption emphasis blocks if not already emitted inside clips
        has_captions_in_clips = any(cl["kind"] == "captions" for cl in compiled_clips)
        if not has_captions_in_clips and plan.captions:
            for c_idx, cap in enumerate(plan.captions, start=1):
                compiled_clips.append(
                    {
                        "id": f"clip-ai-cap-{c_idx}",
                        "trackId": track_map.get("captions", "trk-captions"),
                        "kind": "captions",
                        "title": cap.text[:28],
                        "startSec": round(cap.start_sec, 2),
                        "trimInSec": 0,
                        "durationSec": round(max(0.3, cap.end_sec - cap.start_sec), 2),
                        "sourceDurationSec": round(max(0.3, cap.end_sec - cap.start_sec), 2),
                        "positionX": 0,
                        "positionY": 0,
                        "scale": 100,
                        "rotation": 0,
                        "speed": 1,
                        "volume": 100,
                        "noiseReduction": False,
                        "voiceClarity": False,
                        "subtitleText": cap.text,
                        "color": {"brightness": 100, "contrast": 100, "saturation": 100, "warmth": 0, "lutPreset": "Neutral Rec.709"},
                        "effects": cap.emphasis_words,
                        "transitionIn": {"type": "None", "durationSec": 0.2},
                        "transitionOut": {"type": "None", "durationSec": 0.2},
                    }
                )

        # Include recommended music bed placement blocks
        if plan.music_placements and not any(cl["kind"] == "music" for cl in compiled_clips):
            for m_idx, mus in enumerate(plan.music_placements, start=1):
                compiled_clips.append(
                    {
                        "id": f"clip-ai-music-{m_idx}",
                        "trackId": track_map.get("music", "trk-music"),
                        "kind": "music",
                        "title": f"BGM: {mus.mood}",
                        "startSec": round(mus.start_sec, 2),
                        "trimInSec": 0,
                        "durationSec": round(max(0.5, mus.end_sec - mus.start_sec), 2),
                        "sourceDurationSec": round(max(0.5, mus.end_sec - mus.start_sec), 2),
                        "positionX": 0,
                        "positionY": 0,
                        "scale": 100,
                        "rotation": 0,
                        "speed": 1,
                        "volume": mus.volume_percent,
                        "noiseReduction": False,
                        "voiceClarity": False,
                        "color": {"brightness": 100, "contrast": 100, "saturation": 100, "warmth": 0, "lutPreset": "Neutral Rec.709"},
                        "effects": ["Duck Under Speech" if mus.duck_under_speech else "Background Bed"],
                        "transitionIn": {"type": "Cross Dissolve", "durationSec": 0.3},
                        "transitionOut": {"type": "Cross Dissolve", "durationSec": 0.3},
                    }
                )

        compiled_kinds = {cl["kind"] for cl in compiled_clips}
        preserved_other = [
            c
            for c in existing_clips
            if c.get("kind") not in compiled_kinds
        ]

        next_doc["settings"] = settings_block
        next_doc["tracks"] = tracks
        next_doc["clips"] = compiled_clips + preserved_other
        return next_doc
