<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router";

const props = defineProps<{ cancelled: boolean; ready: boolean }>();
const active = ref(false);
const rect = ref({ left: 0, top: 0, width: 0, height: 0, radius: "0px" });
const above = ref(false);
let stopped = false;
let frame = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let removeListeners = () => {};

function cleanup() {
  stopped = true;
  active.value = false;
  cancelAnimationFrame(frame);
  clearTimeout(timer);
  removeListeners();
}
watch(() => props.cancelled, value => { if (value) cleanup(); });
onBeforeRouteLeave(cleanup);
onBeforeUnmount(cleanup);

let requested = false;
const route = useRoute();
const router = useRouter();
onMounted(() => {
  const fromQuery = route.query?.focus === "cashback";
  if (!history.state?.focusCashback && !fromQuery) return;
  const state = { ...history.state };
  state.focusCashback = false;
  history.replaceState(state, "");
  if (fromQuery) {
    const { focus: _removed, ...restQuery } = route.query;
    void router.replace({ path: route.path, query: restQuery, state });
  }
  requested = true;
  if (props.ready) void start();
});
watch(() => props.ready, ready => { if (ready && requested) void start(); });
async function start() {
  requested = false;
  await nextTick();
  const card = document.querySelector<HTMLElement>(".profile-page .cashback-card");
  if (!card || stopped) return;
  const initial = card.getBoundingClientRect();
  const needsScroll = initial.top < 0 || initial.bottom > window.innerHeight;
  if (needsScroll) {
    card.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  // Wait for the page transition and for scrolling/layout to settle, with a bounded wait.
  const start = performance.now();
  let previous = card.getBoundingClientRect();
  let stableSince = performance.now();
  const settle = () => {
    if (stopped || !card.isConnected) return;
    const now = performance.now();
    const current = card.getBoundingClientRect();
    if (Math.abs(current.top - previous.top) > 0.5 || Math.abs(current.left - previous.left) > 0.5 || Math.abs(current.width - previous.width) > 0.5 || Math.abs(current.height - previous.height) > 0.5) stableSince = now;
    previous = current;
    const transitioning = !!card.closest('.page-fade-enter-active, .page-fade-leave-active');
    if (!transitioning && now - stableSince >= (needsScroll ? 250 : 32) && current.width && current.height && current.top >= 0 && current.bottom <= window.innerHeight) {
      rect.value = { left: current.left, top: current.top, width: current.width, height: current.height, radius: getComputedStyle(card).borderRadius };
      above.value = window.innerHeight - current.bottom < 100 && current.top >= 100;
      active.value = true;
      const cancel = () => cleanup();
      window.addEventListener("scroll", cancel, { capture: true, passive: true });
      window.addEventListener("resize", cancel, { passive: true });
      window.addEventListener("pointerdown", cancel, { capture: true, passive: true });
      removeListeners = () => { window.removeEventListener("scroll", cancel, true); window.removeEventListener("resize", cancel); window.removeEventListener("pointerdown", cancel, true); };
      timer = setTimeout(cleanup, 3200);
    } else if (now - start < 5000) frame = requestAnimationFrame(settle);
  };
  frame = requestAnimationFrame(settle);
}
function animationEnd(event: AnimationEvent) {
  if (event.animationName === "nv-spot-dim" && event.target === event.currentTarget) cleanup();
}
</script>

<template>
  <Teleport to="body">
    <div v-if="active" class="spotlight-viewport" aria-hidden="true">
      <div class="spotlight-cutout" :style="{ left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', borderRadius: rect.radius }" @animationend="animationEnd" />
      <div class="spotlight-tip" :class="{ 'spotlight-tip--above': above }" :style="{ left: (rect.left + rect.width / 2) + 'px', top: (above ? rect.top - 12 : rect.top + rect.height + 12) + 'px' }">
        <strong>Ваш кэшбэк</strong><span>Баланс и прогресс кэшбэка находятся здесь, в профиле.</span>
      </div>
    </div>
  </Teleport>
</template>

<style>
.spotlight-viewport { position: fixed; inset: 0; z-index: 9999; overflow: hidden; pointer-events: none; }
.spotlight-cutout { position: absolute; box-shadow: 0 0 0 200vmax rgba(18,21,31,.64); opacity: 0; visibility: hidden; animation: nv-spot-dim 2700ms linear 350ms; }
.spotlight-tip { position: absolute; width: max-content; max-width: min(310px, calc(100vw - 30px)); box-sizing: border-box; padding: 10px 13px; background: #fff; border-radius: 13px; color: #25272c; font-family: "Montserrat Profile", Montserrat, Arial, sans-serif; font-size: 11px; line-height: 1.45; text-align: left; box-shadow: 0 5px 22px #12151f2a; opacity: 0; visibility: hidden; transform: translateX(-50%) translateY(4px); animation: nv-spot-tip 2700ms linear 350ms; }
.spotlight-tip strong { display: block; font-size: 12px; font-weight: 750; margin-bottom: 3px; }
.spotlight-tip span { color: #737b88; }
.spotlight-tip::before { content: ""; position: absolute; left: calc(50% - 5px); top: -5px; width: 10px; height: 10px; transform: rotate(45deg); background: #fff; border-radius: 1px; }
.spotlight-tip--above { margin-top: 0; translate: 0 -100%; }
.spotlight-tip--above::before { top: auto; bottom: -5px; }
@keyframes nv-spot-dim { 0% { visibility: visible; opacity: 0; animation-timing-function: cubic-bezier(.42,0,.2,1); } 22.2222% { visibility: visible; opacity: 1; } 77.7778% { visibility: visible; opacity: 1; animation-timing-function: cubic-bezier(.42,0,.2,1); } 100% { visibility: visible; opacity: 0; } }
@keyframes nv-spot-tip { 0%, 8% { visibility: visible; opacity: 0; transform: translateX(-50%) translateY(4px); animation-timing-function: cubic-bezier(.25,.1,.25,1); } 27%, 77.7778% { visibility: visible; opacity: 1; transform: translateX(-50%) translateY(0); animation-timing-function: cubic-bezier(.42,0,.2,1); } 100% { visibility: visible; opacity: 0; transform: translateX(-50%) translateY(4px); } }
@media (prefers-reduced-motion: reduce) { @keyframes nv-spot-tip { 0%, 8% { visibility: visible; opacity: 0; } 27%, 77.7778% { visibility: visible; opacity: 1; } 100% { visibility: visible; opacity: 0; } } .spotlight-tip { transform: translateX(-50%); } }
</style>
