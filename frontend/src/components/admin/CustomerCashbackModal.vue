<template>
  <AdminModal
    :is-open="isOpen"
    title="Кэшбэк клиента"
    description="Баланс, последние движения и ручные операции."
    size="md"
    reference-design
    :show-actions="false"
    @close="handleClose"
    @cancel="handleClose"
  >
    <div class="crm-cashback-customer" :aria-busy="busy ? 'true' : undefined">
      <p class="crm-cashback-customer__sr" role="status" aria-live="polite">{{ srStatus }}</p>

      <p v-if="loading" class="crm-cashback-customer__hint" role="status">Загружаем кэшбэк…</p>
      <p v-else-if="loadError" class="crm-cashback-customer__error" role="alert">{{ loadError }}</p>

      <template v-else-if="summary">
        <!-- Баланс и уровень -->
        <div class="crm-cashback-customer__overview">
          <section class="crm-cashback-customer__balance-card">
            <span class="crm-cashback-customer__label">На балансе</span>
            <strong class="crm-cashback-customer__balance">{{ formatByn(summary.balanceMinor) }}</strong>
            <span class="crm-cashback-customer__label">
              Списать можно целыми рублями: {{ formatByn(wholeRubleBalanceMinor) }}
            </span>
            <div class="crm-cashback-customer__plates">
              <span class="crm-cashback-customer__plate crm-cashback-customer__plate--info">
                Уровень {{ summary.level }} · {{ summary.level >= 2 && summary.maxRate && summary.maxRate > summary.rate ? `${summary.rate}% (до ${summary.maxRate}%)` : `${summary.rate}%` }}
              </span>
              <span
                v-if="summary.frozen"
                class="crm-cashback-customer__plate crm-cashback-customer__plate--danger"
              >Заморожен</span>
              <span
                v-if="summary.manualLevelOverride != null"
                class="crm-cashback-customer__plate crm-cashback-customer__plate--warning"
              >Уровень вручную</span>
            </div>
          </section>

          <section class="crm-cashback-customer__level-card">
            <span class="crm-cashback-customer__label">Розничные покупки за всё время</span>
            <strong class="crm-cashback-customer__amount">{{ formatByn(summary.lifetimeSpentMinor ?? summary.yearSpentMinor) }}</strong>
            <span class="crm-cashback-customer__hint">{{ levelProgressText }}</span>

            <div class="crm-cashback-customer__level-actions">
              <button
                v-for="level in [1, 2]"
                :key="level"
                type="button"
                class="crm-cashback-customer__level-button"
                :class="{ 'is-active': level === summary.manualLevelOverride }"
                :disabled="busy"
                :aria-pressed="level === summary.manualLevelOverride"
                @click="setLevel(level)"
              >{{ level }}</button>
              <button
                type="button"
                class="crm-cashback-customer__level-button crm-cashback-customer__level-button--auto"
                :class="{ 'is-active': summary.manualLevelOverride == null }"
                :disabled="busy"
                :aria-pressed="summary.manualLevelOverride == null"
                @click="setLevel('auto')"
              >Авто</button>
            </div>
            <span class="crm-cashback-customer__hint">
              Авто — по сумме розничных покупок за всё время. Ручной уровень действует, пока вы его не сбросите.
            </span>
          </section>
        </div>

        <!-- Ручное начисление и списание -->
        <section class="crm-cashback-customer__panel">
          <span class="crm-cashback-customer__section-title">Ручная операция</span>
          <form class="crm-cashback-customer__adjust" @submit.prevent="submitAdjustment">
            <label class="crm-cashback-customer__field">
              <span class="crm-cashback-customer__field-label">Сумма, BYN</span>
              <input
                id="cashback-adjust-amount"
                v-model.number="adjustAmount"
                type="number"
                step="0.01"
                inputmode="decimal"
                placeholder="Например: 5 или -3"
                :disabled="busy"
              >
            </label>
            <label class="crm-cashback-customer__field crm-cashback-customer__field--note">
              <span class="crm-cashback-customer__field-label">Комментарий</span>
              <input
                id="cashback-adjust-note"
                v-model.trim="adjustNote"
                type="text"
                maxlength="200"
                placeholder="Необязательно"
                :disabled="busy"
              >
            </label>
            <button type="submit" class="crm-cashback-customer__submit" :disabled="busy || !adjustmentValid">
              {{ busy ? 'Сохраняем…' : 'Провести' }}
            </button>
          </form>
          <span class="crm-cashback-customer__hint">
            Положительная сумма начисляет, отрицательная списывает. Сумма указывается с точностью до копейки.
          </span>
          <p v-if="adjustError" class="crm-cashback-customer__error" role="alert">{{ adjustError }}</p>
          <p v-if="adjustNotice" class="crm-cashback-customer__notice" role="status">{{ adjustNotice }}</p>
        </section>

        <!-- История движений -->
        <section class="crm-cashback-customer__panel">
          <div class="crm-cashback-customer__panel-head">
            <span class="crm-cashback-customer__section-title">История начислений и списаний</span>
            <button
              type="button"
              class="crm-cashback-customer__refresh"
              :disabled="busy"
              @click="reload"
            >Обновить</button>
          </div>

          <p v-if="!ledger.length" class="crm-cashback-customer__hint">
            Движений пока нет — кэшбэк начислится после выдачи первого заказа.
          </p>

          <ul v-else class="crm-cashback-customer__ledger">
            <li
              v-for="entry in ledger"
              :key="entry.id"
              class="crm-cashback-customer__ledger-row"
            >
              <div class="crm-cashback-customer__ledger-main">
                <strong>{{ reasonLabel(entry.reason) }}</strong>
                <span v-if="entry.note" class="crm-cashback-customer__ledger-note">{{ entry.note }}</span>
                <span class="crm-cashback-customer__ledger-date">{{ formatDateTime(entry.created_at) }}</span>
              </div>
              <div class="crm-cashback-customer__ledger-aside">
                <strong
                  class="crm-cashback-customer__ledger-delta"
                  :class="entry.delta_minor >= 0 ? 'is-plus' : 'is-minus'"
                >{{ entry.delta_minor >= 0 ? '+' : '−' }}{{ formatByn(Math.abs(entry.delta_minor)) }}</strong>
                <span class="crm-cashback-customer__ledger-balance">
                  после: {{ formatByn(entry.balance_after_minor) }}
                </span>
              </div>
            </li>
          </ul>
          <p v-if="historyError" class="crm-cashback-customer__error" role="alert">{{ historyError }}</p>
          <button v-if="nextCursor" type="button" class="crm-cashback-customer__refresh"
            :disabled="loadingMore || busy" @click="loadMore">{{ loadingMore ? 'Загружаем…' : 'Показать ещё' }}</button>
        </section>
      </template>

      <div class="crm-cashback-customer__actions">
        <button type="button" class="crm-cashback-customer__secondary" @click="handleClose">Закрыть</button>
      </div>
    </div>
  </AdminModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import { useCrmStore, type CashbackLedgerEntry, type CustomerCashbackSummary } from '@/stores/crm'

