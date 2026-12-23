<template>
  <div class="rz-settings-cards">
    <!-- Статус и операторы -->
    <div class="rz-settings-card">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 class="text-base font-bold text-slate-900">Аварийная блокировка через Telegram-бота</h3>
          <p class="mt-1 text-xs text-slate-500 leading-relaxed">
            Разрешённые пользователи могут отправить боту команду блокировки — CRM мгновенно перейдёт на экран кассы (вход в CRM по паролю заблокирован, но сами продажи через кассу и блокнот клиентов продолжают работать), Mini App закроется заглушкой, а клиентам с собранными заказами придёт уведомление.
          </p>
        </div>
        <span
          class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
          :class="form.active ? 'bg-red-100 text-red-700' : 'bg-emerald-50 text-emerald-700'"
        >
          <span class="h-2 w-2 rounded-full" :class="form.active ? 'bg-red-600' : 'bg-emerald-500'" />
          {{ form.active ? 'Блокировка активна' : 'Обычный режим' }}
        </span>
      </div>

      <div v-if="form.meta?.updatedAt" class="mt-3 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
        Последнее событие:
        <strong class="text-slate-900">{{ form.meta.action === 'stop' ? 'Включена блокировка' : 'Возврат в работу' }}</strong>
        · {{ formatMetaTime(form.meta.updatedAt) }}
        <span v-if="form.meta.triggeredByUsername || form.meta.triggeredById">
          · {{ form.meta.triggeredByUsername || `ID ${form.meta.triggeredById}` }}
        </span>
        <span v-if="typeof form.meta.recipientCount === 'number'">
          · получателей: {{ form.meta.recipientCount }}
        </span>
      </div>

      <!-- Разрешённые Telegram ID / @username -->
      <div class="mt-5">
        <label class="block text-xs font-bold uppercase tracking-wider text-slate-700">
          Кто может включать и выключать блокировку (Telegram ID или @username)
        </label>
        <p class="mt-1 text-xs text-slate-500">
          Рекомендуем указывать числовой Telegram ID (его нельзя сменить), но поддерживаются и @username. Для всех остальных бот полностью игнорирует эти команды.
        </p>

        <div class="mt-3 flex flex-wrap gap-2">
          <input
            v-model="newUserInput"
            type="text"
            class="flex-1 min-w-[200px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500"
            placeholder="Например: 123456789 или @username"
            @keydown.enter.prevent="addAllowedUser"
          />
          <button
            type="button"
            class="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
            @click="addAllowedUser"
          >
            + Добавить
          </button>
        </div>

        <div v-if="form.allowed_users.length" class="mt-3 flex flex-wrap gap-2">
          <span
            v-for="(entry, idx) in form.allowed_users"
            :key="entry"
            class="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
          >
            <span>{{ entry }}</span>
            <button
              type="button"
              class="text-slate-400 hover:text-red-600 font-bold"
              :aria-label="`Удалить ${entry}`"
              @click="removeAllowedUser(idx)"
            >
              ✕
            </button>
          </span>
        </div>
        <p v-else class="mt-2.5 text-xs text-amber-600 font-medium">
          Список пока пуст — пока не добавлен хотя бы один ID или @username, команды рубильника в боте не сработают.
        </p>
      </div>

      <!-- Команды управления -->
      <div class="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label class="block">
          <span class="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
            Команда включения блокировки *
          </span>
          <input
            v-model="form.stop_command"
            type="text"
            class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500"
            placeholder="стоп"
          />
          <span class="mt-1 block text-[11px] text-slate-500">
            Срабатывает и как «{{ cleanPreviewCmd(form.stop_command) }}», и как «/{{ cleanPreviewCmd(form.stop_command) }}»
          </span>
        </label>

        <label class="block">
          <span class="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
            Команда выключения (возврат) *
          </span>
          <input
            v-model="form.start_command"
            type="text"
            class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500"
            placeholder="работаем"
          />
          <span class="mt-1 block text-[11px] text-slate-500">
            Не используйте /start — укажите свою команду (например, «работаем» или «окей»)
          </span>
        </label>
      </div>
    </div>

    <!-- Уведомления клиентам -->
    <div class="rz-settings-card">
      <h3 class="text-base font-bold text-slate-900">Уведомления клиентам с собранным заказом</h3>
      <p class="mt-1 text-xs text-slate-500">
        Сообщения автоматически отправляются в Telegram всем клиентам, у которых заказ в статусе «Собран» (Самовывоз / Доставка).
      </p>

      <div class="mt-4 space-y-4">
        <label class="block">
          <span class="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
            Сообщение при включении блокировки
          </span>
          <textarea
            v-model="form.stop_message"
            rows="3"
            class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500"
            placeholder="Магазин временно приостановил выдачу заказов..."
          />
        </label>

        <label class="block">
          <span class="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
            Сообщение при выключении блокировки (возврате к работе)
          </span>
          <textarea
            v-model="form.start_message"
            rows="3"
            class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500"
            placeholder="Мы снова работаем! Ваш собранный заказ готов к выдаче..."
          />
        </label>

        <label class="block">
          <span class="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
            Текст заглушки в Mini App во время блокировки
          </span>
          <input
            v-model="form.miniapp_notice"
            type="text"
            class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500"
            placeholder="Ведутся технические работы. Магазин временно недоступен."
          />
        </label>
      </div>

      <p v-if="errorMsg" class="mt-3 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700">
        {{ errorMsg }}
      </p>
      <p v-if="savedMsg" class="mt-3 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
        {{ savedMsg }}
      </p>

      <div class="mt-5 flex justify-end">
        <button
          type="button"
          :disabled="saving || loading"
          class="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          @click="saveConfig"
        >
          {{ saving ? 'Сохранение…' : 'Сохранить настройки блокировки' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'

interface LockdownMeta {
  action?: 'stop' | 'start'
  updatedAt?: string
  triggeredById?: string | null
  triggeredByUsername?: string | null
  recipientCount?: number
}

const loading = ref(false)
const saving = ref(false)
const errorMsg = ref('')
const savedMsg = ref('')
const newUserInput = ref('')

const form = reactive({
  active: false,
  allowed_users: [] as string[],
  stop_command: 'стоп',
  start_command: 'работаем',
  stop_message: '',
  start_message: '',
  miniapp_notice: '',
  meta: null as LockdownMeta | null,
})

function cleanPreviewCmd(raw: string): string {
  return String(raw || '').trim().replace(/^\/+/, '') || 'стоп'
}

function formatMetaTime(iso?: string): string {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function addAllowedUser() {
  errorMsg.value = ''
  const parts = newUserInput.value
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (!parts.length) return
  for (const part of parts) {
    let normalized = ''
    if (/^\d{4,20}$/.test(part)) {
      normalized = part
    } else {
      const stripped = part.replace(/^@+/, '').trim().toLowerCase()
      if (/^[a-z0-9_]{3,64}$/i.test(stripped)) {
        normalized = `@${stripped}`
      }
    }
    if (!normalized) {
      errorMsg.value = `Неверный формат «${part}». Укажите числовой Telegram ID или @username.`
      continue
    }
    if (!form.allowed_users.includes(normalized)) {
      form.allowed_users.push(normalized)
    }
  }
  newUserInput.value = ''
}

function removeAllowedUser(index: number) {
  form.allowed_users.splice(index, 1)
}

async function loadConfig() {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await fetch('/api/admin/emergency-lockdown', { credentials: 'include' })
    const data = await res.json()
    if (!res.ok) throw new Error(data?.message || 'Не удалось загрузить настройки блокировки')
    form.active = Boolean(data.active)
    form.allowed_users = Array.isArray(data.allowed_users) ? [...data.allowed_users] : []
    form.stop_command = data.stop_command || 'стоп'
    form.start_command = data.start_command || 'работаем'
    form.stop_message = data.stop_message || ''
    form.start_message = data.start_message || ''
    form.miniapp_notice = data.miniapp_notice || ''
    form.meta = data.meta || null
  } catch (err: any) {
    errorMsg.value = err?.message || 'Ошибка загрузки настроек'
  } finally {
    loading.value = false
  }
}

async function saveConfig() {
  if (newUserInput.value.trim()) {
    addAllowedUser()
  }
  saving.value = true
  errorMsg.value = ''
  savedMsg.value = ''
  try {
    const res = await fetch('/api/admin/emergency-lockdown', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        allowed_users: form.allowed_users,
        stop_command: form.stop_command,
        start_command: form.start_command,
        stop_message: form.stop_message,
        start_message: form.start_message,
        miniapp_notice: form.miniapp_notice,
      }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data?.message || 'Не удалось сохранить настройки')
    form.active = Boolean(data.active)
    form.allowed_users = Array.isArray(data.allowed_users) ? [...data.allowed_users] : []
    form.stop_command = data.stop_command || 'стоп'
    form.start_command = data.start_command || 'работаем'
    form.stop_message = data.stop_message || ''
    form.start_message = data.start_message || ''
    form.miniapp_notice = data.miniapp_notice || ''
    form.meta = data.meta || null
    savedMsg.value = 'Настройки аварийной блокировки сохранены'
    setTimeout(() => {
      savedMsg.value = ''
    }, 3500)
  } catch (err: any) {
    errorMsg.value = err?.message || 'Ошибка сохранения настроек'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void loadConfig()
})
</script>
