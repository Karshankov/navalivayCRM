<template>
  <div class="cv2-rest" data-test="catalog-v2-rest">
    <!-- Заголовок + настройки + фильтр категорий -->
    <div class="cv2-rest-head">
      <h2>Остатки</h2>

      <div class="ml-auto flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="cv2-btn cv2-rest-settings-btn"
          title="Настройки правил и прогноза остатков"
          data-test="catalog-v2-rest-settings-btn"
          @click="$emit('open-settings')"
        >
          <Cog6ToothIcon class="h-4 w-4" aria-hidden="true" />
          <span>Настройки</span>
        </button>

        <select
          v-model="selectedCategoryId"
          aria-label="Фильтр по категории"
          data-test="catalog-v2-rest-cat-filter"
          class="cv2-rest-select"
        >
          <option value="">Все категории</option>
          <option v-for="cat in categories" :key="cat.id" :value="cat.id">
            {{ cat.name }}
          </option>
        </select>
      </div>
    </div>

    <!-- 4 контрастные тёмные карточки-фильтры -->
    <div class="cv2-rest-actions" data-test="catalog-v2-rest-cards">
      <button
        type="button"
        class="cv2-rest-card is-soon"
        :aria-pressed="mode === 'soon'"
        data-test="catalog-v2-rest-card-soon"
        @click="toggleMode('soon')"
      >
        <span class="cv2-rest-card-ico" aria-hidden="true">
          <ClockIcon />
        </span>
        <span class="cv2-rest-card-label">Скоро закончатся</span>
        <b class="tabular-nums">{{ buckets.soon.length }}</b>
      </button>

      <button
        type="button"
        class="cv2-rest-card is-buy"
        :aria-pressed="mode === 'buy'"
        data-test="catalog-v2-rest-card-buy"
        @click="toggleMode('buy')"
      >
        <span class="cv2-rest-card-ico" aria-hidden="true">
          <ShoppingCartIcon />
        </span>
        <span class="cv2-rest-card-label">Закупить</span>
        <b class="tabular-nums">{{ buckets.buy.length }}</b>
      </button>

      <button
        type="button"
        class="cv2-rest-card is-move"
        :aria-pressed="mode === 'move'"
        data-test="catalog-v2-rest-card-move"
        @click="toggleMode('move')"
      >
        <span class="cv2-rest-card-ico" aria-hidden="true">
          <TruckIcon />
        </span>
        <span class="cv2-rest-card-label">Довезти</span>
        <b class="tabular-nums">{{ buckets.move.length }}</b>
      </button>

      <button
        type="button"
        class="cv2-rest-card is-zero"
        :aria-pressed="mode === 'zero'"
        data-test="catalog-v2-rest-card-zero"
        @click="toggleMode('zero')"
      >
        <span class="cv2-rest-card-ico" aria-hidden="true">
          <ArchiveBoxXMarkIcon />
        </span>
        <span class="cv2-rest-card-label">Закончились</span>
        <b class="tabular-nums">{{ buckets.zero.length }}</b>
      </button>
    </div>

    <!-- Широкая кнопка «Показать все линейки» -->
    <button
      type="button"
      class="cv2-rest-all"
      :aria-pressed="mode === 'all'"
      data-test="catalog-v2-rest-all-btn"
      @click="toggleMode('all')"
    >
      <span>Показать все линейки</span>
      <b class="tabular-nums">{{ buckets.all.length }}</b>
    </button>

    <!-- Строка пояснения + фильтр горизонта запаса -->
    <div class="cv2-rest-explain" data-test="catalog-v2-rest-explain">
      <span>{{ explainText }}</span>

      <select
        v-if="showDaysFilter"
        v-model.number="maxDaysFilter"
        aria-label="Фильтр по запасу в днях"
        data-test="catalog-v2-rest-days-filter"
        class="cv2-rest-select ml-auto"
      >
        <option
          v-for="opt in daysFilterOptions"
          :key="opt.value"
          :value="opt.value"
        >
          {{ opt.label }}
        </option>
      </select>
    </div>

    <!-- Группы по категориям -->
    <template v-if="visibleSections.length">
      <div
        v-for="sec in visibleSections"
        :key="sec.category.id"
        class="cv2-rest-cat-block"
        :data-test="`catalog-v2-rest-cat-${sec.category.id}`"
      >
        <div class="cv2-rest-cat-head">
          <span class="cv2-rest-cat-name">{{ sec.category.name }}</span>
          <span class="cv2-rest-cat-count">{{ sec.items.length }}</span>

          <div class="cv2-rest-qty">
            <button
              type="button"
              :class="{ 'is-on': isCatSort(sec.category.id, 'r') }"
              :data-test="`catalog-v2-rest-sort-${sec.category.id}-r`"
              @click="toggleCategorySort(sec.category.id, 'r')"
            >
              Точка {{ catSortArrow(sec.category.id, 'r') }}
            </button>
            <button
              type="button"
              :class="{ 'is-on': isCatSort(sec.category.id, 'w') }"
              :data-test="`catalog-v2-rest-sort-${sec.category.id}-w`"
              @click="toggleCategorySort(sec.category.id, 'w')"
            >
              Склад {{ catSortArrow(sec.category.id, 'w') }}
            </button>
            <button
              type="button"
              :class="{ 'is-on': isCatSort(sec.category.id, 'n') }"
              :data-test="`catalog-v2-rest-sort-${sec.category.id}-n`"
              @click="toggleCategorySort(sec.category.id, 'n')"
            >
              Всего {{ catSortArrow(sec.category.id, 'n') }}
            </button>
            <small>Хватит на</small>
          </div>
        </div>

        <section class="cv2-rest-list">
          <button
            v-for="item in sec.items"
            :key="item.group.id"
            type="button"
            class="cv2-rest-row"
            :class="{ 'is-compact': isCompactMode }"
            :data-test="`catalog-v2-rest-row-${item.group.id}`"
            @click="$emit('open-detail', item.group.id, mode)"
          >
            <span class="cv2-rest-face" aria-hidden="true">
              <img v-if="item.group.coverUrl" :src="item.group.coverUrl" alt="" loading="lazy" />
              <span v-else class="cv2-rest-av">{{ initials(item.group.name) }}</span>
            </span>

            <span class="cv2-rest-name">{{ item.group.name }}</span>

            <span
              v-if="!isCompactMode"
              class="cv2-rest-act"
              :class="`is-${rowAction(item).tone}`"
            >
              <b>{{ rowAction(item).label }}</b>
              <small v-if="rowAction(item).note">{{ rowAction(item).note }}</small>
            </span>

            <span class="cv2-rest-qty tabular-nums">
              <span>{{ item.retailStock }}</span>
              <span>{{ item.warehouseStock }}</span>
              <b>{{ item.totalStock }} шт.</b>
              <strong>{{ formatRestHorizonCell(item.totalStock, item.daysLeft) }}</strong>
            </span>

            <ChevronRightIcon class="cv2-rest-chevron" aria-hidden="true" />
          </button>
        </section>
      </div>
    </template>

    <p v-else class="cv2-empty-box" data-test="catalog-v2-rest-empty">
      Подходящих линеек нет
    </p>

    <!-- Скрытые пустые линейки (старше zeroHideAfterDays) — только в режиме «Закончились» -->
    <details
      v-if="mode === 'zero'"
      class="cv2-rest-hidden"
      data-test="catalog-v2-rest-hidden-details"
    >
      <summary>Скрытые · {{ buckets.hidden.length }}</summary>

      <template v-if="hiddenSections.length">
        <div
          v-for="sec in hiddenSections"
          :key="`hidden-${sec.category.id}`"
          class="cv2-rest-cat-block"
        >
          <div class="cv2-rest-cat-head">
            <span class="cv2-rest-cat-name">{{ sec.category.name }}</span>
            <span class="cv2-rest-cat-count">{{ sec.items.length }}</span>

            <div class="cv2-rest-qty">
              <button
                type="button"
                :class="{ 'is-on': isCatSort(`hidden:${sec.category.id}`, 'r') }"
                @click="toggleCategorySort(`hidden:${sec.category.id}`, 'r')"
              >
                Точка {{ catSortArrow(`hidden:${sec.category.id}`, 'r') }}
              </button>
              <button
                type="button"
                :class="{ 'is-on': isCatSort(`hidden:${sec.category.id}`, 'w') }"
                @click="toggleCategorySort(`hidden:${sec.category.id}`, 'w')"
              >
                Склад {{ catSortArrow(`hidden:${sec.category.id}`, 'w') }}
              </button>
              <button
                type="button"
                :class="{ 'is-on': isCatSort(`hidden:${sec.category.id}`, 'n') }"
                @click="toggleCategorySort(`hidden:${sec.category.id}`, 'n')"
              >
                Всего {{ catSortArrow(`hidden:${sec.category.id}`, 'n') }}
              </button>
              <small>Хватит на</small>
            </div>
          </div>

          <section class="cv2-rest-list">
            <button
              v-for="item in sec.items"
              :key="item.group.id"
              type="button"
              class="cv2-rest-row"
              :data-test="`catalog-v2-rest-hidden-row-${item.group.id}`"
              @click="$emit('open-detail', item.group.id, 'zero')"
            >
              <span class="cv2-rest-face" aria-hidden="true">
                <img v-if="item.group.coverUrl" :src="item.group.coverUrl" alt="" loading="lazy" />
                <span v-else class="cv2-rest-av">{{ initials(item.group.name) }}</span>
              </span>

              <span class="cv2-rest-name">{{ item.group.name }}</span>

              <span class="cv2-rest-act is-gray">
                <b>Нет в наличии</b>
                <small>Нет уже {{ pluralizeDays(item.emptyAgeDays) }}</small>
              </span>

              <span class="cv2-rest-qty tabular-nums">
                <span>{{ item.retailStock }}</span>
                <span>{{ item.warehouseStock }}</span>
                <b>{{ item.totalStock }} шт.</b>
                <strong>Нет</strong>
              </span>

              <ChevronRightIcon class="cv2-rest-chevron" aria-hidden="true" />
            </button>
          </section>
        </div>
      </template>

      <p v-else class="mt-3 text-xs text-[#677c99]">
        Скрытых пустых линеек нет.
      </p>
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import {
  ArchiveBoxXMarkIcon,
  ChevronRightIcon,
  ClockIcon,
  Cog6ToothIcon,
  ShoppingCartIcon,
  TruckIcon,
} from '@heroicons/vue/24/outline'
import {
  evaluateRestGroup,
  formatRestHorizonCell,
  matchesRestSearch,
  pluralizeDays,
  type CatalogV2RestEvaluation,
  type CatalogV2RestMode,
} from './restUtils'
import type { CatalogV2Category, CatalogV2Group, CatalogV2RestSettings } from './types'

