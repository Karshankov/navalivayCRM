<template>
  <div class="home-page customer-page-surface">
    <SmokeParticles :count="4" area="full" />

    <!-- Вход в профиль из navalivay-profile-comment.html: первая строка
         экрана. В обычном потоке — при прокрутке уходит
         вместе с контентом, ничего не закреплено. Открывает тот же
         /profile, что и прежняя кнопка в верхней панели. -->
    <div v-if="!wholesaleStore.isWholesale" class="profile-entry-section page-enter">
      <button
        type="button"
        class="nvl-profile-entry"
        aria-label="Открыть мой профиль"
        @click="openProfile"
      >
        <span class="nvl-profile-entry__avatar" aria-hidden="true">
          <img v-if="userStore.photoUrl" :src="userStore.photoUrl" alt="" />
          <template v-else>{{ profileInitial }}</template>
        </span>
        <span class="nvl-profile-entry__copy">
          <strong class="nvl-profile-entry__name">{{ userStore.displayName }}</strong>
          <span class="nvl-profile-entry__subtitle">Мои заказы и настройки</span>
        </span>
        <span class="nvl-profile-entry__action">Профиль ›</span>
      </button>
    </div>

    <div class="main-content-wrapper">
      <LotsCarousel
        v-if="!wholesaleStore.isWholesale && lotsStore.lots.length > 0"
        :lots="lotsStore.lots"
        class="rise"
        style="--i: 0"
        @select="lotsStore.openLotBuilder($event)"
      />

      <!-- Плитки «Избранное» / «Часто покупают» над категориями -->
      <section
        v-if="!wholesaleStore.isWholesale"
        class="home-shortcuts-section rise"
        style="--i: 0"
        aria-label="Быстрые разделы"
      >
        <HomeShortcuts />
      </section>

      <section v-if="wholesaleStore.isWholesale" class="px-4 pt-4">
        <div class="wholesale-mode-card">
          <p class="wholesale-mode-kicker">Оптовый режим</p>
          <p class="wholesale-mode-title">
            {{ wholesaleStore.wholesaleLabel }}
          </p>
          <p class="wholesale-mode-text">
            <template v-if="wholesaleStore.effectiveMinQuantity">
              Минимальное количество заказа -
              {{ wholesaleStore.effectiveMinQuantity }}
              {{ pluralPositions(wholesaleStore.effectiveMinQuantity) }}<span
                v-if="wholesaleStore.minOverride"
              > · персональный минимум</span>.
              <template v-if="remainingWholesaleMinimum > 0">
                Сейчас не хватает {{ remainingWholesaleMinimum }}
                {{ genitivePositions(remainingWholesaleMinimum) }}.
              </template>
              <template v-else>
                Минимум уже выполнен.
              </template>
            </template>
            <template v-else>
              Минимальная сумма заказа - {{ wholesaleStore.minOrderAmount.toFixed(0) }} BYN.
              <template v-if="remainingWholesaleMinimum > 0">
                Сейчас не хватает {{ remainingWholesaleMinimum.toFixed(2) }} BYN.
              </template>
              <template v-else>
                Минимум уже выполнен.
              </template>
            </template>
          </p>
        </div>
      </section>

      <section v-if="activeOrder && !cartStore.editingOrderId" class="active-order-section rise" style="--i: 1">
        <button class="active-order-banner" @click="router.push('/my-order')">
          <div class="active-order-copy">
            <span class="active-order-kicker">Активный заказ</span>
            <strong class="active-order-title">Заказ уже оформлен</strong>
            <span class="active-order-text">
              {{
                activeOrder.status === "in_progress"
                  ? "Он уже собран. Откройте заказ, чтобы посмотреть статус или отменить его."
                  : "Откройте заказ, чтобы изменить состав или посмотреть статус."
              }}
            </span>
          </div>
          <span class="active-order-action">Открыть</span>
        </button>
      </section>

      <!-- «Наш ассортимент» из демо: широкая витрина-картинка с
           3D-наклоном по касанию, дымом и дышащим LED; подпись
           снизу. Ведёт в жидкости (раздел по умолчанию). -->
      <section class="assortment-section rise" style="--i: 1" aria-label="Наш ассортимент">
        <button
          ref="assortmentRef"
          class="assortment"
          type="button"
          :style="{ '--tilt-x': tiltX, '--tilt-y': tiltY }"
          @click="openAssortment"
          @pointermove="handleAssortmentTilt"
          @pointerleave="resetAssortmentTilt"
        >
          <span class="assortment-picture">
            <span class="assortment-stage">
              <img
                class="assortment-art"
                src="/shortcuts/assortment-art.png"
                alt="Товары из шести категорий: жидкости, расходники, устройства, одноразки, снюс и кальянка"
                decoding="async"
              />
              <span class="hose-smoke" aria-hidden="true">
                <i></i><i></i><i></i><i></i><i></i>
              </span>
              <span class="pod-led" aria-hidden="true"></span>
            </span>
          </span>
          <span class="assortment__label">Наш ассортимент</span>
        </button>
      </section>

      <!-- Плитка отзывов из navalivay-reviews-3.html: сразу под
           подписью «Наш ассортимент». Оценка и количество — реальные,
           с сервера (общий поток одобренных отзывов по всем товарам).
           Нажатие открывает панель со списком отзывов. -->
      <section class="review-entry rise" style="--i: 2" aria-label="Нам доверяют">
        <button
          type="button"
          class="review-entry__wide"
          aria-label="Открыть отзывы клиентов"
          @click="reviewsPanelOpen = true"
        >
          <span class="review-entry__art-wrap">
            <img
              class="review-entry__art"
              src="/shortcuts/reviews-art.png"
              alt=""
              width="1280"
              height="1280"
              decoding="async"
            />
          </span>
          <span class="review-entry__copy">
            <h2 class="review-entry__title">Нам доверяют</h2>
            <span class="review-entry__score">
              <span class="review-entry__star" aria-hidden="true">★</span>
              {{ reviewsAverageLabel }}
              <span class="review-entry__sub">{{ reviewsCountLabel }}</span>
            </span>
            <span class="review-reward">
              <span class="reward-line">
                <span>Оставьте ещё <b>{{ reviewRewardRemainingLabel }}</b></span>
                <span class="reward-promise">
                  Начислим
                  <span class="reward-value">
                    {{ reviewRewardByn }} BYN кэшбэка
                    <img class="reward-coin" src="/shortcuts/reviews-coin.png" alt="" width="19" height="19" loading="lazy" decoding="async" />
                  </span>
                </span>
              </span>
            </span>
          </span>
          <span class="review-entry__arrow" aria-hidden="true">›</span>
        </button>

        <!-- Строка «Как вам …?»: показывается, только когда есть
             покупка без отзыва. Оценил — сервер перестаёт отдавать
             промпт, и строка исчезает вместе с возможностью нажать. -->
        <button
          v-if="reviewPrompt"
          type="button"
          class="quick-trigger"
          :aria-label="`Оценить покупку: ${reviewPromptTitle}`"
          @click="openReviewForm"
        >
          <span class="quick-trigger__photo" aria-hidden="true">
            <img
              v-if="reviewPromptImage && !reviewPromptImageBroken"
              :src="reviewPromptImage"
              alt=""
              @error="reviewPromptImageBroken = true"
            />
            <svg v-else viewBox="0 0 48 48">
              <rect x="8" y="7" width="32" height="34" rx="7" />
              <circle cx="18" cy="18" r="3" />
              <path d="m9 33 10-9 8 7 5-5 7 8" />
            </svg>
          </span>
          <span class="quick-trigger__copy">
            <span class="quick-trigger__line">Как вам {{ reviewPromptTitle }}?</span>
            <span class="animated-stars" aria-hidden="true">
              <i>★</i><i>★</i><i>★</i><i>★</i><i>★</i>
            </span>
          </span>
          <span class="quick-trigger__arrow" aria-hidden="true">›</span>
        </button>
      </section>

      <!-- Панель со списком отзывов: выезжает снизу, тянется за полоску
           и шапку, закрывается по маске, крестику, Escape и свайпу вниз. -->
      <ReviewsFeedPanel
        :open="reviewsPanelOpen"
        @close="reviewsPanelOpen = false"
      />

      <!-- Форма оценки покупки: открывается из строки «Как вам …?». -->
      <ReviewFormPanel
        :open="reviewFormOpen"
        :order-id="reviewPrompt?.order_id ?? null"
        :group-id="reviewPrompt?.group_id ?? null"
        :order-item-id="reviewPrompt?.order_item_id ?? null"
        :title="reviewPromptTitle"
        :image-url="reviewPromptImage"
        :has-next="pendingReviewCount > 1"
        :pending-count="pendingReviewCount"
        :optimistic="true"
        @close="reviewFormOpen = false"
        @submit-optimistic="handleOptimisticReviewSubmit"
        @submitted="handleReviewSubmitted"
        @submit-error="handleReviewSubmitError"
      />

      <LotAssortmentGuide
        :visible="lotsStore.showAssortmentGuide"
        :target-el="assortmentRef"
        @dismiss="lotsStore.dismissAssortmentGuide()"
        @open-assortment="openAssortment"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { onPageActivated, onPageDeactivated, scrollPageTo, usePageScroller } from "@/composables/usePage";
