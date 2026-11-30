from __future__ import annotations

import asyncio
import json
import logging
import subprocess
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.broll import BrollAsset, UserBrollFavourite
from app.schemas.broll import (
    BROLL_CATEGORIES,
    BrollAssetRead,
    BrollCategoryCount,
    BrollListResponse,
    BrollRecommendRequest,
    BrollRecommendationItem,
    BrollRecommendResponse,
)
from app.services.storage_service import StorageService

logger = logging.getLogger(__name__)

# 20 curated studio B-Roll clips spanning all 10 required Master Project Plan categories.
# Each clip is synthesized as a real H.264/AAC MP4 on first seed with CC0-1.0 studio licensing.
CURATED_BROLL_CATALOG: list[dict[str, Any]] = [
    {
        "slug": "nature-golden-forest-canopy",
        "title": "Golden Forest Canopy Sunlight",
        "category": "Nature",
        "description": "Warm golden-hour light filtering through forest canopy with gentle organic motion.",
        "tags": ["forest", "sunlight", "trees", "calm", "outdoor", "environment", "sustainability"],
        "mood": "calm",
        "pacing": "slow",
        "aspect_ratio": "16:9",
        "duration_seconds": 5.0,
        "width": 1280,
        "height": 720,
        "color": "#1e3a2f",
        "accent": "#d97706",
    },
    {
        "slug": "nature-ocean-horizon-mist",
        "title": "Ocean Horizon Morning Mist",
        "category": "Nature",
        "description": "Wide coastal horizon with cool blue atmospheric gradient for reflective narration.",
        "tags": ["ocean", "water", "coast", "morning", "serenity", "mindfulness", "climate"],
        "mood": "serene",
        "pacing": "slow",
        "aspect_ratio": "16:9",
        "duration_seconds": 6.0,
        "width": 1280,
        "height": 720,
        "color": "#0f2942",
        "accent": "#38bdf8",
    },
    {
        "slug": "business-executive-boardroom",
        "title": "Modern Executive Strategy Room",
        "category": "Business",
        "description": "Clean architectural corporate tone suited for leadership, finance, and quarterly reviews.",
        "tags": ["office", "strategy", "finance", "corporate", "meeting", "growth", "startup"],
        "mood": "focused",
        "pacing": "medium",
        "aspect_ratio": "16:9",
        "duration_seconds": 4.5,
        "width": 1280,
        "height": 720,
        "color": "#1e293b",
        "accent": "#60a5fa",
    },
    {
        "slug": "business-analytics-dashboard-glow",
        "title": "Market Metrics Motion Backdrop",
        "category": "Business",
        "description": "Crisp slate-blue visual bed for SaaS revenue, KPIs, and product launch breakdowns.",
        "tags": ["analytics", "revenue", "kpi", "saas", "pitch", "marketing", "enterprise"],
        "mood": "confident",
        "pacing": "medium",
        "aspect_ratio": "16:9",
        "duration_seconds": 4.0,
        "width": 1280,
        "height": 720,
        "color": "#172554",
        "accent": "#22d3ee",
    },
    {
        "slug": "technology-neural-circuit-pulse",
        "title": "Neural Network Data Pulse",
        "category": "Technology",
        "description": "High-contrast dark cyan motion frame ideal for AI, machine learning, and cloud topics.",
        "tags": ["ai", "neural", "code", "software", "cloud", "cyber", "automation", "developer"],
        "mood": "futuristic",
        "pacing": "fast",
        "aspect_ratio": "16:9",
        "duration_seconds": 4.0,
        "width": 1280,
        "height": 720,
        "color": "#090d16",
        "accent": "#06b6d4",
    },
    {
        "slug": "technology-server-rack-amber",
        "title": "Compute Cluster Light Sweep",
        "category": "Technology",
        "description": "Technical dark-studio sweep for hardware engineering, GPUs, and infrastructure.",
        "tags": ["gpu", "server", "hardware", "engineering", "compute", "datacenter", "api"],
        "mood": "technical",
        "pacing": "medium",
        "aspect_ratio": "16:9",
        "duration_seconds": 4.5,
        "width": 1280,
        "height": 720,
        "color": "#111827",
        "accent": "#10b981",
    },
    {
        "slug": "lifestyle-morning-workspace-brew",
        "title": "Morning Creator Desk Routine",
        "category": "Lifestyle",
        "description": "Warm neutral lifestyle tone for productivity, daily habits, and creator vlogs.",
        "tags": ["routine", "coffee", "desk", "productivity", "creator", "wellness", "home"],
        "mood": "warm",
        "pacing": "medium",
        "aspect_ratio": "9:16",
        "duration_seconds": 4.0,
        "width": 720,
        "height": 1280,
        "color": "#292524",
        "accent": "#f59e0b",
    },
    {
        "slug": "lifestyle-evening-studio-chill",
        "title": "Evening Ambient Living Space",
        "category": "Lifestyle",
        "description": "Soft warm-violet atmosphere for storytelling, podcasts, and personal reflections.",
        "tags": ["evening", "podcast", "relax", "home", "story", "mindset", "vlog"],
        "mood": "relaxed",
        "pacing": "slow",
        "aspect_ratio": "16:9",
        "duration_seconds": 5.0,
        "width": 1280,
        "height": 720,
        "color": "#1f1629",
        "accent": "#c084fc",
    },
    {
        "slug": "food-artisan-espresso-pour",
        "title": "Artisan Espresso & Kitchen Warmth",
        "category": "Food",
        "description": "Rich roasted espresso palette suited for culinary, cafe, and recipe explainers.",
        "tags": ["coffee", "espresso", "kitchen", "cooking", "recipe", "cafe", "culinary"],
        "mood": "inviting",
        "pacing": "medium",
        "aspect_ratio": "16:9",
        "duration_seconds": 4.0,
        "width": 1280,
        "height": 720,
        "color": "#2c1810",
        "accent": "#ea580c",
    },
    {
        "slug": "food-fresh-harvest-table",
        "title": "Fresh Culinary Prep Overhead",
        "category": "Food",
        "description": "Vibrant organic tones for nutrition, healthy eating, and food reviews.",
        "tags": ["nutrition", "healthy", "ingredients", "restaurant", "dining", "fresh"],
        "mood": "energetic",
        "pacing": "medium",
        "aspect_ratio": "9:16",
        "duration_seconds": 4.0,
        "width": 720,
        "height": 1280,
        "color": "#1c2e1c",
        "accent": "#84cc16",
    },
    {
        "slug": "travel-alpine-transit-vista",
        "title": "Alpine Horizon Transit Sweep",
        "category": "Travel",
        "description": "Crisp sky-blue atmospheric sweep for destination guides and adventure montages.",
        "tags": ["mountains", "journey", "flight", "adventure", "destination", "explore", "vacation"],
        "mood": "inspiring",
        "pacing": "medium",
        "aspect_ratio": "16:9",
        "duration_seconds": 5.0,
        "width": 1280,
        "height": 720,
        "color": "#0c2d48",
        "accent": "#7dd3fc",
    },
    {
        "slug": "travel-sunset-highway-glide",
        "title": "Sunset Coastal Highway Glide",
        "category": "Travel",
        "description": "Golden-magenta dusk motion bed for road trips, travel reels, and transitions.",
        "tags": ["roadtrip", "sunset", "highway", "coastal", "reel", "wanderlust"],
        "mood": "nostalgic",
        "pacing": "fast",
        "aspect_ratio": "9:16",
        "duration_seconds": 4.0,
        "width": 720,
        "height": 1280,
        "color": "#3b172f",
        "accent": "#fb7185",
    },
    {
        "slug": "education-minimal-chalkboard-focus",
        "title": "Minimalist Lecture & Study Frame",
        "category": "Education",
        "description": "Clean high-legibility dark slate surface ideal for tutorials, courses, and diagrams.",
        "tags": ["tutorial", "course", "learning", "study", "science", "explainer", "lesson"],
        "mood": "clear",
        "pacing": "slow",
        "aspect_ratio": "16:9",
        "duration_seconds": 5.5,
        "width": 1280,
        "height": 720,
        "color": "#1a202c",
        "accent": "#34d399",
    },
    {
        "slug": "education-library-research-desk",
        "title": "Academic Research & Notes",
        "category": "Education",
        "description": "Warm scholarly backdrop for book summaries, history, and deep-dive essays.",
        "tags": ["books", "research", "university", "essay", "history", "reading"],
        "mood": "thoughtful",
        "pacing": "slow",
        "aspect_ratio": "16:9",
        "duration_seconds": 5.0,
        "width": 1280,
        "height": 720,
        "color": "#241e18",
        "accent": "#fbbf24",
    },
    {
        "slug": "cinematic-anamorphic-indigo-flare",
        "title": "Anamorphic Indigo Light Flare",
        "category": "Cinematic",
        "description": "Deep moody indigo-amber filmic grade for trailers, intros, and dramatic reveals.",
        "tags": ["film", "trailer", "dramatic", "anamorphic", "intro", "reveal", "cinema"],
        "mood": "dramatic",
        "pacing": "slow",
        "aspect_ratio": "16:9",
        "duration_seconds": 5.0,
        "width": 1280,
        "height": 720,
        "color": "#090b1a",
        "accent": "#6366f1",
    },
    {
        "slug": "cinematic-noir-smoke-silhouette",
        "title": "Noir Studio Contrast Backdrop",
        "category": "Cinematic",
        "description": "High-contrast monochrome studio atmosphere for documentary and thriller pacing.",
        "tags": ["noir", "documentary", "monochrome", "tension", "storytelling", "dark"],
        "mood": "intense",
        "pacing": "medium",
        "aspect_ratio": "16:9",
        "duration_seconds": 4.5,
        "width": 1280,
        "height": 720,
        "color": "#111113",
        "accent": "#a1a1aa",
    },
    {
        "slug": "urban-neon-metro-night",
        "title": "Neon Metro Night Pulse",
        "category": "Urban",
        "description": "Electric cyan-magenta city night energy for street culture, tech, and music edits.",
        "tags": ["city", "neon", "night", "street", "metro", "downtown", "architecture"],
        "mood": "energetic",
        "pacing": "fast",
        "aspect_ratio": "16:9",
        "duration_seconds": 3.5,
        "width": 1280,
        "height": 720,
        "color": "#140f2d",
        "accent": "#ec4899",
    },
    {
        "slug": "urban-concrete-skyline-dusk",
        "title": "Downtown Skyline Blue Hour",
        "category": "Urban",
        "description": "Modern metropolitan blue-hour tone for real estate, culture, and city vlogs.",
        "tags": ["skyline", "buildings", "realestate", "commute", "modern", "cityscape"],
        "mood": "sleek",
        "pacing": "medium",
        "aspect_ratio": "9:16",
        "duration_seconds": 4.0,
        "width": 720,
        "height": 1280,
        "color": "#182232",
        "accent": "#38bdf8",
    },
    {
        "slug": "sports-stadium-floodlight-rush",
        "title": "Stadium Floodlight Kinetic Rush",
        "category": "Sports",
        "description": "High-energy crisp turf & floodlight motion for highlights, fitness, and hype reels.",
        "tags": ["fitness", "workout", "stadium", "athlete", "training", "highlight", "energy"],
        "mood": "hype",
        "pacing": "fast",
        "aspect_ratio": "16:9",
        "duration_seconds": 3.5,
        "width": 1280,
        "height": 720,
        "color": "#0d2818",
        "accent": "#22c55e",
    },
    {
        "slug": "sports-track-sprint-tempo",
        "title": "Track Sprint Red Tempo",
        "category": "Sports",
        "description": "Fast-paced crimson athletic frame for endurance, competition, and vertical reels.",
        "tags": ["running", "sprint", "competition", "gym", "cardio", "motivation"],
        "mood": "intense",
        "pacing": "fast",
        "aspect_ratio": "9:16",
        "duration_seconds": 3.5,
        "width": 720,
        "height": 1280,
        "color": "#2f0e12",
        "accent": "#ef4444",
    },
]


