<script setup lang="ts">
import { RouterView, useRoute, useRouter } from "vue-router";
import { computed, defineAsyncComponent, onMounted, onBeforeUnmount, ref, watch, nextTick } from "vue";
import BetaBadge from "@/components/BetaBadge.vue";
import RezonanceLaunch from "@/components/rezonance/RezonanceLaunch.vue";
import RezonanceWeatherPromo from "@/components/rezonance/RezonanceWeatherPromo.vue";
import RezonanceGesturesOnboarding from "@/components/rezonance/RezonanceGesturesOnboarding.vue";
import PageStack from "@/components/navigation/PageStack.vue";

const InviteFriendSheet = defineAsyncComponent(() => import("@/components/profile/InviteFriendSheet.vue"));
import LotCartSpotlight from "@/components/lots/LotCartSpotlight.vue";
const ToastNotification = defineAsyncComponent(() => import("@/components/ToastNotification.vue"));
const SnowfallOverlay = defineAsyncComponent(() => import("@/components/SnowfallOverlay.vue"));
import { useCustomerBlock } from "@/composables/useCustomerBlock";
import { CustomerProfileHttpError, useUserStore } from "@/stores/user";
import { useCatalogStore } from "@/stores/catalog";
import { useSettingsStore } from "@/stores/settings";
import { useActiveOrderStore } from "@/stores/activeOrder";
import { BAD_WEATHER_FEATURE_ENABLED } from "../../shared/feature-flags.js";
import { useCartStore } from "@/stores/cart";
import { useWholesaleStore } from "@/stores/wholesale";
import { useFavoritesStore } from "@/stores/favorites";
import { useReviewsStore } from "@/stores/reviews";
import { useLotsStore } from "@/stores/lots";
import { getTelegramInitData, withTelegramAuthHeaders } from "@/utils/telegramAuth";
import { shareReferralInvite } from "@/utils/referralShare";
import { isDevTelegramMockActive } from "@/utils/devTelegramMock";
import { loadTelegramWebAppSdk } from "@/utils/loadTelegramWebAppSdk";
import { releaseStartupAccess } from "@/utils/startupAccess";
import { topLevelViewKey } from "@/router/view-key";
import { useTelegramFullscreen } from "@/composables/useTelegramFullscreen";
import { applyThemeToDocument, setAdminThemeLock } from "@/composables/useTheme";
import {
  prefetchEssentialStorefrontChunks,
  prefetchRemainingStorefrontChunksIdle,
  preloadCriticalStorefrontImages,
  preloadRemainingCoversIdle,
  preloadSecondaryScreenData,
  scheduleIdleProductImagesPreload,
} from "@/utils/prefetchStorefront";

const KEEP_ALIVE_VIEWS = [
  "HomeView",
  "CategoryView",
  "FavoritesView",
  "ProfileView",
  "MyOrderView",
  "ProductView",
];

