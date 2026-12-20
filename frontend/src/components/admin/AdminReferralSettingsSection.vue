<template>
  <div class="space-y-6">
  <section class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm" data-test="admin-referral-settings">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-lg font-bold text-gray-900">Реферальная программа</h3>
        <p class="mt-0.5 text-sm text-gray-500">
          Условия начисления кэшбэка за приглашённых друзей и режим работы программы
        </p>
      </div>
      <span
        class="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold"
        :class="
          form.status === 'active'
            ? 'bg-emerald-50 text-emerald-700'
            : form.status === 'paused_new'
              ? 'bg-amber-50 text-amber-700'
              : 'bg-red-50 text-red-700'
        "
      >
        {{
          form.status === 'active'
            ? 'Активна'
            : form.status === 'paused_new'
              ? 'Только старые связи'
              : 'Приостановлена'
        }}
      </span>
    </div>

    <div v-if="loading" class="mt-4 text-sm text-gray-500">Загрузка настроек…</div>

    <form v-else class="mt-5 space-y-5" @submit.prevent="save">
      <div class="space-y-2">
        <label class="block text-xs font-semibold uppercase tracking-wide text-gray-600">
          Режим работы программы
        </label>
        <div class="space-y-2">
          <label class="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3 hover:bg-gray-50">
            <input v-model="form.status" type="radio" value="active" class="mt-0.5" />
            <div class="text-sm">
              <div class="font-semibold text-gray-900">Программа включена</div>
              <div class="text-xs text-gray-500">
                Генерируются одноразовые ссылки, регистрируются новые рефералы и начисляется кэшбэк.
              </div>
            </div>
          </label>
          <label class="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3 hover:bg-gray-50">
            <input v-model="form.status" type="radio" value="paused_new" class="mt-0.5" />
            <div class="text-sm">
              <div class="font-semibold text-gray-900">
                Режим 1: отключить новые приглашения, сохранив существующих рефералов
              </div>
              <div class="text-xs text-gray-500">
                Новые ссылки не создаются и не работают, но заказы текущих рефералов продолжают учитываться и оплачиваться.
              </div>
            </div>
          </label>
          <label class="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3 hover:bg-gray-50">
            <input v-model="form.status" type="radio" value="paused_all" class="mt-0.5" />
            <div class="text-sm">
              <div class="font-semibold text-gray-900">
                Режим 2: полностью приостановить реферальную программу
              </div>
              <div class="text-xs text-gray-500">
                Ссылки отключены, подсчёт новых заказов остановлен. Заказы за период паузы не учтутся после включения.
              </div>
            </div>
          </label>
        </div>
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <div>
          <label for="ref-required-amount" class="mb-1.5 block text-xs font-semibold text-gray-700">
            Необходимая сумма выданных заказов, BYN
          </label>
          <input
            id="ref-required-amount"
            v-model.number="form.required_amount_byn"
            type="number"
            min="0.01"
            step="0.01"
            required
            class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
        </div>
        <div>
          <label for="ref-reward-byn" class="mb-1.5 block text-xs font-semibold text-gray-700">
            Вознаграждение пригласившему, BYN
          </label>
          <input
            id="ref-reward-byn"
            v-model.number="form.reward_byn"
            type="number"
            min="0.01"
            step="0.01"
            required
            class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
        </div>
      </div>

      <div
        v-if="termsChanged"
        class="space-y-2 rounded-xl border border-blue-200 bg-blue-50/70 p-4"
        data-test="referral-terms-apply-mode"
      >
        <p class="text-xs font-bold uppercase tracking-wide text-blue-900">
          Как применить изменённые условия?
        </p>
        <label class="flex cursor-pointer items-start gap-2.5 text-sm text-gray-800">
          <input v-model="applyToExisting" type="radio" :value="false" class="mt-0.5" />
          <span>
            <strong>Вариант 1:</strong> только к будущим рефералам (существующие сохраняют прежние условия)
          </span>
        </label>
        <label class="flex cursor-pointer items-start gap-2.5 text-sm text-gray-800">
          <input v-model="applyToExisting" type="radio" :value="true" class="mt-0.5" />
          <span>
            <strong>Вариант 2:</strong> также к существующим рефералам без начисленной награды (с пересчётом)
          </span>
        </label>
      </div>

      <p v-if="errorMsg" class="text-sm font-medium text-red-600" role="alert">{{ errorMsg }}</p>
      <p v-if="successMsg" class="text-sm font-medium text-emerald-700" role="status">{{ successMsg }}</p>

      <button
        type="submit"
        :disabled="saving"
        class="inline-flex w-full items-center justify-center rounded-lg bg-gradient-to-r from-slate-900 via-slate-800 to-slate-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
      >
        {{ saving ? 'Сохраняем…' : 'Сохранить настройки реферальной программы' }}
      </button>
    </form>
  </section>

  <!-- Кэшбэк за отзывы -->
  <section class="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm" data-test="admin-review-reward-settings">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 class="text-lg font-bold text-gray-900">Кэшбэк за отзывы</h3>
        <p class="mt-0.5 text-sm text-gray-500">
          Начисление кэшбэка за серию оставленных отзывов и уведомление от юзербота при достижении цели
        </p>
      </div>
      <label class="inline-flex cursor-pointer items-center gap-2 rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-700">
        <input
          v-model="reviewForm.notify_enabled"
          type="checkbox"
          :disabled="reviewSaving"
          class="rounded border-gray-300 text-slate-900 focus:ring-slate-400"
        />
        <span>{{ reviewForm.notify_enabled ? 'Уведомление включено' : 'Уведомление выключено' }}</span>
      </label>
    </div>

    <div v-if="reviewLoading" class="mt-4 text-sm text-gray-500">Загрузка настроек кэшбэка за отзывы…</div>

    <form v-else class="mt-5 space-y-5" @submit.prevent="saveReviewReward">
      <div class="grid gap-4 sm:grid-cols-2">
        <div>
          <label for="rev-reward-target" class="mb-1.5 block text-xs font-semibold text-gray-700">
            Количество отзывов для начисления
          </label>
          <input
            id="rev-reward-target"
            v-model.number="reviewForm.target"
            type="number"
            min="1"
            max="1000"
            step="1"
            required
            class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
          <p class="mt-1 text-xs text-gray-500">
            Начисляется каждые {{ reviewForm.target || 10 }} отзывов (не отклонённых).
          </p>
        </div>

        <div>
          <label for="rev-reward-byn" class="mb-1.5 block text-xs font-semibold text-gray-700">
            Сумма кэшбэка, BYN
          </label>
          <input
            id="rev-reward-byn"
            v-model.number="reviewForm.reward_byn"
            type="number"
            min="0.01"
            step="0.01"
            required
            class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
          <p class="mt-1 text-xs text-gray-500">
            Зачисляется на баланс кэшбэка автоматически после {{ reviewForm.target || 10 }}-го отзыва.
          </p>
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <label for="rev-notify-message" class="text-xs font-semibold text-gray-700">
            Уведомление от юзербота при достижении {{ reviewForm.target || 10 }}-го отзыва
          </label>
          <div class="flex flex-wrap gap-1.5">
            <button
              type="button"
              class="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
              :disabled="reviewSaving"
              @click="insertInReviewMessage('<b>', '</b>')"
            >
              &lt;b&gt;Жирный&lt;/b&gt;
            </button>
            <button
              type="button"
              class="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
              :disabled="reviewSaving"
              @click="insertInReviewMessage('<i>', '</i>')"
            >
              &lt;i&gt;Курсив&lt;/i&gt;
            </button>
            <button
              type="button"
              class="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
              :disabled="reviewSaving"
              @click="insertInReviewMessage('<a href=\'{app_link}\'>', '</a>')"
            >
              🔗 Ссылка на кэшбэк
            </button>
            <button
              type="button"
              class="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
              :disabled="reviewSaving"
              @click="insertInReviewMessage('{review_count}')"
            >
              + {review_count}
            </button>
            <button
              type="button"
              class="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
              :disabled="reviewSaving"
              @click="insertInReviewMessage('{reward_byn}')"
            >
              + {reward_byn}
            </button>
            <button
              type="button"
              class="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
              :disabled="reviewSaving"
              @click="insertInReviewMessage('{cashback_balance}')"
            >
              + {cashback_balance}
            </button>
            <button
              type="button"
              class="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100"
              :disabled="reviewSaving"
              @click="insertInReviewMessage('{app_link}')"
            >
              + {app_link}
            </button>
            <button
              type="button"
              class="rounded-md border px-2 py-1 text-xs font-semibold transition"
              :class="reviewEmojiPickerOpen ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'"
              :disabled="reviewSaving"
              @click="toggleReviewEmojiPicker"
            >
              ✨ Смайлики Telegram
            </button>
          </div>
        </div>

        <p class="text-xs text-gray-500">
          Поддерживаются все теги (<code>&lt;b&gt;</code>, <code>&lt;i&gt;</code>, <code>&lt;a href="{app_link}"&gt;...&lt;/a&gt;</code>,
          премиум-смайлики <code>&lt;tg-emoji emoji-id="ID"&gt;🎉&lt;/tg-emoji&gt;</code>) и все переменные CRM:
          <code>{review_count}</code>, <code>{reward_byn}</code>, <code>{cashback_balance}</code>, <code>{customer_name}</code>,
          <code>{customer_username}</code>, <code>{store_name}</code>, <code>{app_link}</code>, <code>{balance_link}</code>, <code>{referrals_link}</code>.
        </p>

        <textarea
          id="rev-notify-message"
          ref="reviewMsgTextareaRef"
          v-model="reviewForm.notify_message"
          rows="6"
          maxlength="4000"
          :disabled="reviewSaving"
          class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
        />
      </div>

      <!-- Палитра обычных и Telegram Premium смайликов -->
      <div v-if="reviewEmojiPickerOpen" class="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="rounded-md border px-2.5 py-1 text-xs font-semibold"
            :class="reviewEmojiTab === 'premium' ? 'border-slate-900 bg-slate-900 text-white' : 'border-gray-200 bg-white text-gray-700'"
            @click="openReviewPremiumEmojiTab"
          >
            Telegram Premium
          </button>
          <button
            type="button"
            class="rounded-md border px-2.5 py-1 text-xs font-semibold"
            :class="reviewEmojiTab === 'standard' ? 'border-slate-900 bg-slate-900 text-white' : 'border-gray-200 bg-white text-gray-700'"
            @click="reviewEmojiTab = 'standard'"
          >
            Обычные
          </button>
        </div>

        <div v-if="reviewEmojiTab === 'standard'" class="flex flex-wrap gap-1.5">
          <button
            v-for="emoji in STANDARD_REVIEW_EMOJIS"
            :key="emoji"
            type="button"
            class="flex h-8 w-8 items-center justify-center rounded-md border border-gray-200 bg-white text-base hover:bg-gray-100"
            @click="insertInReviewMessage(emoji)"
          >
            {{ emoji }}
          </button>
        </div>

        <div v-else class="space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-100 disabled:opacity-50"
              :disabled="reviewCustomEmojisLoading"
              @click="loadReviewCustomEmojis('')"
            >
              {{ reviewCustomEmojisLoading ? 'Загружаем…' : 'Из Избранного Telegram' }}
            </button>
            <input
              v-model="reviewCustomEmojiSetInput"
              type="text"
              placeholder="t.me/addemoji/... или название пака"
              class="min-w-[200px] flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-900"
              @keydown.enter.prevent="loadReviewCustomEmojis(reviewCustomEmojiSetInput)"
            />
            <button
              type="button"
              class="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-100 disabled:opacity-50"
              :disabled="reviewCustomEmojisLoading || !reviewCustomEmojiSetInput.trim()"
              @click="loadReviewCustomEmojis(reviewCustomEmojiSetInput)"
            >
              Загрузить пак
            </button>
          </div>

          <p v-if="reviewCustomEmojisError" class="text-xs font-medium text-red-600">
            {{ reviewCustomEmojisError }}
          </p>

          <div v-if="reviewCustomEmojisList.length" class="flex flex-wrap gap-1.5">
            <button
              v-for="item in reviewCustomEmojisList"
              :key="item.id"
              type="button"
              class="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-white hover:border-blue-400"
              :title="`Вставить ${item.alt} (ID ${item.id})`"
              @click="insertInReviewMessage(`<tg-emoji emoji-id=&quot;${item.id}&quot;>${item.alt || '✨'}</tg-emoji>`)"
            >
              <img
                v-if="!reviewFailedEmojiThumbs[item.id]"
                :src="`/api/admin/crm/bot/custom-emoji-thumb/${item.id}`"
                :alt="item.alt"
                class="h-6 w-6 object-contain"
                loading="lazy"
                @error="reviewFailedEmojiThumbs[item.id] = true"
              />
              <span v-else>{{ item.alt || '✨' }}</span>
            </button>
          </div>
          <p v-else-if="!reviewCustomEmojisLoading" class="text-xs text-gray-500">
            Отправьте нужные анимированные смайлики в «Избранное» (Saved Messages) аккаунта Telegram и нажмите
            <strong>«Из Избранного Telegram»</strong> или вставьте ссылку на пак <code>t.me/addemoji/...</code>.
          </p>

          <details class="text-xs text-gray-600">
            <summary class="cursor-pointer font-medium">Вставить по Emoji ID вручную</summary>
            <div class="mt-2 flex flex-wrap items-center gap-2">
              <input
                v-model="reviewManualEmojiId"
                type="text"
                inputmode="numeric"
                placeholder="Emoji ID, например 5368324170671202286"
                class="min-w-[200px] flex-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
              />
              <input
                v-model="reviewManualEmojiFallback"
                type="text"
                maxlength="4"
                placeholder="✨"
                class="w-14 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-center text-xs text-gray-900"
              />
              <button
                type="button"
                class="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-800 hover:bg-gray-100"
                @click="insertManualReviewEmoji"
              >
                Вставить
              </button>
            </div>
          </details>
        </div>
      </div>

      <!-- Предпросмотр сообщения -->
      <div class="rounded-xl border border-gray-200 bg-slate-50 p-4">
        <div class="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
          Предпросмотр сообщения в Telegram
        </div>
        <div
          class="rev-msg-preview rounded-xl border border-gray-200 bg-white p-3.5 text-sm leading-relaxed text-gray-900"
          v-html="renderedReviewMessagePreviewHtml"
        />
      </div>

      <p v-if="reviewErrorMsg" class="text-sm font-medium text-red-600" role="alert">{{ reviewErrorMsg }}</p>
      <p v-if="reviewSuccessMsg" class="text-sm font-medium text-emerald-700" role="status">{{ reviewSuccessMsg }}</p>

      <button
        type="submit"
        :disabled="reviewSaving"
        class="inline-flex w-full items-center justify-center rounded-lg bg-gradient-to-r from-slate-900 via-slate-800 to-slate-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
      >
        {{ reviewSaving ? 'Сохраняем…' : 'Сохранить кэшбэк за отзывы' }}
      </button>
    </form>
  </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useAdminStore } from '@/stores/admin'