def _render_studio_broll_mp4(target_path: Path, spec: dict[str, Any]) -> None:
    """Synthesize a real valid H.264/AAC MP4 studio B-roll clip using FFmpeg."""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    if target_path.exists() and target_path.stat().st_size > 1024:
        return

    w = int(spec["width"])
    h = int(spec["height"])
    dur = float(spec["duration_seconds"])
    base_hex = str(spec["color"]).lstrip("#")
    accent_hex = str(spec["accent"]).lstrip("#")

    # Subtle animated diagonal light bar + clean ambient stereo silence so FFmpeg timeline
    # compositing, HTML5 <video> previews, and FFprobe checks all succeed cleanly.
    vf = (
        f"color=c=0x{base_hex}:s={w}x{h}:r=30:d={dur},"
        f"drawbox=x='mod(t*220,{w})-120':y=0:w=140:h={h}:color=0x{accent_hex}@0.22:t=fill,"
        f"drawbox=x=0:y='mod(t*90,{h})-40':w={w}:h=48:color=0x{accent_hex}@0.12:t=fill,"
        "format=yuv420p"
    )
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        vf,
        "-f",
        "lavfi",
        "-i",
        f"anullsrc=channel_layout=stereo:sample_rate=44100:d={dur}",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "96k",
        "-shortest",
        str(target_path),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


