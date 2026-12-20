<template>
  <div class="page-stack">
    <PageStackItem
      v-for="entry in entries"
      :key="entry.key"
      :ref="(el) => setItemRef(entry.key, el)"
      :page-key="entry.key"
      :route="entry.route"
      :is-active="entry.key === activeKey"
      :state="resolveLayerState(entry.key)"
      :enter-nonce="entry.enterNonce"
      :lock-scroll="entry.route.name === 'home'"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowReactive, watch, type ComponentPublicInstance } from "vue";
import { useRoute, useRouter, type RouteLocationNormalizedLoaded } from "vue-router";
import PageStackItem, { type PageLayerState } from "./PageStackItem.vue";
import { topLevelViewKey } from "@/router/view-key";
import { useEdgeSwipeBack, type SwipeLayers } from "@/composables/useEdgeSwipeBack";

export interface PageStackEntry {
  key: string;
  route: RouteLocationNormalizedLoaded;
  position: number;
  lastActiveAt: number;
  inHistory: boolean;
  componentName: string | null;
  enterNonce: number;
}

const props = withDefaults(
  defineProps<{
    keepAliveViews?: string[];
    maxCached?: number;
    swipeBackEnabled?: boolean;
  }>(),
  {
    keepAliveViews: () => [],
    maxCached: 10,
    swipeBackEnabled: true,
  },
);

const route = useRoute();
const router = useRouter();

type PageStackItemInstance = ComponentPublicInstance<{
  rootEl: HTMLElement | null;
  scrollerEl: HTMLElement | null;
  dimEl: HTMLElement | null;
  shadowEl: HTMLElement | null;
}>;

const itemRefs = new Map<string, PageStackItemInstance>();

function setItemRef(key: string, el: unknown) {
  if (el && typeof el === "object") {
    itemRefs.set(key, el as PageStackItemInstance);
  } else {
    itemRefs.delete(key);
  }
}

function cloneRoute(r: RouteLocationNormalizedLoaded): RouteLocationNormalizedLoaded {
  return {
    ...r,
    params: { ...r.params },
    query: { ...r.query },
    meta: { ...r.meta },
    matched: [...r.matched],
  };
}

function getRouteComponentName(r: RouteLocationNormalizedLoaded): string | null {
  const root = r.matched?.[0];
  if (!root) return null;
  const comp = root.components?.default as { name?: string; __name?: string } | undefined;
  return comp?.name || comp?.__name || null;
}

