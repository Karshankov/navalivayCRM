<script setup lang="ts">
import { RouterView, useRoute, useRouter } from "vue-router";
import { computed, defineAsyncComponent, onMounted, onBeforeUnmount, ref, watch, nextTick } from "vue";
import BetaBadge from "@/components/BetaBadge.vue";
import RezonanceLaunch from "@/components/rezonance/RezonanceLaunch.vue";

const VapeSmoke = defineAsyncComponent(() => import("@/components/VapeSmoke.vue"));
const BlockedScreen = defineAsyncComponent(() => import("@/components/BlockedScreen.vue"));
import { useCustomerBlock } from "@/composables/useCustomerBlock";
import { CustomerProfileHttpError, useUserStore } from "@/stores/user";
import { useCatalogStore } from "@/stores/catalog";
import { useSettingsStore } from "@/stores/settings";
import { useActiveOrderStore } from "@/stores/activeOrder";
import { useFavoritesStore } from "@/stores/favorites";
import { getTelegramInitData, withTelegramAuthHeaders } from "@/utils/telegramAuth";
import { isDevTelegramMockActive } from "@/utils/devTelegramMock";
import { loadTelegramWebAppSdk } from "@/utils/loadTelegramWebAppSdk";
import { releaseStartupAccess } from "@/utils/startupAccess";
import { topLevelViewKey } from "@/router/view-key";
import { useTelegramFullscreen } from "@/composables/useTelegramFullscreen";
import { useEdgeSwipeBack } from "@/composables/useEdgeSwipeBack";
import {
  prefetchStorefrontChunks,
  preloadCriticalStorefrontImages,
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
const contentEl = ref<HTMLElement | null>(null);
const leavingAdmin = ref(false);
const isAdminRoute = computed(() => !leavingAdmin.value && (route.path.startsWith("/admin") || ((route.matched?.length ?? 0) === 0 && window.location.pathname.startsWith("/admin"))));
watch(() => route.path, path => { if (!path.startsWith("/admin")) leavingAdmin.value = false; });
const { initFullscreen } = useTelegramFullscreen();
const { currentBlock, isBlocked, applyBlockFromResponse, clearBlock } = useCustomerBlock();
const userStore = useUserStore();
const catalogStore = useCatalogStore();
const settingsStore = useSettingsStore();
const activeOrderStore = useActiveOrderStore();
const favoritesStore = useFavoritesStore();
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
let generation = 0;
let controller: AbortController | null = null;

class AuthFailure extends Error {}
class BetaDeniedFailure extends Error { constructor(message?: string) { super(message || "Доступ к BETA-окружению ограничен списком тестировщиков."); } }
class BlockFailure extends Error { constructor(public block: { reason?: string | null; block_until?: string | null }) { super("blocked"); } }
async function request(path: string, init: RequestInit = {}, signal = controller?.signal) {
  const response = await fetch(path, { ...init, credentials: "include", cache: "no-store", signal, headers: withTelegramAuthHeaders(init.headers) });
  if (response.status === 401) throw new AuthFailure();
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== "object") throw new Error("Invalid response");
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
  // Все клиентские view-чанки продолжают догружаться в фоне (запущены на 0-й мс в onMounted)
  // без блокировки readyToEnter на медленном 3G.
  void prefetchStorefrontChunks();

  const profileHydrated =
    bootstrap?.profile && typeof userStore.hydrateFromBootstrap === "function"
      ? userStore.hydrateFromBootstrap(bootstrap.profile)
      : false;
  if (!profileHydrated) {
    tasks.push(userStore.fetchProfile(undefined, { strict: true, signal }));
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

  await Promise.race([Promise.all(tasks), abort]);
  if (signal.aborted || run !== generation) throw new Error("cancelled");
  // Запускаем предзагрузку всех обложек категорий/линеек и данных второстепенных экранов на launch screen.
  void preloadCriticalStorefrontImages(catalogStore.categories);
  if (typeof preloadSecondaryScreenData === "function") {
    preloadSecondaryScreenData(catalogStore.categories, favoritesStore);
  }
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
function enter() {
  if (!readyToEnter.value) return;
  entered.value = true;
  entering.value = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  releaseStartupAccess();
  scheduleIdleProductImagesPreload(catalogStore.allProducts);
}
function invite() {
  if (!username.value) return;
  const text = `Меня пригласил @${username.value}`;
  const bot = settingsStore.settings.telegram_bot_username;
  const url = /^[A-Za-z0-9_]{5,32}$/.test(bot) ? `https://t.me/${bot}` : window.location.origin;
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (window.Telegram?.WebApp?.openTelegramLink) window.Telegram.WebApp.openTelegramLink(share);
  else window.open(share, "_blank", "noopener,noreferrer");
}
watch(isBlocked, (blocked, previous) => { if (blocked) { entered.value = false; readyToEnter.value = false; screen.value = "blocked"; } else if (previous && screen.value === "blocked" && !busy.value) void refresh(); });
function onAuthorizationRequired() { if (route.path.startsWith("/admin")) leavingAdmin.value = true; entered.value = false; readyToEnter.value = false; void refresh(); }
const swipeBackEnabled = computed(() => !isAdminRoute.value && entered.value);
useEdgeSwipeBack({ router, enabled: swipeBackEnabled, contentEl });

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
    // Начинаем предзагрузку публичных клиентских view-чанков сразу на 0-й мс,
    // параллельно с сетевым bootstrap и интро-анимацией RezonanceLaunch.
    void prefetchStorefrontChunks();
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
  window.removeEventListener("referral-authorization-required", onAuthorizationRequired);
  document.removeEventListener("visibilitychange", revalidateOnWake);
  window.Telegram?.WebApp?.offEvent?.("activated", revalidateOnWake);
});
</script>

<template>
  <div class="app-shell" :class="{ 'app-shell--admin': isAdminRoute }" style="background: var(--app-page-background, #ffffff)">
    <BetaBadge v-if="!isAdminRoute" variant="floating" />
    <div v-if="isAdminRoute || readyToEnter" class="app-shell__protected" :class="{ 'rz-entering': entering && !isAdminRoute, 'startup-prepared': !entered && !isAdminRoute }" :inert="!entered && !isAdminRoute" @animationend.self="entering = false">
      <div ref="contentEl" class="app-shell__content">
        <RouterView v-slot="{ Component, route: viewRoute }">
          <KeepAlive v-if="!isAdminRoute" :include="KEEP_ALIVE_VIEWS" :max="10">
            <component :is="Component" :key="topLevelViewKey(viewRoute)" />
          </KeepAlive>
          <component v-else :is="Component" :key="topLevelViewKey(viewRoute)" />
        </RouterView>
      </div>
      <VapeSmoke />
    </div>
    <BlockedScreen v-if="!isAdminRoute && isBlocked && currentBlock?.block_until" :reason="currentBlock?.reason ?? null" :block-until="currentBlock?.block_until ?? null" />
    <div v-else-if="!isAdminRoute && authError && !entered" class="startup-auth-error" role="alert">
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
      @continue="enter"
      @invite="invite"
      @check-referral="authorize"
      @check-username="refresh(true)"
      @retry="refresh()"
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
  padding-top: var(--app-safe-top);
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

/* Плавные переходы между страницами - fade */
.page-fade-enter-active {
  transition: opacity 0.25s ease-out;
}

.page-fade-leave-active {
  transition: opacity 0.2s ease-in;
}

.page-fade-enter-from,
.page-fade-leave-to {
  opacity: 0;
}
</style>
