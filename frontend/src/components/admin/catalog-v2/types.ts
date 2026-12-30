import type { IncompleteGroupItem, PosPublication, SignificanceMark, WholesaleTier } from '@/stores/admin'

export interface CatalogV2ConsumablePosition {
  id: string
  productId: string
  variantId: string | null
  name: string
  spec: string
  retailStock: number
  warehouseStock: number
  totalStock: number
}

export interface CatalogV2Category {
  id: string
  slug: string
  name: string
  isConsumableCategory?: boolean
  hasActiveDiscounts?: boolean
  order: number
  hideEmpty: boolean
  hasCoverImage: boolean
  coverUrl: string | null
  displayMode: 'default' | 'liquid' | 'visual'
  storefrontFiltersProfile: 'none' | 'liquids' | 'snus_plates'
  posPublication: PosPublication | null
  crossSellCount: number
  childGroupCount: number
  ungroupedCount: number
  ungroupedProductCount: number
  ungroupedRetailStock: number
  ungroupedWarehouseStock: number
  ungroupedInStockCount: number
  totalProductCount: number
  totalPositionCount: number
  totalRetailStock: number
  totalWarehouseStock: number
  totalStock: number
  inStockCount: number
}

export interface CatalogV2Discount {
  price: number
  untilDate: string | null
  active: boolean
}

export interface CatalogV2RestSettings {
  salesWindowDays: number
  salesSource: 'all' | 'pos_only'
  buyDaysLimit: number
  buyVariantsPct: number
  soonDaysHorizon: number
  moveRetailMax: number
  zeroHideAfterDays: number
  calcDefaultDays: number
  calcDayOptions: number[]
}

export interface CatalogV2Group {
  id: string
  categoryId: string
  isConsumableCategory?: boolean
  slug: string
  name: string
  order: number
  parentId: string | null
  hasCoverImage: boolean
  coverUrl: string | null
  coverZoom: number | null
  coverShift: number | null
  coverOffsetY: number | null
  coverManual: boolean | null
  hideEmpty: boolean
  metaLabel: string | null
  metaValue: string | null
  minStockThreshold: number | null
  restDaysLimit?: number | null
  restVariantsPct?: number | null
  emptySince?: string | null
  emptyAgeDays?: number
  totalControl: boolean
  isNew: boolean
  newSince: string | null
  newUntil: string | null
  newUntilDate?: string | null
  newDaysTotal: number | null
  newDaysLeft: number | null
  waiveDescription: boolean
  waiveMinStock: boolean
  waiveWholesale: boolean
  waiveStrengthTier: boolean
  strengthTier: string | null
  significanceMarkId: string | null
  posPublication: PosPublication | null
  discount: CatalogV2Discount | null
  wholesalePrices: Record<string, number | null>
  averageCostAuto: number | null
  productsWithCostCount: number
  linePrice: number | null
  costMin?: number | null
  costMax?: number | null
  costAvg?: number | null
  inStockCostMin?: number | null
  inStockCostMax?: number | null
  baseRetailMin?: number | null
  baseRetailMax?: number | null
  retailMin?: number | null
  retailMax?: number | null
  inStockRetailMin?: number | null
  inStockRetailMax?: number | null
  hasActiveDiscounts?: boolean
  directProductCount: number
  directPositionCount: number
  directRetailStock: number
  directWarehouseStock: number
  directInStockCount: number
  totalProductCount: number
  totalPositionCount: number
  totalRetailStock: number
  totalWarehouseStock: number
  totalStock: number
  inStockCount: number
  sales7d?: number
  salesWindowQty?: number
  dailySalesRate?: number
  restDaysLeft?: number | null
  emptyPositionCount?: number
  firstEmptyName?: string | null
  movePositionCount?: number
  firstMoveName?: string | null
  restMovePositionCount?: number
  restSearchText?: string
  daysLeft?: number | null
  daysWord?: string
  controlRank?: 0 | 1 | 2 | 3 | 4
  controlInfo?: string
  previewPositions?: CatalogV2ConsumablePosition[]
  childGroupCount: number
  hasChildren: boolean
}

export interface CatalogV2TreeSummary {
  categoriesCount: number
  groupsCount: number
  totalProductCount: number
  totalPositionCount: number
  totalRetailStock: number
  totalWarehouseStock: number
  totalStock: number
  inStockCount: number
}

export interface CatalogV2TreeResponse {
  categories: CatalogV2Category[]
  groups: CatalogV2Group[]
  summary: CatalogV2TreeSummary
  incompleteGroups: IncompleteGroupItem[]
  incompleteSummary: { hasAny: boolean; count: number }
  wholesaleTiers: WholesaleTier[]
  significanceMarks: SignificanceMark[]
  restSettings?: CatalogV2RestSettings
}

export interface CatalogV2Item {
  rowKey: string
  productId: string
  variantId: string | null
  categoryId: string
  categoryName: string
  groupId: string | null
  groupName: string | null
  title: string
  variantName: string | null
  colorCode: string | null
  hasVariants: boolean
  retailStock: number
  warehouseStock: number
  totalStock: number
  priceRub: number
  costPrice: number
  discount: CatalogV2Discount | null
  groupDiscount: CatalogV2Discount | null
}

export interface CatalogV2MatchedNode {
  nodeType: 'category' | 'group'
  id: string
  name: string
  categoryId: string
  parentId: string | null
  hasCoverImage: boolean
  coverUrl: string | null
  totalStock: number
  childGroupCount: number
  totalProductCount: number
  hasChildren: boolean
}

export interface CatalogV2ItemsStats {
  totalStock: number
  retailStock: number
  warehouseStock: number
  inStockCount: number
  totalPositions: number
  zeroStockCount?: number
}

export interface CatalogV2ItemsResponse {
  items: CatalogV2Item[]
  stats: CatalogV2ItemsStats
  matchedNodes: CatalogV2MatchedNode[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasMore: boolean
  }
}

export type CatalogV2Target =
  | { type: 'rest' }
  | { type: 'overview' }
  | { type: 'control' }
  | { type: 'buying' }
  | { type: 'category'; id: string }
  | { type: 'group'; id: string }
  | { type: 'ungrouped'; categoryId: string }

export type CatalogV2BulkMode = 'transfer' | 'resort' | 'move' | 'price'

export type CatalogV2SortKey =
  | 'default'
  | 'name_asc'
  | 'name_desc'
  | 'total_asc'
  | 'total_desc'
  | 'retail_asc'
  | 'retail_desc'
  | 'warehouse_asc'
  | 'warehouse_desc'
  | 'price_asc'
  | 'price_desc'