type SortField = 'r' | 'w' | 'n'

const props = defineProps<{
  categories: CatalogV2Category[]
  groups: CatalogV2Group[]
  settings: CatalogV2RestSettings
  searchQuery: string
}>()

defineEmits<{
  (e: 'open-detail', groupId: string, mode: CatalogV2RestMode): void
  (e: 'open-settings'): void
}>()

const mode = ref<CatalogV2RestMode>('all')
const selectedCategoryId = ref<string>('')
const maxDaysFilter = ref<number>(0)
const categorySorts = reactive<Record<string, { key: SortField; dir: 1 | -1 }>>({})

const groupNameMap = computed(() => new Map(props.groups.map((g) => [g.id, g.name])))

function toggleMode(next: CatalogV2RestMode) {
  maxDaysFilter.value = 0
  if (next === 'all') {
    mode.value = 'all'
    return
  }
  mode.value = mode.value === next ? 'all' : next
}

const showDaysFilter = computed(() => mode.value === 'soon' || mode.value === 'buy' || mode.value === 'move')

const isCompactMode = computed(() => mode.value === 'soon' || mode.value === 'move' || mode.value === 'all')

const explainText = computed(() => {
  if (mode.value === 'all') return 'Прогноз по точке и складу вместе'
  if (mode.value === 'soon') {
    return `Запаса хватит максимум на ${pluralizeDays(props.settings.soonDaysHorizon)} при текущих продажах`
  }
  if (mode.value === 'buy') return 'Мало запаса или вариантов на выбор'
  if (mode.value === 'move') {
    const range = props.settings.moveRetailMax > 0 ? `0–${props.settings.moveRetailMax}` : '0'
    return `На точке ${range} шт. по отдельным вкусам · на складе есть`
  }
  return `На точке и складе пусто. Через ${pluralizeDays(props.settings.zeroHideAfterDays)} линейка скроется.`
})

