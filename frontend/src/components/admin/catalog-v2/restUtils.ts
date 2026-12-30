import type { CatalogV2Group, CatalogV2RestSettings } from './types'

export type CatalogV2RestMode = 'soon' | 'buy' | 'move' | 'zero' | 'all'

export const DEFAULT_CATALOG_V2_REST_SETTINGS: CatalogV2RestSettings = {
  salesWindowDays: 7,
  salesSource: 'all',
  buyDaysLimit: 4,
  buyVariantsPct: 50,
  soonDaysHorizon: 14,
  moveRetailMax: 1,
  zeroHideAfterDays: 15,
  calcDefaultDays: 14,
  calcDayOptions: [7, 14, 21, 30],
}

export function resolveRestSettings(raw?: CatalogV2RestSettings | null): CatalogV2RestSettings {
  if (!raw) return { ...DEFAULT_CATALOG_V2_REST_SETTINGS, calcDayOptions: [...DEFAULT_CATALOG_V2_REST_SETTINGS.calcDayOptions] }
  return {
    salesWindowDays: raw.salesWindowDays ?? DEFAULT_CATALOG_V2_REST_SETTINGS.salesWindowDays,
    salesSource: raw.salesSource === 'pos_only' ? 'pos_only' : 'all',
    buyDaysLimit: raw.buyDaysLimit ?? DEFAULT_CATALOG_V2_REST_SETTINGS.buyDaysLimit,
    buyVariantsPct: raw.buyVariantsPct ?? DEFAULT_CATALOG_V2_REST_SETTINGS.buyVariantsPct,
    soonDaysHorizon: raw.soonDaysHorizon ?? DEFAULT_CATALOG_V2_REST_SETTINGS.soonDaysHorizon,
    moveRetailMax: raw.moveRetailMax ?? DEFAULT_CATALOG_V2_REST_SETTINGS.moveRetailMax,
    zeroHideAfterDays: raw.zeroHideAfterDays ?? DEFAULT_CATALOG_V2_REST_SETTINGS.zeroHideAfterDays,
    calcDefaultDays: raw.calcDefaultDays ?? DEFAULT_CATALOG_V2_REST_SETTINGS.calcDefaultDays,
    calcDayOptions:
      Array.isArray(raw.calcDayOptions) && raw.calcDayOptions.length > 0
        ? raw.calcDayOptions
        : [...DEFAULT_CATALOG_V2_REST_SETTINGS.calcDayOptions],
  }
}

export function pluralizeDays(count: number): string {
  const abs = Math.abs(Math.trunc(count))
  const mod100 = abs % 100
  if (mod100 >= 11 && mod100 <= 14) return `${count} дней`
  const mod10 = abs % 10
  if (mod10 === 1) return `${count} день`
  if (mod10 >= 2 && mod10 <= 4) return `${count} дня`
  return `${count} дней`
}

export function formatRestDuration(days: number | null | undefined): string {
  if (days === null || days === undefined || !Number.isFinite(days)) return '—'
  if (days < 1) return '< 1 дня'
  return pluralizeDays(Math.floor(days))
}

export function formatRestHorizonCell(totalStock: number, days: number | null | undefined): string {
  if (totalStock <= 0) return 'Нет'
  if (days === null || days === undefined || !Number.isFinite(days)) return '—'
  if (days < 1) return 'Меньше дня'
  return `≈ ${pluralizeDays(Math.round(days))}`
}

export function formatSalesWindowGenitive(days: number): string {
  if (days === 7) return 'последнюю неделю'
  if (days === 1) return 'последний день'
  const abs = Math.abs(Math.trunc(days))
  const mod100 = abs % 100
  const mod10 = abs % 10
  if (mod10 === 1 && mod100 !== 11) return `последний ${days} день`
  return `последние ${pluralizeDays(days)}`
}

export interface CatalogV2RestEvaluation {
  group: CatalogV2Group
  isConsumable: boolean
  retailStock: number
  warehouseStock: number
  totalStock: number
  inStockCount: number
  totalPositions: number
  dailyRate: number
  daysLeft: number | null
  effDaysLimit: number
  effVariantsPct: number
  minThreshold: number
  moveCount: number
  emptyAgeDays: number
  why: string[]
  isFewVariants: boolean
  isBuy: boolean
  isSoon: boolean
  isMove: boolean
  isZeroRecent: boolean
  isZeroHidden: boolean
  buyAlertBanner: string
}