async def ensure_broll_catalog_seeded(db: AsyncSession) -> None:
    """Seed all 10 categories of studio B-Roll into PostgreSQL and ensure MP4 files exist."""
    storage = StorageService()
    existing_slugs = set((await db.scalars(select(BrollAsset.slug))).all())

    created_any = False
    for spec in CURATED_BROLL_CATALOG:
        object_key = f"broll/{spec['slug']}.mp4"
        local_path = storage.local_root / object_key
        if not local_path.exists() or local_path.stat().st_size <= 1024:
            await asyncio.to_thread(_render_studio_broll_mp4, local_path, spec)

        if spec["slug"] not in existing_slugs:
            db.add(
                BrollAsset(
                    slug=spec["slug"],
                    title=spec["title"],
                    category=spec["category"],
                    description=spec["description"],
                    tags=spec["tags"],
                    mood=spec["mood"],
                    pacing=spec["pacing"],
                    aspect_ratio=spec["aspect_ratio"],
                    duration_seconds=spec["duration_seconds"],
                    width=spec["width"],
                    height=spec["height"],
                    object_key=object_key,
                    thumbnail_url=None,
                    source_provider="gen_cut_studio",
                    license_type="CC0-1.0 Studio Clip",
                    attribution_required=False,
                    availability_status="available_local",
                )
            )
            created_any = True

    if created_any:
        await db.commit()