const daysFilterOptions = computed(() => {
  if (mode.value === 'soon') {
    const horizon = props.settings.soonDaysHorizon
    const baseSteps = horizon === 14 ? [7, 10] : [3, 7, 10, 14, 21, 30].filter((d) => d < horizon)
    return [
      { value: 0, label: `До ${pluralizeDays(horizon)}` },
      ...baseSteps.map((d) => ({ value: d, label: `Закончатся за ${pluralizeDays(d)} или раньше` })),
    ]
  }
  return [
    { value: 0, label: 'Любой запас' },
    ...[2, 4, 7, 14, 30].map((d) => ({ value: d, label: `Закончатся за ${pluralizeDays(d)} или раньше` })),
  ]
})

const evaluatedLeafGroups = computed<CatalogV2RestEvaluation[]>(() => {
  const query = props.searchQuery
  const catFilter = selectedCategoryId.value
  const list: CatalogV2RestEvaluation[] = []
  for (const grp of props.groups) {
    if (grp.hasChildren || grp.totalPositionCount <= 0) continue
    if (catFilter && grp.categoryId !== catFilter) continue
    const parentName = grp.parentId ? groupNameMap.value.get(grp.parentId) || '' : ''
    if (query.trim() && !matchesRestSearch(grp, parentName, query)) continue
    list.push(evaluateRestGroup(grp, props.settings))
  }
  return list
})