export function evaluateRestGroup(
  group: CatalogV2Group,
  settings: CatalogV2RestSettings,
): CatalogV2RestEvaluation {
  const isConsumable = Boolean(group.isConsumableCategory)
  const retailStock = Number(group.totalRetailStock || 0)
  const warehouseStock = Number(group.totalWarehouseStock || 0)
  const totalStock = Number(group.totalStock || 0)
  const inStockCount = Number(group.inStockCount || 0)
  const totalPositions = Number(group.totalPositionCount || 0)
  const dailyRate =
    group.dailySalesRate !== undefined
      ? Number(group.dailySalesRate || 0)
      : group.sales7d && group.sales7d > 0
        ? group.sales7d / 7
        : 0
  const daysLeft =
    totalStock <= 0
      ? 0
      : group.restDaysLeft !== undefined
        ? group.restDaysLeft
        : dailyRate > 0
          ? totalStock / dailyRate
          : null

  const effDaysLimit = group.restDaysLimit != null ? group.restDaysLimit : settings.buyDaysLimit
  const effVariantsPct = group.restVariantsPct != null ? group.restVariantsPct : settings.buyVariantsPct
  const minThreshold = group.minStockThreshold != null && group.minStockThreshold > 0 ? group.minStockThreshold : 0
  const moveCount =
    group.restMovePositionCount !== undefined
      ? Number(group.restMovePositionCount || 0)
      : Number(group.movePositionCount || 0)
  const emptyAgeDays = totalStock <= 0 ? Math.max(0, Number(group.emptyAgeDays || 0)) : 0

  const why: string[] = []
  let isFewVariants = false

  if (!isConsumable && totalPositions > 0) {
    if (totalStock <= 0) {
      why.push('Закончилась')
    } else {
      if (daysLeft !== null && daysLeft <= effDaysLimit) {
        why.push(`Запаса на ${formatRestDuration(daysLeft)}`)
      }
      if (inStockCount * 100 <= effVariantsPct * totalPositions) {
        isFewVariants = true
        why.push(`Осталось ${inStockCount} из ${totalPositions} вариантов`)
      }
      if (minThreshold > 0 && totalStock < minThreshold) {
        why.push(`${totalStock} шт. при пороге ${minThreshold}`)
      }
    }
  }

  const isBuy = totalStock > 0 && !isConsumable && why.length > 0
  const isSoon =
    totalStock > 0 &&
    !isConsumable &&
    why.length === 0 &&
    daysLeft !== null &&
    daysLeft <= settings.soonDaysHorizon
  const isMove = totalStock > 0 && !isConsumable && moveCount > 0
  const isZeroRecent = totalStock <= 0 && emptyAgeDays < settings.zeroHideAfterDays
  const isZeroHidden = totalStock <= 0 && emptyAgeDays >= settings.zeroHideAfterDays

  let buyAlertBanner = ''
  if (totalStock > 0 && !isConsumable) {
    if (isFewVariants) {
      buyAlertBanner = `Пополнить ассортимент · осталось ${inStockCount} из ${totalPositions} вариантов`
    } else if (why.length > 0) {
      buyAlertBanner =
        minThreshold > 0 && totalStock < minThreshold
          ? `Ниже минимума · ${totalStock} из ${minThreshold} шт.`
          : 'Пора заказать · запас заканчивается'
    }
  }

  return {
    group,
    isConsumable,
    retailStock,
    warehouseStock,
    totalStock,
    inStockCount,
    totalPositions,
    dailyRate,
    daysLeft,
    effDaysLimit,
    effVariantsPct,
    minThreshold,
    moveCount,
    emptyAgeDays,
    why,
    isFewVariants,
    isBuy,
    isSoon,
    isMove,
    isZeroRecent,
    isZeroHidden,
    buyAlertBanner,
  }
}

export interface PurchasePlanResult {
  needQty: number
  each: number
  extra: number
  subtitle: string
}

export function computePurchasePlan(
  evalInfo: CatalogV2RestEvaluation,
  targetDays: number,
): PurchasePlanResult {
  const safeDays = Math.max(1, Math.floor(Number(targetDays) || 1))
  const l = evalInfo.totalPositions
  const h = evalInfo.inStockCount
  const needQty = Math.max(0, Math.ceil(safeDays * evalInfo.dailyRate) - evalInfo.totalStock)
  const each = l > 0 ? Math.floor(needQty / l) : 0
  const extra = l > 0 ? needQty % l : 0

  let subtitle = ''
  if (needQty === 0) {
    subtitle = h < l ? `По количеству хватает · отсутствуют ${l - h} из ${l}` : 'Запаса хватает'
  } else if (l === 0) {
    subtitle = ''
  } else if (extra === 0) {
    subtitle = `Поровну — по ${each} шт. на вкус`
  } else if (each === 0) {
    subtitle = `По 1 шт. на ${extra} из ${l}`
  } else {
    subtitle = `По ${each} шт. на вкус и ещё ${extra} шт. на выбор`
  }

  return { needQty, each, extra, subtitle }
}

const EN_TO_RU: Record<string, string> = {
  q: 'й', w: 'ц', e: 'у', r: 'к', t: 'е', y: 'н', u: 'г', i: 'ш', o: 'щ', p: 'з',
  '[': 'х', ']': 'ъ', a: 'ф', s: 'ы', d: 'в', f: 'а', g: 'п', h: 'р', j: 'о', k: 'л',
  l: 'д', ';': 'ж', "'": 'э', z: 'я', x: 'ч', c: 'с', v: 'м', b: 'и', n: 'т', m: 'ь',
  ',': 'б', '.': 'ю',
}

const RU_TO_EN: Record<string, string> = Object.fromEntries(
  Object.entries(EN_TO_RU).map(([en, ru]) => [ru, en]),
)

function swapKeyboardLayout(input: string): string {
  let out = ''
  for (const ch of input) {
    out += EN_TO_RU[ch] ?? RU_TO_EN[ch] ?? ch
  }
  return out
}

export function matchesRestSearch(
  group: CatalogV2Group,
  parentName: string,
  rawQuery: string,
): boolean {
  const query = rawQuery.trim().toLowerCase()
  if (!query) return true
  const haystack = `${group.name || ''} ${parentName || ''} ${group.restSearchText || ''}`.toLowerCase()
  if (haystack.includes(query)) return true
  const swapped = swapKeyboardLayout(query)
  return swapped !== query && haystack.includes(swapped)
}
