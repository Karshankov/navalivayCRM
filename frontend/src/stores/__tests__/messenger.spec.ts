import { describe, expect, it, beforeEach, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { mount } from '@vue/test-utils';
import { getDialogWaitMinutes, isWithinReminderHours, renderCrmQuickReply, useMessengerStore } from '@/stores/messenger';
import { prepareOutgoingFormattedText, renderTelegramEntitiesHtml } from '@/utils/telegramFormat';
import CrmMessages from '@/views/admin/crm/CrmMessages.vue';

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
    expect(store.theme).toBe('dark');
    store.toggleTheme();
    expect(store.theme).toBe('light');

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

  it('mounts CrmMessages cleanly with populated dialogs without runtime errors', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, accounts: [], tags: [], dialogs: [], folders: [], total_unread: 0 }) })));
    const store = useMessengerStore();
    store.activeAccountId = 'acc_default';
    store.dialogs = [
      {
        account_id: 'acc_default',
        peer_id: '5000670859',
        customer_id: null,
        title: 'паўлік',
        username: 'pavlik',
        has_avatar: false,
        unread_count: 2,
        is_pinned: false,
        is_archived: false,
        folder_ids: [],
        last_message_id: 10,
        last_message_text: 'Привет',
        last_message_media_type: null,
        last_message_out: false,
        last_message_at: '2026-12-22 02:00:00',
        last_read_inbox_max_id: 8,
        last_read_outbox_max_id: 8,
        online_status: 'online',
        last_seen_at: null,
        active_orders_count: 1,
        active_delivery_count: 0,
        active_order_number: 21700,
        customer_total_orders: 3,
        tags: [],
        viewers: [],
      },
    ];
    const wrapper = mount(CrmMessages, {
      global: {
        stubs: { RouterLink: true },
        mocks: { $router: { push: vi.fn() } },
      },
    });
    expect(wrapper.text()).toContain('Выберите чат');
    expect(wrapper.text()).toContain('паўлік');
  });

  it('renders Telegram entities (bold, spoiler, custom emoji) safely and parses outgoing markup', () => {
    const html = renderTelegramEntitiesHtml(
      'Привет <script>🔥 мир',
      [
        { type: 'MessageEntityBold', offset: 0, length: 6 },
        { type: 'MessageEntityCustomEmoji', offset: 15, length: 2, documentId: '555123' },
        { type: 'MessageEntitySpoiler', offset: 18, length: 3 },
      ],
      { accountId: 'acc_default', token: 'tok' },
    );
    expect(html).toContain('<strong>Привет</strong>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('/api/admin/crm/messenger/custom-emoji/acc_default/555123');
    expect(html).toContain('class="tg-spoiler"');

    const plain = prepareOutgoingFormattedText('Обычный текст без разметки');
    expect(plain).toEqual({ text: 'Обычный текст без разметки', parseMode: 'plain' });

    const formatted = prepareOutgoingFormattedText('**Жирный** и ||секрет||');
    expect(formatted.parseMode).toBe('html');
    expect(formatted.text).toBe('<b>Жирный</b> и <tg-spoiler>секрет</tg-spoiler>');
  });

  it('evaluates smart unread reminder window (10:00-21:00 Minsk) and skips muted/archived chats', () => {
    // 07:00 UTC = 10:00 Minsk (inside)
    expect(isWithinReminderHours(new Date('2026-12-22T07:00:00Z'))).toBe(true);
    // 18:00 UTC = 21:00 Minsk (outside)
    expect(isWithinReminderHours(new Date('2026-12-22T18:00:00Z'))).toBe(false);
    // 06:59 UTC = 09:59 Minsk (outside)
    expect(isWithinReminderHours(new Date('2026-12-22T06:59:00Z'))).toBe(false);

    const nowMs = new Date('2026-12-22T12:12:00Z').getTime();
    expect(getDialogWaitMinutes({
      is_archived: false, is_muted: false, unread_count: 1, last_message_out: false, last_message_at: '2026-12-22 12:00:00',
    }, nowMs)).toBe(12);
    expect(getDialogWaitMinutes({
      is_archived: false, is_muted: true, unread_count: 1, last_message_out: false, last_message_at: '2026-12-22 12:00:00',
    }, nowMs)).toBe(0);
    expect(getDialogWaitMinutes({
      is_archived: true, is_muted: false, unread_count: 1, last_message_out: false, last_message_at: '2026-12-22 12:00:00',
    }, nowMs)).toBe(0);
  });
});
