import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";

export const BROLL_CATEGORIES = [
  "Nature",
  "Business",
  "Technology",
  "Lifestyle",
  "Food",
  "Travel",
  "Education",
  "Cinematic",
  "Urban",
  "Sports",
] as const;

export interface BrollAssetItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  description: string;
  tags: string[];
  mood: string;
  pacing: string;
  aspect_ratio: string;
  duration_seconds: number;
  width: number;
  height: number;
  object_key: string;
  thumbnail_url?: string | null;
  source_provider: string;
  license_type: string;
  attribution_required: boolean;
  availability_status: string;
  is_favourite: boolean;
  created_at: string;
}

export interface BrollListResponse {
  items: BrollAssetItem[];
  total: number;
  categories: Array<{ category: string; count: number }>;
}

export interface BrollRecommendPayload {
  project_id?: string;
  scene_subject: string;
  spoken_topic?: string;
  mood?: string;
  pacing?: "slow" | "medium" | "fast" | "";
  visual_continuity?: string;
  aspect_ratio?: string;
  limit?: number;
}

export interface BrollRecommendation {
  asset: BrollAssetItem;
  relevance_score: number;
  match_reason: string;
  continuity_note: string;
  suggested_duration_sec: number;
}

export interface BrollRecommendResponse {
  recommendations: BrollRecommendation[];
  model_used: string;
  context_summary: string;
}

export const brollService = {
  list: (
    params?: {
      category?: string;
      q?: string;
      favourites_only?: boolean;
      aspect_ratio?: string;
    },
    token?: string | null
  ) => {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== "All") qs.set("category", params.category);
    if (params?.q) qs.set("q", params.q);
    if (params?.favourites_only) qs.set("favourites_only", "true");
    if (params?.aspect_ratio) qs.set("aspect_ratio", params.aspect_ratio);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiClient.get<BrollListResponse>(`${API_ENDPOINTS.broll.list}${suffix}`, {
      token: token && token !== "dev-mock-token" ? token : undefined,
    });
  },

  toggleFavourite: (id: string, nextFavourite: boolean, token?: string | null) => {
    const opts = { token: token && token !== "dev-mock-token" ? token : undefined };
    return nextFavourite
      ? apiClient.post<BrollAssetItem>(API_ENDPOINTS.broll.favourite(id), undefined, opts)
      : apiClient.delete<BrollAssetItem>(API_ENDPOINTS.broll.favourite(id), opts);
  },

  recommend: (payload: BrollRecommendPayload, token?: string | null) =>
    apiClient.post<BrollRecommendResponse>(API_ENDPOINTS.broll.recommend, payload, {
      token: token && token !== "dev-mock-token" ? token : undefined,
    }),
};