import { useRouter } from "vue-router";

import { useCatalogStore } from "@/stores/catalog";
import { useCartStore } from "@/stores/cart";
import { useWholesaleStore } from "@/stores/wholesale";
import { useFavoritesStore } from "@/stores/favorites";
import { useUserStore } from "@/stores/user";
import { useActiveOrderStore } from "@/stores/activeOrder";
import {
  useReviewsStore,
  type ReviewPrompt,
  type ReviewRewardProgress,
} from "@/stores/reviews";
import { useReviewsFeed } from "@/composables/useReviewsFeed";
import ReviewsFeedPanel from "@/components/reviews/ReviewsFeedPanel.vue";
import ReviewFormPanel from "@/components/reviews/ReviewFormPanel.vue";
import HomeShortcuts from "@/components/HomeShortcuts.vue";
import LotsCarousel from "@/components/lots/LotsCarousel.vue";
import LotAssortmentGuide from "@/components/lots/LotAssortmentGuide.vue";
import { useLotsStore } from "@/stores/lots";
import SmokeParticles from "@/components/SmokeParticles.vue";
import type { CustomerActiveOrder } from "@/utils/customerOrders";

const catalogStore = useCatalogStore();
const cartStore = useCartStore();
const wholesaleStore = useWholesaleStore();
const favoritesStore = useFavoritesStore();
const userStore = useUserStore();
const activeOrderStore = useActiveOrderStore();
const lotsStore = useLotsStore();
const reviewsStore = useReviewsStore();
const router = useRouter();
const activeOrder = computed<CustomerActiveOrder | null>(() =>
  cartStore.editingOrderId ? null : activeOrderStore.order,
);