function readHistoryPosition(fallback = 0): number {
  if (typeof window === "undefined") return fallback;
  const pos = window.history.state?.position;
  return typeof pos === "number" && Number.isFinite(pos) ? pos : fallback;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const initialKey = topLevelViewKey(route);
const initialPos = readHistoryPosition(0);

const entries = ref<PageStackEntry[]>([
  shallowReactive({
    key: initialKey,
    route: cloneRoute(route),
    position: initialPos,
    lastActiveAt: Date.now(),
    inHistory: true,
    componentName: getRouteComponentName(route),
    enterNonce: 0,
  }),
]);

const activeKey = ref<string>(initialKey);
const activePosition = ref<number>(initialPos);
const leavingKey = ref<string | null>(null);
const enteringFromKey = ref<string | null>(null);
const isSwiping = ref(false);

let skipNextEnterCascade = false;
let skipResetTimer: number | null = null;
let swipedUnderEl: HTMLElement | null = null;

const keepAliveSet = computed(() => new Set(props.keepAliveViews));

/**
 * Ближайшая страница в истории ниже текущей — она видна под пальцем при интерактивном свайпе назад.
 */
const underKey = computed<string | null>(() => {
  let best: PageStackEntry | null = null;
  for (const entry of entries.value) {
    if (!entry.inHistory || entry.key === activeKey.value) continue;
    if (entry.position < activePosition.value) {
      if (!best || entry.position > best.position) {
        best = entry;
      }
    }
  }
  return best?.key ?? null;
});

function resolveLayerState(key: string): PageLayerState {
  if (isSwiping.value) {
    if (key === activeKey.value) return "active";
    if (key === underKey.value) return "revealing";
  } else {
    if (key === activeKey.value) return "active";
    if (key === underKey.value) return "under";
  }
  return "cached";
}

function isKeepAliveEntry(entry: PageStackEntry): boolean {
  if (!keepAliveSet.value.size) return false;
  if (entry.componentName && keepAliveSet.value.has(entry.componentName)) return true;
  const name = entry.route.name;
  return (
    name === "home" ||
    name === "category" ||
    name === "favorites" ||
    name === "profile" ||
    name === "my-order" ||
    name === "product"
  );
}

function pruneEntries() {
  const currentActive = activeKey.value;
  const keepList: PageStackEntry[] = [];
  const cachedOnly: PageStackEntry[] = [];

  for (const entry of entries.value) {
    if (entry.key === currentActive || entry.inHistory) {
      keepList.push(entry);
    } else if (isKeepAliveEntry(entry)) {
      cachedOnly.push(entry);
    }
  }

  const maxExtra = Math.max(0, props.maxCached - keepList.length);
  if (cachedOnly.length > maxExtra) {
    cachedOnly.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
    cachedOnly.length = maxExtra;
  }

  const allowedKeys = new Set([...keepList.map((e) => e.key), ...cachedOnly.map((e) => e.key)]);
  if (allowedKeys.size !== entries.value.length) {
    entries.value = entries.value.filter((e) => allowedKeys.has(e.key));
  }
}

function upsertEntry(
  key: string,
  r: RouteLocationNormalizedLoaded,
  position: number,
  inHistory: boolean,
  animateEnter: boolean,
): PageStackEntry {
  const existing = entries.value.find((e) => e.key === key);
  const cloned = cloneRoute(r);
  const now = Date.now();
  if (existing) {
    existing.route = cloned;
    existing.position = position;
    existing.lastActiveAt = now;
    existing.inHistory = inHistory;
    if (!existing.componentName) {
      existing.componentName = getRouteComponentName(r);
    }
    if (animateEnter) {
      existing.enterNonce += 1;
    }
    return existing;
  }
  const created = shallowReactive<PageStackEntry>({
    key,
    route: cloned,
    position,
    lastActiveAt: now,
    inHistory,
    componentName: getRouteComponentName(r),
    enterNonce: animateEnter ? 1 : 0,
  });
  entries.value = [...entries.value, created];
  return created;
}

watch(
  () => route.fullPath,
  () => {
    const nextKey = topLevelViewKey(route);
    const prevKey = activeKey.value;
    const prevPos = activePosition.value;
    const nextPos = readHistoryPosition(prevPos);

    if (nextKey === prevKey && nextPos === prevPos) {
      // Внутренняя смена категории (/category/:slug) сама анимирует .qnav-screen
      upsertEntry(nextKey, route, nextPos, true, false);
      return;
    }

    const isBack = nextPos < prevPos;
    const isReplace = nextPos === prevPos;

    const shouldAnimateEnter =
      !prefersReducedMotion() &&
      nextKey !== prevKey &&
      !(isBack && skipNextEnterCascade);

    skipNextEnterCascade = false;
    if (skipResetTimer !== null) {
      window.clearTimeout(skipResetTimer);
      skipResetTimer = null;
    }

    if (isBack) {
      for (const entry of entries.value) {
        if (entry.position > nextPos) {
          entry.inHistory = false;
        }
      }
      upsertEntry(nextKey, route, nextPos, true, shouldAnimateEnter);
      activeKey.value = nextKey;
      activePosition.value = nextPos;
      pruneEntries();
      return;
    }

    if (isReplace) {
      const prevEntry = entries.value.find((e) => e.key === prevKey);
      if (prevEntry && prevKey !== nextKey) {
        prevEntry.inHistory = false;
      }
      upsertEntry(nextKey, route, nextPos, true, shouldAnimateEnter);
      activeKey.value = nextKey;
      activePosition.value = nextPos;
      pruneEntries();
      return;
    }

    // Push вперёд: мгновенное переключение за 0 мс + эталонный каскад .page-enter / .rise
    upsertEntry(nextKey, route, nextPos, true, shouldAnimateEnter);
    activeKey.value = nextKey;
    activePosition.value = nextPos;
    pruneEntries();
  },
);

function getSwipeLayers(): SwipeLayers | null {
  const topItem = itemRefs.get(activeKey.value);
  if (!topItem?.rootEl) return null;

  const uKey = underKey.value;
  const underItem = uKey ? itemRefs.get(uKey) : null;
  const underEl = underItem?.rootEl ?? null;
  if (underEl) {
    underEl.style.visibility = "visible";
    swipedUnderEl = underEl;
  }

  return {
    topEl: topItem.rootEl,
    underEl,
    dimEl: underItem?.dimEl ?? null,
    shadowEl: topItem.shadowEl ?? null,
  };
}

function clearSwipedUnderStyle() {
  if (swipedUnderEl) {
    swipedUnderEl.style.visibility = "";
    swipedUnderEl = null;
  }
}

const swipeEnabled = computed(() => props.swipeBackEnabled);

useEdgeSwipeBack({
  router,
  enabled: swipeEnabled,
  getSwipeLayers,
  onSwipeStart() {
    isSwiping.value = true;
  },
  onSwipeCancel() {
    isSwiping.value = false;
    clearSwipedUnderStyle();
  },
  onSwipeComplete() {
    isSwiping.value = false;
    clearSwipedUnderStyle();
    // При интерактивном свайпе нижний экран уже раскрылся под пальцем — не мигаем .rise повторно
    skipNextEnterCascade = true;
    if (skipResetTimer !== null) window.clearTimeout(skipResetTimer);
    skipResetTimer = window.setTimeout(() => {
      skipNextEnterCascade = false;
      skipResetTimer = null;
    }, 500);
  },
});

onBeforeUnmount(() => {
  clearSwipedUnderStyle();
  if (skipResetTimer !== null) {
    window.clearTimeout(skipResetTimer);
    skipResetTimer = null;
  }
});

defineExpose({
  entries,
  activeKey,
  underKey,
  leavingKey,
  enteringFromKey,
});
</script>

<style scoped>
.page-stack {
  position: relative;
  width: 100%;
  min-height: 100dvh;
}
</style>