import { getCrmRequestHeaders } from '@/stores/crm'

type ProgramStatus = 'active' | 'paused_new' | 'paused_all'

const adminStore = useAdminStore()
const loading = ref(true)
const saving = ref(false)
const errorMsg = ref('')
const successMsg = ref('')

const saved = reactive<{ status: ProgramStatus; required_amount_byn: number; reward_byn: number }>({
  status: 'active',
  required_amount_byn: 150,
  reward_byn: 10,
})

const form = reactive<{ status: ProgramStatus; required_amount_byn: number; reward_byn: number }>({
  status: 'active',
  required_amount_byn: 150,
  reward_byn: 10,
})

const applyToExisting = ref(false)

/* ===== Кэшбэк за отзывы ===== */
const DEFAULT_REVIEW_MESSAGE =
  '🎉 <b>Спасибо за {review_count} отзывов!</b>\n\nМы начислили вам <b>{reward_byn} BYN</b> кэшбэка. Текущий баланс: <b>{cashback_balance} BYN</b>.\n\n👉 <a href="{app_link}">Открыть мой кэшбэк</a>'

const STANDARD_REVIEW_EMOJIS = ['🎉', '🪙', '💎', '🔥', '❤️', '⭐', '🚀', '🎁', '✅', '✨', '💬', '🙏']

