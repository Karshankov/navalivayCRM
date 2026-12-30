<template>
  <Teleport to="body">
    <div
      v-if="visible && rect"
      class="crm-order-spotlight-root"
      :class="{ 'crm-order-spotlight-root--leaving': leaving }"
      data-test="order-board-spotlight"
      aria-hidden="true"
    >
      <div
        class="crm-order-spotlight-frame"
        :style="{
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          borderRadius: `${rect.radius}px`,
        }"
      />

      <aside
        class="crm-order-spotlight-tip"
        :class="placeAbove ? 'crm-order-spotlight-tip--above' : 'crm-order-spotlight-tip--below'"
        :style="tipStyle"
      >
        <span
          class="crm-order-spotlight-arrow"
          :class="placeAbove ? 'crm-order-spotlight-arrow--bottom' : 'crm-order-spotlight-arrow--top'"
          :style="arrowStyle"
        />
        <span class="crm-order-spotlight-dot" />
        <div class="crm-order-spotlight-copy">
          <strong>{{ orderLabel }}</strong>
          <span>Переход из чата</span>
        </div>
      </aside>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useOrdersChatsWorkspaceStore } from '@/stores/ordersChatsWorkspace';

const SPOTLIGHT_DURATION_MS = 1500;
const FADE_OUT_MS = 280;
const COLLAPSE_WAIT_MS = 240;

const props = defineProps<{
  hasActiveSearch?: boolean;
}>();

const emit = defineEmits<{
  clearSearch: [];
}>();

const workspace = useOrdersChatsWorkspaceStore();
const router = useRouter();

interface SpotlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
}

const visible = ref(false);
const leaving = ref(false);
const rect = ref<SpotlightRect | null>(null);
const activeOrderId = ref<string>('');
const activeOrderNumber = ref<number | null>(null);

let startDelayTimer: ReturnType<typeof setTimeout> | null = null;
let leaveTimer: ReturnType<typeof setTimeout> | null = null;
let finishTimer: ReturnType<typeof setTimeout> | null = null;
let rafId: number | null = null;
let runSeq = 0;

const orderLabel = computed(() =>
  activeOrderNumber.value ? `Заказ #${activeOrderNumber.value}` : 'Выбранный заказ',
);

const placeAbove = computed(() => {
  if (!rect.value) return true;
  return rect.value.top > 92;
});

const tipStyle = computed<Record<string, string>>(() => {
  if (!rect.value || typeof window === 'undefined') return {};
  const tipWidth = 216;
  const centerX = rect.value.left + rect.value.width / 2;
  const clampedLeft = Math.min(
    Math.max(12, centerX - tipWidth / 2),
    Math.max(12, window.innerWidth - tipWidth - 12),
  );
  if (placeAbove.value) {
    return {
      left: `${clampedLeft}px`,
      top: `${Math.max(12, rect.value.top - 64)}px`,
      width: `${tipWidth}px`,
    };
  }
  return {
    left: `${clampedLeft}px`,
    top: `${Math.min(window.innerHeight - 72, rect.value.top + rect.value.height + 14)}px`,
    width: `${tipWidth}px`,
  };
});

const arrowStyle = computed<Record<string, string>>(() => {
  if (!rect.value || typeof window === 'undefined') return { left: '50%' };
  const tipWidth = 216;
  const centerX = rect.value.left + rect.value.width / 2;
  const clampedLeft = Math.min(
    Math.max(12, centerX - tipWidth / 2),
    Math.max(12, window.innerWidth - tipWidth - 12),
  );
  const rel = Math.min(Math.max(20, centerX - clampedLeft), tipWidth - 20);
  return { left: `${rel}px` };
});

function clearAllTimers() {
  if (startDelayTimer) { clearTimeout(startDelayTimer); startDelayTimer = null; }
  if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = null; }
  if (finishTimer) { clearTimeout(finishTimer); finishTimer = null; }
  if (rafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function detachDismissListeners() {
  if (typeof window === 'undefined') return;
  window.removeEventListener('pointerdown', onEarlyDismiss, true);
  window.removeEventListener('keydown', onEarlyKeydown, true);
}

function stopSpotlight(clearStore = true) {
  runSeq += 1;
  clearAllTimers();
  detachDismissListeners();
  visible.value = false;
  leaving.value = false;
  rect.value = null;
  if (clearStore && workspace.spotlightOrder) {
    workspace.clearOrderSpotlight();
  }
}

function onEarlyDismiss() {
  stopSpotlight(true);
}

function onEarlyKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Escape') {
    stopSpotlight(true);
  }
}

