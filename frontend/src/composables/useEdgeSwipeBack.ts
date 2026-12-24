import { computed, onBeforeUnmount, onMounted, ref, type Ref } from 'vue';
import type { Router } from 'vue-router';

export interface SwipeLayers {
  topEl: HTMLElement;
  underEl?: HTMLElement | null;
  dimEl?: HTMLElement | null;
  shadowEl?: HTMLElement | null;
}

export interface EdgeSwipeBackOptions {
  router: Router;
  enabled: Ref<boolean>;
  /** Простой режим (один контейнер) — для обратной совместимости и тестов. */
  contentEl?: Ref<HTMLElement | null>;
  /** Двухслойный режим для PageStack: двигает верхнюю страницу и открывает нижнюю с параллаксом. */
  getSwipeLayers?: () => SwipeLayers | null;
  onSwipeStart?: () => void;
  onSwipeCancel?: () => void;
  /** Вызывается сразу после окончания вылета верхней страницы (до router.back()). */
  onSwipeComplete?: () => void;
  edgeThresholdPx?: number;
}

const IOS_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
const UNDER_PARALLAX = 0.24;
const UNDER_MIN_SCALE = 0.965;
const MAX_DIM_OPACITY = 0.14;

function hasOpenModalOrDialog(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector(
      '[role="dialog"][aria-modal="true"], .sheet-shell, [data-swipe-back-lock="true"]',
    ),
  );
}

function isInsideHorizontalScroller(target: EventTarget | null): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== document.body) {
    if (
      el.hasAttribute('data-no-swipe-back') ||
      el.isContentEditable ||
      el.tagName === 'INPUT' ||
      el.tagName === 'TEXTAREA' ||
      el.tagName === 'SELECT'
    ) {
      return true;
    }
    const style = window.getComputedStyle(el);
    const ox = style.overflowX;
    if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 4) {
      if (el.scrollLeft > 0) return true;
    }
    el = el.parentElement;
  }
  return false;
}