const route = useRoute();
const router = useRouter();
const leavingAdmin = ref(false);
const isAdminRoute = computed(() => !leavingAdmin.value && (route.path.startsWith("/admin") || ((route.matched?.length ?? 0) === 0 && window.location.pathname.startsWith("/admin"))));
watch(() => route.path, path => { if (!path.startsWith("/admin")) leavingAdmin.value = false; });
watch(isAdminRoute, (admin) => { setAdminThemeLock(admin); }, { immediate: true });
applyThemeToDocument();
const { initFullscreen } = useTelegramFullscreen();
const { currentBlock, isBlocked, applyBlockFromResponse, clearBlock } = useCustomerBlock();
const userStore = useUserStore();
const catalogStore = useCatalogStore();
const settingsStore = useSettingsStore();
const activeOrderStore = useActiveOrderStore();
const cartStore = useCartStore();
const wholesaleStore = useWholesaleStore();
const favoritesStore = useFavoritesStore();
const reviewsStore = useReviewsStore();
const lotsStore = useLotsStore();
type Screen = "pending" | "returning" | "referral" | "no-username" | "offline" | "blocked" | "link-exhausted" | "link-invalid";
const screen = ref<Screen>("pending");
const authError = ref("");
const firstName = ref<string | null>(null);
const username = ref("");
const busy = ref(false);
const errorVersion = ref(0);
const entered = ref(false);
const entering = ref(false);
const readyToEnter = ref(false);
const introSettled = ref(false);
const GESTURES_ONBOARDING_KEY = "gestures_v2";
const GESTURES_ONBOARDING_STORAGE_KEY = "rezonance_gestures_onboarding_seen_v2";
function readLocalGesturesOnboardingSeen(): boolean {
  try {
    return window.localStorage.getItem(GESTURES_ONBOARDING_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}
function writeLocalGesturesOnboardingSeen() {
  try {
    window.localStorage.setItem(GESTURES_ONBOARDING_STORAGE_KEY, "1");
  } catch {
    // ignore storage quota / private mode errors
  }
}
const gesturesOnboardingSeen = ref(readLocalGesturesOnboardingSeen());
const isAssortmentRoute = computed(() => route.path.startsWith("/category/"));
const shouldShowGesturesOnboarding = computed(() =>
  !isAdminRoute.value
  && isAssortmentRoute.value
  && entered.value
  && !gesturesOnboardingSeen.value,
);
function onGesturesOnboardingDone() {
  gesturesOnboardingSeen.value = true;
  writeLocalGesturesOnboardingSeen();
  void fetch("/api/onboarding/seen", {
    method: "POST",
    credentials: "include",
    headers: withTelegramAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ key: GESTURES_ONBOARDING_KEY }),
  }).catch(() => null);
}
const weatherPromoDismissed = ref(false);
const shouldShowWeatherPromo = computed(() =>
  BAD_WEATHER_FEATURE_ENABLED
  && !isAdminRoute.value
  && entered.value
  && !shouldShowGesturesOnboarding.value
  && !weatherPromoDismissed.value
  && Boolean(settingsStore.settings.bad_weather?.enabled)
  && (settingsStore.settings.bad_weather?.tiers?.length ?? 0) > 0,
);
const inviteSheetOpen = ref(false);
const inviteBusy = ref(false);
const inviteCannotReason = ref<string | null>(null);
const inviteNoOrderErrorVisible = ref(false);
const inviteNoOrderErrorKey = ref(0);
let inviteNoOrderErrorTimer: ReturnType<typeof window.setTimeout> | null = null;
function showInviteNoOrderError() {
  if (inviteNoOrderErrorTimer) {
    window.clearTimeout(inviteNoOrderErrorTimer);
    inviteNoOrderErrorTimer = null;
  }
  inviteNoOrderErrorKey.value += 1;
  inviteNoOrderErrorVisible.value = true;
  inviteNoOrderErrorTimer = window.setTimeout(() => {
    inviteNoOrderErrorVisible.value = false;
    inviteNoOrderErrorTimer = null;
  }, 4100);
}
const appToastMessage = ref("");
const appToastType = ref<"error" | "success" | "info">("info");
const appToastKey = ref(0);

function onAppToast(event: Event) {
  const detail = (event as CustomEvent<{ message?: string; type?: "error" | "success" | "info" }>).detail;
  if (!detail?.message) return;
  appToastMessage.value = detail.message;
  appToastType.value = detail.type ?? "info";
  appToastKey.value += 1;
}
let postEnterWarmupTimer: ReturnType<typeof window.setTimeout> | null = null;
const shouldMountStorefront = computed(() => isAdminRoute.value || entered.value || (readyToEnter.value && introSettled.value));
let generation = 0;
let controller: AbortController | null = null;

