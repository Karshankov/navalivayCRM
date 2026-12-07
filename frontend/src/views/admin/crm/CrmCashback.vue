<template>
  <div class="crm-cashback-page">
    <header class="crm-cashback-head">
      <div>
        <h1 class="crm-cashback-title">Кешбек</h1>
        <p class="crm-cashback-subtitle">
          Балансы клиентов, уровни начисления и списание в чекауте.
        </p>
      </div>
      <span class="crm-cashback-plate">{{ rateSummary }}</span>
    </header>

    <p v-if="loading" class="crm-cashback-status" role="status">Загружаем настройки…</p>
    <p v-else-if="loadError" class="crm-cashback-error" role="alert">{{ loadError }}</p>

    <template v-else>
      <!-- Уровни: три карточки с правилами начисления. -->
      <section class="crm-cashback-panel" aria-labelledby="cashback-levels-title">
        <div class="crm-cashback-panel-head">
          <div>
            <h2 id="cashback-levels-title">Уровни кэшбэка</h2>
            <p class="crm-cashback-hint">
              Уровень считается по сумме выданных заказов клиента за календарный год.
            </p>
          </div>
        </div>

        <div class="crm-cashback-levels">
          <article
            v-for="(level, index) in form.levels"
            :key="level.level"
            class="crm-cashback-level"
            :class="`crm-cashback-level--${level.level}`"
          >
            <div class="crm-cashback-level-head">
              <span class="crm-cashback-level-badge">Уровень {{ level.level }}</span>
              <strong class="crm-cashback-level-rate">{{ level.rate }}%</strong>
            </div>

            <label class="crm-cashback-field">
              <span class="crm-cashback-field-label">От суммы за год, BYN</span>
              <input
                :id="`cashback-level-${level.level}-min`"
                v-model.number="form.levels[index].min_byn"
                type="number"
                min="0"
                step="1"
                inputmode="decimal"
                :disabled="saving || level.level === 1"
                :aria-describedby="level.level === 1 ? 'cashback-level-1-hint' : undefined"
              >
            </label>
            <p v-if="level.level === 1" id="cashback-level-1-hint" class="crm-cashback-hint">
              Первый уровень стартует с нуля — порог не редактируется.
            </p>

            <label class="crm-cashback-field">
              <span class="crm-cashback-field-label">Кэшбэк, %</span>
              <input
                :id="`cashback-level-${level.level}-rate`"
                v-model.number="form.levels[index].rate"
                type="number"
                min="0"
                max="50"
                step="0.5"
                inputmode="decimal"
                :disabled="saving"
              >
            </label>
          </article>
        </div>
      </section>

      <!-- Списание и оптовая ставка. -->
      <section class="crm-cashback-panel" aria-labelledby="cashback-rules-title">
        <div class="crm-cashback-panel-head">
          <div>
            <h2 id="cashback-rules-title">Списание и опт</h2>
            <p class="crm-cashback-hint">
              Списать можно только целыми рублями и в пределах заданных ограничений.
            </p>
          </div>
        </div>

        <div class="crm-cashback-grid">
          <label class="crm-cashback-field">
            <span class="crm-cashback-field-label">Минимальное списание, BYN</span>
            <input
              id="cashback-min-redemption"
              v-model.number="form.minRedemptionByn"
              type="number"
              min="0"
              step="1"
              inputmode="decimal"
              :disabled="saving"
            >
          </label>

          <label class="crm-cashback-field">
            <span class="crm-cashback-field-label">Максимум списания от суммы заказа, %</span>
            <input
              id="cashback-max-percent"
              v-model.number="form.maxRedemptionPercent"
              type="number"
              min="0"
              max="100"
              step="1"
              inputmode="decimal"
              :disabled="saving"
            >
            <span class="crm-cashback-hint">0 — списание запрещено, 100 — можно списать всю сумму.</span>
          </label>

          <label class="crm-cashback-field">
            <span class="crm-cashback-field-label">Ставка для опта, %</span>
            <input
              id="cashback-wholesale-rate"
              v-model.number="form.wholesaleRate"
              type="number"
              min="0"
              max="50"
              step="0.5"
              inputmode="decimal"
              :disabled="saving"
            >
            <span class="crm-cashback-hint">
              Оптовые заказы начисляются по этой ставке вместо уровней. Списывать кэшбэк в опте нельзя.
            </span>
          </label>
        </div>

        <p v-if="saveError" class="crm-cashback-error" role="alert">{{ saveError }}</p>
        <div class="crm-cashback-panel-actions">
          <p v-if="savedAt" class="crm-cashback-hint" role="status">Настройки сохранены.</p>
          <CrmButton variant="primary" size="md" :loading="saving" loading-label="Сохраняем…" @click="save">
            Сохранить настройки
          </CrmButton>
        </div>
      </section>

      <!-- Перенос штампов: одноразовое действие. -->
      <section class="crm-cashback-panel crm-cashback-panel--migration" aria-labelledby="cashback-migration-title">
        <div class="crm-cashback-panel-head">
          <div>
            <h2 id="cashback-migration-title">Перевод штампов в кэшбэк</h2>
            <p class="crm-cashback-hint">
              Одноразовая операция: каждый штамп старой системы станет кэшбэком на балансе клиента.
            </p>
          </div>
          <span
            class="crm-cashback-plate"
            :class="migrationDone ? 'crm-cashback-plate--success' : 'crm-cashback-plate--warning'"
          >{{ migrationDone ? 'Перенос выполнен' : 'Не выполнялся' }}</span>
        </div>

        <template v-if="migrationDone">
          <p class="crm-cashback-hint">
            Штампы перенесены {{ formatDateTime(migrationStatus?.migrated_at) }}. Повторить перенос нельзя.
          </p>
        </template>
        <template v-else>
          <div class="crm-cashback-migration-grid">
            <label class="crm-cashback-field">
              <span class="crm-cashback-field-label">Один штамп = кэшбэк, BYN</span>
              <input
                id="cashback-stamp-conversion"
                v-model.number="form.stampConversionByn"
                type="number"
                min="0.01"
                step="0.01"
                inputmode="decimal"
                :disabled="saving"
              >
            </label>

            <div class="crm-cashback-migration-preview">
              <span class="crm-cashback-field-label">К переносу</span>
              <strong>{{ previewStampCount }} штампов</strong>
              <span class="crm-cashback-hint">
                {{ previewCustomers }} {{ pluralClients(previewCustomers) }} · на сумму
                {{ formatByn(preview.totalByn) }}
              </span>
            </div>
          </div>

          <p class="crm-cashback-hint">
            Ставка один раз задаётся здесь и сохраняется вместе с настройками. Переносятся штампы
            всех активных клиентов; оптовым клиентам без розничных заказов кэшбэк не начисляется.
            Операция выполняется сразу после подтверждения и отменить её нельзя.
          </p>

          <p v-if="migrationError" class="crm-cashback-error" role="alert">{{ migrationError }}</p>
          <p v-if="migrationResult" class="crm-cashback-success" role="status">{{ migrationResult }}</p>

          <div class="crm-cashback-panel-actions">
            <CrmButton
              variant="danger-solid"
              size="md"
              :loading="migrating"
              loading-label="Переносим…"
              :disabled="migrationDone"
              @click="confirmMigration"
            >Перевести штампы в кешбек</CrmButton>
          </div>
        </template>
      </section>
    </template>

    <!-- Подтверждение одноразового переноса. -->
    <AdminModal
      :is-open="showConfirm"
      title="Перевести штампы в кешбэк?"
      size="sm"
      reference-design
      :is-loading="migrating"
      confirm-text="Перевести"
      cancel-text="Отмена"
      @close="showConfirm = false"
      @confirm="runMigration"
      @cancel="showConfirm = false"
    >
      <div class="crm-cashback-confirm">
        <p>
          {{ previewStampCount }} штампов у {{ previewCustomers }}
          {{ pluralClients(previewCustomers) }} станут кэшбэком по {{ form.stampConversionByn }}
          BYN за штамп — всего {{ formatByn(preview.totalByn) }}.
        </p>
        <p class="crm-cashback-hint">
          Отменить операцию нельзя, повторно запустить тоже. Сначала сохраните настройки,
          если меняли ставку.
        </p>
      </div>
    </AdminModal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import CrmButton from '@/components/admin/crm/CrmButton.vue'
