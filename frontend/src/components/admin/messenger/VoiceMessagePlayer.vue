<template>
  <div class="tg-voice" :class="{ 'tg-voice--out': outgoing }">
    <button
      type="button"
      class="tg-voice__play"
      :aria-label="playing ? 'Пауза' : 'Воспроизвести'"
      @click="togglePlay"
    >
      <span v-if="playing">❚❚</span>
      <span v-else>▶</span>
    </button>

    <div class="tg-voice__body">
      <div class="tg-voice__bars" @click="seekByClick">
        <span
          v-for="(bar, idx) in normalizedBars"
          :key="idx"
          class="tg-voice__bar"
          :class="{ 'tg-voice__bar--active': (idx / normalizedBars.length) <= progress }"
          :style="{ height: `${Math.max(20, Math.round(bar * 100))}%` }"
        />
      </div>
      <div class="tg-voice__meta">
        <span>{{ formattedTime }}</span>
        <button type="button" class="tg-voice__speed" @click="cycleSpeed">
          {{ playbackRate }}×
        </button>
      </div>
    </div>

    <audio
      ref="audioEl"
      :src="src"
      preload="metadata"
      @timeupdate="onTimeUpdate"
      @loadedmetadata="onLoaded"
      @ended="onEnded"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';

const props = defineProps<{
  src: string;
  duration?: number;
  waveform?: number[];
  outgoing?: boolean;
}>();

const audioEl = ref<HTMLAudioElement | null>(null);
const playing = ref(false);
const currentTime = ref(0);
const totalDuration = ref(props.duration || 0);
const playbackRate = ref(1);

const normalizedBars = computed(() => {
  const wf = Array.isArray(props.waveform) && props.waveform.length ? props.waveform : null;
  if (!wf) {
    return [0.35, 0.6, 0.85, 0.5, 0.9, 0.65, 0.4, 0.75, 0.95, 0.55, 0.7, 0.45, 0.8, 0.6, 0.35, 0.5, 0.75, 0.4, 0.6, 0.3];
  }
  const max = Math.max(1, ...wf);
  const step = Math.max(1, Math.floor(wf.length / 26));
  const out: number[] = [];
  for (let i = 0; i < wf.length && out.length < 26; i += step) {
    out.push(wf[i] / max);
  }
  return out;
});

const progress = computed(() => {
  if (!totalDuration.value) return 0;
  return Math.min(1, Math.max(0, currentTime.value / totalDuration.value));
});

const formattedTime = computed(() => {
  const sec = Math.round(playing.value ? currentTime.value : (totalDuration.value || props.duration || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
});

function togglePlay() {
  const el = audioEl.value;
  if (!el) return;
  if (playing.value) {
    el.pause();
    playing.value = false;
  } else {
    el.playbackRate = playbackRate.value;
    void el.play().then(() => { playing.value = true; }).catch(() => {});
  }
}

function onTimeUpdate() {
  if (audioEl.value) currentTime.value = audioEl.value.currentTime;
}

function onLoaded() {
  if (audioEl.value && Number.isFinite(audioEl.value.duration) && audioEl.value.duration > 0) {
    totalDuration.value = audioEl.value.duration;
  }
}

function onEnded() {
  playing.value = false;
  currentTime.value = 0;
}

function cycleSpeed() {
  playbackRate.value = playbackRate.value === 1 ? 1.5 : playbackRate.value === 1.5 ? 2 : 1;
  if (audioEl.value) audioEl.value.playbackRate = playbackRate.value;
}

function seekByClick(ev: MouseEvent) {
  const el = audioEl.value;
  if (!el || !totalDuration.value) return;
  const target = ev.currentTarget as HTMLElement;
  const rect = target.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
  el.currentTime = ratio * totalDuration.value;
  currentTime.value = el.currentTime;
}

onBeforeUnmount(() => {
  audioEl.value?.pause();
});
</script>

<style scoped>
.tg-voice {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 205px;
  padding: 2px 0;
}
.tg-voice__play {
  width: 38px;
  height: 38px;
  border-radius: 999px;
  border: 0;
  background: var(--tg-accent-gradient, var(--tg-primary-solid));
  color: #fff;
  font-size: 12px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.18);
  transition: transform 120ms ease, filter 120ms ease;
}
.tg-voice__play:hover {
  transform: scale(1.06);
  filter: brightness(1.06);
}
.tg-voice__play:active {
  transform: scale(0.95);
}
.tg-voice--out .tg-voice__play {
  background: rgba(255, 255, 255, 0.24);
  color: #fff;
}
.tg-voice__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.tg-voice__bars {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 22px;
  cursor: pointer;
}
.tg-voice__bar {
  flex: 1;
  border-radius: 2px;
  background: var(--tg-accent-soft);
  transition: background-color 120ms ease;
}
.tg-voice__bar--active {
  background: var(--tg-accent);
}
.tg-voice--out .tg-voice__bar {
  background: rgba(255, 255, 255, 0.35);
}
.tg-voice--out .tg-voice__bar--active {
  background: #ffffff;
}
:global(.tg-crm[data-theme="light"]) .tg-voice--out .tg-voice__play {
  background: #4fae4e;
  color: #ffffff;
}
:global(.tg-crm[data-theme="light"]) .tg-voice--out .tg-voice__bar {
  background: rgba(79, 174, 78, 0.28);
}
:global(.tg-crm[data-theme="light"]) .tg-voice--out .tg-voice__bar--active {
  background: #4fae4e;
}
:global(.tg-crm[data-theme="light"]) .tg-voice--out .tg-voice__speed {
  background: rgba(79, 174, 78, 0.16);
  color: #2c6f2b;
}
.tg-voice__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}
.tg-voice__speed {
  border: 0;
  border-radius: 6px;
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(24, 93, 255, 0.12);
  color: inherit;
  cursor: pointer;
}
.tg-voice--out .tg-voice__speed {
  background: rgba(255, 255, 255, 0.22);
}
</style>