class AuthFailure extends Error {}
class BetaDeniedFailure extends Error { constructor(message?: string) { super(message || "Доступ к BETA-окружению ограничен списком тестировщиков."); } }
class EmergencyLockdownFailure extends Error { constructor(message?: string) { super(message || "Ведутся технические работы. Магазин временно недоступен."); } }
class BlockFailure extends Error { constructor(public block: { reason?: string | null; block_until?: string | null }) { super("blocked"); } }
async function request(path: string, init: RequestInit = {}, signal = controller?.signal) {
  const response = await fetch(path, { ...init, credentials: "include", cache: "no-store", signal, headers: withTelegramAuthHeaders(init.headers) });
  if (response.status === 401) throw new AuthFailure();
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== "object") throw new Error("Invalid response");
  if (response.status === 503 && data.error === "emergency_lockdown") throw new EmergencyLockdownFailure(data.message);
  if (response.status === 403 && data.error === "beta_access_denied") throw new BetaDeniedFailure(data.message);
  if (response.status === 403 && data.error === "customer_blocked") throw new BlockFailure(data.block || {});
  return { response, data };
}
function fail(error: unknown) {
  const errObj = error as { status?: number; data?: { error?: string; message?: string }; message?: string } | null;
  if (error instanceof BlockFailure) {
    applyBlockFromResponse(error.block);
    screen.value = "blocked";
  } else if (error instanceof CustomerProfileHttpError && error.status === 403 && (error.body as any)?.error === "customer_blocked") {
    applyBlockFromResponse((error.body as any)?.block || {});
    screen.value = "blocked";
  } else if (error instanceof EmergencyLockdownFailure || (errObj?.status === 503 && errObj?.data?.error === "emergency_lockdown")) {
    authError.value = errObj?.data?.message || errObj?.message || "Ведутся технические работы. Магазин временно недоступен.";
  } else if (error instanceof BetaDeniedFailure || (errObj?.status === 403 && errObj?.data?.error === "beta_access_denied")) {
    authError.value = errObj?.data?.message || errObj?.message || "Доступ к BETA-окружению ограничен списком тестировщиков.";
  } else if (
    error instanceof AuthFailure ||
    (error instanceof CustomerProfileHttpError && error.status === 401) ||
    errObj?.status === 401
  ) {
    authError.value = "Сессия Telegram устарела. Закройте и заново откройте магазин.";
  } else screen.value = "offline";
}
interface BootstrapPayload {
  access?: any;
  username?: any;
  profile?: any;
  settings?: any;
  catalogRevision?: string | null;
  activeOrder?: any;
  favorites?: Array<{ productId: string; variantId?: string | null }>;
  reviewsFeed?: any;
  reviewPrompt?: any;
  lots?: any[];
  onboarding?: any;
}

