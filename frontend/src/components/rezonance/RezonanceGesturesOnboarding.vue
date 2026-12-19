<template>
  <div
    class="rz-go"
    :class="{ 'rz-go--closing': closing }"
    role="dialog"
    aria-modal="true"
    aria-label="Подсказка по жестам"
    data-test="rezonance-gestures-onboarding"
  >
    <div class="rz-go__veil" aria-hidden="true"></div>

    <div class="rz-go__stage">
      <!-- Шаг 1: Листай категории свайпом -->
      <section v-if="step === 1" key="step-1" class="rz-go__section rz-go__section--a" data-test="gestures-step-1">
        <div class="rz-go__panel" aria-hidden="true">
          <div class="rz-go__filters">
            <span class="rz-go__chip">
              <svg class="rz-go__chip-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <path d="M4 20V15M9.3 20V11M14.7 20V7M20 20V4" />
              </svg>
              <span>Крепость</span>
              <svg class="rz-go__chip-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="m7 10 5 5 5-5" />
              </svg>
            </span>
            <span class="rz-go__chip">
              <svg class="rz-go__chip-icon rz-go__chip-icon--top" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3.2c1 4 5 5.4 5 9.2 1.4-.7 2-1.6 2-2.5 2.5 4.4.4 10.1-7 10.1S2.8 14.6 6 10c.2 2 1.5 3 2 3.2-.5-4.1 2.1-6.1 4-10Z" />
                <path d="M12 14c-2.2 2.1-2.3 4.1 0 6 2.4-1.7 2.5-3.8 0-6Z" />
              </svg>
              <span>Топ</span>
            </span>
          </div>

          <div class="rz-go__window">
            <div class="rz-go__track">
              <div class="rz-go__slide">
                <div class="rz-go__cat rz-go__cat--active">
                  <img class="rz-go__cat-icon" src="/quicknav/liquids-icon.png" alt="" />
                  <span class="rz-go__cat-label">Жидкости</span>
                </div>
                <div class="rz-go__cat">
                  <img class="rz-go__cat-icon" src="/quicknav/rashodniki-icon.png" alt="" />
                  <span class="rz-go__cat-label">Расходники</span>
                </div>
                <div class="rz-go__cat rz-go__cat--wide">
                  <img class="rz-go__cat-icon" src="/quicknav/snus-icon.png" alt="" />
                  <span class="rz-go__cat-label">Снюс</span>
                </div>
              </div>

              <div class="rz-go__slide">
                <div class="rz-go__cat">
                  <img class="rz-go__cat-icon" src="/quicknav/disposable-icon.png" alt="" />
                  <span class="rz-go__cat-label">Одноразки</span>
                </div>
                <div class="rz-go__cat">
                  <img class="rz-go__cat-icon" src="/quicknav/ustrojstva-icon.png" alt="" />
                  <span class="rz-go__cat-label">Устройства</span>
                </div>
                <div class="rz-go__cat">
                  <img class="rz-go__cat-icon" src="/quicknav/hookah-icon.png" alt="" />
                  <span class="rz-go__cat-label">Кальянка</span>
                </div>
              </div>
            </div>
          </div>

          <div class="rz-go__bullets">
            <i class="rz-go__dot rz-go__dot--1"></i>
            <i class="rz-go__dot rz-go__dot--2"></i>
          </div>

          <div class="rz-go__touch rz-go__touch--swipe"></div>
        </div>

        <h2 class="rz-go__title rz-go__title--a">Листай категории свайпом</h2>

        <button
          :key="`btn-${step}`"
          type="button"
          class="rz-go__cta"
          :class="{ 'rz-go__cta--unlocked': unlocked }"
          :disabled="!unlocked"
          :aria-disabled="!unlocked"
          data-test="gestures-next-btn"
          @click="handleNext"
        >
          <span class="rz-go__cta-text">Далее</span>
          <span class="rz-go__num" aria-hidden="true">
            <span class="rz-go__num-track">
              <b>5</b><b>4</b><b>3</b><b>2</b><b>1</b>
            </span>
          </span>
        </button>
      </section>

      <!-- Шаг 2: Чтобы вернуться назад -->
      <section v-else-if="step === 2" key="step-2" class="rz-go__section rz-go__section--b" data-test="gestures-step-2">
        <div class="rz-go__edge" aria-hidden="true">
          <svg class="rz-go__edge-svg" viewBox="0 0 252 156" fill="none">
            <path class="rz-go__wave" d="M-2 0C0 44 41 42 41 78S0 112 -2 156Z" fill="#389ffa" stroke="#85c9ff" />
            <path class="rz-go__chev" d="M22 70l-8 8 8 8" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M52 78H218" stroke="#ffffff80" stroke-width="2.5" stroke-dasharray="1 9" stroke-linecap="round" />
            <path d="M214 71l7 7-7 7" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <div class="rz-go__touch rz-go__touch--edge"></div>
        </div>

        <h2 class="rz-go__title rz-go__title--b">
          Чтобы вернуться назад
          <small class="rz-go__subtitle">Смахни от левого края вправо</small>
        </h2>

        <button
          :key="`btn-${step}`"
          type="button"
          class="rz-go__cta"
          :class="{ 'rz-go__cta--unlocked': unlocked }"
          :disabled="!unlocked"
          :aria-disabled="!unlocked"
          data-test="gestures-done-btn"
          @click="handleNext"
        >
          <span class="rz-go__cta-text">Далее</span>
          <span class="rz-go__num" aria-hidden="true">
            <span class="rz-go__num-track">
              <b>5</b><b>4</b><b>3</b><b>2</b><b>1</b>
            </span>
          </span>
        </button>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

