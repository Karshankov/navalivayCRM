<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import Snowflakes from "magic-snowflakes";
import { useTheme } from "@/composables/useTheme";

const wrapRef = ref<HTMLElement | null>(null);
const { isDark } = useTheme();

let snowflakes: Snowflakes | null = null;
let reducedMotionQuery: MediaQueryList | null = null;

function getSnowColor() {
  return isDark.value ? "#ffffff" : "#5ECDEF";
}

function handleVisibilityChange() {
  if (!snowflakes) return;
  if (document.hidden) {
    snowflakes.stop();
  } else if (!reducedMotionQuery?.matches) {
    snowflakes.start();
  }
}

function handleReducedMotionChange(event: MediaQueryListEvent) {
  if (!snowflakes) return;
  if (event.matches) {
    snowflakes.hide();
    snowflakes.stop();
  } else {
    snowflakes.show();
    if (!document.hidden) {
      snowflakes.start();
    }
  }
}

onMounted(() => {
  if (!wrapRef.value || typeof window === "undefined") return;

  reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const prefersReduced = reducedMotionQuery.matches;

  snowflakes = new Snowflakes({
    container: wrapRef.value,
    color: getSnowColor(),
    count: 30,
    minSize: 10,
    maxSize: 18,
    minOpacity: 0.55,
    maxOpacity: 0.9,
    speed: 0.9,
    wind: true,
    rotation: true,
    zIndex: 9500,
    autoResize: true,
    stop: prefersReduced || document.hidden,
  });

  if (prefersReduced) {
    snowflakes.hide();
  }

  document.addEventListener("visibilitychange", handleVisibilityChange);
  reducedMotionQuery.addEventListener?.("change", handleReducedMotionChange);
});

watch(isDark, () => {
  snowflakes?.setParams({ color: getSnowColor() });
});

onBeforeUnmount(() => {
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  reducedMotionQuery?.removeEventListener?.("change", handleReducedMotionChange);
  snowflakes?.destroy();
  snowflakes = null;
});
</script>

<template>
  <div ref="wrapRef" class="snowfall-overlay" aria-hidden="true" />
</template>

<style scoped>
.snowfall-overlay {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 9500;
  overflow: hidden;
}
</style>