async function prepare(run: number, signal: AbortSignal, bootstrap?: BootstrapPayload | null) {
  const abort = new Promise<never>((_, reject) => {
    if (signal.aborted) reject(new Error("timeout"));
    else signal.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
  });

  const tasks: Array<Promise<unknown>> = [
    catalogStore.initialize({
      strict: true,
      signal,
      knownRevision: bootstrap?.catalogRevision ?? null,
    }),
  ];
  // Загружаем только Home + Category, чтобы не перегружать главный поток во время SVG-интро.
  void prefetchEssentialStorefrontChunks();

  const profileHydrated =
    bootstrap?.profile && typeof userStore.hydrateFromBootstrap === "function"
      ? userStore.hydrateFromBootstrap(bootstrap.profile)
      : false;
  if (!profileHydrated) {
    tasks.push(userStore.fetchProfile(undefined, { strict: true, signal }));
  }

  if (bootstrap?.onboarding?.gestures_seen === true) {
    gesturesOnboardingSeen.value = true;
    writeLocalGesturesOnboardingSeen();
  }

  const settingsHydrated =
    bootstrap?.settings && typeof settingsStore.hydrateFromBootstrap === "function"
      ? settingsStore.hydrateFromBootstrap(bootstrap.settings)
      : false;
  if (!settingsHydrated) {
    tasks.push(
      settingsStore.fetchSettings().then((result) => {
        if (!result || typeof result.telegram_bot_username !== "string") {
          throw new Error("settings unavailable");
        }
      }),
    );
  }

  if (bootstrap && "activeOrder" in bootstrap) {
    activeOrderStore.setOrder(bootstrap.activeOrder ?? null);
  } else {
    tasks.push(activeOrderStore.refresh({ force: true, signal }).catch(() => null));
  }

  if (bootstrap?.favorites && typeof favoritesStore.hydrateFromBootstrap === "function") {
    favoritesStore.hydrateFromBootstrap(bootstrap.favorites);
  }

  const reviewsFeedHydrated =
    bootstrap?.reviewsFeed && typeof reviewsStore.hydrateFeedFromBootstrap === "function"
      ? reviewsStore.hydrateFeedFromBootstrap(bootstrap.reviewsFeed)
      : false;
  if (!reviewsFeedHydrated) {
    tasks.push(reviewsStore.fetchFeed({ signal }).catch(() => false));
  }

  const reviewPromptHydrated =
    bootstrap?.reviewPrompt && typeof reviewsStore.hydratePromptFromBootstrap === "function"
      ? reviewsStore.hydratePromptFromBootstrap(bootstrap.reviewPrompt)
      : false;
  if (!reviewPromptHydrated) {
    tasks.push(reviewsStore.fetchPrompt({ signal }).catch(() => false));
  }

  const lotsHydrated =
    !wholesaleStore.isWholesale && Array.isArray(bootstrap?.lots)
      ? lotsStore.hydrateFromBootstrap(bootstrap.lots)
      : false;
  if (!lotsHydrated && !wholesaleStore.isWholesale) {
    tasks.push(lotsStore.fetchLots(true, { signal }).catch(() => []));
  }

  await Promise.race([Promise.all(tasks), abort]);
  if (signal.aborted || run !== generation) throw new Error("cancelled");
  // Во время интро греем только картинки главной, лотов, обложку товара для оценки и обложки первой категории в 2 потока.
  // Второстепенные данные, остальные чанки и обложки догружаются после входа.
  const reviewPromptCoverUrls =
    reviewsStore.prompt?.show && reviewsStore.prompt?.group_id
      ? [`/api/category-groups/${encodeURIComponent(reviewsStore.prompt.group_id)}/cover`]
      : [];
  const lotImageUrls = lotsStore.lots
    .map((lot) => lot.image_url)
    .filter((url): url is string => typeof url === "string" && url.length > 0);
  void preloadCriticalStorefrontImages(catalogStore.categories, [...lotImageUrls, ...reviewPromptCoverUrls]);
  releaseStartupAccess();
  await Promise.race([router.isReady(), abort]);
  if (signal.aborted || run !== generation) throw new Error("cancelled");
  readyToEnter.value = true;
  await nextTick();
  if (signal.aborted || run !== generation) throw new Error("cancelled");
}
function validAccess(s: any) {
  return typeof s?.enabled === "boolean" && typeof s.required === "boolean" && typeof s.blocked === "boolean" && typeof s.authorized === "boolean" && !(s.required && (!s.enabled || s.authorized || s.blocked)) && (!s.enabled || s.authorized || s.required || s.blocked);
}
function hasEditOrderStartParam(): boolean {
  if (typeof window === "undefined") return false;
  const tgParam = String(window.Telegram?.WebApp?.initDataUnsafe?.start_param || "").trim();
  if (tgParam === "edit_order" || tgParam.startsWith("edit_order_")) return true;
  try {
    const qs = new URLSearchParams(window.location.search);
    const urlParam = String(qs.get("startapp") || qs.get("tgWebAppStartParam") || "").trim();
    if (urlParam === "edit_order" || urlParam.startsWith("edit_order_")) return true;
  } catch {
    /* noop */
  }
  return false;
}

let pendingEditOrderDeepLink = hasEditOrderStartParam();

function hasReferralsStartParam(): boolean {
  if (typeof window === "undefined") return false;
  const tgParam = String(window.Telegram?.WebApp?.initDataUnsafe?.start_param || "").trim();
  if (tgParam === "referrals") return true;
  try {
    const qs = new URLSearchParams(window.location.search);
    const urlParam = String(qs.get("startapp") || qs.get("tgWebAppStartParam") || "").trim();
    if (urlParam === "referrals") return true;
  } catch {
    /* noop */
  }
  return false;
}

let pendingReferralsDeepLink = hasReferralsStartParam();

function hasBalanceStartParam(): boolean {
  if (typeof window === "undefined") return false;
  const tgParam = String(window.Telegram?.WebApp?.initDataUnsafe?.start_param || "").trim();
  if (tgParam === "balance") return true;
  try {
    const qs = new URLSearchParams(window.location.search);
    const urlParam = String(qs.get("startapp") || qs.get("tgWebAppStartParam") || "").trim();
    if (urlParam === "balance") return true;
  } catch {
    /* noop */
  }
  return false;
}

let pendingBalanceDeepLink = hasBalanceStartParam();