const LOCK_DURATION_MS = 5000;
const CLOSE_FADE_MS = 420;

const emit = defineEmits<{
  done: [];
}>();

const step = ref<1 | 2>(1);
const unlocked = ref(false);
const closing = ref(false);

let unlockTimer: ReturnType<typeof window.setTimeout> | null = null;
let closeTimer: ReturnType<typeof window.setTimeout> | null = null;

function clearTimers() {
  if (unlockTimer !== null) {
    window.clearTimeout(unlockTimer);
    unlockTimer = null;
  }
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }
}

function startLockCountdown() {
  clearTimers();
  unlocked.value = false;
  unlockTimer = window.setTimeout(() => {
    unlocked.value = true;
    unlockTimer = null;
  }, LOCK_DURATION_MS);
}

function handleNext() {
  if (!unlocked.value || closing.value) return;
  if (step.value === 1) {
    step.value = 2;
    startLockCountdown();
    return;
  }
  closing.value = true;
  clearTimers();
  closeTimer = window.setTimeout(() => {
    closeTimer = null;
    emit("done");
  }, CLOSE_FADE_MS);
}

onMounted(() => {
  startLockCountdown();
});

onBeforeUnmount(() => {
  clearTimers();
});
</script>

<style scoped>
.rz-go,
.rz-go * {
  box-sizing: border-box;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  -webkit-user-select: none;
  font-family: "Montserrat", -apple-system, Arial, sans-serif;
}

.rz-go {
  position: fixed;
  inset: 0;
  z-index: 10020;
  display: grid;
  place-items: center;
  color: #fff;
  touch-action: none;
  overflow: hidden;
}

.rz-go__veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, #0b0d16af, #090c16bf 39%, #080b13f5 88%);
  backdrop-filter: blur(2.6px);
  -webkit-backdrop-filter: blur(2.6px);
  transition: opacity 0.42s ease;
}

.rz-go--closing .rz-go__veil,
.rz-go--closing .rz-go__stage {
  opacity: 0;
  transition: opacity 0.42s ease;
}

.rz-go__stage {
  position: relative;
  width: min(100vw, 490px);
  height: 100%;
  container-type: inline-size;
  overflow: hidden;
  --rz-go-pad: max(5cqw, calc(env(safe-area-inset-bottom, 0px) + 12px));
}

.rz-go__section {
  position: absolute;
  inset: 0;
  animation: rz-go-enter 0.35s ease-out;
}

@keyframes rz-go-enter {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
}

/* ===== Step 1: Floating category bar preview ===== */
.rz-go__panel {
  position: absolute;
  top: 50%;
  left: 2%;
  width: 96%;
  height: 30.3cqw;
  transform: translateY(-50%);
  background: #ffffff;
  border-radius: 5.7cqw;
  box-shadow: 0 3cqw 9cqw #0004, 0 0.5cqw 1cqw #0001;
  color: #1c1c23;
  overflow: hidden;
}

.rz-go__filters {
  position: absolute;
  inset: 2.7cqw 2.4cqw auto;
  height: 9.2cqw;
  display: flex;
  align-items: center;
  gap: 2cqw;
}

.rz-go__chip {
  display: inline-flex;
  align-items: center;
  gap: 1.4cqw;
  height: 8.2cqw;
  padding: 0 3cqw;
  border-radius: 999px;
  background: #f3f4f7;
  color: #1c1c23;
  font-size: 3.1cqw;
  font-weight: 600;
  letter-spacing: -0.04cqw;
}

.rz-go__chip-icon {
  width: 3.6cqw;
  height: 3.6cqw;
  color: #4f5361;
  flex: none;
}

.rz-go__chip-icon--top {
  color: #e51414;
}

