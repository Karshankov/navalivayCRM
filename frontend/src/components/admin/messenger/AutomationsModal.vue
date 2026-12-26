<template>
  <Teleport to="body">
    <div v-if="open" class="tg-crm tg-auto-backdrop" :data-theme="store.theme" data-chats-portal="true" @click.self="$emit('close')">
    <div class="tg-auto-modal">
      <header class="tg-auto-head">
        <div>
          <h3>⚡ Автоматизации Telegram</h3>
          <p>Автоответы в нерабочее время, авто-теги и триггеры по ключевым словам</p>
        </div>
        <button type="button" class="tg-auto-close" @click="$emit('close')">✕</button>
      </header>

      <div class="tg-auto-body">
        <!-- Список правил -->
        <div v-if="loading" class="tg-auto-empty">Загружаем правила…</div>
        <div v-else-if="!rules.length" class="tg-auto-empty">Правил пока нет</div>

        <div v-else class="tg-auto-list">
          <div v-for="rule in rules" :key="rule.id" class="tg-auto-card">
            <div class="tg-auto-card__top">
              <div class="tg-auto-card__info">
                <strong>{{ rule.name }}</strong>
                <div class="tg-auto-card__badges">
                  <span class="tg-auto-pill">{{ triggerLabel(rule.trigger_type) }}</span>
                  <span class="tg-auto-runs">Срабатываний: {{ rule.runs_count }}</span>
                </div>
              </div>

              <div class="tg-auto-card__controls">
                <button
                  type="button"
                  class="tg-auto-toggle"
                  :class="{ on: rule.is_enabled }"
                  :title="rule.is_enabled ? 'Выключить' : 'Включить'"
                  @click="toggleRule(rule)"
                />
                <button type="button" class="tg-auto-del" title="Удалить" @click="deleteRule(rule.id)">🗑</button>
              </div>
            </div>

            <div class="tg-auto-card__desc">
              <template v-if="rule.trigger_type === 'off_hours'">
                График: {{ rule.config.workStart || '10:30' }}–{{ rule.config.workEnd || '21:00' }} (Минск), пауза {{ rule.config.cooldownHours ?? 6 }}ч ·
                <em>«{{ rule.config.replyText }}»</em>
              </template>
              <template v-else-if="rule.trigger_type === 'keyword_tag'">
                Слова: <code>{{ (rule.config.keywords || []).join(', ') }}</code> → тег <strong>{{ tagName(rule.config.tagId) }}</strong>
              </template>
              <template v-else-if="rule.trigger_type === 'keyword_reply'">
                Слова: <code>{{ (rule.config.keywords || []).join(', ') }}</code> → <em>«{{ rule.config.replyText }}»</em>
              </template>
              <template v-else>
                Статус заказа: <strong>{{ rule.config.status }}</strong> → <em>«{{ rule.config.replyText }}»</em>
              </template>
            </div>
          </div>
        </div>

        <!-- Кнопка и форма добавления -->
        <button
          v-if="!creating"
          type="button"
          class="tg-auto-btn-primary"
          @click="creating = true"
        >
          + Новое правило автоматизации
        </button>

        <div v-else class="tg-auto-form">
          <div class="tg-auto-field">
            <label>Название правила</label>
            <input v-model="form.name" type="text" placeholder="Например: Автоответ на вопрос про адрес" />
          </div>

          <div class="tg-auto-field">
            <label>Тип триггера</label>
            <select v-model="form.trigger_type">
              <option value="off_hours">Нерабочее время (автоответ)</option>
              <option value="keyword_tag">Авто-тег по ключевым словам</option>
              <option value="keyword_reply">Автоответ по ключевым словам</option>
              <option value="order_status">Смена статуса заказа</option>
            </select>
          </div>

          <div v-if="form.trigger_type === 'off_hours'" class="tg-auto-grid2">
            <div class="tg-auto-field">
              <label>Начало рабочего дня (Минск)</label>
              <input v-model="form.workStart" type="time" />
            </div>
            <div class="tg-auto-field">
              <label>Конец рабочего дня</label>
              <input v-model="form.workEnd" type="time" />
            </div>
          </div>

          <div v-if="form.trigger_type === 'keyword_tag' || form.trigger_type === 'keyword_reply'" class="tg-auto-field">
            <label>Ключевые слова (через запятую)</label>
            <input v-model="form.keywords" type="text" placeholder="адрес, где находитесь, доставка" />
          </div>

          <div v-if="form.trigger_type === 'keyword_tag'" class="tg-auto-field">
            <label>Какой тег CRM присвоить</label>
            <select v-model="form.tagId">
              <option v-for="t in store.tags" :key="t.id" :value="t.id">{{ t.name }}</option>
            </select>
          </div>

          <div v-if="form.trigger_type === 'order_status'" class="tg-auto-field">
            <label>Статус заказа</label>
            <select v-model="form.orderStatus">
              <option value="completed">Собран</option>
              <option value="delivered">Выдан</option>
              <option value="cancelled">Отменён</option>
            </select>
          </div>

          <div v-if="form.trigger_type !== 'keyword_tag'" class="tg-auto-field">
            <label>Текст автоответа</label>
            <textarea v-model="form.replyText" rows="3" placeholder="Текст сообщения клиенту…" />
          </div>

          <div v-if="form.trigger_type === 'off_hours' || form.trigger_type === 'keyword_reply'" class="tg-auto-field">
            <label>Пауза перед повторной отправкой одному клиенту (часов)</label>
            <input v-model.number="form.cooldownHours" type="number" min="1" max="168" />
          </div>

          <div class="tg-auto-form__actions">
            <button type="button" class="tg-auto-btn-ghost" @click="creating = false">Отмена</button>
            <button type="button" class="tg-auto-btn-primary" :disabled="!form.name.trim()" @click="createRule">
              Сохранить правило
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { useMessengerStore } from '@/stores/messenger';