function findOrderElement(orderId: string): HTMLElement | null {
  if (typeof document === 'undefined' || !orderId) return null;
  const safeId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(orderId)
    : orderId.replace(/"/g, '\\"');
  return document.querySelector<HTMLElement>(`[data-order-id="${safeId}"]`);
}

function measureElement(el: HTMLElement): SpotlightRect | null {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  const pad = 4;
  return {
    left: Math.max(4, r.left - pad),
    top: Math.max(4, r.top - pad),
    width: r.width + pad * 2,
    height: r.height + pad * 2,
    radius: 18,
  };
}

function trackElementDuringSpotlight(orderId: string, seq: number) {
  if (seq !== runSeq || !visible.value) return;
  const el = findOrderElement(orderId);
  if (el) {
    const measured = measureElement(el);
    if (measured) rect.value = measured;
  }
  if (typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(() => trackElementDuringSpotlight(orderId, seq));
  }
}

async function beginSpotlight(orderId: string, orderNumber: number | null, seq: number) {
  let el = findOrderElement(orderId);
  if (!el && props.hasActiveSearch) {
    emit('clearSearch');
    await nextTick();
    el = findOrderElement(orderId);
  }
  if (seq !== runSeq) return;

  if (!el) {
    // Заказ не на активной доске — мягко переходим в детальную карточку заказа
    workspace.clearOrderSpotlight();
    void router.push(`/admin/crm/orders/${orderId}`);
    return;
  }

  try {
    el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  } catch {
    el.scrollIntoView();
  }

  const initialRect = measureElement(el) || {
    left: 220,
    top: 160,
    width: 320,
    height: 180,
    radius: 18,
  };

  activeOrderId.value = orderId;
  activeOrderNumber.value = orderNumber;
  rect.value = initialRect;
  leaving.value = false;
  visible.value = true;

  if (typeof window !== 'undefined') {
    window.addEventListener('pointerdown', onEarlyDismiss, true);
    window.addEventListener('keydown', onEarlyKeydown, true);
  }
  trackElementDuringSpotlight(orderId, seq);

  leaveTimer = setTimeout(() => {
    if (seq !== runSeq) return;
    leaving.value = true;
  }, Math.max(200, SPOTLIGHT_DURATION_MS - FADE_OUT_MS));

  finishTimer = setTimeout(() => {
    if (seq !== runSeq) return;
    stopSpotlight(true);
  }, SPOTLIGHT_DURATION_MS);
}

watch(
  () => workspace.spotlightOrder,
  (target) => {
    clearAllTimers();
    detachDismissListeners();
    if (!target) {
      visible.value = false;
      leaving.value = false;
      rect.value = null;
      return;
    }
    const seq = ++runSeq;
    startDelayTimer = setTimeout(() => {
      startDelayTimer = null;
      void beginSpotlight(target.orderId, target.orderNumber ?? null, seq);
    }, COLLAPSE_WAIT_MS);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  stopSpotlight(false);
});
</script>

<style scoped>
.crm-order-spotlight-root {
  position: fixed;
  inset: 0;
  z-index: 9500;
  pointer-events: none;
  overflow: hidden;
  transition: opacity 260ms ease;
  opacity: 1;
}
.crm-order-spotlight-root--leaving {
  opacity: 0;
}

.crm-order-spotlight-frame {
  position: fixed;
  pointer-events: none;
  box-shadow:
    0 0 0 2px #ffffff,
    0 0 0 6px rgba(250, 16, 79, 0.36),
    0 0 34px rgba(250, 16, 79, 0.42),
    0 0 0 150vmax rgba(15, 23, 42, 0.56);
  animation: crm-order-spotlight-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.crm-order-spotlight-tip {
  position: fixed;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid rgba(250, 16, 79, 0.18);
  box-shadow: 0 14px 36px rgba(15, 23, 42, 0.28);
  pointer-events: none;
  animation: crm-order-tip-in 240ms 60ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.crm-order-spotlight-arrow {
  position: absolute;
  width: 11px;
  height: 11px;
  background: #ffffff;
  transform: translateX(-50%) rotate(45deg);
  border-radius: 2px;
}
.crm-order-spotlight-arrow--bottom {
  bottom: -5.5px;
  border-right: 1px solid rgba(250, 16, 79, 0.18);
  border-bottom: 1px solid rgba(250, 16, 79, 0.18);
}
.crm-order-spotlight-arrow--top {
  top: -5.5px;
  border-left: 1px solid rgba(250, 16, 79, 0.18);
  border-top: 1px solid rgba(250, 16, 79, 0.18);
}

.crm-order-spotlight-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: linear-gradient(115deg, #ff685a, #fa104f);
  box-shadow: 0 0 0 4px rgba(250, 16, 79, 0.18);
  flex-shrink: 0;
}

.crm-order-spotlight-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.crm-order-spotlight-copy strong {
  font-size: 13.5px;
  font-weight: 750;
  color: #0f172a;
  line-height: 1.2;
}
.crm-order-spotlight-copy span {
  font-size: 11.5px;
  font-weight: 500;
  color: #64748b;
  line-height: 1.2;
}

@keyframes crm-order-spotlight-in {
  from {
    opacity: 0;
    transform: scale(0.985);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes crm-order-tip-in {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .crm-order-spotlight-frame,
  .crm-order-spotlight-tip {
    animation: none;
  }
}
</style>