const props = defineProps<{
  isOpen: boolean
  /** ID клиента и его @username — для заголовка и запросов. */
  customerId: string | null
  username?: string | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  /** Баланс изменился — хаб должен перечитать карточку. */
  (e: 'changed'): void
}>()

const crmStore = useCrmStore()

const loading = ref(false)
const busy = ref(false)
const loadError = ref('')
const adjustError = ref('')
const adjustNotice = ref('')
const adjustAmount = ref<number | null>(null)
const adjustNote = ref('')
const summary = ref<CustomerCashbackSummary | null>(null)
const ledger = ref<CashbackLedgerEntry[]>([])
const nextCursor = ref<string | null>(null)
const loadingMore = ref(false)
const historyError = ref('')

// Ревизия: поздний ответ закрытой модалки не должен менять её состояние.
let revision = 0
let adjustmentRequestId: string | null = null

watch([adjustAmount, adjustNote, () => props.customerId], () => { adjustmentRequestId = null }, { flush: 'sync' })

function newRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 15) | 64
  bytes[8] = (bytes[8]! & 63) | 128
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const srStatus = computed(() => {
  if (loading.value) return 'Загружаем кэшбэк клиента…'
  if (!summary.value) return ''
  return `Кэшбэк @${props.username || 'клиента'}: ${formatByn(summary.value.balanceMinor)}`
})

