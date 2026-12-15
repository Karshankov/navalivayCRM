import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const bcrypt = require('/var/www/NAVALIVAY-BETA/current/server/node_modules/bcryptjs');

const ADMIN_CONFIG_PATH =
  process.env.ADMIN_CONFIG || '/var/www/NAVALIVAY-BETA/shared/secrets/admin.json';

function ask(rl, prompt, { hidden = false } = {}) {
  return new Promise((resolve) => {
    if (!hidden || !process.stdin.isTTY) {
      rl.question(prompt, (ans) => resolve(ans.trim()));
      return;
    }

    const onData = (char) => {
      const s = String(char);
      if (s === '\n' || s === '\r' || s === '\u0004') {
        process.stdout.write('\n');
      } else {
        process.stdout.write('*');
      }
    };
    process.stdout.write(prompt);
    rl._writeToOutput = () => {};
    process.stdin.on('data', onData);
    rl.question('', (ans) => {
      process.stdin.removeListener('data', onData);
      rl._writeToOutput = (str) => process.stdout.write(str);
      resolve(ans.trim());
    });
  });
}

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  try {
    console.log('=== Настройка администратора BETA CRM ===');
    console.log(`Файл конфигурации: ${ADMIN_CONFIG_PATH}\n`);

    const usernameInput = await ask(rl, 'Логин администратора [admin]: ');
    const username = usernameInput || 'admin';

    const password = await ask(rl, 'Новый пароль (минимум 8 символов): ', { hidden: true });
    if (password.length < 8) {
      throw new Error('Пароль должен содержать минимум 8 символов');
    }

    const confirm = await ask(rl, 'Повторите пароль: ', { hidden: true });
    if (password !== confirm) {
      throw new Error('Пароли не совпадают');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const payload = {
      username,
      passwordHash,
      updatedAt: new Date().toISOString(),
    };

    const dir = path.dirname(ADMIN_CONFIG_PATH);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${ADMIN_CONFIG_PATH}.tmp.${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + '\n', { mode: 0o600 });
    fs.chmodSync(tmpPath, 0o600);
    fs.renameSync(tmpPath, ADMIN_CONFIG_PATH);
    fs.chmodSync(ADMIN_CONFIG_PATH, 0o600);

    console.log(`\nГотово! Учётная запись "${username}" сохранена в ${ADMIN_CONFIG_PATH} (0600).`);
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error('[set-admin-password] Ошибка:', err?.message || err);
  process.exit(1);
});