interface CustomEmojiItem {
  id: string
  alt: string
}

const reviewLoading = ref(true)
const reviewSaving = ref(false)
const reviewErrorMsg = ref('')
const reviewSuccessMsg = ref('')
const reviewMsgTextareaRef = ref<HTMLTextAreaElement | null>(null)
const reviewEmojiPickerOpen = ref(false)
const reviewEmojiTab = ref<'premium' | 'standard'>('premium')
const reviewCustomEmojisLoading = ref(false)
const reviewCustomEmojisError = ref('')
const reviewCustomEmojisList = ref<CustomEmojiItem[]>([])
const reviewCustomEmojiSetInput = ref('')
const reviewFailedEmojiThumbs = reactive<Record<string, boolean>>({})
const reviewManualEmojiId = ref('')
const reviewManualEmojiFallback = ref('✨')

const reviewForm = reactive<{
  target: number
  reward_byn: number
  notify_enabled: boolean
  notify_message: string
}>({
  target: 10,
  reward_byn: 3,
  notify_enabled: true,
  notify_message: DEFAULT_REVIEW_MESSAGE,
})

function insertAtReviewTextarea(before: string, after = '') {
  const el = reviewMsgTextareaRef.value
  const current = reviewForm.notify_message
  if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
    const start = el.selectionStart
    const end = el.selectionEnd
    const selected = current.slice(start, end)
    const inserted = after ? `${before}${selected}${after}` : before
    const next = current.slice(0, start) + inserted + current.slice(end)
    const caret = after && !selected ? start + before.length : start + inserted.length
    reviewForm.notify_message = next
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(caret, caret)
    })
    return
  }
  const inserted = `${before}${after}`
  reviewForm.notify_message = current + inserted
}

