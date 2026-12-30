<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="tg-crm tg-qr-modal-backdrop"
      :data-theme="store.theme"
      data-chats-portal="true"
      data-test="qr-template-modal"
      @click.self="$emit('close')"
    >
      <div class="tg-qr-modal" role="dialog" aria-modal="true" :aria-label="isEditing ? 'Редактировать шаблон' : 'Новый шаблон'">
        <header class="tg-qr-modal__head">
          <div>
            <h3>{{ isEditing ? 'Редактировать шаблон' : 'Новый шаблон' }}</h3>
            <p>Быстрый ответ для вставки или мгновенной отправки в чат</p>
          </div>
          <button type="button" class="tg-qr-modal__close" title="Закрыть" aria-label="Закрыть" @click="$emit('close')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </header>

        <form class="tg-qr-modal__body" @submit.prevent="submit">
          <div class="tg-qr-modal__grid">
            <label class="tg-qr-modal__field">
              <span>Название</span>
              <input
                ref="titleInputEl"
                v-model="title"
                type="text"
                maxlength="80"
                placeholder="Например: Приветствие"
                data-test="qr-modal-title"
                required
              />
            </label>

            <label class="tg-qr-modal__field">
              <span>Команда (опц.)</span>
              <input
                v-model="shortcut"
                type="text"
                maxlength="40"
                placeholder="/hello"
                data-test="qr-modal-shortcut"
              />
            </label>
          </div>

          <label class="tg-qr-modal__field">
            <span>Описание для себя <small class="tg-qr-modal__opt">(опц., видно только в CRM)</small></span>
            <input
              v-model="description"
              type="text"
              maxlength="160"
              placeholder="Когда отправлять и что внутри — например: первым сообщением новому клиенту"
              data-test="qr-modal-description"
            />
          </label>

          <label class="tg-qr-modal__field">
            <span>Текст ответа</span>
            <textarea
              ref="bodyTextareaEl"
              v-model="body"
              rows="4"
              placeholder="Здравствуйте, {имя}! Ваш заказ {заказ} уже в сборке."
              data-test="qr-modal-body"
              required
            />
          </label>

          <div class="tg-qr-modal__vars">
            <span class="tg-qr-modal__vars-label">Подстановка:</span>
            <button
              v-for="variable in VARIABLES"
              :key="variable.token"
              type="button"
              class="tg-qr-modal__var-chip"
              :title="variable.hint"
              @click="insertVariable(variable.token)"
            >
              {{ variable.token }}
            </button>
          </div>

          <div v-if="renderedPreview" class="tg-qr-modal__preview">
            <span class="tg-qr-modal__preview-label">Предпросмотр для этого клиента</span>
            <p>{{ renderedPreview }}</p>
          </div>

          <p v-if="errorMsg" class="tg-qr-modal__error">{{ errorMsg }}</p>

          <footer class="tg-qr-modal__foot">
            <div class="tg-qr-modal__foot-left">
              <template v-if="isEditing">
                <template v-if="confirmingDelete">
                  <button
                    type="button"
                    class="tg-qr-modal__btn-danger-solid"
                    :disabled="busy"
                    data-test="qr-modal-delete-confirm"
                    @click="removeCurrent"
                  >
                    Удалить
                  </button>
                  <button
                    type="button"
                    class="tg-qr-modal__btn-ghost"
                    :disabled="busy"
                    @click="confirmingDelete = false"
                  >
                    Отмена
                  </button>
                </template>
                <button
                  v-else
                  type="button"
                  class="tg-qr-modal__btn-danger"
                  :disabled="busy"
                  data-test="qr-modal-delete"
                  @click="confirmingDelete = true"
                >
                  Удалить
                </button>
              </template>
            </div>

            <div class="tg-qr-modal__foot-right">
              <button type="button" class="tg-qr-modal__btn-ghost" :disabled="busy" @click="$emit('close')">
                Отмена
              </button>
              <button
                type="submit"
                class="tg-qr-modal__btn-graphite"
                :disabled="!canSubmit || busy"
                data-test="qr-modal-save"
              >
                {{ busy ? 'Сохраняем…' : isEditing ? 'Сохранить' : 'Создать шаблон' }}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { renderCrmQuickReply, useMessengerStore, type CrmQuickReply } from '@/stores/messenger';

const VARIABLES = [
  { token: '{имя}', hint: 'Имя клиента из CRM или Telegram' },
  { token: '{заказ}', hint: 'Номер активного заказа (#12345)' },
  { token: '{сумма_заказа}', hint: 'Сумма активного заказа' },
  { token: '{баланс}', hint: 'Баланс кэшбэка клиента' },
] as const;