async function openActiveOrderInCheckoutEdit() {
  try {
    const order = activeOrderStore.order || (await activeOrderStore.refresh({ force: true }));
    if (order && order.can_edit) {
      if (order.is_wholesale) {
        wholesaleStore.applyOrderWholesaleContext({
          code: order.wholesale_code,
          secret: order.wholesale_secret,
          label: order.wholesale_tier_label,
          minOrderAmount: order.wholesale_min_amount,
          minQuantity: order.wholesale_min_quantity,
        });
      } else if (wholesaleStore.isWholesale) {
        wholesaleStore.clearContext();
      }
      cartStore.replaceItemsFromOrder(order.items);
      cartStore.startOrderEdit(order.id, {
        revision: order.audit_revision,
        originalItems: order.items,
        options: {
          deliveryType: order.delivery_type,
          paymentMethod: order.payment_type === "card" ? "card" : "cash",
          redeem: Number(order.cashback_redeemed_minor || 0) > 0,
        },
        reservedItems: order.stock_deducted ? order.items : [],
      });
      cartStore.syncItemPricesFromCatalog();
      await router.replace("/checkout");
      return;
    }
    await router.replace("/my-order");
  } catch (err) {
    console.warn("[App] Failed to open edit_order deep link:", err);
  }
}

function readReferralStartParam(): string {
  if (typeof window === "undefined") return "";
  const tgParam = String(window.Telegram?.WebApp?.initDataUnsafe?.start_param || "").trim();
  if (tgParam.startsWith("ref_")) return tgParam;
  try {
    const qs = new URLSearchParams(window.location.search);
    const urlParam = String(qs.get("startapp") || qs.get("tgWebAppStartParam") || "").trim();
    if (urlParam.startsWith("ref_")) return urlParam;
  } catch {
    /* noop */
  }
  return "";
}

async function refresh(recheckUsername = false) {
  const run = ++generation;
  controller?.abort();
  controller = new AbortController();
  const currentController = controller;
  const timeout = window.setTimeout(() => currentController.abort(), 15000);
  busy.value = true;
  authError.value = "";
  if (!recheckUsername) screen.value = "pending";
  try {
    await Promise.race([loadTelegramWebAppSdk(), new Promise<never>((_, reject) => setTimeout(() => reject(new Error("SDK timeout")), 12000))]);
    initFullscreen();
    if (run !== generation) return;
    currentController.signal.throwIfAborted();
    if (!getTelegramInitData() && !isDevTelegramMockActive()) throw new AuthFailure();
    const startParam = readReferralStartParam();
    const params = new URLSearchParams();
    if (startParam) params.set("start_param", startParam);
    if (recheckUsername) params.set("recheck", "1");
    const bootstrapQuery = params.toString();
    const bootstrapUrl = bootstrapQuery ? `/api/bootstrap?${bootstrapQuery}` : "/api/bootstrap";

    const { response, data } = await request(bootstrapUrl, {}, currentController.signal);
    if (run !== generation) return;
    currentController.signal.throwIfAborted();
    if (!response.ok) throw new Error("bootstrap unavailable");

    const status = data.access;
    if (!validAccess(status)) throw new Error("invalid status");
    if (status.blocked) throw new BlockFailure(status.block || { reason: "Авторизация не пройдена", block_until: null });

    const live = data.username;
    if (!live || live.status === "retry") throw new Error("username unavailable");
    if (
      !["confirmed", "missing"].includes(live.status) ||
      typeof live.hasUsername !== "boolean" ||
      (live.status === "confirmed" && (!live.hasUsername || typeof live.username !== "string" || !live.username)) ||
      (live.status === "missing" && live.hasUsername)
    ) {
      throw new Error("invalid username status");
    }

    if (data.settings && typeof settingsStore.hydrateFromBootstrap === "function") {
      settingsStore.hydrateFromBootstrap(data.settings);
    }

    firstName.value = status.first_name || null;
    username.value = live.username || "";
    clearBlock();
    if (!live.hasUsername) {
      if (recheckUsername) errorVersion.value++;
      screen.value = "no-username";
      return;
    }
    if (status.referral_link_status === "link_exhausted") {
      screen.value = "link-exhausted";
      return;
    }
    if (status.referral_link_status === "invalid_link" || status.referral_link_status === "program_disabled") {
      screen.value = "link-invalid";
      return;
    }
    if (status.enabled && status.required) { screen.value = "referral"; return; }
    await prepare(run, currentController.signal, data);
    if (run !== generation) return;
    screen.value = "returning";
    if (pendingEditOrderDeepLink || hasEditOrderStartParam()) {
      pendingEditOrderDeepLink = false;
      enter();
      void openActiveOrderInCheckoutEdit();
    } else if (pendingReferralsDeepLink || hasReferralsStartParam()) {
      pendingReferralsDeepLink = false;
      enter();
      void router.replace({ path: "/profile", query: { sheet: "referrals" } });
    } else if (pendingBalanceDeepLink || hasBalanceStartParam()) {
      pendingBalanceDeepLink = false;
      enter();
      void router.replace({ path: "/profile", query: { focus: "cashback" }, state: { focusCashback: true } });
    }
  } catch (error) {
    if (run === generation) fail(error);
  } finally {
    window.clearTimeout(timeout);
    if (run === generation) busy.value = false;
  }
}
async function authorize(inviter: string) {
  if (busy.value) return;
  busy.value = true;
  controller?.abort();
  controller = new AbortController();
  const currentController = controller;
  const run = ++generation;
  const timeout = window.setTimeout(() => currentController.abort(), 15000);
  try {
    const { response, data } = await request("/api/referral-authorization/authorize", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inviter_username: inviter }),
    });
    if (run !== generation || currentController.signal.aborted) return;
    if (response.status === 428) {
      if (data.error === "telegram_username_required") screen.value = "no-username";
      else screen.value = "offline";
      return;
    }
    if (response.status === 422) { errorVersion.value++; return; }
    if (!response.ok || data.success !== true || !validAccess(data) || data.blocked || (data.enabled && !data.authorized)) throw new Error("authorization unavailable");
    await prepare(run, currentController.signal);
    if (run === generation && !currentController.signal.aborted) enter();
  } catch (error) { if (run === generation) fail(error); }
  finally { window.clearTimeout(timeout); if (run === generation) busy.value = false; }
}
function startPostEnterWarmup() {
  if (postEnterWarmupTimer !== null) {
    window.clearTimeout(postEnterWarmupTimer);
    postEnterWarmupTimer = null;
  }
  const primaryCategoryId =
    catalogStore.categories.find((c) => c.slug === "zhidkosti")?.id ??
    catalogStore.categories[0]?.id ??
    null;
  prefetchRemainingStorefrontChunksIdle();
  preloadRemainingCoversIdle(catalogStore.categories);
  if (typeof preloadSecondaryScreenData === "function") {
    preloadSecondaryScreenData(catalogStore.categories, favoritesStore);
  }
  scheduleIdleProductImagesPreload(catalogStore.allProducts, primaryCategoryId);
}

