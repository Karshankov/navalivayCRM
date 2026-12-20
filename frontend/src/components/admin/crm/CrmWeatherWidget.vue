<template>
  <div
    ref="rootRef"
    class="crm-weather-widget"
    @keydown.esc.stop="isOpen = false"
  >
    <button
      type="button"
      class="crm-weather-trigger"
      :class="{
        'crm-weather-trigger--open': isOpen,
        'crm-weather-trigger--error': !loading && !weather && hasError,
      }"
      data-test="orders-weather-widget"
      :aria-expanded="isOpen"
      aria-haspopup="dialog"
      :title="triggerTitle"
      @click="onTriggerClick"
    >
      <template v-if="weather">
        <span class="crm-weather-now">
          <span class="crm-weather-icon-wrap" :data-icon="weather.current.icon" aria-hidden="true">
            <svg v-if="weather.current.icon === 'sun'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="4.5" fill="currentColor" fill-opacity="0.2" />
              <path stroke-linecap="round" d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
            </svg>
            <svg v-else-if="weather.current.icon === 'moon'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" fill="currentColor" fill-opacity="0.16" d="M20.35 15.35A9 9 0 0 1 8.65 3.65a9 9 0 1 0 11.7 11.7Z" />
            </svg>
            <svg v-else-if="weather.current.icon === 'partly-cloudy-day' || weather.current.icon === 'partly-cloudy-night'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <circle cx="8.5" cy="8.5" r="3" fill="currentColor" fill-opacity="0.2" />
              <path stroke-linecap="round" d="M8.5 3v1.2M3.5 8.5H2.3M5 5l.8.8M12 5l-.8.8" />
              <path stroke-linecap="round" stroke-linejoin="round" fill="currentColor" fill-opacity="0.12" d="M8.5 18.5h8.2a3.3 3.3 0 0 0 .3-6.58A4.6 4.6 0 0 0 8.1 10.6a3.5 3.5 0 0 0 .4 7.9Z" />
            </svg>
            <svg v-else-if="weather.current.icon === 'rain' || weather.current.icon === 'heavy-rain'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path stroke-linecap="round" stroke-linejoin="round" fill="currentColor" fill-opacity="0.14" d="M6.8 14.5h10a3.5 3.5 0 0 0 .3-6.98 5 5 0 0 0-9.6-1.2A3.7 3.7 0 0 0 6.8 14.5Z" />
              <path stroke-linecap="round" d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3" />
            </svg>
            <svg v-else-if="weather.current.icon === 'snow' || weather.current.icon === 'sleet'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path stroke-linecap="round" stroke-linejoin="round" fill="currentColor" fill-opacity="0.14" d="M6.8 14.5h10a3.5 3.5 0 0 0 .3-6.98 5 5 0 0 0-9.6-1.2A3.7 3.7 0 0 0 6.8 14.5Z" />
              <circle cx="8.5" cy="18.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="12.5" cy="19.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="16.5" cy="18.5" r="1" fill="currentColor" stroke="none" />
            </svg>
            <svg v-else-if="weather.current.icon === 'thunder'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path stroke-linecap="round" stroke-linejoin="round" fill="currentColor" fill-opacity="0.14" d="M6.8 14h10a3.5 3.5 0 0 0 .3-6.98 5 5 0 0 0-9.6-1.2A3.7 3.7 0 0 0 6.8 14Z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M13 14l-2.5 4h3l-1.5 3.5" />
            </svg>
            <svg v-else-if="weather.current.icon === 'fog'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path stroke-linecap="round" d="M4 9h16M5 13h14M7 17h10" />
            </svg>
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path stroke-linecap="round" stroke-linejoin="round" fill="currentColor" fill-opacity="0.14" d="M6.8 17h10.2a3.8 3.8 0 0 0 .35-7.58A5.2 5.2 0 0 0 7.2 7.9 4 4 0 0 0 6.8 17Z" />
            </svg>
          </span>
          <span class="crm-weather-city">Гомель</span>
          <strong class="crm-weather-temp">{{ formatTemp(weather.current.temp) }}</strong>
          <span class="crm-weather-cond">{{ weather.current.condition }}</span>
        </span>

        <span v-if="weather.tomorrow" class="crm-weather-divider" aria-hidden="true" />

        <span v-if="weather.tomorrow" class="crm-weather-tomorrow">
          <span class="crm-weather-tomorrow-label">Завтра</span>
          <strong class="crm-weather-tomorrow-range">{{ formatTempRange(weather.tomorrow.tempMin, weather.tomorrow.tempMax) }}</strong>
        </span>
      </template>

      <template v-else-if="loading">
        <span class="crm-weather-loading">Гомель · …</span>
      </template>

      <template v-else>
        <span class="crm-weather-loading">Погода н/д</span>
      </template>
    </button>

    <div
      v-if="isOpen && weather"
      class="crm-weather-popover"
      role="dialog"
      aria-label="Подробный прогноз погоды в Гомеле"
    >
      <div class="crm-weather-pop-head">
        <div>
          <div class="crm-weather-pop-title">Гомель · Погода</div>
          <div class="crm-weather-pop-sub">
            {{ weather.source }} (ECMWF) · обн. {{ formatClock(weather.updatedAt) }}
          </div>
        </div>
        <button
          type="button"
          class="crm-weather-refresh-btn"
          :disabled="loading"
          title="Обновить прогноз"
          aria-label="Обновить прогноз"
          @click.stop="fetchWeather(true)"
        >
          <svg :class="{ 'animate-spin': loading }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
        </button>
      </div>

      <div class="crm-weather-pop-now">
        <div class="crm-weather-pop-now-main">
          <div class="crm-weather-pop-temp">{{ formatTemp(weather.current.temp) }}</div>
          <div>
            <div class="crm-weather-pop-cond">{{ weather.current.condition }}</div>
            <div v-if="weather.current.feelsLike !== null" class="crm-weather-pop-feels">
              Ощущается как {{ formatTemp(weather.current.feelsLike) }}
            </div>
          </div>
        </div>

        <div class="crm-weather-pop-metrics">
          <div class="crm-weather-metric">
            <span>Ветер</span>
            <strong>{{ weather.current.windSpeed ?? '—' }} м/с</strong>
          </div>
          <div class="crm-weather-metric">
            <span>Осадки</span>
            <strong>{{ weather.current.precipitation ?? 0 }} мм</strong>
          </div>
          <div class="crm-weather-metric">
            <span>Влажность</span>
            <strong>{{ weather.current.humidity ?? '—' }}%</strong>
          </div>
          <div class="crm-weather-metric">
            <span>Давление</span>
            <strong>{{ weather.current.pressureMmHg ?? '—' }} мм</strong>
          </div>
        </div>
      </div>

      <div v-if="weather.nextHours?.length" class="crm-weather-pop-hours">
        <div v-for="slot in weather.nextHours" :key="slot.time" class="crm-weather-hour-item">
          <span class="crm-weather-hour-time">{{ slot.time }}</span>
          <strong class="crm-weather-hour-temp">{{ formatTemp(slot.temp) }}</strong>
          <span class="crm-weather-hour-precip" :class="{ 'is-wet': slot.precip > 0 }">
            {{ slot.precip > 0 ? `${slot.precip} мм` : 'сухо' }}
          </span>
        </div>
      </div>

      <div v-if="weather.tomorrow" class="crm-weather-pop-tomorrow">
        <div class="crm-weather-pop-tomorrow-left">
          <span class="crm-weather-pop-tomorrow-tag">Завтра · {{ formatDateLabel(weather.tomorrow.date) }}</span>
          <span class="crm-weather-pop-tomorrow-cond">{{ weather.tomorrow.condition }}</span>
        </div>
        <div class="crm-weather-pop-tomorrow-right">
          <strong>{{ formatTempRange(weather.tomorrow.tempMin, weather.tomorrow.tempMax) }}</strong>
          <span>
            ветер до {{ weather.tomorrow.windMax }} м/с · осадки {{ weather.tomorrow.precipitationSum }} мм
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';

