import 'dotenv/config';
import readline from 'readline';
import { createClient, saveSession, SESSION_FILE, redactSecrets } from './client.js';

function ask(rl, question) {
  return new Promise((resolve) => {
    rl.question(question, (answer) => resolve(answer.trim()));
  });
}

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    console.log('=== Интерактивная авторизация BETA Userbot ===');
    console.log(`Файл сессии: ${SESSION_FILE}`);
    console.log('Коды подтверждения и 2FA-пароль НЕ сохраняются на диск.\n');

    const envApiId = (process.env.TELEGRAM_API_ID || '').trim();
    const envApiHash = (process.env.TELEGRAM_API_HASH || '').trim();

    const apiIdInput = envApiId || (await ask(rl, 'TELEGRAM_API_ID: '));
    const apiHashInput = envApiHash || (await ask(rl, 'TELEGRAM_API_HASH: '));

    const apiId = Number(apiIdInput);
    if (!Number.isInteger(apiId) || apiId <= 0 || !apiHashInput) {
      throw new Error('Некорректный TELEGRAM_API_ID или TELEGRAM_API_HASH');
    }

    process.env.TELEGRAM_API_ID = String(apiId);
    process.env.TELEGRAM_API_HASH = apiHashInput;

    const phone = await ask(rl, 'Номер телефона тестового аккаунта (+...): ');
    if (!phone) throw new Error('Номер телефона обязателен');

    const client = createClient('');
    await client.start({
      phoneNumber: async () => phone,
      phoneCode: async () => await ask(rl, 'Код подтверждения из Telegram: '),
      password: async () => await ask(rl, 'Пароль 2FA (если включён, иначе Enter): '),
      onError: (err) => {
        console.error('[userbot-login] Ошибка авторизации:', redactSecrets(err?.message || err));
      },
    });

    const sessionStr = client.session.save();
    saveSession(sessionStr);
    const me = await client.getMe();
    console.log(
      `\nУспешно! Авторизован аккаунт id=${me?.id?.toString() || 'unknown'} username=${me?.username || '-'}`,
    );
    console.log(`Сессия сохранена с правами 0600 в ${SESSION_FILE}`);
    await client.disconnect();
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error('[userbot-login] Сбой:', redactSecrets(err?.message || err));
  process.exit(1);
});
