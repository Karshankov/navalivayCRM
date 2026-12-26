<template>
  <Teleport to="body">
    <div v-if="open" class="tg-crm tg-an-backdrop" :data-theme="store.theme" data-chats-portal="true" @click.self="$emit('close')">
    <div class="tg-an-modal">
      <header class="tg-an-head">
        <div>
          <h3>Аналитика мессенджера</h3>
          <p>Скорость ответа, активность по часам (Минск) и нагрузка по менеджерам</p>
        </div>
        <button type="button" class="tg-an-close" @click="$emit('close')">✕</button>
      </header>

      <div class="tg-an-body">
        <div v-if="loading" class="tg-an-empty">Загружаем статистику…</div>
        <template v-else-if="stats">
          <div class="tg-an-cards">
            <div class="tg-an-card">
              <span>Всего сообщений</span>
              <strong>{{ stats.totals.total_messages }}</strong>
            </div>
            <div class="tg-an-card">
              <span>Входящие / Исходящие</span>
              <strong>{{ stats.totals.incoming_count }} / {{ stats.totals.outgoing_count }}</strong>
            </div>
            <div class="tg-an-card">
              <span>Активных диалогов</span>
              <strong>{{ stats.totals.active_dialogs }}</strong>
            </div>
            <div class="tg-an-card tg-an-card--accent">
              <span>Среднее время ответа</span>
              <strong>{{ stats.avg_first_response_min != null ? `${stats.avg_first_response_min} мин` : '—' }}</strong>
            </div>
          </div>

          <!-- Активность по часам (0..23 Минск) -->
          <div class="tg-an-section">
            <div class="tg-an-section__title">Нагрузка по часам (Минск)</div>
            <div class="tg-an-chart">
              <div
                v-for="h in stats.hourly"
                :key="h.hour"
                class="tg-an-bar-wrap"
                :title="`${String(h.hour).padStart(2, '0')}:00 — ${h.count} сообщ.`"
              >
                <div
                  class="tg-an-bar"
                  :style="{ height: `${Math.max(4, Math.round((h.count / maxHourly) * 100))}%` }"
                />
                <span v-if="h.hour % 3 === 0" class="tg-an-bar-label">{{ h.hour }}</span>
              </div>
            </div>
          </div>

          <!-- Кто сколько ответил -->
          <div class="tg-an-section">
            <div class="tg-an-section__title">Исходящие сообщения по источнику</div>
            <div v-if="!stats.by_employee.length" class="tg-an-empty">Пока нет исходящих</div>
            <div v-else class="tg-an-emp-list">
              <div v-for="row in stats.by_employee" :key="row.employee_id" class="tg-an-emp-row">
                <span>{{ labelSource(row.employee_id) }}</span>
                <strong>{{ row.sent_count }}</strong>
              </div>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useMessengerStore } from '@/stores/messenger';

interface AnalyticsPayload {
  totals: { total_messages: number; incoming_count: number; outgoing_count: number; active_dialogs: number };
  avg_first_response_min: number | null;
  response_samples: number;
  by_employee: Array<{ employee_id: string; sent_count: number }>;
  hourly: Array<{ hour: number; count: number }>;
}

const props = defineProps<{ open: boolean }>();
defineEmits<{ close: [] }>();

const store = useMessengerStore();
const loading = ref(false);
const stats = ref<AnalyticsPayload | null>(null);

const maxHourly = computed(() => {
  if (!stats.value?.hourly?.length) return 1;
  return Math.max(1, ...stats.value.hourly.map((h) => h.count));
});

function labelSource(id: string) {
  if (id === 'telegram_app') return 'Telegram (приложение / авто-уведомления)';
  if (id === 'automation') return 'Автоматизации CRM';
  return `Сотрудник ${id}`;
}

watch(() => props.open, async (isOpen) => {
  if (!isOpen) return;
  loading.value = true;
  try {
    const q = store.activeAccountId ? `?accountId=${encodeURIComponent(store.activeAccountId)}` : '';
    stats.value = await store.apiFetch<AnalyticsPayload>(`/analytics${q}`);
  } catch {
    stats.value = null;
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.tg-an-backdrop {
  position: fixed;
  inset: 0;
  z-index: 135;
  background: rgba(0, 0, 0, 0.62);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 16px;
}
.tg-an-modal {
  width: 100%;
  max-width: 600px;
  max-height: 86vh;
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  background: var(--tg-surface);
  color: var(--tg-ink);
  border: 1px solid var(--tg-border-strong);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
  overflow: hidden;
}
.tg-an-head {
  display: flex; justify-content: space-between; align-items: flex-start;
  padding: 16px 20px; border-bottom: 1px solid var(--tg-border);
}
.tg-an-head h3 { margin: 0; font-size: 16px; font-weight: 700; }
.tg-an-head p { margin: 3px 0 0; font-size: 12px; color: var(--tg-ink-secondary); }
.tg-an-close {
  border: 0; background: transparent; color: var(--tg-ink-secondary);
  font-size: 16px; width: 32px; height: 32px; border-radius: 50%; cursor: pointer;
}
.tg-an-close:hover { background: var(--tg-surface-hover); color: var(--tg-ink); }
.tg-an-body { padding: 16px 20px 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; }
.tg-an-empty { text-align: center; font-size: 13px; color: var(--tg-ink-muted); padding: 18px; }
.tg-an-cards { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.tg-an-card {
  padding: 12px 14px; border-radius: 12px;
  background: var(--tg-surface-muted); border: 1px solid var(--tg-border);
  display: flex; flex-direction: column; gap: 4px;
}
.tg-an-card span { font-size: 11.5px; color: var(--tg-ink-secondary); }
.tg-an-card strong { font-size: 20px; font-weight: 700; }
.tg-an-card--accent strong { color: var(--tg-accent); }
.tg-an-section { display: flex; flex-direction: column; gap: 8px; }
.tg-an-section__title { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--tg-ink-muted); }
.tg-an-chart {
  height: 120px; display: grid; grid-template-columns: repeat(24, 1fr);
  gap: 3px; align-items: end; padding: 10px 8px 22px;
  background: var(--tg-surface-muted); border-radius: 12px; border: 1px solid var(--tg-border);
}
.tg-an-bar-wrap { position: relative; height: 100%; display: flex; align-items: flex-end; justify-content: center; }
.tg-an-bar { width: 100%; border-radius: 3px 3px 0 0; background: var(--tg-accent); min-height: 3px; }
.tg-an-bar-label { position: absolute; bottom: -17px; font-size: 10px; color: var(--tg-ink-muted); }
.tg-an-emp-list { display: flex; flex-direction: column; gap: 6px; }
.tg-an-emp-row {
  display: flex; justify-content: space-between; align-items: center;
  padding: 9px 12px; border-radius: 10px;
  background: var(--tg-surface-muted); border: 1px solid var(--tg-border);
  font-size: 13px;
}
</style>