export function useEdgeSwipeBack({
  router,
  enabled,
  contentEl,
  getSwipeLayers,
  onSwipeStart,
  onSwipeCancel,
  onSwipeComplete,
  edgeThresholdPx = Infinity,
}: EdgeSwipeBackOptions) {
  const dragOffset = ref(0);
  const isDragging = ref(false);
  const isAnimatingOut = ref(false);

  let activeLayers: SwipeLayers | null = null;
  let touchState: {
    startX: number;
    startY: number;
    lastX: number;
    fromEdge: boolean;
    samples: Array<{ x: number; t: number }>;
    locked: 'horizontal' | 'vertical' | null;
  } | null = null;
  let resetTimer: number | null = null;
  let rafId: number | null = null;
  let pendingDx: number | null = null;

  const isRootRoute = computed(() => {
    const path = router.currentRoute.value?.path || '/';
    return path === '/' || path === '/home';
  });

  function canNavigateBack(): boolean {
    if (!enabled.value) return false;
    if (isRootRoute.value) return false;
    const historyBack = window.history.state?.back;
    return typeof historyBack === 'string' && historyBack.length > 0 && !historyBack.startsWith('/admin');
  }

  function resolveLayers(): SwipeLayers | null {
    if (getSwipeLayers) {
      return getSwipeLayers();
    }
    if (contentEl?.value) {
      return { topEl: contentEl.value };
    }
    return null;
  }

  function clearLayerStyles(layers: SwipeLayers | null) {
    if (!layers) return;
    const { topEl, underEl, dimEl, shadowEl } = layers;
    topEl.style.transform = '';
    topEl.style.transition = '';
    topEl.style.boxShadow = '';
    topEl.style.willChange = '';
    if (underEl) {
      underEl.style.transform = '';
      underEl.style.transition = '';
      underEl.style.willChange = '';
    }
    if (dimEl) {
      dimEl.style.opacity = '';
      dimEl.style.transition = '';
    }
    if (shadowEl) {
      shadowEl.style.opacity = '';
      shadowEl.style.transition = '';
    }
  }

  function applyLayers(layers: SwipeLayers | null, px: number, animateMs = 0) {
    if (!layers) return;
    const width = Math.max(1, window.innerWidth || 393);
    const progress = Math.max(0, Math.min(1, px / width));
    const { topEl, underEl, dimEl, shadowEl } = layers;

    if (px <= 0 && animateMs === 0) {
      clearLayerStyles(layers);
      return;
    }

    const transition = animateMs > 0 ? `transform ${animateMs}ms ${IOS_EASING}` : 'none';
    const opacityTransition = animateMs > 0 ? `opacity ${animateMs}ms ${IOS_EASING}` : 'none';

    topEl.style.willChange = 'transform';
    topEl.style.transition = transition;
    topEl.style.transform = `translate3d(${px}px, 0, 0)`;

    if (!shadowEl && !underEl) {
      topEl.style.boxShadow = px > 0 ? '-12px 0 32px rgba(15, 23, 42, 0.14)' : '';
    }

    if (underEl) {
      const underOffset = -width * UNDER_PARALLAX * (1 - progress);
      const underScale = UNDER_MIN_SCALE + (1 - UNDER_MIN_SCALE) * progress;
      underEl.style.willChange = 'transform';
      underEl.style.transition = transition;
      underEl.style.transform = `translate3d(${underOffset}px, 0, 0) scale(${underScale})`;
    }

    if (dimEl) {
      const dimOpacity = MAX_DIM_OPACITY * (1 - progress);
      dimEl.style.transition = opacityTransition;
      dimEl.style.opacity = String(Math.max(0, dimOpacity));
    }

    if (shadowEl) {
      const shadowOpacity = Math.min(1, progress > 0 ? 1 - progress * 0.45 : 0);
      shadowEl.style.transition = opacityTransition;
      shadowEl.style.opacity = String(Math.max(0, shadowOpacity));
    }
  }

  function flushPendingFrame() {
    rafId = null;
    if (pendingDx === null) return;
    const dx = pendingDx;
    pendingDx = null;
    applyLayers(activeLayers, dx, 0);
  }

  function scheduleApply(px: number) {
    pendingDx = px;
    if (typeof window.requestAnimationFrame !== 'function') {
      flushPendingFrame();
      return;
    }
    if (rafId === null) {
      rafId = window.requestAnimationFrame(flushPendingFrame);
    }
  }

  function cancelPendingFrame() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    pendingDx = null;
  }

  function resetVisual(animate: boolean) {
    cancelPendingFrame();
    dragOffset.value = 0;
    isDragging.value = false;
    const layers = activeLayers;
    if (animate && layers) {
      applyLayers(layers, 0, 240);
      if (resetTimer) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        clearLayerStyles(layers);
        activeLayers = null;
        onSwipeCancel?.();
      }, 250);
    } else {
      clearLayerStyles(layers);
      activeLayers = null;
      onSwipeCancel?.();
    }
  }

  function computeRecentVelocity(samples: Array<{ x: number; t: number }>): number {
    if (samples.length < 2) return 0;
    const last = samples[samples.length - 1];
    // Берём точку примерно 80-100 мс назад для стабильной оценки скорости пальца
    let refSample = samples[0];
    for (let i = samples.length - 2; i >= 0; i--) {
      refSample = samples[i];
      if (last.t - refSample.t >= 60) break;
    }
    const dt = Math.max(1, last.t - refSample.t);
    return (last.x - refSample.x) / dt;
  }

  let moveListenerAttached = false;

  function attachMoveListener() {
    if (moveListenerAttached) return;
    moveListenerAttached = true;
    // passive: false нужен только на время edge-свайпа, чтобы обычный скролл шёл нативно в 120fps
    window.addEventListener('touchmove', onTouchMove, { passive: false });
  }

  function detachMoveListener() {
    if (!moveListenerAttached) return;
    moveListenerAttached = false;
    window.removeEventListener('touchmove', onTouchMove);
  }

  function onTouchStart(e: TouchEvent) {
    if (isAnimatingOut.value) return;
    if (e.touches.length !== 1) {
      touchState = null;
      detachMoveListener();
      return;
    }
    const touch = e.touches[0];
    if (Number.isFinite(edgeThresholdPx) && touch.clientX > edgeThresholdPx) return;
    if (!canNavigateBack()) return;
    if (hasOpenModalOrDialog()) return;
    if (isInsideHorizontalScroller(e.target)) return;

    if (resetTimer) {
      window.clearTimeout(resetTimer);
      resetTimer = null;
    }
    const now = performance.now();
    touchState = {
      startX: touch.clientX,
      startY: touch.clientY,
      lastX: touch.clientX,
      fromEdge: touch.clientX <= 32,
      samples: [{ x: touch.clientX, t: now }],
      locked: null,
    };
    attachMoveListener();
  }

  function onTouchMove(e: TouchEvent) {
    if (!touchState || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - touchState.startX;
    const dy = touch.clientY - touchState.startY;

    if (!touchState.locked) {
      const minMove = touchState.fromEdge ? 8 : 14;
      const ratio = touchState.fromEdge ? 1.35 : 1.65;
      if (Math.abs(dx) < minMove && Math.abs(dy) < minMove) return;
      if (dx > 0 && Math.abs(dx) > Math.abs(dy) * ratio) {
        touchState.locked = 'horizontal';
        isDragging.value = true;
        onSwipeStart?.();
        activeLayers = resolveLayers();
      } else {
        touchState.locked = 'vertical';
        touchState = null;
        detachMoveListener();
        return;
      }
    }

    if (touchState.locked === 'horizontal') {
      if (e.cancelable) {
        e.preventDefault();
      }
      const width = window.innerWidth || 393;
      const clamped = Math.max(0, Math.min(dx, width));
      const now = performance.now();
      touchState.lastX = touch.clientX;
      touchState.samples.push({ x: touch.clientX, t: now });
      if (touchState.samples.length > 8) {
        touchState.samples.shift();
      }
      dragOffset.value = clamped;
      scheduleApply(clamped);
    }
  }

  function onTouchEnd() {
    detachMoveListener();
    if (!touchState) return;
    const state = touchState;
    touchState = null;

    if (state.locked !== 'horizontal') {
      resetVisual(false);
      return;
    }

    cancelPendingFrame();
    const dx = dragOffset.value;
    const width = Math.max(1, window.innerWidth || 393);
    const velocity = computeRecentVelocity(state.samples);
    const threshold = Math.min(130, width * 0.34);

    if (dx >= threshold || (dx >= 40 && velocity >= 0.48)) {
      isAnimatingOut.value = true;
      isDragging.value = false;
      try {
        window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light');
      } catch {
        // ignore
      }
      const remainingRatio = Math.max(0.15, (width - dx) / width);
      const durationMs = Math.round(Math.max(120, Math.min(190, 210 * remainingRatio)));
      const layers = activeLayers;
      applyLayers(layers, width, durationMs);
      resetTimer = window.setTimeout(() => {
        resetTimer = null;
        clearLayerStyles(layers);
        activeLayers = null;
        dragOffset.value = 0;
        isAnimatingOut.value = false;
        onSwipeComplete?.();
        if (canNavigateBack()) {
          router.back();
        }
      }, durationMs);
    } else {
      resetVisual(true);
    }
  }

  onMounted(() => {
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
  });

  onBeforeUnmount(() => {
    cancelPendingFrame();
    if (resetTimer) window.clearTimeout(resetTimer);
    clearLayerStyles(activeLayers);
    activeLayers = null;
    detachMoveListener();
    window.removeEventListener('touchstart', onTouchStart);
    window.removeEventListener('touchend', onTouchEnd);
    window.removeEventListener('touchcancel', onTouchEnd);
  });

  return {
    dragOffset,
    isDragging,
  };
}