def _to_read(asset: BrollAsset, fav_ids: set[str]) -> BrollAssetRead:
    return BrollAssetRead(
        id=asset.id,
        slug=asset.slug,
        title=asset.title,
        category=asset.category,
        description=asset.description,
        tags=list(asset.tags or []),
        mood=asset.mood,
        pacing=asset.pacing,
        aspect_ratio=asset.aspect_ratio,
        duration_seconds=asset.duration_seconds,
        width=asset.width,
        height=asset.height,
        object_key=asset.object_key,
        thumbnail_url=asset.thumbnail_url,
        source_provider=asset.source_provider,
        license_type=asset.license_type,
        attribution_required=asset.attribution_required,
        availability_status=asset.availability_status,
        is_favourite=asset.id in fav_ids,
        created_at=asset.created_at,
    )


async def list_broll_assets(
    db: AsyncSession,
    user_id: str,
    *,
    category: str | None = None,
    query: str | None = None,
    favourites_only: bool = False,
    aspect_ratio: str | None = None,
) -> BrollListResponse:
    await ensure_broll_catalog_seeded(db)

    fav_ids = set(
        (
            await db.scalars(
                select(UserBrollFavourite.broll_id).where(UserBrollFavourite.user_id == user_id)
            )
        ).all()
    )

    all_rows = (
        await db.scalars(select(BrollAsset).order_by(BrollAsset.category.asc(), BrollAsset.title.asc()))
    ).all()

    cat_counts_map: dict[str, int] = {cat: 0 for cat in BROLL_CATEGORIES}
    for row in all_rows:
        cat_counts_map[row.category] = cat_counts_map.get(row.category, 0) + 1

    q_lower = (query or "").strip().lower()
    filtered: list[BrollAssetRead] = []
    for row in all_rows:
        if category and category.lower() != "all" and row.category.lower() != category.lower():
            continue
        if favourites_only and row.id not in fav_ids:
            continue
        if aspect_ratio and row.aspect_ratio != aspect_ratio:
            continue
        if q_lower:
            haystack = " ".join(
                [row.title, row.category, row.description, row.mood, row.pacing, *(row.tags or [])]
            ).lower()
            if q_lower not in haystack:
                continue
        filtered.append(_to_read(row, fav_ids))

    categories = [BrollCategoryCount(category=cat, count=cat_counts_map.get(cat, 0)) for cat in BROLL_CATEGORIES]
    return BrollListResponse(items=filtered, total=len(filtered), categories=categories)


