import { defineStore } from "pinia";
import { ref } from "vue";
import { withTelegramAuthHeaders } from "@/utils/telegramAuth";

export interface ReviewsFeedReviewer {
  display_name: string;
  photo_url: string | null;
  is_anonymous: boolean;
  is_viewer: boolean;
}

export interface ReviewsFeedItem {
  id: string;
  rating: number;
  body_text: string;
  group_id: string | null;
  group_name: string | null;
  product_image_url: string | null;
  purchased_variant_name: string | null;
  reviewer: ReviewsFeedReviewer;
  created_at: string;
  approved_at: string | null;
}

export interface ReviewsFeedResponse {
  review_count: number;
  average_rating: number | null;
  items: ReviewsFeedItem[];
}

export interface ReviewRewardProgress {
  target: number;
  reward_minor: number;
  reward_byn: number;
  submitted_count: number;
  remaining: number;
  just_awarded?: boolean;
  awarded_minor?: number;
}

export interface ReviewPromptPendingItem {
  order_id: string;
  order_number?: number;
  group_id: string;
  group_name?: string | null;
  purchased_variant_name?: string | null;
  order_item_id?: string | null;
}

export interface ReviewPrompt {
  show: boolean;
  reason: string;
  order_id?: string;
  group_id?: string;
  order_item_id?: string | null;
  group_name?: string | null;
  purchased_variant_name?: string | null;
  pending_review_count?: number;
  pending_items?: ReviewPromptPendingItem[];
  reward_progress?: ReviewRewardProgress;
}

export const useReviewsStore = defineStore("reviews", () => {
  const feedItems = ref<ReviewsFeedItem[]>([]);
  const reviewCount = ref(0);
  const averageRating = ref<number | null>(null);
  const feedLoaded = ref(false);

  const prompt = ref<ReviewPrompt | null>(null);
  const promptLoaded = ref(false);
  const rewardTarget = ref<number>(10);
  const rewardRemaining = ref<number>(10);
  const rewardByn = ref<number>(3);

  function applyFeedData(data: ReviewsFeedResponse) {
    reviewCount.value = Number(data.review_count || 0);
    averageRating.value =
      data.average_rating === null || data.average_rating === undefined
        ? null
        : Number(data.average_rating);
    feedItems.value = Array.isArray(data.items) ? data.items : [];
    feedLoaded.value = true;
  }

  function hydrateFeedFromBootstrap(data: unknown): boolean {
    if (!data || typeof data !== "object") return false;
    const candidate = data as Partial<ReviewsFeedResponse>;
    if (typeof candidate.review_count !== "number" || !Array.isArray(candidate.items)) {
      return false;
    }
    applyFeedData({
      review_count: candidate.review_count,
      average_rating: candidate.average_rating ?? null,
      items: candidate.items,
    });
    return true;
  }

  function applyRewardProgress(progress?: ReviewRewardProgress | null) {
    if (!progress || typeof progress !== "object") return;
    const target = Number(progress.target);
    if (Number.isFinite(target) && target >= 1) {
      rewardTarget.value = Math.round(target);
    }
    const rem = Number(progress.remaining);
    if (Number.isFinite(rem) && rem >= 1) {
      rewardRemaining.value = Math.round(rem);
    }
    const byn = Number(progress.reward_byn);
    if (Number.isFinite(byn) && byn > 0) {
      rewardByn.value = byn;
    }
  }

  function applyPromptData(data: ReviewPrompt) {
    applyRewardProgress(data.reward_progress);
    prompt.value = data.show ? data : null;
    promptLoaded.value = true;
  }

  function hydratePromptFromBootstrap(data: unknown): boolean {
    if (!data || typeof data !== "object") return false;
    const candidate = data as Partial<ReviewPrompt>;
    if (typeof candidate.show !== "boolean") return false;
    applyPromptData(candidate as ReviewPrompt);
    return true;
  }

  async function fetchFeed(options: { signal?: AbortSignal } = {}): Promise<boolean> {
    try {
      const response = await fetch("/api/reviews/feed?limit=20&offset=0", {
        headers: withTelegramAuthHeaders(),
        signal: options.signal,
      });
      if (!response.ok) return false;
      const data = (await response.json()) as ReviewsFeedResponse;
      applyFeedData(data);
      return true;
    } catch {
      return false;
    }
  }

  async function fetchPrompt(options: { signal?: AbortSignal } = {}): Promise<boolean> {
    try {
      const response = await fetch("/api/reviews/prompt", {
        headers: withTelegramAuthHeaders(),
        signal: options.signal,
      });
      if (!response.ok) {
        if (!promptLoaded.value) {
          prompt.value = null;
        }
        return false;
      }
      const data = (await response.json()) as ReviewPrompt;
      applyPromptData(data);
      return true;
    } catch {
      return false;
    }
  }

  return {
    feedItems,
    reviewCount,
    averageRating,
    feedLoaded,
    prompt,
    promptLoaded,
    rewardTarget,
    rewardRemaining,
    rewardByn,
    applyFeedData,
    hydrateFeedFromBootstrap,
    applyRewardProgress,
    applyPromptData,
    hydratePromptFromBootstrap,
    fetchFeed,
    fetchPrompt,
  };
});
