<template>
  <div
    ref="rootEl"
    class="page-stack__page"
    :class="[
      `page-stack__page--${state}`,
      {
        'page-stack__page--locked-scroll': lockScroll,
        'is-page-entering': isEntering,
      },
    ]"
    :inert="!isActive"
    :data-page-key="pageKey"
  >
    <div ref="scrollerEl" class="page-stack__scroller">
      <RouterView :route="route" v-slot="{ Component }">
        <component :is="Component" v-if="Component" />
      </RouterView>
    </div>
    <div class="page-stack__top-blur" aria-hidden="true" />
    <div ref="dimEl" class="page-stack__dim" aria-hidden="true" />
    <div ref="shadowEl" class="page-stack__edge-shadow" aria-hidden="true" />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, provide, ref, toRef, watch } from "vue";
import { RouterView, type RouteLocationNormalizedLoaded } from "vue-router";
import { PAGE_CONTEXT_KEY } from "@/composables/usePage";

export type PageLayerState = "active" | "revealing" | "under" | "cached";

const props = defineProps<{
  pageKey: string;
  route: RouteLocationNormalizedLoaded;
  isActive: boolean;
  state: PageLayerState;
  enterNonce: number;
  lockScroll?: boolean;
}>();

const rootEl = ref<HTMLElement | null>(null);
const scrollerEl = ref<HTMLElement | null>(null);
const dimEl = ref<HTMLElement | null>(null);
const shadowEl = ref<HTMLElement | null>(null);
const isEntering = ref(props.isActive && props.enterNonce > 0);
let enterClearTimer: number | null = null;

function triggerEnterCascade() {
  if (typeof window === "undefined") return;
  if (enterClearTimer !== null) {
    window.clearTimeout(enterClearTimer);
    enterClearTimer = null;
  }
  if (isEntering.value) {
    isEntering.value = false;
    window.requestAnimationFrame(() => {
      isEntering.value = true;
    });
  } else {
    isEntering.value = true;
  }
  enterClearTimer = window.setTimeout(() => {
    isEntering.value = false;
    enterClearTimer = null;
  }, 660);
}

onMounted(() => {
  if (props.isActive && props.enterNonce > 0) {
    triggerEnterCascade();
  }
});

watch(
  () => props.enterNonce,
  (next, prev) => {
    if (next > prev && props.isActive) {
      triggerEnterCascade();
    }
  },
);

onBeforeUnmount(() => {
  if (enterClearTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(enterClearTimer);
    enterClearTimer = null;
  }
});

const activatedHooks = new Set<() => void>();
const deactivatedHooks = new Set<() => void>();

provide(PAGE_CONTEXT_KEY, {
  scroller: scrollerEl,
  isActive: toRef(props, "isActive"),
  registerActivated(fn) {
    activatedHooks.add(fn);
    return () => {
      activatedHooks.delete(fn);
    };
  },
  registerDeactivated(fn) {
    deactivatedHooks.add(fn);
    return () => {
      deactivatedHooks.delete(fn);
    };
  },
});

watch(
  () => props.isActive,
  (active, prev) => {
    if (active === prev) return;
    if (active) {
      for (const fn of activatedHooks) {
        try {
          fn();
        } catch (err) {
          console.error("[PageStackItem] onPageActivated error:", err);
        }
      }
    } else {
      isEntering.value = false;
      if (enterClearTimer !== null && typeof window !== "undefined") {
        window.clearTimeout(enterClearTimer);
        enterClearTimer = null;
      }
      for (const fn of deactivatedHooks) {
        try {
          fn();
        } catch (err) {
          console.error("[PageStackItem] onPageDeactivated error:", err);
        }
      }
    }
  },
);

defineExpose({
  rootEl,
  scrollerEl,
  dimEl,
  shadowEl,
});
</script>

<style scoped>
.page-stack__page {
  position: fixed;
  inset: 0;
  box-sizing: border-box;
  background: var(--app-page-background, #f5f7fa);
  z-index: 1;
  contain: layout style;
}

.page-stack__scroller {
  width: 100%;
  height: 100%;
  padding-top: var(--app-safe-top, 0px);
  box-sizing: border-box;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior-y: contain;
  -webkit-overflow-scrolling: touch;
}

.page-stack__top-blur {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: calc(var(--app-safe-top, 0px) * 1.18);
  pointer-events: none;
  z-index: 25;
  transform: translateZ(0);
  contain: strict;
  background: linear-gradient(
    to bottom,
    rgba(245, 247, 250, 0.72) 0%,
    rgba(245, 247, 250, 0.36) 62%,
    rgba(245, 247, 250, 0) 100%
  );
  -webkit-backdrop-filter: blur(22px) saturate(160%);
  backdrop-filter: blur(22px) saturate(160%);
  -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 66%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 0%, #000 66%, transparent 100%);
}

.page-stack__page--locked-scroll > .page-stack__scroller {
  overflow: hidden;
  overscroll-behavior: none;
}

.page-stack__page--active {
  z-index: 20;
  visibility: visible;
  pointer-events: auto;
}

.page-stack__page--revealing {
  z-index: 10;
  visibility: visible;
  pointer-events: none;
}

.page-stack__page--under {
  z-index: 10;
  visibility: hidden;
  pointer-events: none;
}

.page-stack__page--cached {
  z-index: 1;
  visibility: hidden;
  content-visibility: hidden;
  pointer-events: none;
}

/* Фоновые страницы в стеке не крутят бесконечные анимации и не тратят GPU */
.page-stack__page--under :deep(*),
.page-stack__page--cached :deep(*) {
  animation-play-state: paused !important;
}

.page-stack__dim {
  position: absolute;
  inset: 0;
  background: #0f172a;
  opacity: 0;
  pointer-events: none;
  z-index: 100;
}

.page-stack__edge-shadow {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -18px;
  width: 18px;
  background: linear-gradient(90deg, rgba(15, 23, 42, 0) 0%, rgba(15, 23, 42, 0.14) 100%);
  opacity: 0;
  pointer-events: none;
  z-index: 101;
}
</style>
