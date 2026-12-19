import { db } from '../db.js';

export function migratePickupPostponeFields() {
  const columns = new Set(
    db.prepare('PRAGMA table_info(orders)').all().map((col) => col.name),
  );
  const additions = [
    ['postponed_at', 'TEXT DEFAULT NULL'],
    ['postponed_from_date', 'TEXT DEFAULT NULL'],
    ['postponed_for_date', 'TEXT DEFAULT NULL'],
    ['postponed_by_employee_id', 'TEXT DEFAULT NULL'],
    ['reminder_2045_sent_date', 'TEXT DEFAULT NULL'],
    ['auto_cancelled_postponed_at', 'TEXT DEFAULT NULL'],
  ];
  for (const [name, ddl] of additions) {
    if (!columns.has(name)) {
      db.exec(`ALTER TABLE orders ADD COLUMN ${name} ${ddl}`);
    }
  }

  // Дефолтные настройки времени для самовывоза (Europe/Minsk)
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
  );
  insertSetting.run('pickup_reminder_time', '20:45');
  insertSetting.run('pickup_auto_cancel_time', '21:00');

  // Дефолтные редактируемые шаблоны Telegram-сообщений
  const hasTemplatesTable = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bot_status_templates'")
    .get();
  if (hasTemplatesTable) {
    const insertTemplate = db.prepare(
      `INSERT OR IGNORE INTO bot_status_templates (event, title, body, is_active)
       VALUES (?, ?, ?, 1)`,
    );
    insertTemplate.run(
      'pickup_reminder_2045',
      'Напоминание о самовывозе (вечер)',
      'Привет, {customer_name}! Напоминаем, что ваш собранный заказ №{order_number} на {final_amount} BYN ждёт вас сегодня.\nЕсли не успеваете забрать — напишите нам, перенесём на завтра.',
    );
    insertTemplate.run(
      'pickup_postponed_tomorrow',
      'Заказ перенесён на завтра',
      '{customer_name}, ваш заказ №{order_number} на {final_amount} BYN перенесён на завтра ({postponed_date}).\nЖдём вас завтра — если не заберёте до закрытия, заказ отменится автоматически.',
    );
    insertTemplate.run(
      'pickup_postponed_cancelled',
      'Автоотмена перенесённого заказа',
      '{customer_name}, ваш перенесённый заказ №{order_number} на {final_amount} BYN не был забран сегодня, поэтому он автоматически отменён.\nБудем рады видеть вас снова!',
    );
  }
}