import { useCrmStore, type CashbackSettings } from '@/stores/crm'

const crmStore = useCrmStore()

const loading = ref(true)
const saving = ref(false)
const migrating = ref(false)
const showConfirm = ref(false)
const loadError = ref('')
const saveError = ref('')
const migrationError = ref('')
const migrationResult = ref('')
const savedAt = ref(false)

const migrationStatus = ref<{ migrated_at: string | null; preview: { stamps: number; customers: number; conversionByn: number; totalByn: number } } | null>(null)

const form = reactive<{
  levels: { level: number; min_byn: number; rate: number }[]
  minRedemptionByn: number
  maxRedemptionPercent: number
  wholesaleRate: number
  stampConversionByn: number
}>({
  levels: [
    { level: 1, min_byn: 0, rate: 3 },
    { level: 2, min_byn: 500, rate: 5 },
    { level: 3, min_byn: 1000, rate: 7 },
  ],
  minRedemptionByn: 1,
  maxRedemptionPercent: 50,
  wholesaleRate: 1,
  stampConversionByn: 1,
})

const migrationDone = computed(() => Boolean(migrationStatus.value?.migrated_at))

/** Сумма штампов и клиентов для предпросмотра — с учётом текущей ставки. */
const preview = computed(() => {
  const base = migrationStatus.value?.preview
  const stamps = Number(base?.stamps || 0)
  const customers = Number(base?.customers || 0)
  const conversionByn = Number(form.stampConversionByn || 0)
  return {
    stamps,
    customers,
    conversionByn,
    totalByn: Math.round(stamps * conversionByn * 100) / 100,
  }
})