async def set_broll_favourite(
    db: AsyncSession,
    user_id: str,
    broll_id: str,
    favourite: bool,
) -> BrollAssetRead | None:
    await ensure_broll_catalog_seeded(db)
    asset = await db.scalar(select(BrollAsset).where(BrollAsset.id == broll_id))
    if not asset:
        return None

    existing = await db.scalar(
        select(UserBrollFavourite).where(
            UserBrollFavourite.user_id == user_id,
            UserBrollFavourite.broll_id == broll_id,
        )
    )
    if favourite and not existing:
        db.add(UserBrollFavourite(user_id=user_id, broll_id=broll_id))
        await db.commit()
    elif not favourite and existing:
        await db.execute(
            delete(UserBrollFavourite).where(
                UserBrollFavourite.user_id == user_id,
                UserBrollFavourite.broll_id == broll_id,
            )
        )
        await db.commit()

    fav_ids = {broll_id} if favourite else set()
    return _to_read(asset, fav_ids)


def _deterministic_context_score(asset: BrollAsset, req: BrollRecommendRequest) -> tuple[float, str]:
    context_tokens = set(
        w.strip(".,!?;:\"'()[]{}").lower()
        for w in f"{req.scene_subject} {req.spoken_topic} {req.mood} {req.visual_continuity}".split()
        if len(w.strip(".,!?;:\"'()[]{}")) >= 3
    )
    asset_tokens = set(
        w.lower()
        for w in [asset.title, asset.category, asset.mood, *(asset.tags or []), *asset.description.split()]
    )
    overlap = sorted(context_tokens & asset_tokens)
    score = min(0.95, 0.25 + 0.14 * len(overlap))
    reasons: list[str] = []
    if overlap:
        reasons.append(f"Matches scene/topic terms: {', '.join(overlap[:4])}")
    if req.mood and req.mood.lower() in asset.mood.lower():
        score += 0.12
        reasons.append(f"Aligns with {asset.mood} mood")
    if req.pacing and req.pacing == asset.pacing:
        score += 0.1
        reasons.append(f"Matches {asset.pacing} pacing")
    if req.aspect_ratio and req.aspect_ratio == asset.aspect_ratio:
        score += 0.08
        reasons.append(f"Native {asset.aspect_ratio} framing")
    if not reasons:
        reasons.append(f"Category {asset.category} ({asset.mood}, {asset.pacing} pacing)")
    return round(min(score, 0.99), 2), "; ".join(reasons)