/** Плитка отзывов и панель со списком: оценка и количество приходят
 *  с сервера, отдельного счётчика на клиенте нет. */
const {
  averageLabel: reviewsAverageLabel,
  countLabel: reviewsCountLabel,
  load: loadReviewsFeed,
} = useReviewsFeed();
const reviewsPanelOpen = ref(false);

/** Покупка без отзыва: строка «Как вам …?» показывается только при ней.
 *  Сервер сам решает, есть ли что оценивать (getReviewPromptForCustomer),
 *  поэтому после отправки отзыва промпт пропадает и строка исчезает.
 *  Состояние хранится в useReviewsStore и предзагружается на экране запуска. */
const reviewPrompt = computed<ReviewPrompt | null>({
  get: () => reviewsStore.prompt,
  set: (value) => {
    reviewsStore.prompt = value;
  },
});
const reviewPromptImageBroken = ref(false);
const reviewFormOpen = ref(false);
const reviewRewardRemaining = computed<number>({
  get: () => reviewsStore.rewardRemaining,
  set: (value) => {
    reviewsStore.rewardRemaining = value;
  },
});
const reviewRewardByn = computed<number>({
  get: () => reviewsStore.rewardByn,
  set: (value) => {
    reviewsStore.rewardByn = value;
  },
});
const inFlightReviewSubmits = ref(0);