interface WeatherCurrent {
  temp: number | null;
  feelsLike: number | null;
  windSpeed: number | null;
  humidity: number | null;
  pressureMmHg: number | null;
  precipitation: number;
  symbolCode: string;
  icon: string;
  condition: string;
}

interface WeatherTomorrow {
  date: string;
  tempMin: number | null;
  tempMax: number | null;
  windMax: number;
  precipitationSum: number;
  symbolCode: string;
  icon: string;
  condition: string;
}

interface WeatherNextHour {
  time: string;
  temp: number | null;
  icon: string;
  condition: string;
  precip: number;
}

interface WeatherPayload {
  location: string;
  source: string;
  updatedAt: string;
  current: WeatherCurrent;
  tomorrow: WeatherTomorrow | null;
  nextHours: WeatherNextHour[];
}

const weather = ref<WeatherPayload | null>(null);
const loading = ref(false);
const hasError = ref(false);
const isOpen = ref(false);
const rootRef = ref<HTMLElement | null>(null);
let refreshTimer: ReturnType<typeof setInterval> | null = null;

function formatTemp(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${value}°`;
}

function formatTempRange(min: number | null | undefined, max: number | null | undefined): string {
  if (typeof min !== 'number' || typeof max !== 'number') return '—';
  if (min === max) return formatTemp(max);
  return `${formatTemp(min)}…${formatTemp(max)}`;
}

function formatClock(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Minsk',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

const triggerTitle = computed(() => {
  if (!weather.value?.current) return 'Погода в Гомеле (нажмите для обновления)';
  const nowPart = `Гомель сейчас: ${formatTemp(weather.value.current.temp)}, ${weather.value.current.condition}`;
  const tomorrowPart = weather.value.tomorrow
    ? ` · Завтра: ${formatTempRange(weather.value.tomorrow.tempMin, weather.value.tomorrow.tempMax)}, ${weather.value.tomorrow.condition}`
    : '';
  return `${nowPart}${tomorrowPart}. Нажмите для подробностей`;
});

async function fetchWeather(force = false) {
  loading.value = true;
  hasError.value = false;
  try {
    const url = force ? '/api/admin/crm/weather?refresh=1' : '/api/admin/crm/weather';
    const response = await fetch(url, { credentials: 'include' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    if (!data || typeof data !== 'object' || !data.current) {
      throw new Error('Invalid weather payload');
    }
    weather.value = data;
  } catch {
    hasError.value = true;
  } finally {
    loading.value = false;
  }
}

function onTriggerClick() {
  if (!weather.value) {
    void fetchWeather(true);
    return;
  }
  isOpen.value = !isOpen.value;
}

function handleDocumentClick(event: MouseEvent) {
  if (!isOpen.value) return;
  const target = event.target as Node | null;
  if (rootRef.value && target && !rootRef.value.contains(target)) {
    isOpen.value = false;
  }
}

onMounted(() => {
  void fetchWeather(false);
  refreshTimer = setInterval(() => {
    void fetchWeather(false);
  }, 20 * 60 * 1000);
  document.addEventListener('click', handleDocumentClick);
});

onUnmounted(() => {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
  document.removeEventListener('click', handleDocumentClick);
});
</script>

<style scoped>
.crm-weather-widget {
  position: relative;
  flex-shrink: 0;
}

.crm-weather-trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 11px;
  border: 1px solid #dce8fa;
  border-radius: 10px;
  background: #f7fbff;
  color: #081b4b;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.crm-weather-trigger:hover,
.crm-weather-trigger--open {
  background: #edf4ff;
  border-color: #b8cef5;
}

.crm-weather-trigger--error {
  color: #66799e;
}

.crm-weather-now {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.crm-weather-icon-wrap {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  color: #1759ed;
}

.crm-weather-icon-wrap[data-icon='sun'] {
  color: #f59e0b;
}

.crm-weather-icon-wrap[data-icon='partly-cloudy-day'] {
  color: #d97706;
}

.crm-weather-icon-wrap[data-icon='rain'],
.crm-weather-icon-wrap[data-icon='heavy-rain'] {
  color: #0284c7;
}

.crm-weather-icon-wrap[data-icon='snow'],
.crm-weather-icon-wrap[data-icon='sleet'] {
  color: #4f46e5;
}

.crm-weather-icon-wrap svg {
  width: 18px;
  height: 18px;
}

.crm-weather-city {
  color: #66799e;
  font-weight: 600;
}

.crm-weather-temp {
  font-size: 13px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  color: #081b4b;
}

.crm-weather-cond {
  color: #445679;
  font-weight: 600;
  max-width: 130px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.crm-weather-divider {
  width: 1px;
  height: 16px;
  background: #d7e3f5;
  flex-shrink: 0;
}

.crm-weather-tomorrow {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.crm-weather-tomorrow-label {
  color: #66799e;
  font-weight: 600;
}

.crm-weather-tomorrow-range {
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  color: #1759ed;
}

.crm-weather-loading {
  color: #66799e;
  font-weight: 600;
}

.crm-weather-popover {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 65;
  width: 316px;
  max-width: calc(100vw - 24px);
  padding: 14px;
  border: 1px solid #dce8fa;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 14px 36px rgba(15, 36, 84, 0.16);
  display: grid;
  gap: 12px;
}

.crm-weather-pop-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.crm-weather-pop-title {
  font-size: 14px;
  font-weight: 750;
  color: #081b4b;
}

.crm-weather-pop-sub {
  margin-top: 2px;
  font-size: 11px;
  color: #66799e;
}

.crm-weather-refresh-btn {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid #e4ecf8;
  border-radius: 8px;
  background: #f7fbff;
  color: #445679;
  cursor: pointer;
}

.crm-weather-refresh-btn:hover:not(:disabled) {
  background: #edf4ff;
  color: #1759ed;
}

.crm-weather-refresh-btn svg {
  width: 14px;
  height: 14px;
}

.crm-weather-pop-now {
  padding: 10px 12px;
  border-radius: 12px;
  background: linear-gradient(135deg, #f5f9ff 0%, #eef4ff 100%);
  border: 1px solid #e1ebfa;
  display: grid;
  gap: 10px;
}

.crm-weather-pop-now-main {
  display: flex;
  align-items: center;
  gap: 12px;
}

.crm-weather-pop-temp {
  font-size: 28px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: #081b4b;
}

.crm-weather-pop-cond {
  font-size: 13px;
  font-weight: 700;
  color: #102456;
}

.crm-weather-pop-feels {
  font-size: 11.5px;
  color: #5b6e91;
  margin-top: 2px;
}

.crm-weather-pop-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.crm-weather-metric {
  display: grid;
  gap: 2px;
  padding: 6px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.78);
  text-align: center;
}

.crm-weather-metric span {
  font-size: 10px;
  color: #66799e;
}

.crm-weather-metric strong {
  font-size: 11.5px;
  font-weight: 700;
  color: #081b4b;
  font-variant-numeric: tabular-nums;
}

.crm-weather-pop-hours {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.crm-weather-hour-item {
  display: grid;
  gap: 2px;
  padding: 7px 6px;
  border-radius: 10px;
  border: 1px solid #edf2fa;
  background: #fafcff;
  text-align: center;
}

.crm-weather-hour-time {
  font-size: 10.5px;
  color: #66799e;
  font-variant-numeric: tabular-nums;
}

.crm-weather-hour-temp {
  font-size: 13px;
  font-weight: 750;
  color: #081b4b;
  font-variant-numeric: tabular-nums;
}

.crm-weather-hour-precip {
  font-size: 10px;
  color: #8999b7;
}

.crm-weather-hour-precip.is-wet {
  color: #0284c7;
  font-weight: 650;
}

.crm-weather-pop-tomorrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 12px;
  border: 1px solid #e6eef9;
  background: #f9fbff;
}

.crm-weather-pop-tomorrow-left {
  display: grid;
  gap: 2px;
}

.crm-weather-pop-tomorrow-tag {
  font-size: 11px;
  font-weight: 700;
  color: #1759ed;
}

.crm-weather-pop-tomorrow-cond {
  font-size: 12px;
  font-weight: 600;
  color: #233e70;
}

.crm-weather-pop-tomorrow-right {
  display: grid;
  gap: 2px;
  text-align: right;
}

.crm-weather-pop-tomorrow-right strong {
  font-size: 13.5px;
  font-weight: 750;
  color: #081b4b;
  font-variant-numeric: tabular-nums;
}

.crm-weather-pop-tomorrow-right span {
  font-size: 10.5px;
  color: #66799e;
}

@media (max-width: 1120px) {
  .crm-weather-cond {
    display: none;
  }
}

@media (max-width: 700px) {
  .crm-weather-widget {
    order: 4;
    width: 100%;
  }

  .crm-weather-trigger {
    width: 100%;
    height: 38px;
    justify-content: space-between;
  }

  .crm-weather-cond {
    display: inline;
    max-width: 110px;
  }

  .crm-weather-popover {
    left: 0;
    right: 0;
    width: 100%;
    max-width: none;
  }
}
</style>