const previewStampCount = computed(() => preview.value.stamps.toLocaleString('ru-RU'))
const previewCustomers = computed(() => preview.value.customers)

const rateSummary = computed(() => {
  const rates = form.levels.map((level) => `${level.rate}%`).join(' / ')
  return `Уровни: ${rates}`
})

function pluralClients(value: number) {
  const mod10 = value % 10
  const mod100 = value % 100
  if (mod10 === 1 && mod100 !== 11) return 'клиент'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'клиента'
  return 'клиентов'
}

function formatByn(value: number | null | undefined) {
  return `${Number(value || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BYN`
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

function applySettings(settings: CashbackSettings) {
  form.levels = (settings.levels || []).map((level) => ({
    level: Number(level.level),
    min_byn: Number(level.min_byn),
    rate: Number(level.rate),
  }))
  form.minRedemptionByn = Number(settings.min_redemption_minor || 0) / 100
  form.maxRedemptionPercent = Number(settings.max_redemption_percent ?? 50)
  form.wholesaleRate = Number(settings.wholesale_rate ?? 0)
  form.stampConversionByn = Number(settings.stamp_conversion_minor || 100) / 100
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const [settings, status] = await Promise.all([
      crmStore.fetchCashbackSettings(),
      crmStore.fetchStampsMigrationStatus(),
    ])
    applySettings(settings)
    migrationStatus.value = status
  } catch (error: any) {
    loadError.value = error?.message || 'Не удалось загрузить настройки кэшбэка.'
  } finally {
    loading.value = false
  }
}

async function save() {
  if (saving.value) return
  saveError.value = ''
  savedAt.value = false
  saving.value = true
  try {
    const settings = await crmStore.saveCashbackSettings({
      min_redemption_byn: Number(form.minRedemptionByn),
      max_redemption_percent: Number(form.maxRedemptionPercent),
      wholesale_rate: Number(form.wholesaleRate),
      stamp_conversion_byn: Number(form.stampConversionByn),
      levels: form.levels.map((level) => ({
        level: level.level,
        min_byn: Number(level.min_byn),
        rate: Number(level.rate),
      })),
    })
    applySettings(settings)
    savedAt.value = true
  } catch (error: any) {
    saveError.value = error?.message || 'Не удалось сохранить настройки.'
  } finally {
    saving.value = false
  }
}

function confirmMigration() {
  if (migrating.value || migrationDone.value) return
  migrationError.value = ''
  migrationResult.value = ''
  showConfirm.value = true
}

async function runMigration() {
  if (migrating.value) return
  migrating.value = true
  migrationError.value = ''
  migrationResult.value = ''
  try {
    const result = await crmStore.migrateStampsToCashback()
    if (!result.ok) {
      migrationError.value = result.error === 'already_migrated'
        ? 'Перенос уже выполнялся — повторно запустить нельзя.'
        : 'Не удалось выполнить перенос.'
    } else {
      migrationResult.value =
        `Перенесено ${result.migrated} ${pluralClients(Number(result.migrated || 0))} на ` +
        `${formatByn(Number(result.totalMinor || 0) / 100)}` +
        (result.skippedWholesaleOnly ? `, пропущено оптовых: ${result.skippedWholesaleOnly}` : '') +
        '.'
      migrationStatus.value = await crmStore.fetchStampsMigrationStatus()
    }
  } catch (error: any) {
    migrationError.value = error?.message || 'Не удалось выполнить перенос.'
  } finally {
    migrating.value = false
    showConfirm.value = false
  }
}