const reviewRewardRemainingLabel = computed(() => {
  const n = reviewRewardRemaining.value;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} отзыв`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return `${n} отзыва`;
  return `${n} отзывов`;
});

function applyRewardProgress(progress?: ReviewRewardProgress | null) {
  reviewsStore.applyRewardProgress(progress);
}

/**
 * Название товара в строке. В макете это просто название линейки
 * («Как вам Catsville?»), поэтому основой берём группу.
 * Вкус добавляем, только когда он несёт смысл: у устройств и
 * картриджей variant_name — цвет или сопротивление («Black»,
 * «Xros 0.6 Ω»), и в названии он лишний.
 */
const reviewPromptTitle = computed(() => {
  const prompt = reviewPrompt.value;
  if (!prompt) return "";
  const group = (prompt.group_name || "").trim();
  const variant = (prompt.purchased_variant_name || "").trim();

  if (!group) return variant;
  if (!variant || variant === group) return group;

  // Цвет, сопротивление и прочие технические пометки не показываем, а конкретный вкус — оставляем.
  const technical = /[Ωω]|\d+\s*(мл|ml|мг|mg|w|вт|mm|мм)|^(black|white|blue|red|green|grey|gray|purple|pink|silver|gold|space|matte|classic|dark|light|teal|rose|pastel|flowing|carbon|mist|ss|titanium|stone)$/i;
  if (technical.test(variant)) return group;

  return `${group} — ${variant}`;
});

/** Обложка группы по тому же адресу, что и в списке отзывов. */
const reviewPromptImage = computed(() => {
  const groupId = reviewPrompt.value?.group_id;
  return groupId ? `/api/category-groups/${encodeURIComponent(groupId)}/cover` : null;
});

async function loadReviewPrompt() {
  const ok = await reviewsStore.fetchPrompt();
  if (ok) {
    reviewPromptImageBroken.value = false;
  }
}

function openReviewForm() {
  if (!reviewPrompt.value) return;
  reviewFormOpen.value = true;
}

/** Сколько покупок ещё ждёт оценки (с сервера). */
const pendingReviewCount = computed(() => Number(reviewPrompt.value?.pending_review_count || 0));

/** Отзыв отправлен: перечитываем промпт. Окно не закрываем — если
 *  есть следующая позиция, форма обновится на месте с затуханием.
 *  Если покупок больше нет, промпт придёт пустой, строка исчезнет,
 *  и окно закроется. */
function handleOptimisticReviewSubmit(payload?: Record<string, unknown>) {
  inFlightReviewSubmits.value += 1;
  reviewRewardRemaining.value =
    reviewRewardRemaining.value <= 1 ? reviewsStore.rewardTarget : reviewRewardRemaining.value - 1;

  const current = reviewPrompt.value;
  if (!current) {
    reviewFormOpen.value = false;
    return;
  }

  const submittedOrderId = String(payload?.order_id || current.order_id || "");
  const submittedItemId = payload?.order_item_id ? String(payload.order_item_id) : null;
  const submittedGroupId = String(payload?.group_id || current.group_id || "");

  const queue = Array.isArray(current.pending_items) ? [...current.pending_items] : [];
  const remainingQueue = queue.filter((item, idx) => {
    if (idx === 0) return false;
    if (submittedItemId && item.order_item_id) {
      return !(item.order_id === submittedOrderId && item.order_item_id === submittedItemId);
    }
    return !(item.order_id === submittedOrderId && item.group_id === submittedGroupId);
  });

  if (remainingQueue.length > 0) {
    const next = remainingQueue[0];
    reviewPrompt.value = {
      ...current,
      order_id: next.order_id,
      group_id: next.group_id,
      order_item_id: next.order_item_id ?? null,
      group_name: next.group_name ?? null,
      purchased_variant_name: next.purchased_variant_name ?? null,
      pending_review_count: Math.max(remainingQueue.length, Number(current.pending_review_count || 1) - 1),
      pending_items: remainingQueue,
    };
    reviewPromptImageBroken.value = false;
  } else {
    reviewPrompt.value = null;
    reviewFormOpen.value = false;
  }
}

async function handleReviewSubmitted(payload?: Record<string, unknown>) {
  inFlightReviewSubmits.value = Math.max(0, inFlightReviewSubmits.value - 1);
  const progress = payload?.reward_progress as ReviewRewardProgress | undefined;
  if (inFlightReviewSubmits.value === 0) {
    applyRewardProgress(progress);
  }
  if (payload?.cashback && userStore.profile) {
    userStore.profile = {
      ...userStore.profile,
      cashback: payload.cashback as typeof userStore.profile.cashback,
    };
  }
  if (progress?.just_awarded) {
    if (!payload?.cashback) {
      void userStore.fetchProfile();
    }
    window.dispatchEvent(
      new CustomEvent("app-toast", {
        detail: {
          message: `Начислено ${progress.reward_byn} BYN кэшбэка за ${progress.target} отзывов!`,
          type: "success",
        },
      }),
    );
  }
  if (inFlightReviewSubmits.value > 0) {
    return;
  }
  const nextPrompt = payload?.next_prompt as ReviewPrompt | undefined;
  if (nextPrompt && typeof nextPrompt === "object") {
    applyRewardProgress(nextPrompt.reward_progress);
    reviewPrompt.value = nextPrompt.show ? nextPrompt : null;
    reviewPromptImageBroken.value = false;
  } else {
    await loadReviewPrompt();
  }
  if (!reviewPrompt.value) {
    reviewFormOpen.value = false;
  }
}

function handleReviewSubmitError() {
  inFlightReviewSubmits.value = Math.max(0, inFlightReviewSubmits.value - 1);
  if (inFlightReviewSubmits.value === 0) {
    void loadReviewPrompt();
  }
}

/** Переход в профиль — тот же маршрут, что был у кнопки в верхней
 *  панели (goToProfile в TopCartBar.vue). Новый экран не заводим. */
function openProfile() {
  router.push("/profile");
}

/** Инициал для аватара, когда фото нет: первая буква имени, как «К»
 *  в макете. Пусто — если имя ещё не загрузилось. */
const profileInitial = computed(() => {
  const name = userStore.displayName?.trim() ?? "";
  return name ? name.charAt(0).toUpperCase() : "";
});

const remainingWholesaleMinimum = computed(() =>
  wholesaleStore.remainingToMinimum(cartStore.countableWholesaleUnits, cartStore.totalAmount),
);

function pluralPositions(value: number) {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return "позиция";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return "позиции";
  return "позиций";
}

// «Не хватает N …» — родительный падеж.
function genitivePositions(value: number) {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return "позиции";
  return "позиций";
}

/** «Наш ассортимент» всегда открывается в жидкости — раздел по
 *  умолчанию (slug реальной категории каталога); переключение
 *  категорий внутри — быстрая навигация. */
function openAssortment() {
  router.push({ name: "category", params: { slug: "zhidkosti" } });
}

/* ===== 3D-наклон витрины «Наш ассортимент» (по демо) =====
   Только для устройств с мышью (hover + fine pointer): телефон
   наклон по касанию не даёт, там работает пресс-анимация. */
const assortmentRef = ref<HTMLElement | null>(null);
const tiltX = ref("0deg");
const tiltY = ref("0deg");

const canTilt =
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function handleAssortmentTilt(event: PointerEvent) {
  if (!canTilt || !assortmentRef.value) return;
  const rect = assortmentRef.value.getBoundingClientRect();
  tiltX.value = `${((event.clientX - rect.left) / rect.width - 0.5) * 5}deg`;
  tiltY.value = `${-((event.clientY - rect.top) / rect.height - 0.5) * 3}deg`;
}

function resetAssortmentTilt() {
  tiltX.value = "0deg";
  tiltY.value = "0deg";
}

async function refreshHomeState() {
  if (!catalogStore.categories.length && !catalogStore.allProducts.length) {
    await catalogStore.initialize();
  }

  if (!cartStore.editingOrderId && activeOrderStore.status === "idle") {
    void activeOrderStore.refresh().catch((error) => {
      console.warn("[Home] Failed to fetch active order", error);
    });
  }
}

const pageScroller = usePageScroller();

function setHomeScrollLock(locked: boolean) {
  if (typeof document === "undefined") return;
  if (locked) {
    scrollPageTo(pageScroller, 0);
  }
}

onMounted(async () => {
  setHomeScrollLock(true);
  await refreshHomeState();

  // Оценка, количество отзывов и строка «Как вам …?» предзагружаются на экране
  // запуска через /api/bootstrap. Догружаем здесь только если стор ещё пуст.
  if (!reviewsStore.feedLoaded) {
    void loadReviewsFeed();
  }
  if (!reviewsStore.promptLoaded) {
    void loadReviewPrompt();
  }

  // Избранное грузим один раз за сессию: сердечки и страница берут из стора.
  if (!favoritesStore.isLoaded) {
    void favoritesStore.fetchFavorites();
  }

  // Персональный минимум мог смениться админом среди сессии.
  if (wholesaleStore.isWholesale) {
    void wholesaleStore.refreshEffectiveMinimum();
  } else {
    void lotsStore.fetchLots();
  }

  if (window.Telegram?.WebApp) {
    window.Telegram.WebApp.ready();
  }
});

onPageActivated(() => {
  setHomeScrollLock(true);
  if (!cartStore.editingOrderId) {
    void activeOrderStore.refresh({ maxAgeMs: 15_000 }).catch(() => {});
  }
  void loadReviewPrompt();
  if (!wholesaleStore.isWholesale) {
    void lotsStore.fetchLots(true);
  }
});

onPageDeactivated(() => {
  setHomeScrollLock(false);
});

onBeforeUnmount(() => {
  setHomeScrollLock(false);
});
</script>

<style scoped>
/* ===== Плитка отзывов (navalivay-reviews-3.html) =====
   Перенесены .review-entry, .quick-trigger, .animated-stars и их
   финальные значения из макета: размеры, шрифт Montserrat и
   анимация звёзд. Интерактив (переход, модалка, отправка) не
   переносился — это только визуальная часть. */
.review-entry {
  margin-top: 16px;
  overflow: hidden;
  border-radius: 21px;
  background: var(--customer-surface, #ffffff);
}

.review-entry__wide {
  display: flex;
  align-items: center;
  gap: 8px;
  /* Кнопка обязана занимать всю ширину карточки: без width она
     сжималась по содержимому, и стрелка вставала не под стрелкой
     нижней строки, а сразу после текста. */
  width: 100%;
  box-sizing: border-box;
  /* 125px — высота из макета для варианта с блоком вознаграждения;
     с прежними 98px текст вознаграждения сжимался. */
  min-height: 125px;
  padding: 7px 12px 7px 9px;
}

.review-entry__art-wrap {
  flex: none;
}

.review-entry__art {
  display: block;
  width: 80px;
  height: 80px;
  object-fit: contain;
}

.review-entry__copy {
  flex: 1;
  min-width: 0;
  font-family: "Montserrat", sans-serif;
}

.review-entry__title {
  /* text-align: left обязателен: h2 наследует центрирование от
     кнопки, и при её полной ширине заголовок уезжал в середину. */
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.2;
  text-align: left;
  color: #101114;
}

.review-entry__score {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 28px;
  font-weight: 650;
  line-height: 1;
  /* Разрядка снята: с -0.6px звёздочка съезжала влево и не совпадала
     с началом заголовка и строки вознаграждения. */
  color: #17191d;
}

.review-entry__star {
  font-family: Arial, sans-serif;
  font-size: 28px;
  font-weight: 400;
  line-height: 1;
  letter-spacing: 0;
  color: #d42a20;
}

.review-entry__sub {
  align-self: center;
  margin: 0 0 0 1px;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.25;
  color: #626873;
}

/* ===== Вознаграждение за отзывы =====
   Перенесено из макета: «Оставьте ещё N отзывов» и обещание кэшбэка
   с иконкой монеты. Пока это визуальный пример — начисление не
   подключено, числа статичны, как в макете. */
.review-reward {
  display: block;
  margin-top: 9px;
}

.review-reward .reward-line {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  font-size: 10px;
  line-height: 1.45;
  /* Разрядка снята: с -0.2px строка «Оставьте ещё» начиналась левее
     заголовка и блок читался со сбитым левым краем. */
  color: #818691;
}

.reward-line b {
  font-weight: 600;
  color: #555b65;
}

.reward-promise {
  display: flex;
  align-items: center;
  gap: 4px;
  color: #818691;
}

.reward-value {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  white-space: nowrap;
  color: #1683ef;
}

.reward-coin {
  display: block;
  flex: none;
  align-self: center;
  width: 19px;
  height: 19px;
  margin: 0;
  object-fit: contain;
  transform: translateY(-1px);
}

.review-entry__arrow {
  flex: none;
  /* Прижата к правому краю строки — на одной вертикали со стрелкой
     нижнего блока «Как вам …». */
  margin-left: auto;
  font-size: 28px;
  line-height: 1;
  color: #656b75;
}

/* Нижняя строка «Как вам …?» со звёздами. */
.quick-trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  /* Кнопка обязана занимать всю ширину карточки: без width она
     сжималась по содержимому, и стрелка вставала сразу за текстом,
     а не у правого края. */
  width: 100%;
  box-sizing: border-box;
  min-height: 70px;
  padding: 12px;
  border: 0;
  border-top: 1px solid #f0f1f5;
  background: transparent;
  font: inherit;
  text-align: left;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
  -webkit-tap-highlight-color: transparent;
}

.quick-trigger:active {
  background: #fafbfc;
}

.quick-trigger:focus-visible {
  outline: 2px solid #d02a23;
  outline-offset: -2px;
}

.quick-trigger__photo {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 39px;
  border: 1px solid #e9ebf0;
  border-radius: 9px;
  background: #f8f9fb;
  color: #c0c5ce;
}

.quick-trigger__photo svg {
  width: 26px;
  height: 26px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.quick-trigger__photo img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.quick-trigger__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.quick-trigger__line {
  font-family: "Montserrat", sans-serif;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.3px;
  white-space: nowrap;
  color: #101114;
}

.quick-trigger__arrow {
  flex: none;
  font-size: 25px;
  line-height: 1;
  color: #858b95;
}

/* Звёзды «приглашения»: поочерёдная волна, как в макете. */
.animated-stars {
  display: flex;
  gap: 4px;
}

.animated-stars i {
  display: block;
  font-style: normal;
  font-size: 20px;
  line-height: 1;
  color: #dce0e7;
  animation: star-invite 3.8s ease-in-out infinite;
}

.animated-stars i:nth-child(2) { animation-delay: 0.17s; }
.animated-stars i:nth-child(3) { animation-delay: 0.34s; }
.animated-stars i:nth-child(4) { animation-delay: 0.51s; }
.animated-stars i:nth-child(5) { animation-delay: 0.68s; }

@keyframes star-invite {
  0%, 8%, 82%, 100% {
    color: #dce0e7;
    transform: scale3d(1, 1, 1);
  }
  24%, 60% {
    color: #d72b21;
    transform: scale3d(1.06, 1.06, 1);
  }
}

@media (max-width: 350px) {
  .review-entry__wide {
    min-height: 125px;
    gap: 8px;
    padding: 6px 12px 6px 8px;
  }

  .review-reward .reward-line {
    font-size: 9px;
  }

  .review-reward {
    margin-top: 7px;
  }

  .review-entry__art {
    width: 62px;
    height: 68px;
  }

  .review-entry__title {
    font-size: 14px;
    margin-bottom: 7px;
  }

  .review-entry__score {
    font-size: 26px;
    gap: 5px;
  }

  .review-entry__star {
    font-size: 26px;
  }

  .review-entry__sub {
    font-size: 10.5px;
  }

  .review-entry__arrow {
    font-size: 26px;
  }

  .quick-trigger {
    gap: 6px;
    padding-inline: 10px;
  }

  .quick-trigger__photo {
    width: 28px;
    height: 34px;
  }

  .quick-trigger__line {
    font-size: 10.5px;
  }

  .quick-trigger__arrow {
    font-size: 21px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .animated-stars i {
    animation: none !important;
    color: #dce0e7;
  }
}
/* ===== /Плитка отзывов ===== */

/* ===== Вход в профиль =====
   Перенесено из navalivay-profile-component.html (BEGIN/END COMPONENT
   STYLES). Позиционирование обычное, position: static из исходника
   сохранён: строка не закрепляется и уходит при прокрутке.
   Обёртка задаёт боковые отступы и фон: строка стоит
   вне .main-content-wrapper, и без них прилипала бы к краям экрана. */
.home-page {
  height: calc(100dvh - max(var(--tg-content-safe-top, 0px), env(safe-area-inset-top, 0px)));
  max-height: calc(100dvh - max(var(--tg-content-safe-top, 0px), env(safe-area-inset-top, 0px)));
  overflow: hidden;
  overscroll-behavior: none;
  display: flex;
  flex-direction: column;
}

.profile-entry-section {
  position: relative;
  z-index: 10;
  flex-shrink: 0;
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  /* Верхний safe-area уже учтён в .app-shell: здесь оставляем только небольшой отступ от кнопок Telegram */
  padding: 4px 16px 0;
  box-sizing: border-box;
}
.nvl-profile-entry {
  display: flex;
  align-items: center;
  gap: 9px;
  position: static;
  width: 100%;
  min-width: 0;
  min-height: 56px;
  margin: 0;
  padding: 4px 0;
  box-sizing: border-box;
  border: 0;
  background: transparent;
  color: #080a0b;
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
  -webkit-tap-highlight-color: transparent;
}

.nvl-profile-entry__avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  overflow: hidden;
  box-sizing: border-box;
  border: 0;
  border-radius: 50%;
  background: #fff;
  color: #4a4c53;
  font-size: 19px;
  font-weight: 500;
}

.nvl-profile-entry__avatar img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.nvl-profile-entry__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.nvl-profile-entry__name {
  display: block;
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.5px;
  overflow-wrap: anywhere;
}

.nvl-profile-entry__subtitle {
  display: block;
  margin: 0;
  font-size: 10px;
  font-weight: 400;
  line-height: 1.25;
  color: #8d919b;
}

.nvl-profile-entry__action {
  display: block;
  flex: none;
  padding: 10px;
  border-radius: 25px;
  background: #fff;
  color: #080a0b;
  font-size: 11px;
  font-weight: 600;
  line-height: normal;
  white-space: nowrap;
}

.nvl-profile-entry:focus-visible {
  outline: 2px solid #c52019;
  outline-offset: 4px;
  border-radius: 12px;
}

@media (max-width: 350px) {
  .nvl-profile-entry__subtitle {
    font-size: 9px;
  }

  .nvl-profile-entry__action {
    padding: 9px 8px;
    font-size: 10px;
  }
}
/* ===== /Вход в профиль ===== */

.wholesale-mode-card {
  background: linear-gradient(145deg, #191919 0%, #363636 100%);
  border-radius: var(--customer-radius-card-small, 20px);
  padding: 18px 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: #ffffff;
}

.wholesale-mode-kicker {
  margin: 0;
  font-family: -apple-system, "SF Pro Display", sans-serif;
  font-size: 12px;
  line-height: 14px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.58);
}

.wholesale-mode-title {
  margin: 0;
  font-family: "Montserrat", sans-serif;
  font-weight: 700;
  font-size: 18px;
  line-height: 22px;
}

.wholesale-mode-text {
  margin: 0;
  font-family: -apple-system, "SF Pro Display", sans-serif;
  font-size: 14px;
  line-height: 19px;
  color: rgba(255, 255, 255, 0.78);
}

.active-order-section {
  padding: 12px 16px 0;
}

.active-order-banner {
  width: 100%;
  border: none;
  border-radius: var(--customer-radius-card, 24px);
  padding: 20px 20px 22px;
  background: var(--customer-red-gradient);
  color: #ffffff;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  text-align: left;
  cursor: pointer;
  box-shadow: 0 8px 16px rgba(97, 1, 0, 0.16);
}

.active-order-copy {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.active-order-kicker {
  font-family: -apple-system, "SF Pro Display", sans-serif;
  font-size: 12px;
  line-height: 14px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255, 227, 226, 0.78);
}

.active-order-title {
  font-family: "Montserrat", sans-serif;
  font-size: 18px;
  line-height: 22px;
  font-weight: 700;
}

.active-order-text {
  font-family: -apple-system, "SF Pro Display", sans-serif;
  font-size: 14px;
  line-height: 19px;
  color: #ffd8d7;
  max-width: 270px;
}

.active-order-action {
  flex-shrink: 0;
  min-width: 92px;
  min-height: 48px;
  padding: 0 18px;
  border-radius: var(--customer-radius-action, 18px);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--customer-surface, #ffffff);
  color: var(--customer-ink, #191919);
  font-family: "Montserrat", sans-serif;
  font-size: 14px;
  font-weight: 600;
}

/* ===== «Наш ассортимент» — витрина по демо navalivay-assortment =====
   Стили перенесены ДОСЛОВНО из демо (позиции дыма/LED отсчитываются
   от .assortment-stage с пропорцией 801/360 — совпадает с картинкой
   один в один, поэтому 31.3%/95% и 54.18%/59.17% точны). */
.assortment {
  display: block;
  width: 100%;
  padding: 0;
  background: none;
  border: 0;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  appearance: none;
}

.assortment:focus-visible {
  outline: 3px solid #ed0000;
  outline-offset: 3px;
}

.assortment:active .assortment-picture {
  filter: brightness(0.98);
}

.assortment-picture {
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  isolation: isolate;
  width: 100%;
  height: 122px;
  background: linear-gradient(150deg, #fff, #fcfcfd);
  border-radius: var(--customer-radius-card-small, 20px);
  overflow: hidden;
  perspective: 700px;
}

/* Мягкие красные рефлексы по углам (демо .assortment-picture:before). */
.assortment-picture::before {
  content: "";
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse at 15% 70%, rgba(248, 0, 0, 0.035), transparent 42%),
    radial-gradient(ellipse at 85% 50%, rgba(248, 0, 0, 0.03), transparent 42%);
  pointer-events: none;
}

/* Блик по витрине (демо product-sheen, тач-устройства). */
.assortment-picture::after {
  content: "";
  position: absolute;
  z-index: 2;
  inset: -30px auto -30px -80px;
  width: 65px;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(255, 255, 255, 0.05) 20%,
    rgba(255, 255, 255, 0.58) 50%,
    rgba(255, 255, 255, 0.05) 80%,
    transparent
  );
  transform: translate3d(-60px, 0, 0) skewX(-18deg);
  opacity: 0;
  pointer-events: none;
  will-change: transform, opacity;
  animation: product-sheen 6s cubic-bezier(0.3, 0.2, 0.5, 1) 0.5s infinite;
}

@keyframes product-sheen {
  0%,
  55% {
    opacity: 0;
    transform: translate3d(-60px, 0, 0) skewX(-18deg);
  }
  62% {
    opacity: 0.7;
  }
  87% {
    opacity: 0.7;
  }
  95%,
  100% {
    opacity: 0;
    transform: translate3d(560px, 0, 0) skewX(-18deg);
  }
}

/* Сцена с той же пропорцией, что и картинка (801/360): проценты
   дыма и LED отсюда совпадают с пикселями картинки. */
.assortment-stage {
  position: relative;
  display: block;
  flex: none;
  width: 249.2px;
  max-width: calc(100% - 12px);
  aspect-ratio: 801 / 360;
  transform: rotateY(var(--tilt-x, 0deg)) rotateX(var(--tilt-y, 0deg));
  transition: transform 0.4s ease;
  isolation: isolate;
}

.assortment-stage .assortment-art {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  position: relative;
  z-index: 1;
}

.assortment:active .assortment-stage {
  transform: scale3d(0.975, 0.975, 1);
  transition: transform 0.15s ease;
}

/* Дым из шланга кальяна — дословно из демо. */
.hose-smoke {
  position: absolute;
  left: 31.3%;
  top: 95%;
  width: 0;
  height: 0;
  z-index: 3;
  pointer-events: none;
}

.hose-smoke i {
  position: absolute;
  left: 0;
  top: -3px;
  width: 30px;
  height: 10px;
  border-radius: 50%;
  background: radial-gradient(
    ellipse,
    rgba(162, 166, 183, 0.87) 0%,
    rgba(184, 188, 202, 0.8) 25%,
    rgba(208, 211, 221, 0.47) 48%,
    transparent 76%
  );
  opacity: 0;
  transform-origin: left center;
  will-change: transform, opacity;
  animation: hose-drift 3s linear infinite;
}

.hose-smoke i:nth-child(2) { animation-delay: -0.6s; }
.hose-smoke i:nth-child(3) { animation-delay: -1.2s; }
.hose-smoke i:nth-child(4) { animation-delay: -1.8s; }
.hose-smoke i:nth-child(5) { animation-delay: -2.4s; }

@keyframes hose-drift {
  0% {
    opacity: 0;
    transform: translate3d(0, 0, 0) scale3d(0.3, 0.45, 1) rotate(-4deg);
  }
  15% {
    opacity: 0.8;
  }
  45% {
    opacity: 0.65;
    transform: translate3d(18px, -5px, 0) scale3d(1.1, 1, 1) rotate(-12deg);
  }
  75% {
    opacity: 0.3;
    transform: translate3d(34px, -16px, 0) scale3d(1.7, 1.7, 1) rotate(-20deg);
  }
  100% {
    opacity: 0;
    transform: translate3d(48px, -29px, 0) scale3d(2, 2.2, 1) rotate(-28deg);
  }
}

/* Дышащий LED на под-системе — дословно из демо. */
.pod-led {
  position: absolute;
  z-index: 4;
  left: 54.18%;
  top: 59.17%;
  transform: translate(-50%, -50%);
  width: 1%;
  height: 10.5%;
  border-radius: 999px;
  background: #fff4ee;
  box-shadow:
    0 0 3px 1px #fff1e6,
    0 0 6px 2px #ff2222,
    0 0 12px 5px rgba(255, 0, 0, 0.67),
    0 0 21px 7px rgba(255, 0, 0, 0.3);
  opacity: 0.65;
  pointer-events: none;
  will-change: opacity;
  animation: pod-breathe 3s ease-in-out infinite;
}

@keyframes pod-breathe {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}

/* Заголовок витрины — как подпись плитки «Баланс кэшбэка» на этой
   же главной (.home-shortcuts__label в HomeShortcuts.vue):
   Montserrat / 600, но на 10% крупнее её 12px — 13px.
   Раньше был Bebas Neue 26px. */
.assortment__label {
  display: block;
  font-family: "Montserrat", sans-serif;
  font-size: 13px;
  font-weight: 600;
  line-height: 16px;
  letter-spacing: 0.008em;
  margin-top: 9px;
  text-align: center;
  color: #000000;
}

/* Десктоп с мышью: наклон вместо блика (как в демо). */
@media (hover: hover) and (pointer: fine) {
  .assortment-picture::after {
    display: none;
    animation: none;
  }
}

@media (max-width: 350px) {
  .assortment-picture {
    height: 106px;
    border-radius: 18px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .assortment-picture::after {
    animation: none;
  }

  .hose-smoke {
    display: none;
  }

  .pod-led {
    animation: none;
    opacity: 0.6;
  }

  .assortment-stage {
    transition: none;
    transform: none !important;
  }
}
/* Main Content Wrapper: занимает оставшуюся высоту экрана под строкой профиля
   без переполнения и вертикальной прокрутки. */
.main-content-wrapper {
  max-width: 1280px;
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
  margin: 0 auto;
  padding: 8px 16px calc(16px + max(var(--tg-content-safe-bottom, 0px), env(safe-area-inset-bottom, 0px)));
  position: relative;
  z-index: 10;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.home-upcoming-hint {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  margin: 0 0 24px;
  padding: 18px 12px;
  box-sizing: border-box;
  border: 0;
  background: transparent;
  text-align: center;
  user-select: none;
}

.home-upcoming-hint__title {
  margin: 0;
  color: rgba(15, 23, 42, 0.56);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
}

.home-upcoming-hint__subtitle {
  margin: 0;
  max-width: 340px;
  color: rgba(15, 23, 42, 0.42);
  font-size: 12.5px;
  font-weight: 400;
  line-height: 1.45;
  letter-spacing: -0.005em;
}

@media (max-height: 740px) {
  .main-content-wrapper {
    padding-top: 4px;
    padding-bottom: calc(10px + max(var(--tg-content-safe-bottom, 0px), env(safe-area-inset-bottom, 0px)));
  }

  .home-upcoming-hint {
    margin-bottom: 14px;
    padding: 12px 10px;
    gap: 4px;
  }

  .home-upcoming-hint__title {
    font-size: 13.5px;
  }

  .home-upcoming-hint__subtitle {
    font-size: 12px;
  }

  .home-shortcuts-section :deep(.home-shortcuts) {
    margin-bottom: 12px;
  }

  .assortment-picture {
    height: 108px;
  }

  .review-entry {
    margin-top: 10px;
  }
}

.assortment-section {
  position: relative;
  min-height: 0;
  margin-top: 0;
  width: 100%;
  box-sizing: border-box;
}
</style>