function enter() {
  if (!readyToEnter.value) return;
  inviteSheetOpen.value = false;
  entered.value = true;
  const shouldAnimateEnter = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  entering.value = shouldAnimateEnter;
  releaseStartupAccess();
  // Запускаем фоновую догрузку после окончания 320-мс анимации входа, чтобы не мешать ей.
  if (shouldAnimateEnter) {
    postEnterWarmupTimer = window.setTimeout(startPostEnterWarmup, 380);
  } else {
    startPostEnterWarmup();
  }
}
const INVITE_FORBIDDEN_CODES = new Set([
  "program_disabled",
  "no_issued_order",
  "invite_banned",
  "customer_blocked",
]);

async function invite() {
  if (inviteBusy.value) return;
  inviteBusy.value = true;
  inviteCannotReason.value = null;
  try {
    const res = await userStore.createReferralInviteLink();
    if (res?.url) {
      shareReferralInvite(res);
      return;
    }
    inviteSheetOpen.value = true;
  } catch (err: any) {
    const code = err?.code;
    if (code === "no_issued_order") {
      showInviteNoOrderError();
      return;
    }
    if (typeof code === "string" && INVITE_FORBIDDEN_CODES.has(code)) {
      inviteCannotReason.value = code;
    }
    inviteSheetOpen.value = true;
  } finally {
    inviteBusy.value = false;
  }
}
watch(isBlocked, (blocked, previous) => { if (blocked) { entered.value = false; readyToEnter.value = false; screen.value = "blocked"; } else if (previous && screen.value === "blocked" && !busy.value) void refresh(); });
function onAuthorizationRequired() { if (route.path.startsWith("/admin")) leavingAdmin.value = true; entered.value = false; readyToEnter.value = false; void refresh(); }
const swipeBackEnabled = computed(() => !isAdminRoute.value && entered.value);