onMounted(load)
</script>

<style scoped>
/* Страница в языке CRM: чернильный текст, белые карточки с мягкой тенью,
   синий градиент на главном действии. */
.crm-cashback-page {
  display: grid;
  gap: 18px;
  min-width: 0;
  width: 100%;
  color: #081b4b;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
}

.crm-cashback-page *,
.crm-cashback-page *::before { box-sizing: border-box; }

.crm-cashback-page :is(button, input, select, textarea, a):focus-visible {
  outline: 2px solid #0958ff;
  outline-offset: 3px;
}

.crm-cashback-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.crm-cashback-title {
  margin: 0;
  color: #081b4b;
  font-size: 37px;
  font-weight: 700;
  letter-spacing: -0.04em;
  line-height: 1.1;
}

.crm-cashback-subtitle {
  margin: 8px 0 0;
  color: #7584a7;
  font-size: 13px;
  line-height: 1.5;
}

.crm-cashback-plate {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 7px 13px;
  border-radius: 999px;
  background: #eef4ff;
  color: #1555e8;
  font-size: 11px;
  font-weight: 750;
  line-height: 1.3;
}

.crm-cashback-plate--success { background: #eaf8f0; color: #20704a; }
.crm-cashback-plate--warning { background: #fff8e8; color: #a06414; }

.crm-cashback-panel {
  display: grid;
  gap: 14px;
  padding: 22px;
  border-radius: 19px;
  background: #ffffff;
  box-shadow: 0 12px 35px #20386908;
}

.crm-cashback-panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.crm-cashback-panel-head h2 {
  margin: 0;
  color: #081b4b;
  font-size: 17px;
  font-weight: 700;
}

.crm-cashback-hint {
  margin: 0;
  color: #8898b5;
  font-size: 12px;
  line-height: 1.55;
}

.crm-cashback-status { margin: 0; color: #7584a7; font-size: 13px; }

.crm-cashback-error {
  margin: 0;
  padding: 11px 14px;
  border: 1px solid #ffd4dc;
  border-radius: 12px;
  background: #fff4f6;
  color: #b82648;
  font-size: 12.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.crm-cashback-success {
  margin: 0;
  padding: 11px 14px;
  border: 1px solid #cdeedb;
  border-radius: 12px;
  background: #f2fbf6;
  color: #1b6b45;
  font-size: 12.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

/* Уровни: три равные карточки, на мобильных — в столбец. */
.crm-cashback-levels {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.crm-cashback-level {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 16px;
  border: 1px solid #eaf0f9;
  border-radius: 16px;
  background: #fbfdff;
}

.crm-cashback-level--2 { background: #f7fbff; }
.crm-cashback-level--3 { background: #f4f9ff; border-color: #dce8fa; }

.crm-cashback-level-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.crm-cashback-level-badge {
  color: #7584a7;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.17em;
  text-transform: uppercase;
}

.crm-cashback-level-rate {
  color: #081b4b;
  font-size: 20px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.03em;
}

.crm-cashback-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 14px;
}

.crm-cashback-field { display: grid; gap: 6px; min-width: 0; }

.crm-cashback-field-label {
  color: #425778;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.4;
}

.crm-cashback-page input {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid #dce8fa;
  border-radius: 12px;
  background: #ffffff;
  color: #081b4b;
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.crm-cashback-page input:disabled {
  background: #f4f7fd;
  color: #8898b5;
  cursor: not-allowed;
}

.crm-cashback-panel-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

/* Перенос штампов — отдельный блок с предпросмотром. */
.crm-cashback-panel--migration { border: 1px solid #f4e2c7; background: #fffdf7; }

.crm-cashback-migration-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 14px;
  align-items: end;
}

.crm-cashback-migration-preview {
  display: grid;
  gap: 4px;
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid #f0e3cc;
  border-radius: 12px;
  background: #ffffff;
}

.crm-cashback-migration-preview strong {
  color: #081b4b;
  font-size: 15px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

.crm-cashback-confirm { display: grid; gap: 10px; color: #081b4b; font-size: 13px; line-height: 1.6; }
.crm-cashback-confirm p { margin: 0; }

@media (max-width: 900px) {
  .crm-cashback-levels { grid-template-columns: minmax(0, 1fr); }
}

@media (max-width: 700px) {
  .crm-cashback-title { font-size: 30px; }
  .crm-cashback-head { flex-direction: column; }
  .crm-cashback-panel { padding: 18px; }
  .crm-cashback-panel-actions :deep(button) { width: 100%; }
}
</style>