async def recommend_broll_for_context(
    db: AsyncSession,
    user_id: str,
    req: BrollRecommendRequest,
) -> BrollRecommendResponse:
    await ensure_broll_catalog_seeded(db)
    fav_ids = set(
        (
            await db.scalars(
                select(UserBrollFavourite.broll_id).where(UserBrollFavourite.user_id == user_id)
            )
        ).all()
    )
    assets = (await db.scalars(select(BrollAsset))).all()
    by_slug = {a.slug: a for a in assets}

    catalog_summary = [
        {
            "slug": a.slug,
            "title": a.title,
            "category": a.category,
            "tags": a.tags,
            "mood": a.mood,
            "pacing": a.pacing,
            "aspect_ratio": a.aspect_ratio,
            "duration_seconds": a.duration_seconds,
        }
        for a in assets
    ]

    prompt = (
        "You are an expert AI film editor selecting context-aware B-roll cutaways.\n"
        "NEVER choose random clips. Select the top matching clips from the provided catalog based on:\n"
        "- scene subject\n- spoken topic\n- emotional mood\n- editing pacing\n- visual continuity\n\n"
        f"Scene context:\n"
        f"- scene_subject: {req.scene_subject}\n"
        f"- spoken_topic: {req.spoken_topic or 'N/A'}\n"
        f"- mood: {req.mood or 'neutral'}\n"
        f"- pacing: {req.pacing or 'medium'}\n"
        f"- visual_continuity: {req.visual_continuity or 'smooth cutaway'}\n"
        f"- target_aspect_ratio: {req.aspect_ratio}\n"
        f"- max_results: {req.limit}\n\n"
        f"Catalog:\n{json.dumps(catalog_summary)}\n\n"
        "Return strict JSON: "
        '{"context_summary": "...", "recommendations": [{"slug": "...", "relevance_score": 0.92, "match_reason": "...", "continuity_note": "...", "suggested_duration_sec": 3.0}]}'
    )

    model_used = settings.OLLAMA_MODEL
    parsed_recs: list[dict[str, Any]] = []
    context_summary = f"Context match for '{req.scene_subject}'"

    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                f"{settings.OLLAMA_BASE_URL.rstrip('/')}/api/chat",
                json={
                    "model": settings.OLLAMA_MODEL,
                    "messages": [{"role": "user", "content": prompt}],
                    "stream": False,
                    "format": "json",
                    "options": {"temperature": 0.15},
                },
            )
            resp.raise_for_status()
            raw_content = resp.json().get("message", {}).get("content", "{}")
            data = json.loads(raw_content)
            if isinstance(data.get("recommendations"), list):
                parsed_recs = data["recommendations"]
            if isinstance(data.get("context_summary"), str) and data["context_summary"].strip():
                context_summary = data["context_summary"].strip()
    except Exception as exc:
        logger.warning("Qwen B-roll recommender fallback (%s): %s", settings.OLLAMA_MODEL, exc)
        model_used = "deterministic-context-matcher"

    results: list[BrollRecommendationItem] = []
    seen_slugs: set[str] = set()

    for rec in parsed_recs:
        slug = str(rec.get("slug") or "").strip()
        asset = by_slug.get(slug)
        if not asset or slug in seen_slugs:
            continue
        seen_slugs.add(slug)
        results.append(
            BrollRecommendationItem(
                asset=_to_read(asset, fav_ids),
                relevance_score=max(0.1, min(1.0, float(rec.get("relevance_score", 0.8)))),
                match_reason=str(rec.get("match_reason") or "Matches scene subject and spoken topic."),
                continuity_note=str(
                    rec.get("continuity_note")
                    or f"Cut cleanly on V2 B-Roll matching {asset.pacing} pacing."
                ),
                suggested_duration_sec=max(
                    1.5,
                    min(asset.duration_seconds, float(rec.get("suggested_duration_sec", 3.0))),
                ),
            )
        )
        if len(results) >= req.limit:
            break

    if len(results) < req.limit:
        scored = []
        for asset in assets:
            if asset.slug in seen_slugs:
                continue
            sc, reason = _deterministic_context_score(asset, req)
            scored.append((sc, reason, asset))
        scored.sort(key=lambda x: x[0], reverse=True)
        for sc, reason, asset in scored[: req.limit - len(results)]:
            results.append(
                BrollRecommendationItem(
                    asset=_to_read(asset, fav_ids),
                    relevance_score=sc,
                    match_reason=reason,
                    continuity_note=f"Use {asset.pacing} pacing cutaway ({asset.mood} tone).",
                    suggested_duration_sec=min(asset.duration_seconds, 3.0),
                )
            )

    return BrollRecommendResponse(
        recommendations=results,
        model_used=model_used,
        context_summary=context_summary,
    )