const props = defineProps<{
  open: boolean;
  template: CrmQuickReply | null;
}>();

const emit = defineEmits<{
  close: [];
  saved: [];
  deleted: [];
}>();

const store = useMessengerStore();

const title = ref('');
const shortcut = ref('');
const description = ref('');
const body = ref('');
const busy = ref(false);
const errorMsg = ref('');
const confirmingDelete = ref(false);
const titleInputEl = ref<HTMLInputElement | null>(null);
const bodyTextareaEl = ref<HTMLTextAreaElement | null>(null);

const isEditing = computed(() => Boolean(props.template?.id));
const canSubmit = computed(() => Boolean(title.value.trim() && body.value.trim()));

const renderedPreview = computed(() => {
  const raw = body.value.trim();
  if (!raw || !/\{(имя|заказ|сумма_заказа|баланс)\}/i.test(raw)) return '';
  return renderCrmQuickReply(raw, store.activeCustomerContext);
});

watch(
  () => [props.open, props.template] as const,
  ([isOpen, tpl]) => {
    if (!isOpen) {
      confirmingDelete.value = false;
      errorMsg.value = '';
      return;
    }
    title.value = tpl?.title || '';
    shortcut.value = tpl?.shortcut ? `/${tpl.shortcut.replace(/^\/+/, '')}` : '';
    description.value = tpl?.description || '';
    body.value = tpl?.body || '';
    confirmingDelete.value = false;
    errorMsg.value = '';
    void nextTick(() => {
      titleInputEl.value?.focus();
    });
  },
  { immediate: true },
);

function onKeydown(ev: KeyboardEvent) {
  if (!props.open) return;
  if (ev.key === 'Escape') {
    ev.stopPropagation();
    emit('close');
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (typeof window === 'undefined') return;
    if (isOpen) {
      window.addEventListener('keydown', onKeydown, true);
    } else {
      window.removeEventListener('keydown', onKeydown, true);
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onKeydown, true);
  }
});

function insertVariable(token: string) {
  const el = bodyTextareaEl.value;
  if (!el) {
    body.value = body.value ? `${body.value} ${token}` : token;
    return;
  }
  const start = el.selectionStart ?? body.value.length;
  const end = el.selectionEnd ?? body.value.length;
  const nextVal = `${body.value.slice(0, start)}${token}${body.value.slice(end)}`;
  body.value = nextVal;
  void nextTick(() => {
    el.focus();
    const pos = start + token.length;
    el.setSelectionRange(pos, pos);
  });
}

async function submit() {
  if (!canSubmit.value || busy.value) return;
  busy.value = true;
  errorMsg.value = '';
  try {
    await store.saveCrmTemplate({
      id: props.template?.id,
      title: title.value.trim(),
      shortcut: shortcut.value.trim().replace(/^\/+/, '') || undefined,
      description: description.value.trim() || undefined,
      body: body.value.trim(),
    });
    emit('saved');
    emit('close');
  } catch (err: any) {
    errorMsg.value = err?.message || 'Не удалось сохранить шаблон';
  } finally {
    busy.value = false;
  }
}

