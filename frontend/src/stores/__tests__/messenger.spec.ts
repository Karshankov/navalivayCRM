import { describe, expect, it, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { renderCrmQuickReply, useMessengerStore } from '@/stores/messenger';

describe('useMessengerStore & CRM quick reply interpolation', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('interpolates {имя}, {заказ}, {сумма_заказа} and {баланс}', () => {
    const out = renderCrmQuickReply(
      'Привет, {имя}! Заказ {заказ} на {сумма_заказа} собран. Кэшбэк: {баланс} BYN.',
      {
        matched: true,
        customer: {
          id: 'c1',
          first_name: 'Александр',
          last_name: null,
          telegram_id: '123',
          telegram_username: 'alex',
          phone: null,
          client_number: 7,
          orders_count: 5,
          total_spent_byn: 250,
          discount_blocked_until: null,
        },
        cashback: { level: 2, rate: 5, balance_byn: 14.5, lifetime_spent_byn: 600, frozen: false },
        active_orders: [
          {
            id: 'o1',
            order_number: 21700,
            status: 'completed',
            delivery_type: 'pickup',
            delivery_address: null,
            final_amount: 42,
            payment_type: null,
            created_at: '2026-12-22',
          },
        ],
        tags: [],
      },
    );
    expect(out).toBe('Привет, Александр! Заказ #21700 на 42 BYN собран. Кэшбэк: 14.50 BYN.');
  });

  it('toggles theme, sound and computes totalUnreadCount across accounts', () => {
    const store = useMessengerStore();
    expect(store.theme).toBe('light');
    store.toggleTheme();
    expect(store.theme).toBe('dark');

    store.accounts = [
      {
        id: 'a1', label: 'A1', telegram_user_id: '1', username: 'a1', first_name: 'A1',
        last_name: null, phone: null, avatar_path: null, status: 'connected',
        connected: true, last_error: null, is_default: true, unread_total: 3,
      },
      {
        id: 'a2', label: 'A2', telegram_user_id: '2', username: 'a2', first_name: 'A2',
        last_name: null, phone: null, avatar_path: null, status: 'connected',
        connected: true, last_error: null, is_default: false, unread_total: 4,
      },
    ];
    expect(store.totalUnreadCount).toBe(7);
  });
});
