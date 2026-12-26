import { computed, ref, watch } from "vue";
import type { ProcurementV2Item } from "@/stores/crm";

export interface ProcurementV2CartItem {
  key: string;
  productId: string;
  variantId: string | null;
  isVariant: boolean;
  title: string;
  variantName: string | null;
  label: string;
  groupId: string | null;
  groupName: string | null;
  categoryName: string | null;
  image: string | null;
  retailStock: number;
  warehouseStock: number;
  companyStock: number;
  priceRub: number;
  costPrice: number;
  costPerUnit: number;
  quantity: number;
  warehouseQuantity: number;
}

const STORAGE_KEY = "crm_procurement_v2_plan_cart";

function loadStoredItems(): ProcurementV2CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ProcurementV2CartItem =>
        Boolean(item?.key && item?.productId && Number(item?.quantity) > 0),
    );
  } catch {
    return [];
  }
}

export function buildProcurementV2ItemKey(
  productId: string,
  variantId?: string | null,
): string {
  return variantId ? `${productId}:${variantId}` : String(productId);
}

export function useProcurementV2Cart(storageKey = STORAGE_KEY) {
  const items = ref<ProcurementV2CartItem[]>(
    storageKey === STORAGE_KEY ? loadStoredItems() : [],
  );

  function persist() {
    if (typeof window === "undefined") return;
    try {
      if (!items.value.length) {
        window.localStorage.removeItem(storageKey);
      } else {
        window.localStorage.setItem(storageKey, JSON.stringify(items.value));
      }
    } catch {
      // ignore storage quota errors
    }
  }

  watch(items, persist, { deep: true });

  const qtyMap = computed(() => {
    const map = new Map<string, number>();
    for (const item of items.value) {
      map.set(item.key, item.quantity);
    }
    return map;
  });

  function getQty(key: string): number {
    return qtyMap.value.get(key) ?? 0;
  }

  function toCartEntry(
    source: ProcurementV2Item,
    quantity: number,
    fallbackGroupId?: string | null,
    fallbackGroupName?: string | null,
  ): ProcurementV2CartItem {
    const cost =
      source.lastProcurementCost > 0
        ? source.lastProcurementCost
        : source.costPrice > 0
          ? source.costPrice
          : 0;
    return {
      key: source.key || buildProcurementV2ItemKey(source.productId, source.variantId),
      productId: source.productId,
      variantId: source.variantId ?? null,
      isVariant: Boolean(source.isVariant),
      title: source.title,
      variantName: source.variantName ?? null,
      label: source.label,
      groupId: source.subGroupId || fallbackGroupId || null,
      groupName: source.groupName || fallbackGroupName || null,
      categoryName: source.categoryName || null,
      image: source.image || null,
      retailStock: source.retailStock,
      warehouseStock: source.warehouseStock,
      companyStock: source.companyStock,
      priceRub: source.priceRub,
      costPrice: source.costPrice,
      costPerUnit: cost,
      quantity: Math.max(1, Math.floor(quantity)),
      warehouseQuantity: 0,
    };
  }

  function setItemQty(
    source: ProcurementV2Item,
    quantity: number,
    context?: { groupId?: string | null; groupName?: string | null },
  ) {
    const key =
      source.key || buildProcurementV2ItemKey(source.productId, source.variantId);
    const cleanQty = Math.floor(Number(quantity) || 0);
    const idx = items.value.findIndex((i) => i.key === key);

    if (cleanQty <= 0) {
      if (idx !== -1) {
        items.value = items.value.filter((i) => i.key !== key);
      }
      return;
    }

    if (idx !== -1) {
      const existing = items.value[idx];
      existing.quantity = cleanQty;
      existing.warehouseQuantity = Math.min(existing.warehouseQuantity, cleanQty);
    } else {
      items.value = [
        ...items.value,
        toCartEntry(source, cleanQty, context?.groupId, context?.groupName),
      ];
    }
  }

  function incrementItem(
    source: ProcurementV2Item,
    delta = 1,
    context?: { groupId?: string | null; groupName?: string | null },
  ) {
    const key =
      source.key || buildProcurementV2ItemKey(source.productId, source.variantId);
    setItemQty(source, getQty(key) + delta, context);
  }

  function decrementItem(key: string, delta = 1) {
    const existing = items.value.find((i) => i.key === key);
    if (!existing) return;
    const next = existing.quantity - delta;
    if (next <= 0) {
      items.value = items.value.filter((i) => i.key !== key);
    } else {
      existing.quantity = next;
      existing.warehouseQuantity = Math.min(existing.warehouseQuantity, next);
    }
  }

  function addCalculatedItems(
    entries: Array<{ item: ProcurementV2Item; quantity: number }>,
    context?: { groupId?: string | null; groupName?: string | null },
  ) {
    let addedCount = 0;
    for (const entry of entries) {
      const qty = Math.floor(Number(entry.quantity) || 0);
      if (qty <= 0) continue;
      setItemQty(entry.item, qty, context);
      addedCount += 1;
    }
    return addedCount;
  }

  function removeItem(key: string) {
    items.value = items.value.filter((i) => i.key !== key);
  }

  function clearCart() {
    items.value = [];
  }

  const itemCount = computed(() => items.value.length);
  const totalQuantity = computed(() =>
    items.value.reduce((sum, item) => sum + item.quantity, 0),
  );
  const estimatedAmount = computed(() =>
    items.value.reduce((sum, item) => sum + item.quantity * item.costPerUnit, 0),
  );
  const groupedByLineup = computed(() => {
    const groups = new Map<string, ProcurementV2CartItem[]>();
    for (const item of items.value) {
      const name = item.groupName || item.categoryName || "Без линейки";
      const list = groups.get(name) || [];
      list.push(item);
      groups.set(name, list);
    }
    return Array.from(groups, ([groupName, list]) => ({
      groupName,
      items: list,
      totalQty: list.reduce((s, i) => s + i.quantity, 0),
      totalAmount: list.reduce((s, i) => s + i.quantity * i.costPerUnit, 0),
    }));
  });
  const lineupCount = computed(() => groupedByLineup.value.length);

  function formatForTelegram({ includePrices = false }: { includePrices?: boolean } = {}): string {
    if (!items.value.length) return "";
    const blocks = groupedByLineup.value.map((group) => {
      const lines = group.items.map((item) => {
        const displayName = item.variantName
          ? `${item.title} (${item.variantName})`
          : item.title;
        if (includePrices) {
          const sum = (item.quantity * item.costPerUnit).toFixed(2);
          return `— ${displayName}: ${item.quantity} шт × ${item.costPerUnit.toFixed(2)} = ${sum} BYN`;
        }
        return `— ${displayName}: ${item.quantity} шт`;
      });
      return `${group.groupName}\n${lines.join("\n")}`;
    });

    const footer = includePrices
      ? `\n\nИтого: ${itemCount.value} поз. · ${totalQuantity.value} шт · ${estimatedAmount.value.toFixed(2)} BYN`
      : `\n\nИтого: ${itemCount.value} поз. · ${totalQuantity.value} шт`;

    return blocks.join("\n\n") + footer;
  }

  return {
    items,
    itemCount,
    lineupCount,
    totalQuantity,
    estimatedAmount,
    groupedByLineup,
    getQty,
    setItemQty,
    incrementItem,
    decrementItem,
    addCalculatedItems,
    removeItem,
    clearCart,
    formatForTelegram,
  };
}
