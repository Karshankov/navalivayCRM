import type { OrderItem } from "@/stores/crm";

export interface CrmOrderLotGroup {
  instanceId: string;
  lotId: string | null;
  title: string;
  items: OrderItem[];
  lotPrice: number;
  regularPrice: number;
  discountAmount: number;
}

export interface CrmGroupedOrderItems {
  lots: CrmOrderLotGroup[];
  regularItems: OrderItem[];
}

function roundMoney(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

/**
 * Разделяет позиции заказа на собранные лоты (сгруппированные по lot_instance_id)
 * и обычные товары. Для каждого лота вычисляет его итоговую цену, обычную
 * розничную стоимость входящих товаров и размер скидки.
 */
export function groupCrmOrderItems(items: OrderItem[] | null | undefined): CrmGroupedOrderItems {
  if (!Array.isArray(items) || items.length === 0) {
    return { lots: [], regularItems: [] };
  }

  const lotMap = new Map<string, CrmOrderLotGroup>();
  const regularItems: OrderItem[] = [];

  for (const item of items) {
    const instId = item.lot_instance_id ? String(item.lot_instance_id).trim() : "";
    if (!instId) {
      regularItems.push(item);
      continue;
    }

    let group = lotMap.get(instId);
    if (!group) {
      group = {
        instanceId: instId,
        lotId: item.lot_id ? String(item.lot_id) : null,
        title: String(item.lot_title || "Лот").replace(/\n/g, " ").trim(),
        items: [],
        lotPrice: 0,
        regularPrice: 0,
        discountAmount: 0,
      };
      lotMap.set(instId, group);
    }

    group.items.push(item);
    const qty = Math.max(1, Number(item.quantity || 1));
    const lineTotal = Number(item.total_price ?? Number(item.price_per_unit || 0) * qty);
    const baseUnit =
      item.base_price_per_unit !== null &&
      item.base_price_per_unit !== undefined &&
      Number(item.base_price_per_unit) > 0
        ? Number(item.base_price_per_unit)
        : Number(item.price_per_unit || 0);
    const lineRegular = baseUnit * qty;

    group.lotPrice = roundMoney(group.lotPrice + lineTotal);
    group.regularPrice = roundMoney(group.regularPrice + lineRegular);
  }

  const lots = Array.from(lotMap.values()).map((group) => ({
    ...group,
    discountAmount: Math.max(0, roundMoney(group.regularPrice - group.lotPrice)),
  }));

  return { lots, regularItems };
}
