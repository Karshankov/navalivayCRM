<template>
  <AdminModal
    :isOpen="isOpen"
    :title="wizardOpen ? (editingLot ? 'Редактирование лота' : 'Новый лот') : 'Конструктор лотов'"
    size="modal80"
    :showActions="false"
    @close="handleClose"
    @cancel="handleClose"
  >
    <div v-if="wizardOpen" class="h-full">
      <AdminLotWizard
        :initial-lot="editingLot"
        :categories="categories"
        :groups="groups"
        :products="products"
        :is-saving="isSaving"
        @cancel="wizardOpen = false; editingLot = null"
        @submit="handleSaveLot"
      />
    </div>

    <div v-else class="lots-manager">
      <div class="lm-top">
        <p class="lm-desc">
          Создавайте комбо-лоты для главной страницы Mini App. Лоты автоматически скрываются с витрины, если на любом шаге заканчиваются товары.
        </p>
        <button type="button" class="lm-btn lm-btn--primary" @click="openCreate">
          + Создать лот
        </button>
      </div>

      <div v-if="isLoading" class="lm-empty">Загрузка лотов…</div>

      <div v-else-if="lots.length === 0" class="lm-empty">
        <p>Лотов пока нет. Нажмите «Создать лот», чтобы собрать первый набор.</p>
      </div>

      <div v-else class="lm-list">
        <article v-for="(lot, idx) in lots" :key="lot.id" class="lm-card">
          <div class="lm-thumb">
            <img v-if="lot.image_url" :src="lot.image_url" :alt="lot.title" />
            <span v-else class="lm-thumb-empty">ЛОТ</span>
          </div>

          <div class="lm-info">
            <div class="lm-title-row">
              <strong>{{ lot.title.replace(/\n/g, ' ') }}</strong>
              <span v-if="lot.kicker" class="lm-kicker">{{ lot.kicker }}</span>
            </div>
            <p class="lm-meta">
              <span>
                {{
                  lot.pricing_mode === 'fixed'
                    ? `Фикс: ${lot.fixed_price} BYN`
                    : lot.pricing_mode === 'discount_rub'
                      ? `Скидка −${lot.discount_rub} BYN от суммы`
                      : 'Динамическая цена'
                }}
              </span>
              <span>· Шагов: {{ lot.steps?.length || 0 }}</span>
              <span>· Кэшбэк: {{ lot.cashback_accrual_enabled ? 'начисляется' : 'без начисления' }}</span>
            </p>
            <div class="lm-status-row">
              <span
                class="lm-status-badge"
                :class="
                  !lot.is_active
                    ? 'lm-status-badge--off'
                    : lot.is_available_on_storefront
                      ? 'lm-status-badge--live'
                      : 'lm-status-badge--warn'
                "
              >
                <template v-if="!lot.is_active">Выключен</template>
                <template v-else-if="lot.is_available_on_storefront">На витрине</template>
                <template v-else>Скрыт: нет остатков ({{ (lot.unavailable_steps || []).join(', ') }})</template>
              </span>
            </div>
          </div>

          <div class="lm-actions">
            <button
              type="button"
              class="lm-icon-btn"
              :disabled="idx === 0"
              title="Выше"
              @click="moveLot(idx, -1)"
            >↑</button>
            <button
              type="button"
              class="lm-icon-btn"
              :disabled="idx === lots.length - 1"
              title="Ниже"
              @click="moveLot(idx, 1)"
            >↓</button>
            <button
              type="button"
              class="lm-btn lm-btn--soft"
              @click="toggleLot(lot)"
            >
              {{ lot.is_active ? 'Выкл' : 'Вкл' }}
            </button>
            <button type="button" class="lm-btn lm-btn--soft" @click="openEdit(lot)">
              Изменить
            </button>
            <button type="button" class="lm-btn lm-btn--soft" @click="openDuplicate(lot)">
              Копия
            </button>
            <button type="button" class="lm-btn lm-btn--danger" @click="handleDelete(lot)">
              Удалить
            </button>
          </div>
        </article>
      </div>
    </div>
  </AdminModal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import AdminModal from '@/components/AdminModal.vue'
import AdminLotWizard from './AdminLotWizard.vue'

const props = defineProps<{
  isOpen: boolean
  categories: Array<{ id: string; name: string }>
  groups: Array<{ id: string; name: string; categoryId?: string; parentId?: string | null; parent_group_id?: string | null }>
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'changed', count: number): void
}>()

const lots = ref<any[]>([])
const products = ref<any[]>([])
const isLoading = ref(false)
const isSaving = ref(false)
const wizardOpen = ref(false)
const editingLot = ref<any | null>(null)

async function loadLots() {
  isLoading.value = true
  try {
    const res = await fetch('/api/admin/lots', { credentials: 'include' })
    const data = await res.json()
    lots.value = Array.isArray(data?.lots) ? data.lots : []
    emit('changed', lots.value.filter((l) => l.is_active).length)
  } catch (err) {
    console.error('[admin/lots] load failed:', err)
  } finally {
    isLoading.value = false
  }
}

