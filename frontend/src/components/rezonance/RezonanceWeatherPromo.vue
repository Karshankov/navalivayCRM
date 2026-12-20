<template>
  <section
    class="rz-weather-promo"
    role="dialog"
    aria-modal="true"
    aria-labelledby="rz-weather-title"
    data-test="rezonance-weather-promo"
  >
    <div class="rain-scene" aria-hidden="true">
      <i v-for="(drop, idx) in ambientDrops" :key="idx" :style="drop"></i>
    </div>

    <div class="content">
      <div class="storm" aria-hidden="true">
        <div class="precip rain">
          <i v-for="(p, idx) in rainDrops" :key="idx" :style="p"></i>
        </div>
        <div class="precip snow">
          <i v-for="(p, idx) in snowFlakes" :key="idx" :style="p">✻</i>
        </div>
        <div class="precip hail">
          <i v-for="(p, idx) in hailStones" :key="idx" :style="p"></i>
        </div>

        <svg class="cloud" viewBox="0 0 252 126" aria-hidden="true">
          <defs>
            <path
              id="rz-storm-silhouette"
              d="M56 110C34 110 18 98 18 80c0-16 13-29 30-32 4-16 18-27 35-27 7 0 13 1 19 4C112 10 126 5 142 6c23 0 42 13 49 34 22 0 39 15 41 35 2 21-14 35-36 35Z"
            />
            <clipPath id="rz-storm-clip"><use href="#rz-storm-silhouette" /></clipPath>
            <linearGradient id="rz-storm-base" x1="30%" y1="0%" x2="64%" y2="100%">
              <stop stop-color="#4f5665" />
              <stop offset=".45" stop-color="#282b35" />
              <stop offset="1" stop-color="#111217" />
            </linearGradient>
            <radialGradient id="rz-storm-lobe" cx=".35" cy=".21" r=".72">
              <stop stop-color="#626a7a" />
              <stop offset=".39" stop-color="#424755" />
              <stop offset=".73" stop-color="#262934" />
              <stop offset="1" stop-color="#171921" stop-opacity="0" />
            </radialGradient>
            <radialGradient id="rz-storm-front" cx=".39" cy=".22" r=".78">
              <stop stop-color="#4b5060" />
              <stop offset=".37" stop-color="#323543" />
              <stop offset=".75" stop-color="#20222b" />
              <stop offset="1" stop-color="#181a20" stop-opacity="0" />
            </radialGradient>
            <radialGradient id="rz-storm-bottom" cx=".56" cy="1" r=".58">
              <stop stop-color="#07080c" stop-opacity=".85" />
              <stop offset="1" stop-color="#121319" stop-opacity="0" />
            </radialGradient>
            <linearGradient id="rz-storm-lip" x1="0%" x2="21%" y1="2%" y2="93%">
              <stop stop-color="#939caa" stop-opacity=".42" />
              <stop offset=".59" stop-color="#676d7b" stop-opacity=".08" />
              <stop offset="1" stop-color="#08090d" stop-opacity=".6" />
            </linearGradient>
            <radialGradient id="rz-storm-charge">
              <stop stop-color="#c5d5ff" stop-opacity=".41" />
              <stop offset="1" stop-color="#879aff" stop-opacity="0" />
            </radialGradient>
            <filter id="rz-storm-shadow" x="-35%" y="-70%" width="170%" height="260%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
            <filter id="rz-storm-glow" x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="2.2" />
            </filter>
          </defs>
          <ellipse cx="130" cy="109" rx="99" ry="12" fill="#141b2d" opacity=".19" filter="url(#rz-storm-shadow)" />
          <use href="#rz-storm-silhouette" fill="url(#rz-storm-base)" />
          <g clip-path="url(#rz-storm-clip)">
            <ellipse cx="76" cy="56" rx="53" ry="39" fill="url(#rz-storm-lobe)" />
            <ellipse cx="139" cy="47" rx="59" ry="51" fill="url(#rz-storm-lobe)" />
            <ellipse cx="195" cy="72" rx="48" ry="41" fill="url(#rz-storm-lobe)" />
            <ellipse cx="52" cy="85" rx="42" ry="33" fill="url(#rz-storm-front)" />
            <ellipse cx="102" cy="83" rx="55" ry="40" fill="url(#rz-storm-front)" />
            <ellipse cx="155" cy="84" rx="53" ry="41" fill="url(#rz-storm-front)" />
            <ellipse cx="207" cy="89" rx="32" ry="28" fill="url(#rz-storm-front)" opacity=".74" />
            <ellipse cx="127" cy="86" rx="135" ry="39" fill="url(#rz-storm-bottom)" />
            <g class="charge">
              <ellipse cx="128" cy="77" rx="83" ry="38" fill="url(#rz-storm-charge)" />
              <path
                d="m97 44 24 19-9 12 33 8-7 12 20 9M120 63l17-4 14 8 19-3m-25 19 18-3 15 9M112 75l-18 2-10 10-13 3"
                fill="none"
                stroke="#adbefd"
                stroke-width="4"
                stroke-linecap="round"
                stroke-linejoin="round"
                filter="url(#rz-storm-glow)"
              />
              <path
                d="m97 44 24 19-9 12 33 8-7 12 20 9m-38-41 17-4 14 8 19-3m-25 19 18-3 15 9m-66-14-18 2-10 10-13 3"
                fill="none"
                stroke="#dbe5ff"
                stroke-width="1.25"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </g>
          </g>
          <use href="#rz-storm-silhouette" fill="none" stroke="url(#rz-storm-lip)" stroke-width="1.15" />
        </svg>
      </div>

      <h1 id="rz-weather-title" ref="titleRef" tabindex="-1">{{ titleText }}</h1>
      <p class="subtitle">{{ subtitleText }}</p>

      <ul
        v-if="sortedTiers.length > 0"
        class="storm-offers"
        :class="offersLayoutClass"
        aria-label="Скидки от суммы заказа"
      >
        <li v-for="(tier, idx) in sortedTiers" :key="idx">
          <span class="threshold">
            {{ tier.min_order_byn > 0 ? `Заказ от ${formatByn(tier.min_order_byn)} BYN` : 'Любой заказ' }}
          </span>
          <strong>−{{ formatByn(tier.discount_byn) }} BYN</strong>
        </li>
      </ul>

      <div v-if="totalDurationMs > 0" class="read-progress">
        <span ref="trackRef" class="track" aria-hidden="true">
          <i></i>
        </span>
      </div>

      <div class="read-actions">
        <button
          class="cta"
          type="button"
          data-test="rezonance-weather-ack"
          :disabled="!canAcknowledge"
          @click="handleAcknowledge"
        >
          <span v-if="!canAcknowledge" class="read-counter" aria-hidden="true">
            <span>{{ secondsLeft }}</span>
          </span>
          <span>Хорошо, буду иметь в виду</span>
          <svg
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1.8"
            viewBox="0 0 24 24"
          >
            <path d="M5 12h14m-6-6 6 6-6 6" />
          </svg>
        </button>
      </div>

      <p class="sr-only" role="status">{{ announcement }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { BadWeatherPublicConfig } from '@/stores/settings'

const props = defineProps<{
  config: BadWeatherPublicConfig
}>()

const emit = defineEmits<{
  (e: 'done'): void
}>()

const titleRef = ref<HTMLElement | null>(null)
const trackRef = ref<HTMLElement | null>(null)

const titleText = computed(() => props.config?.screen_title?.trim() || 'Сегодня плохая погода')
const subtitleText = computed(
  () =>
    props.config?.screen_subtitle?.trim() ||
    'Чуть поднимем вам настроение: скидки на заказы с доставкой и самовывозом.',
)

const sortedTiers = computed(() =>
  [...(props.config?.tiers || [])]
    .filter((t) => Number.isFinite(Number(t.min_order_byn)) && Number(t.discount_byn) > 0)
    .sort((a, b) => Number(a.min_order_byn) - Number(b.min_order_byn)),
)

const offersLayoutClass = computed(() => {
  const count = sortedTiers.value.length
  if (count === 1) return 'storm-offers--single'
  if (count === 2) return 'storm-offers--two'
  return 'storm-offers--many'
})

function formatByn(value: number): string {
  const n = Math.round(Number(value || 0) * 100) / 100
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
}

const totalDurationMs = computed(() => {
  const secs = Number(props.config?.read_seconds ?? 6)
  if (!Number.isFinite(secs) || secs <= 0) return 0
  return Math.min(30, Math.round(secs)) * 1000
})

const secondsLeft = ref(Math.max(1, Math.ceil(totalDurationMs.value / 1000)))
const canAcknowledge = ref(totalDurationMs.value === 0)
const announcement = ref('')

let remainingMs = totalDurationMs.value
let rafId = 0
let lastTs = 0
let active = false
let prefersReduced = false

function drawProgress() {
  const nextSeconds = Math.max(1, Math.ceil(remainingMs / 1000))
  if (secondsLeft.value !== nextSeconds) {
    secondsLeft.value = nextSeconds
  }
  if (trackRef.value && totalDurationMs.value > 0) {
    const ratio = prefersReduced
      ? (totalDurationMs.value / 1000 - Math.ceil(remainingMs / 1000)) / (totalDurationMs.value / 1000)
      : 1 - remainingMs / totalDurationMs.value
    trackRef.value.style.setProperty('--read', String(Math.min(1, Math.max(0, ratio))))
  }
}

function stopTimer() {
  if (rafId) {
    cancelAnimationFrame(rafId)
    rafId = 0
  }
  lastTs = 0
}

function tick(now: number) {
  if (!active || document.hidden) {
    stopTimer()
    return
  }
  if (lastTs) {
    remainingMs = Math.max(0, remainingMs - (now - lastTs))
  }
  lastTs = now
  drawProgress()
  if (remainingMs > 0) {
    rafId = requestAnimationFrame(tick)
    return
  }
  stopTimer()
  canAcknowledge.value = true
  announcement.value = 'Кнопка «Хорошо, буду иметь в виду» доступна.'
}

function onVisibilityChange() {
  stopTimer()
  if (active && remainingMs > 0 && !document.hidden) {
    rafId = requestAnimationFrame(tick)
  }
}

function handleAcknowledge() {
  if (!canAcknowledge.value || remainingMs > 0) return
  active = false
  stopTimer()
  emit('done')
}

onMounted(() => {
  active = true
  prefersReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  remainingMs = totalDurationMs.value
  canAcknowledge.value = totalDurationMs.value === 0
  drawProgress()
  titleRef.value?.focus({ preventScroll: true })
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (remainingMs > 0 && !document.hidden) {
    rafId = requestAnimationFrame(tick)
  }
})

onBeforeUnmount(() => {
  active = false
  stopTimer()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})

const ambientDrops = [
  '--x:2.8%;--y:45.9%;--len:19px;--speed:1.24s;--delay:-1.17s;--a:0.22',
  '--x:5.8%;--y:78.4%;--len:26px;--speed:0.69s;--delay:-0.71s;--a:0.22',
  '--x:9.0%;--y:83.0%;--len:19px;--speed:0.99s;--delay:-0.11s;--a:0.21',
  '--x:11.9%;--y:93.8%;--len:22px;--speed:0.86s;--delay:-1.40s;--a:0.23',
  '--x:13.9%;--y:29.5%;--len:14px;--speed:0.68s;--delay:-0.49s;--a:0.35',
  '--x:17.9%;--y:34.8%;--len:13px;--speed:1.29s;--delay:-0.10s;--a:0.31',
  '--x:20.7%;--y:0.4%;--len:12px;--speed:1.08s;--delay:-1.07s;--a:0.29',
  '--x:23.2%;--y:16.8%;--len:12px;--speed:0.97s;--delay:-0.19s;--a:0.23',
  '--x:27.7%;--y:43.1%;--len:16px;--speed:0.76s;--delay:-1.18s;--a:0.32',
  '--x:29.8%;--y:44.3%;--len:13px;--speed:1.16s;--delay:-0.82s;--a:0.23',
  '--x:32.3%;--y:36.1%;--len:26px;--speed:1.28s;--delay:-0.55s;--a:0.41',
  '--x:36.1%;--y:76.5%;--len:23px;--speed:1.23s;--delay:-1.04s;--a:0.40',
  '--x:40.1%;--y:88.9%;--len:22px;--speed:0.85s;--delay:-0.65s;--a:0.35',
  '--x:43.1%;--y:-0.2%;--len:24px;--speed:0.71s;--delay:-0.09s;--a:0.26',
  '--x:46.1%;--y:34.8%;--len:27px;--speed:0.87s;--delay:-1.03s;--a:0.23',
  '--x:49.2%;--y:37.6%;--len:19px;--speed:1.36s;--delay:-0.41s;--a:0.34',
  '--x:52.0%;--y:58.0%;--len:20px;--speed:0.83s;--delay:-0.10s;--a:0.26',
  '--x:55.0%;--y:49.8%;--len:19px;--speed:1.15s;--delay:-0.91s;--a:0.38',
  '--x:58.2%;--y:45.4%;--len:24px;--speed:1.25s;--delay:-1.34s;--a:0.23',
  '--x:60.3%;--y:48.2%;--len:15px;--speed:0.74s;--delay:-0.26s;--a:0.34',
  '--x:63.2%;--y:34.8%;--len:11px;--speed:0.74s;--delay:-0.17s;--a:0.28',
  '--x:66.6%;--y:77.3%;--len:16px;--speed:1.06s;--delay:-1.15s;--a:0.31',
  '--x:69.7%;--y:52.0%;--len:27px;--speed:1.09s;--delay:-0.83s;--a:0.36',
  '--x:74.1%;--y:11.0%;--len:25px;--speed:1.14s;--delay:-0.63s;--a:0.34',
  '--x:75.7%;--y:35.9%;--len:22px;--speed:1.35s;--delay:-1.10s;--a:0.25',
  '--x:78.7%;--y:73.1%;--len:20px;--speed:0.85s;--delay:-1.22s;--a:0.30',
  '--x:83.2%;--y:91.7%;--len:26px;--speed:1.14s;--delay:-0.91s;--a:0.31',
  '--x:86.6%;--y:58.3%;--len:21px;--speed:0.75s;--delay:-0.63s;--a:0.37',
  '--x:89.4%;--y:90.0%;--len:22px;--speed:1.17s;--delay:-1.24s;--a:0.40',
  '--x:92.4%;--y:6.3%;--len:11px;--speed:1.11s;--delay:-0.85s;--a:0.36',
  '--x:94.5%;--y:34.0%;--len:15px;--speed:1.37s;--delay:-1.13s;--a:0.25',
  '--x:98.8%;--y:19.5%;--len:14px;--speed:1.10s;--delay:-0.58s;--a:0.28',
]

const rainDrops = [
  '--x:7.0%;--speed:0.51s;--delay:-0.04s;--len:17px',
  '--x:12.1%;--speed:0.67s;--delay:-0.35s;--len:16px',
  '--x:20.3%;--speed:0.65s;--delay:-0.50s;--len:16px',
  '--x:26.8%;--speed:0.69s;--delay:-0.08s;--len:13px',
  '--x:32.0%;--speed:0.53s;--delay:-0.29s;--len:12px',
  '--x:32.7%;--speed:0.43s;--delay:-0.25s;--len:11px',
  '--x:38.8%;--speed:0.64s;--delay:-0.39s;--len:11px',
  '--x:47.1%;--speed:0.65s;--delay:-0.42s;--len:18px',
  '--x:51.8%;--speed:0.55s;--delay:-0.46s;--len:15px',
  '--x:56.6%;--speed:0.65s;--delay:-0.50s;--len:17px',
  '--x:65.7%;--speed:0.63s;--delay:-0.57s;--len:11px',
  '--x:66.8%;--speed:0.67s;--delay:-0.26s;--len:12px',
  '--x:72.1%;--speed:0.68s;--delay:-0.45s;--len:18px',
  '--x:79.6%;--speed:0.54s;--delay:-0.13s;--len:15px',
  '--x:86.7%;--speed:0.47s;--delay:-0.26s;--len:12px',
  '--x:91.5%;--speed:0.43s;--delay:-0.03s;--len:13px',
]

const snowFlakes = [
  '--x:4.5%;--speed:1.06s;--delay:-0.94s;--len:11px',
  '--x:12.0%;--speed:1.08s;--delay:-0.90s;--len:12px',
  '--x:24.4%;--speed:1.00s;--delay:-0.32s;--len:13px',
  '--x:31.6%;--speed:0.99s;--delay:-0.17s;--len:9px',
  '--x:38.5%;--speed:1.34s;--delay:-1.06s;--len:12px',
  '--x:48.0%;--speed:1.06s;--delay:-0.36s;--len:12px',
  '--x:54.3%;--speed:1.06s;--delay:-0.50s;--len:9px',
  '--x:59.2%;--speed:0.98s;--delay:-0.16s;--len:13px',
  '--x:71.4%;--speed:1.04s;--delay:-0.29s;--len:12px',
  '--x:77.1%;--speed:1.04s;--delay:-0.25s;--len:9px',
  '--x:81.3%;--speed:1.28s;--delay:-1.19s;--len:9px',
  '--x:92.0%;--speed:1.05s;--delay:-0.62s;--len:10px',
]

const hailStones = [
  '--x:7.3%;--speed:0.56s;--delay:-0.13s;--len:7px',
  '--x:10.7%;--speed:0.64s;--delay:-0.34s;--len:7px',
  '--x:17.1%;--speed:0.58s;--delay:-0.47s;--len:4px',
  '--x:24.2%;--speed:0.60s;--delay:-0.27s;--len:5px',
  '--x:31.3%;--speed:0.60s;--delay:-0.59s;--len:4px',
  '--x:35.3%;--speed:0.76s;--delay:-0.30s;--len:6px',
  '--x:41.0%;--speed:0.52s;--delay:-0.39s;--len:5px',
  '--x:48.9%;--speed:0.67s;--delay:-0.38s;--len:6px',
  '--x:51.5%;--speed:0.54s;--delay:-0.07s;--len:4px',
  '--x:56.5%;--speed:0.75s;--delay:-0.53s;--len:5px',
  '--x:66.1%;--speed:0.73s;--delay:-0.61s;--len:5px',
  '--x:67.4%;--speed:0.71s;--delay:-0.06s;--len:6px',
  '--x:73.9%;--speed:0.61s;--delay:-0.07s;--len:4px',
  '--x:78.6%;--speed:0.60s;--delay:-0.53s;--len:7px',
  '--x:87.8%;--speed:0.53s;--delay:-0.24s;--len:7px',
  '--x:92.4%;--speed:0.72s;--delay:-0.33s;--len:6px',
]
</script>

<style scoped>
.rz-weather-promo {
  position: fixed;
  inset: 0;
  z-index: 9500;
  display: grid;
  place-items: center;
  min-height: 100vh;
  min-height: 100dvh;
  padding:
    max(24px, var(--tg-content-safe-top, 0px), env(safe-area-inset-top))
    max(24px, env(safe-area-inset-right))
    max(24px, var(--tg-content-safe-bottom, 0px), env(safe-area-inset-bottom))
    max(24px, env(safe-area-inset-left));
  isolation: isolate;
  overflow: hidden;
  background: #ffffff;
  color: #242429;
  font-family: 'Montserrat', Arial, sans-serif;
}

.content {
  position: relative;
  z-index: 1;
  width: min(100%, 320px);
  text-align: center;
  display: grid;
  justify-items: stretch;
}

h1 {
  margin: 0;
  font: 700 clamp(22px, 6.4vw, 27px) / 1.16 'Montserrat', Arial, sans-serif;
  letter-spacing: -0.045em;
  color: #242429;
}

h1:focus {
  outline: none;
}

.subtitle {
  margin: 7px 0 0;
  color: #666670;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.55;
  text-wrap: pretty;
}

.rain-scene {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  contain: strict;
  -webkit-mask-image: radial-gradient(ellipse 42% 27% at 50% 62%, transparent 1%, #0007 65%, #000 100%);
  mask-image: radial-gradient(ellipse 42% 27% at 50% 62%, transparent 1%, #0007 65%, #000 100%);
}

.rain-scene i {
  position: absolute;
  top: var(--y);
  left: var(--x);
  height: var(--len);
  width: 1px;
  opacity: 0;
  background: linear-gradient(transparent, #879bb7);
  border-radius: 1px;
  animation: rzAmbientRain var(--speed) var(--delay) linear infinite;
}

@keyframes rzAmbientRain {
  0% {
    transform: translate(24px, -70px) rotate(16deg);
    opacity: 0;
  }
  18%,
  73% {
    opacity: var(--a);
  }
  100% {
    transform: translate(-29px, 135px) rotate(16deg);
    opacity: 0;
  }
}

.storm {
  position: relative;
  width: min(100%, 252px);
  height: 170px;
  margin: 0 auto 13px;
  pointer-events: none;
  contain: layout style;
}

.cloud {
  position: absolute;
  z-index: 2;
  display: block;
  width: 100%;
  height: auto;
  inset: 0 0 auto;
  overflow: visible;
  will-change: transform;
  animation: rzHoverCloud 4.8s ease-in-out infinite;
}

@keyframes rzHoverCloud {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-3px);
  }
}

.charge {
  opacity: 0;
  animation: rzThunder 6s ease-out infinite;
}

@keyframes rzThunder {
  0%,
  7%,
  15%,
  74%,
  83%,
  100% {
    opacity: 0;
  }
  9.5% {
    opacity: 0.83;
  }
  11.5% {
    opacity: 0.32;
  }
  77% {
    opacity: 0.72;
  }
  79% {
    opacity: 0.25;
  }
}

.precip {
  position: absolute;
  z-index: 1;
  left: 13%;
  right: 13%;
  top: 51%;
  height: 49%;
  overflow: hidden;
  opacity: 0;
}

.precip i {
  position: absolute;
  top: 2px;
  left: var(--x);
  will-change: transform, opacity;
}

.precip.rain {
  animation: rzRainPhase 6s linear infinite;
}

.precip.snow {
  animation: rzSnowPhase 6s linear infinite;
}

.precip.hail {
  animation: rzHailPhase 6s linear infinite;
}

@keyframes rzRainPhase {
  0%,
  29% {
    opacity: 1;
  }
  34%,
  100% {
    opacity: 0;
  }
}

@keyframes rzSnowPhase {
  0%,
  30%,
  68%,
  100% {
    opacity: 0;
  }
  34%,
  63% {
    opacity: 1;
  }
}

@keyframes rzHailPhase {
  0%,
  64% {
    opacity: 0;
  }
  69%,
  98% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

.precip.rain i {
  width: 1.75px;
  height: var(--len);
  background: linear-gradient(transparent, #597898);
  border-radius: 2px;
  animation: rzMainRain var(--speed) var(--delay) linear infinite;
}

@keyframes rzMainRain {
  0% {
    transform: translate(4px, -12px) rotate(16deg);
    opacity: 0;
  }
  18%,
  68% {
    opacity: 0.9;
  }
  100% {
    transform: translate(-19px, 79px) rotate(16deg);
    opacity: 0;
  }
}

.precip.snow i {
  line-height: 1;
  font-size: var(--len);
  font-style: normal;
  color: #6b819a;
  animation: rzMainSnow var(--speed) var(--delay) ease-in-out infinite;
}

@keyframes rzMainSnow {
  0% {
    transform: translate(0, -10px) rotate(0);
    opacity: 0;
  }
  22% {
    opacity: 0.9;
  }
  56% {
    transform: translate(-11px, 35px) rotate(82deg);
    opacity: 0.85;
  }
  78% {
    opacity: 0.74;
  }
  100% {
    transform: translate(9px, 77px) rotate(156deg);
    opacity: 0;
  }
}

.precip.hail i {
  width: var(--len);
  height: var(--len);
  border-radius: 50%;
  background: radial-gradient(circle at 29% 24%, #fff 0%, #dce6f3 31%, #8ca2bc 80%);
  box-shadow: inset 0 0 0 1px #768da94a, 0 1px 2px #405d7a2c;
  animation: rzMainHail var(--speed) var(--delay) linear infinite;
}

@keyframes rzMainHail {
  0% {
    transform: translate(-4px, -12px);
    opacity: 0;
  }
  17%,
  72% {
    opacity: 0.93;
  }
  89% {
    transform: translate(6px, 67px);
    opacity: 0.65;
  }
  100% {
    transform: translate(10px, 56px);
    opacity: 0;
  }
}

.storm-offers {
  min-height: 78px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  align-items: center;
}

.storm-offers--single {
  grid-template-columns: 1fr;
}

.storm-offers--two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0;
}

.storm-offers--many {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 0;
}

.storm-offers li {
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  gap: 7px;
  padding: 3px 4px;
  line-height: 1.18;
}

.storm-offers--two li + li {
  border-left: 1px solid #eeeef1;
}

.storm-offers--many li:nth-child(even) {
  border-left: 1px solid #eeeef1;
}

.storm-offers .threshold {
  font-size: 12px;
  font-weight: 550;
  color: #585861;
  white-space: nowrap;
}

.storm-offers strong {
  color: #e10b0b;
  font-family: 'Montserrat', Arial, sans-serif;
  font-size: clamp(23px, 7.3vw, 30px);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.04em;
  line-height: 1.08;
  white-space: nowrap;
  font-synthesis: none;
}

.read-progress {
  margin-top: 16px;
  display: grid;
  gap: 6px;
}

.read-progress .track {
  display: block;
  width: 100%;
  height: 3px;
  background: #ededf0;
  border-radius: 99px;
  overflow: hidden;
}

.read-progress .track i {
  display: block;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, #d80b0b, #ed2727);
  box-shadow: 0 0 5px #e10b0b24;
  transform-origin: left center;
  transform: scaleX(var(--read, 0));
  border-radius: inherit;
}

.read-actions {
  display: grid;
  margin-top: 8px;
}

.cta {
  position: relative;
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) 20px;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 49px;
  margin-top: 0;
  padding: 0 15px;
  border: 0;
  border-radius: 13px;
  background: #e10b0b;
  color: #ffffff;
  font: 600 13px / 1.2 'Montserrat', Arial, sans-serif;
  box-shadow: 0 7px 18px #e10b0b26;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 0.22s ease, color 0.18s ease, box-shadow 0.22s ease;
}

.cta > span:not(.read-counter) {
  grid-column: 2;
}

.cta svg {
  grid-column: 3;
  width: 20px;
  height: 20px;
}

.cta:active:not(:disabled) {
  background: #c90a0a;
}

.cta:focus-visible {
  outline: 2px solid #e10b0b;
  outline-offset: 3px;
}

.cta:disabled {
  background: #ececf0;
  color: #575760;
  box-shadow: none;
  cursor: default;
}

.read-counter {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: #64646d;
  font: 650 16px / 1 'Montserrat', Arial, sans-serif;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.cta:disabled > span:not(.read-counter),
.cta:disabled > svg {
  visibility: hidden;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

@media (max-height: 650px) {
  .storm {
    height: 142px;
    width: min(100%, 218px);
    margin-bottom: 9px;
  }
  .storm-offers {
    margin-top: 12px;
  }
  .read-progress {
    margin-top: 13px;
  }
}

@media (max-height: 440px) {
  .storm {
    width: 172px;
    height: 114px;
    margin-bottom: 5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cloud,
  .charge,
  .precip,
  .precip i,
  .rain-scene i {
    animation: none !important;
  }
  .rain-scene,
  .precip,
  .charge {
    display: none;
  }
  .cta {
    transition: none;
  }
}
</style>
