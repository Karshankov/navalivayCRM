<template>
  <div data-test="catalog-v2-buying">
    <div class="cv2-main-head">
      <h2>Закупки</h2>

      <button
        type="button"
        class="cv2-btn cv2-btn--primary ml-auto"
        data-test="catalog-v2-buying-draft-btn"
        @click="draftModalOpen = true"
      >
        Черновик · {{ totalDraftQty }} шт.
      </button>
    </div>

    <section class="cv2-section">
      <div
        v-for="grp in buyingGroups"
        :key="grp.id"
        class="cv2-row"
        :data-test="`catalog-v2-buying-row-${grp.id}`"
        @click="$emit('inspect-group', grp.id)"
      >
        <button
          type="button"
          class="cv2-photo-btn"
          :aria-label="`${grp.coverUrl ? 'Заменить' : 'Загрузить'} фото · ${grp.name}`"
          @click.stop="$emit('open-photo', grp.id)"
        >
          <img v-if="grp.coverUrl" :src="grp.coverUrl" alt="" loading="lazy" />
          <PhotoIcon v-else class="h-6 w-6" />
          <span class="cv2-photo-veil">
            <CameraIcon class="h-4 w-4" />
            <span>{{ grp.coverUrl ? 'Заменить' : 'Загрузить' }}</span>
          </span>
        </button>

        <div class="cv2-row-body">
          <b class="cv2-row-title">{{ grp.name }}</b>
          <small class="cv2-row-sub">{{ grp.controlInfo || `В наличии · ${grp.inStockCount} из ${grp.totalPositionCount}` }}</small>
        </div>

        <div class="cv2-counter">
          <b>{{ grp.totalStock }}</b> шт.
        </div>

        <button
          type="button"
          class="cv2-btn !py-2 !px-3.5 !text-xs"
          :class="draftQty(grp.id) > 0 ? '!border-[#accfff] !bg-[#eaf3ff] !text-[#1262ed]' : ''"
          :data-test="`catalog-v2-buying-add-${grp.id}`"
          @click.stop="openQtyModal(grp)"
        >
          {{ draftQty(grp.id) > 0 ? `В черновике · ${draftQty(grp.id)}` : '＋ В закупку' }}
        </button>
      </div>

      <div v-if="!buyingGroups.length" class="cv2-empty-box">
        Срочных линеек для закупки сейчас нет
      </div>
    </section>

    <!-- Модалка: Количество для закупки -->
    <AdminModal
      :isOpen="qtyModalGroup !== null"
      :title="qtyModalGroup?.name || 'В закупку'"
      size="sm"
      :showActions="false"
      @close="qtyModalGroup = null"
      @cancel="qtyModalGroup = null"
    >
      <form v-if="qtyModalGroup" class="space-y-4" @submit.prevent="submitQty">
        <label class="block text-sm font-medium text-[#12254b]">
          <span>Количество для закупки, шт.</span>
          <input
            v-model.number="qtyInput"
            type="number"
            min="0"
            step="1"
            required
            data-test="catalog-v2-buying-qty-input"
            class="mt-1.5 w-full rounded-xl border border-[#e0e6f0] px-3.5 py-2.5 text-sm outline-none focus:border-[#247aff]"
          />
          <span class="mt-1 block text-xs text-[#71819d]">
            Укажите 0, чтобы убрать линейку из черновика.
          </span>
        </label>

        <div class="flex items-center justify-end gap-2 border-t border-[#e6ecf5] pt-4">
          <button type="button" class="cv2-btn cv2-btn--flat" @click="qtyModalGroup = null">
            Отмена
          </button>
          <button
            type="submit"
            class="cv2-btn cv2-btn--primary"
            data-test="catalog-v2-buying-qty-save"
          >
            Сохранить
          </button>
        </div>
      </form>
    </AdminModal>

    <!-- Модалка: Черновик закупки -->
    <AdminModal
      :isOpen="draftModalOpen"
      title="Черновик закупки"
      size="md"
      :showActions="false"
      @close="draftModalOpen = false"
      @cancel="draftModalOpen = false"
    >
      <div v-if="draftEntries.length" class="space-y-3">
        <div class="overflow-hidden rounded-2xl border border-[#e5ebf5]">
          <div
            v-for="entry in draftEntries"
            :key="entry.group.id"
            class="cv2-row !py-3"
            @click="draftModalOpen = false; openQtyModal(entry.group)"
          >
            <div class="cv2-row-body">
              <b class="cv2-row-title">{{ entry.group.name }}</b>
              <small class="cv2-row-sub">Остаток сейчас · {{ entry.group.totalStock }} шт.</small>
            </div>
            <b class="ml-auto text-[#12254b] tabular-nums">{{ entry.qty }} шт.</b>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-[#e6ecf5] pt-4">
          <button
            type="button"
            class="cv2-btn cv2-btn--danger !py-2 !px-3 !text-xs"
            @click="$emit('clear-draft'); draftModalOpen = false"
          >
            Очистить
          </button>
          <button
            type="button"
            class="cv2-btn cv2-btn--primary !py-2 !px-4 !text-xs"
            @click="$emit('copy-draft')"
          >
            Скопировать список ({{ totalDraftQty }} шт.)
          </button>
        </div>
      </div>

      <p v-else class="py-3 text-sm text-[#677c99]">
        Добавь линейки из раздела «Закупки».
      </p>
    </AdminModal>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { CameraIcon, PhotoIcon } from '@heroicons/vue/24/outline'
import AdminModal from '@/components/AdminModal.vue'
import type { CatalogV2Group } from './types'

const props = defineProps<{
  groups: CatalogV2Group[]
  draftMap: Record<string, number>
}>()

const emit = defineEmits<{
  (e: 'inspect-group', groupId: string): void
  (e: 'open-photo', groupId: string): void
  (e: 'update-draft', groupId: string, qty: number): void
  (e: 'clear-draft'): void
  (e: 'copy-draft'): void
}>()

const qtyModalGroup = ref<CatalogV2Group | null>(null)
const qtyInput = ref<number>(1)
const draftModalOpen = ref(false)

function draftQty(groupId: string): number {
  return Math.max(0, Math.floor(Number(props.draftMap[groupId] || 0)))
}

const totalDraftQty = computed(() => (
  Object.values(props.draftMap).reduce((sum, val) => sum + Math.max(0, Math.floor(Number(val || 0))), 0)
))

const buyingGroups = computed(() => (
  props.groups
    .filter((g) => {
      if (draftQty(g.id) > 0) return true
      if (g.hasChildren || g.totalPositionCount <= 0) return false
      const hasEmpty = (g.emptyPositionCount ?? 0) > 0
      const lowDays = g.daysLeft != null && g.daysLeft <= 7
      const belowThreshold = g.minStockThreshold != null && g.minStockThreshold > 0 && g.totalStock < g.minStockThreshold
      return hasEmpty || lowDays || belowThreshold
    })
    .slice()
    .sort(
      (a, b) =>
        (a.controlRank ?? 4) - (b.controlRank ?? 4) ||
        (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
        a.name.localeCompare(b.name, 'ru'),
    )
))

const draftEntries = computed(() => {
  const byId = new Map(props.groups.map((g) => [g.id, g]))
  return Object.entries(props.draftMap)
    .map(([id, qty]) => ({ group: byId.get(id), qty: Math.max(0, Math.floor(Number(qty || 0))) }))
    .filter((e): e is { group: CatalogV2Group; qty: number } => Boolean(e.group && e.qty > 0))
})

function openQtyModal(grp: CatalogV2Group) {
  qtyModalGroup.value = grp
  qtyInput.value = draftQty(grp.id) || 1
}

function submitQty() {
  if (!qtyModalGroup.value) return
  const parsed = Math.max(0, Math.floor(Number(qtyInput.value) || 0))
  emit('update-draft', qtyModalGroup.value.id, parsed)
  qtyModalGroup.value = null
}
</script>