const buckets = computed(() => {
  const all = evaluatedLeafGroups.value
  const cap = maxDaysFilter.value
  const live = all.filter((m) => (
    m.totalStock > 0 && (cap <= 0 || (m.daysLeft !== null && m.daysLeft <= cap))
  ))

  return {
    soon: live.filter((m) => m.isSoon),
    buy: live.filter((m) => m.isBuy),
    move: live.filter((m) => m.isMove),
    zero: all.filter((m) => m.isZeroRecent),
    hidden: all.filter((m) => m.isZeroHidden),
    all: all.filter((m) => m.totalStock > 0 || m.isZeroRecent),
  }
})

function sortMetric(item: CatalogV2RestEvaluation): number {
  if (item.totalStock <= 0) return 0
  return item.daysLeft === null ? Infinity : item.daysLeft
}

function defaultSortItems(items: CatalogV2RestEvaluation[], targetMode: CatalogV2RestMode): CatalogV2RestEvaluation[] {
  return items.slice().sort((a, b) => {
    if (targetMode === 'zero') {
      return a.emptyAgeDays - b.emptyAgeDays || a.group.name.localeCompare(b.group.name, 'ru')
    }
    return sortMetric(a) - sortMetric(b) || a.group.name.localeCompare(b.group.name, 'ru')
  })
}

function applyCategorySort(sortKey: string, items: CatalogV2RestEvaluation[]): CatalogV2RestEvaluation[] {
  const sort = categorySorts[sortKey]
  if (!sort) return items
  return items.slice().sort((l, r) => {
    const lv = sort.key === 'r' ? l.retailStock : sort.key === 'w' ? l.warehouseStock : l.totalStock
    const rv = sort.key === 'r' ? r.retailStock : sort.key === 'w' ? r.warehouseStock : r.totalStock
    return sort.dir * (lv - rv) || l.group.name.localeCompare(r.group.name, 'ru')
  })
}

function buildCategorySections(items: CatalogV2RestEvaluation[], keyPrefix = '') {
  const byCat = new Map<string, CatalogV2RestEvaluation[]>()
  for (const item of items) {
    const list = byCat.get(item.group.categoryId) || []
    list.push(item)
    byCat.set(item.group.categoryId, list)
  }

  return props.categories
    .map((category) => {
      const raw = byCat.get(category.id) || []
      if (!raw.length) return null
      return {
        category,
        items: applyCategorySort(`${keyPrefix}${category.id}`, raw),
      }
    })
    .filter((sec): sec is { category: CatalogV2Category; items: CatalogV2RestEvaluation[] } => Boolean(sec))
}

const visibleSections = computed(() => {
  const activeItems = defaultSortItems(buckets.value[mode.value], mode.value)
  return buildCategorySections(activeItems)
})

const hiddenSections = computed(() => {
  const hiddenItems = defaultSortItems(buckets.value.hidden, 'zero')
  return buildCategorySections(hiddenItems, 'hidden:')
})

function isCatSort(sortKey: string, field: SortField): boolean {
  return categorySorts[sortKey]?.key === field
}

function catSortArrow(sortKey: string, field: SortField): string {
  const cur = categorySorts[sortKey]
  if (!cur || cur.key !== field) return '↕'
  return cur.dir === 1 ? '↑' : '↓'
}

function toggleCategorySort(sortKey: string, field: SortField) {
  const y = typeof window !== 'undefined' ? window.scrollY : 0
  const old = categorySorts[sortKey]
  categorySorts[sortKey] = {
    key: field,
    dir: old?.key === field && old.dir === 1 ? -1 : 1,
  }
  void nextTick(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior })
    }
  })
}

function rowAction(item: CatalogV2RestEvaluation): { tone: 'red' | 'blue' | 'green' | 'gray'; label: string; note: string } {
  if (item.totalStock <= 0) {
    return {
      tone: 'gray',
      label: 'Нет в наличии',
      note: `Нет уже ${item.emptyAgeDays > 0 ? pluralizeDays(item.emptyAgeDays) : 'меньше дня'}`,
    }
  }
  if (item.isConsumable) {
    return {
      tone: 'gray',
      label: 'На контроле',
      note: 'Открыть по сопротивлениям',
    }
  }
  if (item.why.length > 0) {
    return {
      tone: 'red',
      label: 'Закупить',
      note: item.why[0] || '',
    }
  }
  return {
    tone: 'green',
    label: 'В норме',
    note: '',
  }
}

function initials(name: string): string {
  return String(name || '').trim().slice(0, 2).toUpperCase() || '—'
}
</script>