function insertInReviewMessage(before: string, after = '') {
  insertAtReviewTextarea(before, after)
}

function toggleReviewEmojiPicker() {
  reviewEmojiPickerOpen.value = !reviewEmojiPickerOpen.value
  if (
    reviewEmojiPickerOpen.value &&
    reviewEmojiTab.value === 'premium' &&
    !reviewCustomEmojisList.value.length &&
    !reviewCustomEmojisLoading.value
  ) {
    void loadReviewCustomEmojis('')
  }
}

function openReviewPremiumEmojiTab() {
  reviewEmojiTab.value = 'premium'
  if (!reviewCustomEmojisList.value.length && !reviewCustomEmojisLoading.value) {
    void loadReviewCustomEmojis('')
  }
}

async function loadReviewCustomEmojis(setQuery: string) {
  reviewCustomEmojisLoading.value = true
  reviewCustomEmojisError.value = ''
  try {
    const qs = setQuery.trim() ? `?set=${encodeURIComponent(setQuery.trim())}` : ''
    const response = await fetch(`/api/admin/crm/bot/custom-emojis${qs}`, {
      credentials: 'include',
      headers: buildHeaders(),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data?.ok) {
      throw new Error(data?.error || 'Не удалось загрузить эмодзи из Telegram')
    }
    reviewCustomEmojisList.value = Array.isArray(data.items) ? data.items : []
  } catch (err: any) {
    reviewCustomEmojisError.value = err?.message || 'Не удалось загрузить эмодзи из Telegram'
  } finally {
    reviewCustomEmojisLoading.value = false
  }
}

function insertManualReviewEmoji() {
  const id = reviewManualEmojiId.value.trim()
  if (!/^\d+$/.test(id)) {
    reviewErrorMsg.value = 'Введите числовой Emoji ID из Telegram (только цифры).'
    return
  }
  const fallback = reviewManualEmojiFallback.value.trim() || '✨'
  insertInReviewMessage(`<tg-emoji emoji-id="${id}">${fallback}</tg-emoji>`)
  reviewManualEmojiId.value = ''
}

function escapePreviewHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const renderedReviewMessagePreviewHtml = computed(() => {
  const targetStr = String(Math.max(1, Math.round(Number(reviewForm.target || 10))))
  const rewardBynNum = Number(reviewForm.reward_byn || 3)
  const rewardStr = Number.isInteger(rewardBynNum) ? String(rewardBynNum) : rewardBynNum.toFixed(2).replace(/\.?0+$/, '')
  const sampleBalance = Number.isInteger(rewardBynNum + 12)
    ? String(rewardBynNum + 12)
    : (rewardBynNum + 12).toFixed(2).replace(/\.?0+$/, '')

  const raw = (reviewForm.notify_message || DEFAULT_REVIEW_MESSAGE)
    .replace(/\{review_count\}/g, targetStr)
    .replace(/\{reward_byn\}/g, rewardStr)
    .replace(/\{cashback_balance\}/g, sampleBalance)
    .replace(/\{app_link\}/g, 'https://t.me/bot?startapp=balance')

  const tokens: string[] = []
  const withPlaceholders = raw.replace(
    /<tg-emoji\s+emoji-id=["'](\d+)["']\s*>([\s\S]*?)<\/tg-emoji>|<a\s+href=["']([^"']+)["']\s*>([\s\S]*?)<\/a>|<(b|i)>([\s\S]*?)<\/\5>/gi,
    (_m, emojiId, emojiFallback, linkHref, linkText, tag, inner) => {
      const idx = tokens.length
      if (emojiId) {
        const safeAlt = escapePreviewHtml(String(emojiFallback || '✨'))
        tokens.push(
          `<span class="rev-preview-emoji" title="Premium Emoji ID: ${emojiId}"><img src="/api/admin/crm/bot/custom-emoji-thumb/${emojiId}" alt="${safeAlt}" onerror="this.style.display='none';this.nextElementSibling.style.display='inline'" /><span style="display:none">${safeAlt}</span></span>`,
        )
      } else if (linkHref !== undefined) {
        tokens.push(
          `<a href="${escapePreviewHtml(String(linkHref))}" target="_blank" rel="noopener noreferrer" class="text-blue-600 underline">${escapePreviewHtml(String(linkText || linkHref))}</a>`,
        )
      } else if (tag) {
        const t = String(tag).toLowerCase()
        tokens.push(`<${t}>${escapePreviewHtml(String(inner || ''))}</${t}>`)
      }
      return `\u0000TOKEN_${idx}\u0000`
    },
  )

  return escapePreviewHtml(withPlaceholders)
    .replace(/\u0000TOKEN_(\d+)\u0000/g, (_m, i) => tokens[Number(i)] || '')
    .replace(/\n/g, '<br>')
})

async function loadReviewReward() {
  reviewLoading.value = true
  reviewErrorMsg.value = ''
  try {
    const res = await fetch('/api/admin/crm/referral-program/review-reward-settings', {
      credentials: 'include',
      headers: buildHeaders(),
    })
    if (!res.ok) throw new Error('Не удалось загрузить настройки кэшбэка за отзывы')
    const data = await res.json()
    reviewForm.target = Number(data.target || 10)
    reviewForm.reward_byn = Math.round(Number(data.reward_minor || 300)) / 100
    reviewForm.notify_enabled = data.notify_enabled !== false
    reviewForm.notify_message =
      typeof data.notify_message === 'string' && data.notify_message.trim()
        ? data.notify_message
        : DEFAULT_REVIEW_MESSAGE
  } catch (err: any) {
    reviewErrorMsg.value = err?.message || 'Ошибка загрузки настроек отзывов'
  } finally {
    reviewLoading.value = false
  }
}

async function saveReviewReward() {
  reviewErrorMsg.value = ''
  reviewSuccessMsg.value = ''
  const target = Math.round(Number(reviewForm.target))
  const rewardMinor = Math.round(Number(reviewForm.reward_byn) * 100)
  if (!Number.isInteger(target) || target < 1 || target > 1000) {
    reviewErrorMsg.value = 'Количество отзывов должно быть целым числом от 1 до 1000'
    return
  }
  if (!Number.isInteger(rewardMinor) || rewardMinor <= 0) {
    reviewErrorMsg.value = 'Сумма вознаграждения должна быть больше 0'
    return
  }

  reviewSaving.value = true
  try {
    const res = await fetch('/api/admin/crm/referral-program/review-reward-settings', {
      method: 'PUT',
      credentials: 'include',
      headers: buildHeaders(),
      body: JSON.stringify({
        target,
        reward_minor: rewardMinor,
        notify_enabled: reviewForm.notify_enabled,
        notify_message: reviewForm.notify_message,
      }),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(data?.message || 'Не удалось сохранить настройки кэшбэка за отзывы')
    }
    const s = data?.settings || {}
    reviewForm.target = Number(s.target || target)
    reviewForm.reward_byn = Math.round(Number(s.reward_minor || rewardMinor)) / 100
    reviewForm.notify_enabled = s.notify_enabled !== false
    reviewForm.notify_message = s.notify_message || reviewForm.notify_message
    reviewSuccessMsg.value = 'Настройки кэшбэка за отзывы сохранены.'
  } catch (err: any) {
    reviewErrorMsg.value = err?.message || 'Ошибка сохранения настроек отзывов'
  } finally {
    reviewSaving.value = false
  }
}

const termsChanged = computed(
  () =>
    Math.round(Number(form.required_amount_byn) * 100) !== Math.round(Number(saved.required_amount_byn) * 100) ||
    Math.round(Number(form.reward_byn) * 100) !== Math.round(Number(saved.reward_byn) * 100),
)

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...getCrmRequestHeaders(),
  }
  if (adminStore.token && !headers.Authorization) {
    headers.Authorization = `Bearer ${adminStore.token}`
  }
  return headers
}

async function load() {
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await fetch('/api/admin/crm/referral-program/settings', {
      credentials: 'include',
      headers: buildHeaders(),
    })
    if (!res.ok) throw new Error('Не удалось загрузить настройки реферальной программы')
    const data = await res.json()
    const reqAmountByn = Math.round(Number(data.required_amount_minor || 15000)) / 100
    const rewardByn = Math.round(Number(data.reward_minor || 1000)) / 100
    saved.status = data.status || 'active'
    saved.required_amount_byn = reqAmountByn
    saved.reward_byn = rewardByn
    form.status = saved.status
    form.required_amount_byn = saved.required_amount_byn
    form.reward_byn = saved.reward_byn
    applyToExisting.value = false
  } catch (err: any) {
    errorMsg.value = err?.message || 'Ошибка загрузки настроек'
  } finally {
    loading.value = false
  }
}

async function save() {
  errorMsg.value = ''
  successMsg.value = ''
  const reqAmountMinor = Math.round(Number(form.required_amount_byn) * 100)
  const rewardMinor = Math.round(Number(form.reward_byn) * 100)
  if (!Number.isInteger(reqAmountMinor) || reqAmountMinor <= 0) {
    errorMsg.value = 'Необходимая сумма покупок должна быть больше 0'
    return
  }
  if (!Number.isInteger(rewardMinor) || rewardMinor <= 0) {
    errorMsg.value = 'Сумма вознаграждения должна быть больше 0'
    return
  }

  saving.value = true
  try {
    const res = await fetch('/api/admin/crm/referral-program/settings', {
      method: 'PUT',
      credentials: 'include',
      headers: buildHeaders(),
      body: JSON.stringify({
        status: form.status,
        required_amount_minor: reqAmountMinor,
        reward_minor: rewardMinor,
        apply_to_existing: termsChanged.value ? applyToExisting.value : false,
      }),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw new Error(data?.message || (res.status === 403 ? 'Нет прав на изменение настроек реферальной программы' : 'Не удалось сохранить настройки'))
    }
    saved.status = data.settings.status
    saved.required_amount_byn = data.settings.required_amount_minor / 100
    saved.reward_byn = data.settings.reward_minor / 100
    form.status = saved.status
    form.required_amount_byn = saved.required_amount_byn
    form.reward_byn = saved.reward_byn
    applyToExisting.value = false
    successMsg.value = data.rewardedCount
      ? `Сохранено. Обновлено связей: ${data.updatedExistingCount}, начислено наград: ${data.rewardedCount}.`
      : 'Настройки реферальной программы сохранены.'
  } catch (err: any) {
    errorMsg.value = err?.message || 'Ошибка сохранения'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void load()
  void loadReviewReward()
})
</script>

<style scoped>
.rev-msg-preview :deep(.rev-preview-emoji) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  vertical-align: -4px;
}

.rev-msg-preview :deep(.rev-preview-emoji img) {
  width: 20px;
  height: 20px;
  object-fit: contain;
}
</style>