async function removeCurrent() {
  if (!props.template?.id || busy.value) return;
  busy.value = true;
  errorMsg.value = '';
  try {
    await store.deleteCrmTemplate(props.template.id);
    emit('deleted');
    emit('close');
  } catch (err: any) {
    errorMsg.value = err?.message || 'Не удалось удалить шаблон';
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.tg-qr-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(8, 17, 36, 0.52);
  backdrop-filter: blur(4px);
  display: grid;
  place-items: center;
  padding: 16px;
}
.tg-qr-modal {
  width: min(480px, 100%);
  border-radius: 18px;
  background: var(--tg-surface);
  border: 1px solid var(--tg-border-strong);
  box-shadow: 0 24px 64px rgba(8, 20, 48, 0.28);
  color: var(--tg-ink);
  overflow: hidden;
  animation: tg-pop 120ms ease-out;
}
.tg-qr-modal__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 13px;
  border-bottom: 1px solid var(--tg-border);
}
.tg-qr-modal__head h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 750;
  letter-spacing: -0.015em;
  color: var(--tg-ink);
}
.tg-qr-modal__head p {
  margin: 3px 0 0;
  font-size: 12px;
  color: var(--tg-ink-secondary);
}
.tg-qr-modal__close {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  color: var(--tg-ink-secondary);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: color 120ms ease, border-color 120ms ease, background-color 120ms ease;
}
.tg-qr-modal__close:hover {
  color: var(--tg-ink);
  border-color: var(--tg-ink-muted);
}
.tg-qr-modal__body {
  padding: 16px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tg-qr-modal__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 150px;
  gap: 10px;
}
.tg-qr-modal__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.tg-qr-modal__field span {
  font-size: 12px;
  font-weight: 650;
  color: var(--tg-ink-secondary);
}
.tg-qr-modal__opt {
  font-weight: 500;
  color: var(--tg-ink-muted);
}
.tg-qr-modal__field input,
.tg-qr-modal__field textarea {
  width: 100%;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-elevated);
  color: var(--tg-ink);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.45;
  outline: none;
  transition: border-color 120ms ease, background-color 120ms ease;
}
.tg-qr-modal__field textarea {
  resize: vertical;
  min-height: 92px;
}
.tg-qr-modal__field input:focus,
.tg-qr-modal__field textarea:focus {
  border-color: var(--tg-accent);
  background: var(--tg-surface);
}
.tg-qr-modal__vars {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.tg-qr-modal__vars-label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--tg-ink-muted);
}
.tg-qr-modal__var-chip {
  border: 1px solid var(--tg-border-strong);
  background: var(--tg-surface-muted);
  color: var(--tg-ink-secondary);
  border-radius: 7px;
  padding: 3px 8px;
  font-size: 11.5px;
  font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  cursor: pointer;
  transition: border-color 120ms ease, color 120ms ease, background-color 120ms ease;
}
.tg-qr-modal__var-chip:hover {
  border-color: var(--tg-accent);
  color: var(--tg-accent);
  background: var(--tg-accent-soft);
}
.tg-qr-modal__preview {
  padding: 9px 11px;
  border-radius: 10px;
  background: var(--tg-surface-muted);
  border: 1px solid var(--tg-border);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.tg-qr-modal__preview-label {
  font-size: 10.5px;
  font-weight: 750;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--tg-ink-muted);
}
.tg-qr-modal__preview p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--tg-ink);
  white-space: pre-wrap;
  word-break: break-word;
}
.tg-qr-modal__error {
  margin: 0;
  padding: 8px 10px;
  border-radius: 9px;
  background: rgba(225, 29, 72, 0.1);
  border: 1px solid rgba(225, 29, 72, 0.24);
  color: var(--tg-danger-solid);
  font-size: 12px;
  font-weight: 600;
}
.tg-qr-modal__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 6px;
  border-top: 1px solid var(--tg-border);
}
.tg-qr-modal__foot-left,
.tg-qr-modal__foot-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tg-qr-modal__btn-ghost {
  border: 1px solid var(--tg-border-strong);
  border-radius: 10px;
  padding: 8px 13px;
  background: transparent;
  color: var(--tg-ink-secondary);
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  transition: border-color 120ms ease, color 120ms ease;
}
.tg-qr-modal__btn-ghost:hover {
  border-color: var(--tg-ink-muted);
  color: var(--tg-ink);
}
.tg-qr-modal__btn-graphite {
  border: 0;
  border-radius: 10px;
  padding: 9px 16px;
  background: #1f2329;
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(17, 24, 39, 0.16);
  transition: background-color 130ms ease, transform 110ms ease, opacity 120ms ease;
}
.tg-qr-modal__btn-graphite:hover:not(:disabled) {
  background: #2c313a;
}
.tg-qr-modal__btn-graphite:active:not(:disabled) {
  transform: scale(0.99);
}
.tg-qr-modal__btn-graphite:disabled {
  opacity: 0.45;
  cursor: default;
}
:global(.tg-crm[data-theme="dark"]) .tg-qr-modal__btn-graphite {
  background: #2a313e;
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #f8fafc;
}
:global(.tg-crm[data-theme="dark"]) .tg-qr-modal__btn-graphite:hover:not(:disabled) {
  background: #353e4e;
}
.tg-qr-modal__btn-danger {
  border: 1px solid transparent;
  border-radius: 9px;
  padding: 7px 11px;
  background: transparent;
  color: var(--tg-danger-solid);
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.tg-qr-modal__btn-danger:hover {
  background: rgba(225, 29, 72, 0.08);
  border-color: rgba(225, 29, 72, 0.22);
}
.tg-qr-modal__btn-danger-solid {
  border: 0;
  border-radius: 9px;
  padding: 7px 12px;
  background: var(--tg-danger-solid);
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
}
@media (max-width: 520px) {
  .tg-qr-modal__grid {
    grid-template-columns: 1fr;
  }
}
</style>