/** Только целые рубли можно списать — показываем реально доступную сумму. */
const wholeRubleBalanceMinor = computed(() => {
  if (summary.value?.frozen) return 0
  const balance = Number(summary.value?.balanceMinor || 0)
  return balance >= 100 ? Math.floor(balance / 100) * 100 : 0
})

const levelProgressText = computed(() => {
  const current = summary.value
  if (!current) return ''
  if (current.level >= 2) return 'Постоянный 2-й уровень — действует шкала от суммы заказа.'
  const spent = current.lifetimeSpentMinor ?? current.yearSpentMinor
  const next = current.nextLevelAt ?? 0
  const left = Math.max(0, next - spent)
  return `До уровня 2 осталось ${formatByn(left)}.`
})

const adjustmentValid = computed(() => {
  const amount = Number(adjustAmount.value)
  return Number.isFinite(amount) && amount !== 0 && Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-7
})

function formatByn(minor: number | null | undefined) {
  return `${(Number(minor || 0) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BYN`
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return ''
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`
  const parsed = new Date(normalized)
  if (!Number.isFinite(parsed.getTime())) return value
  return parsed.toLocaleString('ru-RU', {
    timeZone: 'Europe/Minsk',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const REASON_LABELS: Record<string, string> = {
  order_issue: 'Начисление за выдачу заказа',
  order_issue_revert: 'Отмена начисления по заказу',
  order_redemption: 'Списание в заказе',
  order_redemption_revert: 'Возврат списания по заказу',
  manual_credit: 'Ручное начисление',
  manual_debit: 'Ручное списание',
  stamps_migration: 'Перенос штампов',
  review_milestone: 'Кэшбэк за 10 отзывов',
}

function reasonLabel(reason: string) {
  return REASON_LABELS[reason] || reason
}

async function reload() {
  const customerId = props.customerId
  if (!customerId) return
  const current = ++revision
  loading.value = true
  loadingMore.value = false
  historyError.value = ''
  loadError.value = ''
  try {
    const data = await crmStore.fetchCustomerCashback(customerId)
    if (current !== revision) return
    summary.value = data.summary
    ledger.value = data.ledger || []
    nextCursor.value = data.nextCursor
  } catch (error: any) {
    if (current !== revision) return
    loadError.value = error?.message || 'Не удалось загрузить кэшбэк клиента.'
  } finally {
    if (current === revision) loading.value = false
  }
}

async function loadMore() {
  const customerId = props.customerId
  if (!customerId || !nextCursor.value || loadingMore.value || busy.value) return
  const current = revision
  loadingMore.value = true
  historyError.value = ''
  try {
    const data = await crmStore.fetchCustomerCashback(customerId, nextCursor.value)
    if (current !== revision) return
    ledger.value = [...ledger.value, ...data.ledger]
    nextCursor.value = data.nextCursor
  } catch (error: any) {
    if (current === revision) historyError.value = error?.message || 'Не удалось загрузить историю. Попробуйте ещё раз.'
  } finally {
    if (current === revision) loadingMore.value = false
  }
}

async function setLevel(level: number | 'auto') {
  const customerId = props.customerId
  if (!customerId || busy.value) return
  if (summary.value && summary.value.manualLevelOverride === (level === 'auto' ? null : level)) return
  busy.value = true
  adjustError.value = ''
  adjustNotice.value = ''
  try {
    const result = await crmStore.setCustomerCashbackLevel(customerId, level)
    summary.value = result.summary
    adjustNotice.value = level === 'auto'
      ? 'Уровень снова считается автоматически по сумме заказов за год.'
      : `Уровень ${level} назначен вручную.`
    emit('changed')
  } catch (error: any) {
    adjustError.value = error?.message || 'Не удалось изменить уровень.'
  } finally {
    busy.value = false
  }
}

async function submitAdjustment() {
  const customerId = props.customerId
  if (!customerId || busy.value || !adjustmentValid.value) return
  busy.value = true
  adjustError.value = ''
  adjustNotice.value = ''
  try {
    const result = await crmStore.adjustCustomerCashback(
      customerId,
      Number(adjustAmount.value),
      adjustNote.value,
      adjustmentRequestId ||= newRequestId(),
    )
    adjustmentRequestId = null
    summary.value = result.summary
    adjustNotice.value = 'Операция проведена — баланс обновлён.'
    adjustAmount.value = null
    adjustNote.value = ''
    await reload()
    emit('changed')
  } catch (error: any) {
    adjustError.value = error?.message || 'Не удалось провести операцию.'
  } finally {
    busy.value = false
  }
}

function handleClose() {
  if (busy.value) return
  emit('close')
}

watch(
  () => props.isOpen,
  (open) => {
    if (!open) {
      revision += 1
      loading.value = false
      loadingMore.value = false
      busy.value = false
      return
    }
    summary.value = null
    ledger.value = []
    nextCursor.value = null
    historyError.value = ''
    adjustError.value = ''
    adjustNotice.value = ''
    adjustAmount.value = null
    adjustNote.value = ''
    void reload()
  },
)
</script>

<style scoped>
/* Язык CRM: чернильный текст, белые панели, мягкие тени, синий градиент
   на главном действии. */
.crm-cashback-customer {
  --cb-ink: #081b4b;
  --cb-muted: #66799e;
  --cb-primary: linear-gradient(100deg, #05b8ff, #185dff);
  --cb-danger: linear-gradient(115deg, #ff685a, #fa104f);
  display: grid;
  gap: 12px;
  min-width: 0;
  color: var(--cb-ink);
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
  font-size: 13px;
  line-height: 1.5;
}

.crm-cashback-customer *,
.crm-cashback-customer *::before { box-sizing: border-box; }
.crm-cashback-customer p { margin: 0; }

.crm-cashback-customer :is(button, input):focus-visible {
  outline: 2px solid #0958ff;
  outline-offset: 3px;
}

.crm-cashback-customer__label {
  color: #7584a7;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.17em;
  line-height: 1.3;
  text-transform: uppercase;
}

.crm-cashback-customer__section-title {
  color: #7584a7;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.17em;
  line-height: 1.3;
  text-transform: uppercase;
}

.crm-cashback-customer__hint { color: var(--cb-muted); font-size: 11.5px; line-height: 1.55; }

.crm-cashback-customer__error {
  padding: 11px 14px;
  border: 1px solid #ffd4dc;
  border-radius: 12px;
  background: #fff4f6;
  color: #b82648;
  font-size: 12.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.crm-cashback-customer__notice {
  padding: 11px 14px;
  border: 1px solid #cdeedb;
  border-radius: 12px;
  background: #f2fbf6;
  color: #1b6b45;
  font-size: 12.5px;
  line-height: 1.5;
}

/* Верхний блок: баланс и уровень рядом. */
.crm-cashback-customer__overview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px;
  align-items: stretch;
}

.crm-cashback-customer__balance-card {
  display: grid;
  gap: 6px;
  align-content: start;
  min-width: 0;
  padding: 16px;
  border-radius: 16px;
  background: linear-gradient(145deg, #09265c, #06143b);
  box-shadow: 0 10px 26px #0a1e4029;
}

.crm-cashback-customer__balance-card .crm-cashback-customer__label { color: #ffffffa8; }

.crm-cashback-customer__balance {
  color: #ffffff;
  font-size: 30px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.03em;
  line-height: 1.15;
  overflow-wrap: anywhere;
}

.crm-cashback-customer__plates { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }

.crm-cashback-customer__plate {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 750;
  line-height: 1.3;
}

.crm-cashback-customer__plate--info { background: #eef4ff; color: #1555e8; }
.crm-cashback-customer__plate--danger { background: #fff1f3; color: #d92342; }
.crm-cashback-customer__plate--warning { background: #fff8e8; color: #a06414; }

.crm-cashback-customer__level-card,
.crm-cashback-customer__panel {
  display: grid;
  gap: 8px;
  align-content: start;
  min-width: 0;
  padding: 16px;
  border: 1px solid #eaf0f9;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 10px 30px #20386905;
}

.crm-cashback-customer__amount {
  color: var(--cb-ink);
  font-size: 20px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}

/* Уровни: быстрые кнопки 1–3 и «Авто». */
.crm-cashback-customer__level-actions {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.crm-cashback-customer__level-button {
  min-height: 40px;
  padding: 8px 6px;
  border: 1px solid #eaf0f9;
  border-radius: 10px;
  background: #fbfdff;
  color: #233e70;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 750;
  cursor: pointer;
  transition: background-color 140ms ease-out, border-color 140ms ease-out;
}

.crm-cashback-customer__level-button:hover:not(:disabled) { background: #f0f5ff; border-color: #b8cef5; }
.crm-cashback-customer__level-button:disabled { opacity: 0.55; cursor: not-allowed; }

.crm-cashback-customer__level-button.is-active {
  border-color: transparent;
  background: var(--cb-primary);
  color: #fff;
  box-shadow: 0 6px 14px #148cff24;
}

.crm-cashback-customer__level-button--auto.is-active {
  background: linear-gradient(#f7faff, #e9f0fa);
  border-color: #b8cef5;
  color: #233e70;
  box-shadow: none;
}

/* Ручная операция. */
.crm-cashback-customer__adjust {
  display: grid;
  grid-template-columns: 130px minmax(0, 1fr) auto;
  gap: 8px;
  align-items: end;
}

.crm-cashback-customer__field { display: grid; gap: 5px; min-width: 0; }

.crm-cashback-customer__field-label { color: #425778; font-size: 11.5px; font-weight: 700; }

.crm-cashback-customer input {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid #dce8fa;
  border-radius: 10px;
  background: #f7fbff;
  color: var(--cb-ink);
  font: inherit;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.crm-cashback-customer__submit {
  min-height: 44px;
  padding: 10px 18px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: var(--cb-primary);
  color: #fff;
  font-family: inherit;
  font-size: 13px;
  font-weight: 750;
  cursor: pointer;
  box-shadow: 0 6px 14px #148cff24;
  white-space: nowrap;
}

.crm-cashback-customer__submit:disabled { opacity: 0.5; cursor: not-allowed; }
.crm-cashback-customer__submit:not(:disabled):hover { filter: brightness(1.04); }

/* История. */
.crm-cashback-customer__panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.crm-cashback-customer__refresh {
  min-height: 34px;
  padding: 6px 12px;
  border: 1px solid #dce8fa;
  border-radius: 10px;
  background: linear-gradient(#f7faff, #e9f0fa);
  color: #233e70;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.crm-cashback-customer__refresh:disabled { opacity: 0.5; cursor: not-allowed; }

.crm-cashback-customer__ledger { display: grid; gap: 7px; margin: 0; padding: 0; list-style: none; }

.crm-cashback-customer__ledger-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid #eef3fb;
  border-radius: 12px;
  background: #fbfdff;
}

.crm-cashback-customer__ledger-main { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
.crm-cashback-customer__ledger-main strong { font-size: 12.5px; font-weight: 700; }
.crm-cashback-customer__ledger-note { color: var(--cb-muted); font-size: 11px; line-height: 1.45; }
.crm-cashback-customer__ledger-date { color: #9ba8c0; font-size: 10.5px; line-height: 1.4; }

.crm-cashback-customer__ledger-aside { display: grid; gap: 2px; justify-items: end; text-align: right; }

.crm-cashback-customer__ledger-delta {
  font-size: 13px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.crm-cashback-customer__ledger-delta.is-plus { color: #20704a; }
.crm-cashback-customer__ledger-delta.is-minus { color: #d92342; }
.crm-cashback-customer__ledger-balance { color: #9ba8c0; font-size: 10.5px; white-space: nowrap; }

/* Футер. */
.crm-cashback-customer__actions { display: flex; justify-content: flex-end; gap: 10px; }

.crm-cashback-customer__secondary {
  min-height: 44px;
  padding: 11px 18px;
  border: 1px solid #dce8fa;
  border-radius: 12px;
  background: linear-gradient(#f7faff, #e9f0fa);
  color: #233e70;
  font-family: inherit;
  font-size: 13px;
  font-weight: 750;
  cursor: pointer;
}

.crm-cashback-customer__secondary:not(:disabled):hover { filter: brightness(1.04); }

.crm-cashback-customer__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  overflow: hidden;
  white-space: nowrap;
}

@media (max-width: 640px) {
  .crm-cashback-customer__overview { grid-template-columns: minmax(0, 1fr); }
  .crm-cashback-customer__adjust { grid-template-columns: minmax(0, 1fr); }
  .crm-cashback-customer__submit { width: 100%; }
  .crm-cashback-customer__actions button { flex: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .crm-cashback-customer * { transition: none !important; }
}
</style>
