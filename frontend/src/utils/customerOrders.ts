import { withTelegramAuthHeaders } from "@/utils/telegramAuth";

export interface CustomerOrderCartItem {
  productId: string;
  title: string;
  productTitle?: string | null;
  groupName?: string | null;
  priceRub: number;
  quantity: number;
  image?: string | null;
  variantId?: string | null;
  variantName?: string | null;
  groupId?: string | null;
  categoryId?: string | null;
  /** Товар не считается в оптовом минимуме (прямые товары — всегда). */
  excludedFromWholesaleMin?: boolean;
}

export interface CustomerOrderItem {
  id: string;
  product_id: string | null;
  product_title: string;
  product_description?: string | null;
  group_name?: string | null;
  base_product_id?: string | null;
  base_product_title?: string | null;
  variant_id?: string | null;
  variant_name?: string | null;
  quantity: number;
  price_per_unit: number;
  manual_discount_amount?: number;
  discount_amount: number;
  bad_weather_discount_amount?: number;
  total_price: number;
  total_cost: number;
  lot_id?: string | null;
  lot_instance_id?: string | null;
  lot_title?: string | null;
  lot_step_id?: string | null;
  lot_step_label?: string | null;
  lot_image?: string | null;
  lot_kicker?: string | null;
  lot_is_gift?: boolean;
  lot_cashback_accrual?: number | boolean | null;
  lot_cashback_redemption?: number | boolean | null;
  lot_cashback_level_progress?: number | boolean | null;
  image?: string | null;
  cart_item: CustomerOrderCartItem;
}

export interface CustomerActiveOrder {
  found: boolean;
  id: string;
  order_number: number;
  status: "new" | "in_progress" | "completed" | "delivered" | "cancelled";
  audit_revision: number;
  payment_type: string | null;
  card_amount_minor: number;
  cash_due_minor?: number;
  stock_deducted?: number;
  pickup_cell_number: number | null;
  delivery_type: "pickup" | "delivery";
  delivery_address: string | null;
  phone: string | null;
  notes: string | null;
  total_amount: number;
  discount_amount: number;
  bad_weather_discount_amount?: number;
  /** Списание кэшбэка на заказе, копейки (0 — не списывали). */
  cashback_redeemed_minor?: number;
  final_amount: number;
  additional_cost?: number;
  manual_order_discount_amount?: number;
  manual_order_discount_percent?: number;
  is_wholesale: number;
  wholesale_tier_id: string | null;
  wholesale_code: string | null;
  wholesale_secret: string | null;
  wholesale_tier_label: string | null;
  wholesale_min_amount: number | null;
  /** Снапшот применённого минимума в позициях (null для старых заказов). */
  wholesale_min_quantity: number | null;
  telegram_username: string | null;
  /** Постоянный номер клиента (штрихкод для выдачи). null у старых записей. */
  client_number: string | null;
  pickup_barcode?: string | null;
  expected_cashback_minor?: number;
  no_cashback_accrual?: boolean | number;
  all_items_non_accruable?: boolean;
  created_at: string;
  updated_at: string;
  needs_manager_action: number;
  manager_action_type: "modified" | "cancelled_by_customer" | null;
  manager_action_note: string | null;
  can_edit: boolean;
  can_cancel: boolean;
  items: CustomerOrderItem[];
}

export interface CustomerIdentity {
  telegramId: string;
  telegramUsername: string;
  firstName: string;
  lastName: string;
}

export function normalizeTelegramUsername(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/^@+/, "") : "";
}

export function getTelegramIdentity(): CustomerIdentity {
  const user = window.Telegram?.WebApp?.initDataUnsafe?.user;

  return {
    telegramId: user?.id ? String(user.id) : "",
    telegramUsername: normalizeTelegramUsername(user?.username),
    firstName: user?.first_name || "",
    lastName: user?.last_name || "",
  };
}

export function buildCustomerIdentityQuery(identity: CustomerIdentity) {
  const params = new URLSearchParams();

  if (identity.telegramId) {
    params.set("telegram_id", identity.telegramId);
  }

  if (identity.telegramUsername) {
    params.set("telegram_username", identity.telegramUsername);
  }

  return params;
}

export async function fetchMyActiveOrder(
  identity: CustomerIdentity = getTelegramIdentity(),
  signal?: AbortSignal,
): Promise<CustomerActiveOrder | null> {
  const query = buildCustomerIdentityQuery(identity);
  const hasTelegramAuth = Boolean(window.Telegram?.WebApp?.initData);
  if (!query.toString() && !hasTelegramAuth) {
    return null;
  }

  const suffix = query.toString() ? `?${query.toString()}` : "";
  const response = await fetch(`/api/orders/my-active${suffix}`, {
    headers: withTelegramAuthHeaders(),
    signal,
  });
  if (!response.ok) {
    throw new Error("Не удалось загрузить активный заказ");
  }

  const data = await response.json();
  if (!data?.found) {
    return null;
  }

  return data as CustomerActiveOrder;
}