interface AutomationRule {
  id: string;
  name: string;
  trigger_type: 'off_hours' | 'keyword_tag' | 'keyword_reply' | 'order_status';
  is_enabled: boolean;
  config: Record<string, any>;
  runs_count: number;
}

const props = defineProps<{ open: boolean }>();
defineEmits<{ close: [] }>();

const store = useMessengerStore();
const rules = ref<AutomationRule[]>([]);
const loading = ref(false);
const creating = ref(false);

const form = reactive({
  name: '',
  trigger_type: 'off_hours' as AutomationRule['trigger_type'],
  workStart: '10:30',
  workEnd: '21:00',
  keywords: '',
  tagId: '',
  orderStatus: 'completed',
  replyText: '',
  cooldownHours: 6,
});

function triggerLabel(t: string) {
  const map: Record<string, string> = {
    off_hours: 'Нерабочее время',
    keyword_tag: 'Авто-тег',
    keyword_reply: 'Автоответ по слову',
    order_status: 'Статус заказа',
  };
  return map[t] || t;
}

function tagName(tagId?: string) {
  return store.tags.find((t) => t.id === tagId)?.name || tagId || '—';
}

async function fetchRules() {
  loading.value = true;
  try {
    const data = await store.apiFetch<{ ok: boolean; rules: AutomationRule[] }>('/automations');
    rules.value = data.rules || [];
  } finally {
    loading.value = false;
  }
}