.rz-go__chip-chevron {
  width: 3.2cqw;
  height: 3.2cqw;
  color: #6a6f7f;
  margin-left: -0.4cqw;
}

.rz-go__window {
  position: absolute;
  inset: 13.45cqw 2cqw auto;
  height: 12.4cqw;
  overflow: hidden;
}

.rz-go__track {
  display: flex;
  height: 100%;
  will-change: transform;
  backface-visibility: hidden;
  animation: rz-go-roll 5.2s linear infinite;
}

.rz-go__slide {
  flex: none;
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: center;
  gap: 1.4cqw;
  padding: 0 0.6cqw;
}

.rz-go__cat {
  position: relative;
  height: 11.8cqw;
  border-radius: 3.8cqw;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1.4cqw;
  padding: 0 1.6cqw;
  color: #1c1c23;
  overflow: hidden;
}

.rz-go__cat--active {
  background: linear-gradient(100deg, #d50806, #a20c0d);
  color: #ffffff;
}

.rz-go__cat-icon {
  height: 8.8cqw;
  width: auto;
  max-width: 9cqw;
  object-fit: contain;
  flex: none;
}

.rz-go__cat--wide .rz-go__cat-icon {
  height: 7cqw;
  max-width: 9.6cqw;
}

.rz-go__cat-label {
  font-size: 2.85cqw;
  font-weight: 700;
  letter-spacing: -0.06cqw;
  white-space: nowrap;
  line-height: 1;
}

.rz-go__bullets {
  position: absolute;
  bottom: 1.35cqw;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1.4cqw;
}

.rz-go__dot {
  display: block;
  border-radius: 1cqw;
  height: 1.3cqw;
  animation: rz-go-dot 5.2s ease-in-out infinite;
}

.rz-go__dot--2 {
  animation-name: rz-go-dot2;
}

@keyframes rz-go-roll {
  0%, 16%, 100% {
    transform: translate3d(0, 0, 0);
    animation-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
  }
  38%, 64% {
    transform: translate3d(-100%, 0, 0);
    animation-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
  }
  86% {
    transform: translate3d(0, 0, 0);
  }
}

@keyframes rz-go-dot {
  0%, 16%, 86%, 100% {
    width: 3.6cqw;
    background: #f10a0d;
  }
  38%, 64% {
    width: 1.3cqw;
    background: #dadce1;
  }
}

@keyframes rz-go-dot2 {
  0%, 16%, 86%, 100% {
    width: 1.3cqw;
    background: #dadce1;
  }
  38%, 64% {
    width: 3.6cqw;
    background: #f10a0d;
  }
}

/* ===== Touch indicator ===== */
.rz-go__touch {
  position: absolute;
  border-radius: 50%;
  width: 9.6cqw;
  aspect-ratio: 1;
  left: 0;
  transform: translate3d(-50%, -50%, 0);
  background: #329ffaac;
  border: 0.62cqw solid #ffffff;
  box-shadow: 0 0 0 1.5cqw #309fff44, 0 0.8cqw 3cqw #116bcd55;
  pointer-events: none;
  will-change: transform, opacity;
  backface-visibility: hidden;
}

.rz-go__touch::before {
  content: "";
  position: absolute;
  inset: 33%;
  border-radius: 50%;
  background: #ffffff;
}

.rz-go__touch--swipe {
  top: 64%;
  left: 50%;
  animation: rz-go-swipe 5.2s linear infinite;
}

@keyframes rz-go-swipe {
  0%, 10% {
    transform: translate3d(calc(28.5cqw - 50%), -50%, 0) scale(1.06);
    opacity: 0;
    animation-timing-function: ease-out;
  }
  16% {
    transform: translate3d(calc(28.5cqw - 50%), -50%, 0) scale(0.94);
    opacity: 1;
    animation-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
  }
  38% {
    transform: translate3d(calc(-28.5cqw - 50%), -50%, 0) scale(0.94);
    opacity: 1;
    animation-timing-function: ease-in;
  }
  44%, 58% {
    transform: translate3d(calc(-28.5cqw - 50%), -50%, 0) scale(1.06);
    opacity: 0;
    animation-timing-function: ease-out;
  }
  64% {
    transform: translate3d(calc(-28.5cqw - 50%), -50%, 0) scale(0.94);
    opacity: 1;
    animation-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
  }
  86% {
    transform: translate3d(calc(28.5cqw - 50%), -50%, 0) scale(0.94);
    opacity: 1;
    animation-timing-function: ease-in;
  }
  92%, 100% {
    transform: translate3d(calc(28.5cqw - 50%), -50%, 0) scale(1.06);
    opacity: 0;
  }
}

/* ===== Titles ===== */
.rz-go__title {
  position: absolute;
  margin: 0;
  width: 100%;
  text-align: center;
  font-size: 4.85cqw;
  font-weight: 700;
  line-height: 1.22;
  letter-spacing: -0.12cqw;
  color: #ffffff;
}

.rz-go__title--a {
  bottom: calc(50% + 20cqw);
  font-size: 5.25cqw;
}

.rz-go__title--b {
  top: calc(50% + 13cqw);
  left: 7%;
  width: 86%;
  text-align: left;
}

.rz-go__subtitle {
  display: block;
  margin-top: 1.8cqw;
  font-size: 3.8cqw;
  font-weight: 500;
  letter-spacing: -0.04cqw;
  color: #e5e8f1;
}

/* ===== Step 2: Left-edge swipe back ===== */
.rz-go__edge {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse 32% 21% at left center, #319dff77, transparent);
  display: flex;
  align-items: center;
  pointer-events: none;
}

.rz-go__edge-svg {
  width: 63%;
  overflow: visible;
}

.rz-go__wave {
  transform-origin: left center;
  animation: rz-go-pull 2.5s ease-in-out infinite;
}

@keyframes rz-go-pull {
  0%, 22%, 80%, 100% {
    transform: scaleX(0.28);
  }
  59%, 66% {
    transform: scaleX(1);
  }
}

.rz-go__chev {
  animation: rz-go-arrow 2.5s infinite;
}

@keyframes rz-go-arrow {
  0%, 22%, 80%, 100% {
    opacity: 0;
  }
  40%, 66% {
    opacity: 1;
  }
}

.rz-go__touch--edge {
  top: 50%;
  left: 0;
  animation: rz-go-hand 2.5s linear infinite;
}

@keyframes rz-go-hand {
  0%, 16% {
    transform: translate3d(calc(6cqw - 50%), -50%, 0) scale(1.06);
    opacity: 0;
    animation-timing-function: ease-out;
  }
  22% {
    transform: translate3d(calc(6cqw - 50%), -50%, 0) scale(0.94);
    opacity: 1;
    animation-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
  }
  59% {
    transform: translate3d(calc(55cqw - 50%), -50%, 0) scale(0.94);
    opacity: 1;
    animation-timing-function: ease-in;
  }
  70%, 100% {
    transform: translate3d(calc(55cqw - 50%), -50%, 0) scale(1.06);
    opacity: 0;
  }
}

/* ===== CTA Button with 5s lock + countdown ===== */
.rz-go__cta {
  position: absolute;
  bottom: var(--rz-go-pad);
  left: 8%;
  width: 84%;
  height: 13.6cqw;
  min-height: 44px;
  border: 0;
  padding: 0;
  background: #30323b;
  box-shadow: inset 0 0 0 1px #ffffff12;
  border-radius: 4cqw;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 4cqw;
  font-weight: 700;
  color: #c3c5ce;
  pointer-events: none;
  cursor: default;
  transition: transform 0.12s ease, color 0.25s ease;
}

.rz-go__cta--unlocked {
  pointer-events: auto;
  color: #ffffff;
  cursor: pointer;
}

.rz-go__cta--unlocked:active {
  transform: scale(0.98);
}

.rz-go__cta::before,
.rz-go__cta::after {
  content: "";
  position: absolute;
  inset: 0;
}

.rz-go__cta::before {
  background: linear-gradient(110deg, #ff2017, #b4070c);
  opacity: 0;
  transition: opacity 0.25s ease;
}

.rz-go__cta--unlocked::before {
  opacity: 1;
}

.rz-go__cta::after {
  background: #ffffff88;
  top: auto;
  height: 0.72cqw;
  transform-origin: left;
  animation: rz-go-fill 5s linear forwards;
}

@keyframes rz-go-fill {
  from {
    transform: scaleX(0);
  }
  99.99% {
    opacity: 1;
  }
  to {
    transform: scaleX(1);
    opacity: 0;
  }
}

.rz-go__cta-text {
  position: relative;
  z-index: 1;
}

.rz-go__num {
  position: absolute;
  right: 5.4cqw;
  top: 50%;
  transform: translateY(-50%);
  width: 6.5cqw;
  height: 6.5cqw;
  background: #ffffff16;
  border-radius: 50%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1;
}

.rz-go__cta--unlocked .rz-go__num {
  visibility: hidden;
}

.rz-go__num-track {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  animation: rz-go-count 5s steps(5, end) forwards;
}

.rz-go__num-track b {
  display: grid;
  place-items: center;
  height: 6.5cqw;
  font-size: 3.5cqw;
  font-weight: 700;
  line-height: 1;
}

@keyframes rz-go-count {
  to {
    transform: translateY(-100%);
  }
}
</style>