let catalogPollTimer: ReturnType<typeof window.setInterval> | null = null;
let lastWakeRevalidateAt = 0;

function revalidateOnWake() {
  if (isAdminRoute.value || !entered.value) return;
  if (typeof document !== "undefined" && document.hidden) return;
  const now = Date.now();
  if (now - lastWakeRevalidateAt < 5000) return;
  lastWakeRevalidateAt = now;
  void activeOrderStore.refresh({ force: true }).catch(() => {});
  if (typeof catalogStore.revalidateIfChanged === "function") {
    void catalogStore.revalidateIfChanged();
  }
}

onMounted(() => {
  window.addEventListener("referral-authorization-required", onAuthorizationRequired);
  window.addEventListener("app-toast", onAppToast);
  document.addEventListener("visibilitychange", revalidateOnWake);
  window.Telegram?.WebApp?.onEvent?.("activated", revalidateOnWake);
  catalogPollTimer = window.setInterval(() => {
    if (isAdminRoute.value || !entered.value || document.hidden) return;
    if (typeof catalogStore.revalidateIfChanged === "function") {
      void catalogStore.revalidateIfChanged();
    }
  }, 60_000);
  if (!isAdminRoute.value) {
    initFullscreen();
    // Начинаем предзагрузку только критичных чанков (Home + Category) сразу на 0-й мс,
    // чтобы не конкурировать с интро-анимацией RezonanceLaunch.
    void prefetchEssentialStorefrontChunks();
    void refresh();
  }
});
onBeforeUnmount(() => {
  generation++;
  controller?.abort();
  if (catalogPollTimer !== null) {
    window.clearInterval(catalogPollTimer);
    catalogPollTimer = null;
  }
  if (postEnterWarmupTimer !== null) {
    window.clearTimeout(postEnterWarmupTimer);
    postEnterWarmupTimer = null;
  }
  window.removeEventListener("referral-authorization-required", onAuthorizationRequired);
  window.removeEventListener("app-toast", onAppToast);
  document.removeEventListener("visibilitychange", revalidateOnWake);
  window.Telegram?.WebApp?.offEvent?.("activated", revalidateOnWake);
});
</script>

<template>
  <div class="app-shell" :class="{ 'app-shell--admin': isAdminRoute }" style="background: var(--app-page-background, #ffffff)">
    <SnowfallOverlay v-if="!isAdminRoute && settingsStore.settings.snowfall_enabled" />
    <BetaBadge v-if="!isAdminRoute" variant="floating" />
    <div v-if="shouldMountStorefront" class="app-shell__protected" :class="{ 'rz-entering': entering && !isAdminRoute, 'startup-prepared': !entered && !isAdminRoute }" :inert="!entered && !isAdminRoute" @animationend.self="entering = false">
      <div class="app-shell__content">
        <PageStack
          v-if="!isAdminRoute"
          :keep-alive-views="KEEP_ALIVE_VIEWS"
          :max-cached="10"
          :swipe-back-enabled="swipeBackEnabled"
        />
        <RouterView v-else v-slot="{ Component, route: viewRoute }">
          <component :is="Component" :key="topLevelViewKey(viewRoute)" />
        </RouterView>
      </div>
    </div>
    <div v-if="!isAdminRoute && authError && !entered" class="startup-auth-error" role="alert">
      <p>{{ authError }}</p><button type="button" @click="refresh()">Повторить</button>
    </div>
    <RezonanceLaunch
      v-else-if="!isAdminRoute && !entered"
      :screen="screen"
      :first-name="firstName"
      :photo-url="userStore.photoUrl"
      :block-reason="currentBlock?.reason"
      :busy="busy"
      :error-version="errorVersion"
      :invite-error-visible="inviteNoOrderErrorVisible"
      :invite-error-key="inviteNoOrderErrorKey"
      @continue="enter"
      @intro-settled="introSettled = true"
      @invite="invite"
      @check-referral="authorize"
      @check-username="refresh(true)"
      @retry="refresh()"
    />
    <RezonanceGesturesOnboarding
      v-if="shouldShowGesturesOnboarding"
      @done="onGesturesOnboardingDone"
    />
    <RezonanceWeatherPromo
      v-if="shouldShowWeatherPromo && settingsStore.settings.bad_weather"
      :config="settingsStore.settings.bad_weather"
      @done="weatherPromoDismissed = true"
    />
    <InviteFriendSheet
      v-if="!isAdminRoute"
      :open="inviteSheetOpen"
      :initial-cannot-invite-reason="inviteCannotReason"
      @close="inviteSheetOpen = false"
    />
    <LotCartSpotlight v-if="!isAdminRoute" />
    <ToastNotification
      v-if="appToastMessage && !isAdminRoute"
      :key="appToastKey"
      :message="appToastMessage"
      :type="appToastType"
      @close="appToastMessage = ''"
    />
  </div>
