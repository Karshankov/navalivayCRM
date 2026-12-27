<template>
  <div data-test="catalog-v2-total-control">
    <div class="cv2-main-head">
      <h2>Тотальный контроль</h2>

      <select
        v-model="filterCategoryId"
        aria-label="Фильтр по категории"
        data-test="catalog-v2-control-cat-filter"
        class="ml-auto rounded-xl border border-[#e0e6f0] bg-white px-3.5 py-2 text-sm font-medium text-[#12254b] outline-none focus:border-[#247aff]"
      >
        <option value="">Весь каталог</option>
        <option v-for="cat in categories" :key="cat.id" :value="cat.id">
          {{ cat.name }}
        </option>
      </select>
    </div>

    <div class="cv2-tabs">
      <button
        type="button"
        class="cv2-tab"
        :class="{ 'is-active': !urgentOnly }"
        data-test="catalog-v2-control-tab-all"
        @click="urgentOnly = false"
      >
        На контроле · {{ watchedFiltered.length }}
      </button>
      <button
        type="button"
        class="cv2-tab"
        :class="{ 'is-active': urgentOnly }"
        data-test="catalog-v2-control-tab-urgent"
        @click="urgentOnly = true"
      >
        Требуют внимания · {{ issueGroups.length }}
      </button>
    </div>

    <!-- Карточки расходников (2 колонки с разбивкой по позициям) -->
    <div v-if="partGroups.length" class="cv2-parts" data-test="catalog-v2-control-parts">
      <button
        v-for="grp in partGroups"
        :key="grp.id"
        type="button"
        class="cv2-watch is-part"
        :data-test="`catalog-v2-control-part-${grp.id}`"
        @click="$emit('inspect-group', grp.id)"
      >
        <span class="cv2-parthead">
          <span class="cv2-parthead-pic" aria-hidden="true">
            <img v-if="grp.coverUrl" :src="grp.coverUrl" alt="" loading="lazy" />
            <CubeIcon v-else class="h-4 w-4" />
          </span>
          <span class="min-w-0 flex-1">
            <b class="block truncate text-[#12254b]">{{ grp.name }}</b>
            <small
              class="!mt-0.5 block text-[12px]"
              :class="(grp.emptyPositionCount ?? 0) > 0 ? 'cv2-out' : 'text-[#71819d]'"
            >
              {{
                (grp.emptyPositionCount ?? 0) > 0
                  ? `Нет в наличии · ${grp.emptyPositionCount} из ${grp.totalPositionCount}`
                  : 'Все позиции в наличии'
              }}
            </small>
          </span>
          <span class="cv2-qty">
            {{ grp.totalStock }}<small>шт.</small>
          </span>
        </span>

        <span v-if="grp.previewPositions && grp.previewPositions.length" class="cv2-variants7">
          <span
            v-for="pos in grp.previewPositions"
            :key="pos.id"
            class="cv2-variant7"
            :class="{ 'is-out': pos.totalStock <= 0 }"
          >
            <span class="cv2-res">{{ pos.name }}</span>
            <span v-if="pos.spec" class="cv2-spec">{{ pos.spec }}</span>
            <b class="ml-auto whitespace-nowrap">{{ pos.totalStock }} шт.</b>
          </span>
        </span>

        <span class="cv2-foot7">
          <span>Все позиции · {{ grp.totalPositionCount }}</span>
          <ChevronRightIcon class="h-4 w-4" aria-hidden="true" />
        </span>
      </button>
    </div>

    <!-- Стандартные карточки (3 колонки с остатком, прогнозом в днях и причиной) -->
    <div v-if="standardGroups.length" class="cv2-cards" data-test="catalog-v2-control-cards">
      <button
        v-for="grp in standardGroups"
        :key="grp.id"
        type="button"
        class="cv2-watch"
        :class="`is-r${grp.controlRank ?? 4}`"
        :data-test="`catalog-v2-control-card-${grp.id}`"
        @click="$emit('inspect-group', grp.id)"
      >
        <span class="cv2-titlepic">
          <span class="cv2-titlepic-thumb" aria-hidden="true">
            <img v-if="grp.coverUrl" :src="grp.coverUrl" alt="" loading="lazy" />
            <CubeIcon v-else class="h-4 w-4" />
          </span>
          <span class="min-w-0 flex-1 line-clamp-2 leading-snug">{{ grp.name }}</span>
        </span>

        <span class="cv2-reading">
          <span><strong>{{ grp.totalStock }}</strong> шт.</span>
          <b>{{ grp.daysWord || '—' }}</b>
        </span>

        <span class="cv2-track" aria-hidden="true">
          <i :style="{ width: `${trackWidth(grp)}%` }" />
        </span>

        <span class="cv2-cause">
          <span class="min-w-0 flex-1 truncate">{{ grp.controlInfo || `В наличии · ${grp.inStockCount} из ${grp.totalPositionCount}` }}</span>
          <ChevronRightIcon class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </span>
      </button>
    </div>

    <div v-if="!displayedGroups.length" class="cv2-section">
      <div class="cv2-empty-box">
        {{
          urgentOnly
            ? 'Срочных позиций нет.'
            : 'Нажми на глаз рядом с линейкой в каталоге, чтобы добавить её сюда.'
        }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronRightIcon, CubeIcon } from '@heroicons/vue/24/outline'
import type { CatalogV2Category, CatalogV2Group } from './types'

const props = defineProps<{
  categories: CatalogV2Category[]
  groups: CatalogV2Group[]
}>()

defineEmits<{
  (e: 'inspect-group', groupId: string): void
}>()

const filterCategoryId = ref('')
const urgentOnly = ref(false)

const watchedFiltered = computed(() => (
  props.groups
    .filter((g) => g.totalControl && (!filterCategoryId.value || g.categoryId === filterCategoryId.value))
    .slice()
    .sort(
      (a, b) =>
        (a.controlRank ?? 4) - (b.controlRank ?? 4) ||
        (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
        a.name.localeCompare(b.name, 'ru'),
    )
))

const issueGroups = computed(() => (
  watchedFiltered.value.filter((g) => (g.controlRank ?? 4) < 4)
))

const displayedGroups = computed(() => (
  urgentOnly.value ? issueGroups.value : watchedFiltered.value
))

const partGroups = computed(() => (
  displayedGroups.value
    .filter((g) => g.isConsumableCategory)
    .slice()
    .sort(
      (a, b) =>
        (b.emptyPositionCount ?? 0) - (a.emptyPositionCount ?? 0) ||
        (a.controlRank ?? 4) - (b.controlRank ?? 4) ||
        a.name.localeCompare(b.name, 'ru'),
    )
))

const standardGroups = computed(() => (
  displayedGroups.value.filter((g) => !g.isConsumableCategory)
))

function trackWidth(grp: CatalogV2Group): number {
  if (grp.totalStock <= 0 || !grp.sales7d || grp.daysLeft == null) return 0
  return Math.max(0, Math.min(100, (grp.daysLeft / 14) * 100))
}
</script>