async function toggleRule(rule: AutomationRule) {
  const next = !rule.is_enabled;
  rule.is_enabled = next;
  await store.apiFetch(`/automations/${encodeURIComponent(rule.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_enabled: next }),
  });
}

async function deleteRule(id: string) {
  if (!window.confirm('Удалить это правило автоматизации?')) return;
  await store.apiFetch(`/automations/${encodeURIComponent(id)}`, { method: 'DELETE' });
  rules.value = rules.value.filter((r) => r.id !== id);
}

async function createRule() {
  if (!form.name.trim()) return;
  const keywords = form.keywords
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  const config: Record<string, any> =
    form.trigger_type === 'off_hours'
      ? { workStart: form.workStart, workEnd: form.workEnd, cooldownHours: form.cooldownHours, replyText: form.replyText.trim() }
      : form.trigger_type === 'keyword_tag'
        ? { keywords, tagId: form.tagId || store.tags[0]?.id || '' }
        : form.trigger_type === 'keyword_reply'
          ? { keywords, cooldownHours: form.cooldownHours, replyText: form.replyText.trim() }
          : { status: form.orderStatus, replyText: form.replyText.trim() };

  await store.apiFetch('/automations', {
    method: 'POST',
    body: JSON.stringify({
      name: form.name.trim(),
      trigger_type: form.trigger_type,
      is_enabled: true,
      config,
    }),
  });
  form.name = '';
  form.keywords = '';
  form.replyText = '';
  creating.value = false;
  await fetchRules();
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      if (!form.tagId && store.tags.length) form.tagId = store.tags[0].id;
      void fetchRules();
    }
  },
);
</script>

<style scoped>
.tg-auto-backdrop {
  position: fixed;
  inset: 0;
  z-index: 130;
  background: rgba(0, 0, 0, 0.62);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 16px;
}
.tg-auto-modal {
  width: 100%;
  max-width: 560px;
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
.tg-auto-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 16px 20px;
  border-bottom: 1px solid var(--tg-border);
}
.tg-auto-head h3 { margin: 0; font-size: 16px; font-weight: 700; }
.tg-auto-head p { margin: 3px 0 0; font-size: 12px; color: var(--tg-ink-secondary); }
.tg-auto-close {
  border: 0; background: transparent; color: var(--tg-ink-secondary);
  font-size: 16px; width: 32px; height: 32px; border-radius: 50%; cursor: pointer;
}
.tg-auto-close:hover { background: var(--tg-surface-hover); color: var(--tg-ink); }
.tg-auto-body {
  padding: 16px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tg-auto-empty { text-align: center; font-size: 13px; color: var(--tg-ink-muted); padding: 16px; }
.tg-auto-list { display: flex; flex-direction: column; gap: 8px; }
.tg-auto-card {
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tg-auto-card__top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.tg-auto-card__info strong { font-size: 14px; display: block; }
.tg-auto-card__badges { display: flex; gap: 8px; align-items: center; margin-top: 3px; }
.tg-auto-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--tg-accent-soft);
  color: var(--tg-accent);
  font-size: 11px;
  font-weight: 700;
}
.tg-auto-runs { font-size: 11px; color: var(--tg-ink-muted); }
.tg-auto-card__controls { display: flex; align-items: center; gap: 8px; }
.tg-auto-toggle {
  width: 36px; height: 20px; border-radius: 999px; border: 0;
  background: var(--tg-border-strong); position: relative; cursor: pointer;
}
.tg-auto-toggle::after {
  content: ''; position: absolute; top: 2px; left: 2px;
  width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform 140ms ease;
}
.tg-auto-toggle.on { background: var(--tg-accent); }
.tg-auto-toggle.on::after { transform: translateX(16px); }
.tg-auto-del {
  border: 0; background: transparent; cursor: pointer; font-size: 14px; opacity: 0.7;
}
.tg-auto-del:hover { opacity: 1; }
.tg-auto-card__desc { font-size: 12px; color: var(--tg-ink-secondary); line-height: 1.45; }
.tg-auto-form {
  padding: 14px;
  border-radius: 12px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tg-auto-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.tg-auto-field { display: flex; flex-direction: column; gap: 4px; }
.tg-auto-field label { font-size: 12px; font-weight: 600; color: var(--tg-ink-secondary); }
.tg-auto-field input,
.tg-auto-field select,
.tg-auto-field textarea {
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface);
  color: var(--tg-ink);
  font-size: 13px;
}
.tg-auto-form__actions { display: flex; justify-content: flex-end; gap: 8px; }
.tg-auto-btn-primary {
  border: 0; border-radius: 10px; padding: 9px 16px;
  background: var(--tg-accent); color: #fff; font-size: 13px; font-weight: 600; cursor: pointer;
}
.tg-auto-btn-primary:disabled { opacity: 0.5; cursor: default; }
.tg-auto-btn-ghost {
  border: 1px solid var(--tg-border-strong); border-radius: 10px; padding: 9px 14px;
  background: transparent; color: var(--tg-ink); font-size: 13px; font-weight: 600; cursor: pointer;
}
</style>