</template>

<style>
.startup-prepared { visibility: hidden; position: fixed; inset: 0; pointer-events: none; }
.startup-auth-error { position: fixed; inset: 0; display: grid; place-content: center; padding: 24px; text-align: center; background: white; z-index: 10000; }
:root {
  --app-screen-max-width: 393px;
  /* Нижний футер удалён, но переменную оставляем: отступы тостов,
     модалок и виджетов отсчитывались от неё — теперь она задаёт
     безопасный нижний отступ (safe-area) для тех же элементов. */
  --app-bottom-tab-bar-height: calc(24px + max(var(--tg-content-safe-bottom, 0px), env(safe-area-inset-bottom, 0px)));
  --app-cart-bottom-offset: var(--app-bottom-tab-bar-height, 130px);
  --app-page-background: #f5f7fa;
}

html,
body,
#app {
  margin: 0;
  padding: 0;
  min-height: 100%;
}

html.home-scroll-locked,
html.home-scroll-locked body,
html.home-scroll-locked #app,
html.home-scroll-locked .app-shell {
  height: 100%;
  min-height: 0;
  overflow: hidden;
  overscroll-behavior: none;
}

.app-shell {
  min-height: 100dvh;
  overflow-x: hidden;
}

.app-shell:not(.app-shell--admin) {
  --app-safe-top: max(var(--tg-content-safe-top, 0px), env(safe-area-inset-top, 0px));
}

/* Desktop admin content owns its scroll; customer and mobile pages stay in document flow. */
@media (min-width: 768px) {
  .app-shell--admin {
    /* Keep absolutely positioned accessibility labels inside the clipped admin shell. */
    position: relative;
    height: 100vh;
    height: 100dvh;
    min-height: 0;
    overflow: hidden;
  }

  .app-shell--admin > .app-shell__protected,
  .app-shell--admin > .app-shell__protected > .app-shell__content {
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }
}
.invite-inline-error {
  position: fixed;
  left: 50%;
  bottom: max(20px, calc(env(safe-area-inset-bottom, 0px) + 14px));
  transform: translateX(-50%);
  z-index: 10030;
  width: min(calc(100vw - 32px), 420px);
  padding: 11px 13px 10px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.14), 0 0 0 1px rgba(225, 11, 11, 0.12);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  pointer-events: none;
}

.invite-inline-error__content {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  text-align: left;
  color: #c51414;
  font: 500 12px/1.45 "Montserrat", Arial, sans-serif;
}

.invite-inline-error__content svg {
  width: 16px;
  height: 16px;
  flex: none;
  margin-top: 1px;
}

.invite-inline-error__copy {
  flex: 1;
  min-width: 0;
}

.invite-inline-error__copy strong {
  display: block;
  font-weight: 500;
  font-size: inherit;
}

.invite-inline-error__timer {
  height: 2px;
  margin-top: 7px;
  border-radius: 8px;
  background: #e10b0b18;
  overflow: hidden;
}

.invite-inline-error__timer i {
  display: block;
  width: 100%;
  height: 100%;
  background: #e10b0b;
  border-radius: inherit;
  transform-origin: left center;
  animation: invite-err-countdown 3.65s linear 0.35s both;
}

@keyframes invite-err-countdown {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}

.invite-err-fade-enter-active,
.invite-err-fade-leave-active {
  transition: opacity 0.24s ease, transform 0.35s cubic-bezier(0.22, 0.8, 0.25, 1);
}

.invite-err-fade-enter-from,
.invite-err-fade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(8px);
}

</style>