async function loadProductsForPicker() {
  if (products.value.length > 0) return
  try {
    const res = await fetch('/api/admin/lots/picker-catalog', { credentials: 'include' })
    const data = await res.json()
    products.value = Array.isArray(data?.products) ? data.products : []
  } catch (err) {
    console.error('[admin/lots] products load failed:', err)
  }
}

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      wizardOpen.value = false
      editingLot.value = null
      void loadLots()
      void loadProductsForPicker()
    }
  },
  { immediate: true },
)

function handleClose() {
  wizardOpen.value = false
  editingLot.value = null
  emit('close')
}

function openCreate() {
  editingLot.value = null
  wizardOpen.value = true
  void loadProductsForPicker()
}

function openEdit(lot: any) {
  editingLot.value = lot
  wizardOpen.value = true
  void loadProductsForPicker()
}

function openDuplicate(lot: any) {
  editingLot.value = {
    ...lot,
    id: undefined,
    title: `${lot.title} (копия)`,
    steps: (lot.steps || []).map((s: any) => ({ ...s, id: undefined })),
  }
  wizardOpen.value = true
  void loadProductsForPicker()
}

async function handleSaveLot(payload: any) {
  isSaving.value = true
  try {
    const isEdit = Boolean(editingLot.value?.id)
    const url = isEdit ? `/api/admin/lots/${editingLot.value.id}` : '/api/admin/lots'
    const res = await fetch(url, {
      method: isEdit ? 'PUT' : 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await res.json()
    if (!res.ok) {
      throw new Error(data?.message || data?.error || 'Не удалось сохранить лот')
    }
    wizardOpen.value = false
    editingLot.value = null
    await loadLots()
  } catch (err: any) {
    alert(err?.message || 'Ошибка сохранения лота')
  } finally {
    isSaving.value = false
  }
}

async function toggleLot(lot: any) {
  try {
    await fetch(`/api/admin/lots/${lot.id}/toggle`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !lot.is_active }),
    })
    await loadLots()
  } catch (err) {
    console.error('[admin/lots] toggle failed:', err)
  }
}

async function moveLot(index: number, delta: -1 | 1) {
  const target = index + delta
  if (target < 0 || target >= lots.value.length) return
  const next = [...lots.value]
  const [moved] = next.splice(index, 1)
  next.splice(target, 0, moved)
  lots.value = next
  await fetch('/api/admin/lots/reorder', {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ordered_ids: next.map((l) => l.id) }),
  })
}

async function handleDelete(lot: any) {
  if (!confirm(`Удалить лот «${lot.title.replace(/\n/g, ' ')}»?`)) return
  await fetch(`/api/admin/lots/${lot.id}`, {
    method: 'DELETE',
    credentials: 'include',
  })
  await loadLots()
}
</script>

<style scoped>
.lots-manager {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.lm-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.lm-desc {
  margin: 0;
  font-size: 13px;
  color: #6b7280;
}

.lm-empty {
  padding: 36px 20px;
  text-align: center;
  color: #6b7280;
  border: 1px dashed #d1d5db;
  border-radius: 14px;
  font-size: 13.5px;
}

.lm-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.lm-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid #e5e7eb;
  background: #ffffff;
}

.lm-thumb {
  width: 60px;
  height: 60px;
  border-radius: 12px;
  background: #f3f4f6;
  display: grid;
  place-items: center;
  overflow: hidden;
  flex: none;
}

.lm-thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.lm-thumb-empty {
  font-size: 11px;
  font-weight: 800;
  color: #9ca3af;
}

.lm-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.lm-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.lm-title-row strong {
  font-size: 14.5px;
  color: #111827;
}

.lm-kicker {
  font-size: 10px;
  font-weight: 800;
  padding: 2px 7px;
  border-radius: 999px;
  background: #fff0f2;
  color: #de1930;
}

.lm-meta {
  margin: 0;
  font-size: 12px;
  color: #6b7280;
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.lm-status-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
}

.lm-status-badge--live {
  background: #dcfce7;
  color: #166534;
}

.lm-status-badge--warn {
  background: #fef3c7;
  color: #92400e;
}

.lm-status-badge--off {
  background: #f3f4f6;
  color: #6b7280;
}

.lm-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.lm-icon-btn {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid #d1d5db;
  background: #ffffff;
  font-weight: 700;
  cursor: pointer;
}

.lm-icon-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.lm-btn {
  border: 0;
  border-radius: 9px;
  padding: 7px 12px;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.lm-btn--primary {
  background: linear-gradient(135deg, #fb3848, #ed1729 60%, #d81022);
  color: #ffffff;
}

.lm-btn--soft {
  background: #f3f4f6;
  color: #111827;
}

.lm-btn--danger {
  background: #fee2e2;
  color: #b91c1c;
}
</style>
