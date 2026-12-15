# Развёртывание и эксплуатация BETA-окружения NAVALIVAY CRM

Документ описывает полностью изолированное BETA-окружение для внутреннего тестирования новой версии CRM, Telegram Mini App, Telegram-бота и юзербота без какого-либо влияния на `PRODUCTION`.

---

## 1. Архитектура окружений

| Параметр | LOCAL | BETA | PRODUCTION |
|---|---|---|---|
| `APP_ENV` | `local` | `beta` | `production` |
| `NODE_ENV` | `development` | `production` | `production` |
| Сервер | MacBook | `62.192.137.167` | `89.191.229.34` |
| Домен | `http://localhost:5173` | `https://beta.navalivay.store` | `https://navalivay.store` |
| База данных | `./server/data/navalivay.db` | `/var/www/NAVALIVAY-BETA/shared/data/navalivay.db` | `/var/www/NAVALIVAY/server/data/navalivay.db` |
| Вложения | `./uploads` | `/var/www/NAVALIVAY-BETA/shared/uploads` | `/var/www/NAVALIVAY/uploads` |
| Cookies | `navalivay`, `navalivay_pos` | `navalivay_beta`, `navalivay_beta_pos`, `navalivay_beta_media` | `navalivay`, `navalivay_pos` |
| Telegram-бот | Отключён / тестовый | `@navalivay_beta_bot` | Боевой бот |
| Исходящие TG | По окружению | Только белый список (`BETA_OUTGOING_ENABLED`) | Все клиенты |

Окружения разделяются через `server/utils/env-config.js` и `server/utils/beta-guard.js`. При запуске в `APP_ENV=beta` функция `assertEnvironmentIsolation()` блокирует старт, если обнаружен путь к боевой БД, домен `navalivay.store`, пустой белый список или включённые обходы авторизации (`ALLOW_TEST_TELEGRAM_AUTH=1`, `ALLOW_INSECURE_TELEGRAM_AUTH=1`).

---

## 2. Структура директорий BETA-сервера

```text
/var/www/NAVALIVAY-BETA/
├── current -> /var/www/NAVALIVAY-BETA/releases/<timestamp>_<sha>
├── releases/                       # Последние 5 релизов (для быстрого rollback)
│   └── <timestamp>_<sha>/
│       ├── frontend/dist/          # Собранная статика (собирается локально на MacBook)
│       ├── server/                 # Исходный код backend + Linux x86_64 node_modules
│       ├── shared/                 # Общие модули (code128, runtime-ports)
│       ├── ops/beta/               # Серверные скрипты и конфиги
│       └── build-info.json         # Версия, коммит и дата сборки/деплоя
└── shared/                         # Не затрагивается при deploy/rollback
    ├── data/navalivay.db           # Рабочая SQLite-база BETA
    ├── uploads/                    # Изолированный каталог вложений BETA
    ├── secrets/                    # Права 0700 (navalivay-beta:navalivay-beta)
    │   ├── .env.beta               # Секреты и конфигурация BETA (0600)
    │   ├── admin.json              # Отдельный админ-пароль BETA (0600)
    │   └── userbot.session         # Сессия тестового юзербота (0600)
    ├── backups/                    # Автоматические pre-deploy и pre-sync бэкапы БД
    └── deploy.lock                 # Защита от одновременных деплоев
```

Исходные импортированные файлы на BETA хранятся отдельно в `/root/staging-import/` и не используются приложением напрямую.

---

## 3. Описание конфигураций

Шаблон конфигурации находится в `ops/beta/.env.beta.example` (без секретов). Боевой файл конфигурации BETA хранится только на сервере: `/var/www/NAVALIVAY-BETA/shared/secrets/.env.beta` (права `0600`).

Ключевые переменные:
- `APP_ENV=beta`, `NODE_ENV=production`, `PORT=8082`, `BASE_URL=https://beta.navalivay.store`
- `DATABASE_FILE`, `UPLOADS_DIR`, `ADMIN_CONFIG`, `USERBOT_SESSION_FILE` — явные пути внутри `/var/www/NAVALIVAY-BETA/shared/`
- `SESSION_SECRET`, `STAFF_PIN_PEPPER`, `USERBOT_SECRET` — уникальные случайные строки длиной ≥ 32 символа (`openssl rand -hex 32`)
- `BETA_ALLOWED_TELEGRAM_IDS` — базовый белый список числовых Telegram ID тестировщиков
- `BETA_ALLOWED_OUTGOING_IDS` — белый список получателей исходящих Telegram-уведомлений
- `BETA_OUTGOING_ENABLED` — `0` (безопасный режим: исходящие заблокированы) или `1` (разрешены строго для белого списка)
- `BOT_TOKEN`, `TELEGRAM_BOT_USERNAME=navalivay_beta_bot`, `TELEGRAM_HTTP_PROXY`
- `TELEGRAM_API_ID`, `TELEGRAM_API_HASH` — от отдельного тестового Telegram-приложения

---

## 4. Первоначальная настройка сервера

1. На BETA-сервере (`62.192.137.167`) должны быть установлены Node.js 20+, `sqlite3`, `nginx`, `rsync`, `build-essential`, `python3` (и `proxychains4` при использовании MTProto через прокси).
2. Запуск подготовки директорий и пользователя `navalivay-beta`:
   ```bash
   bash ops/beta/setup-server.sh
   ```
3. Подготовка изолированной копии БД (из `/root/staging-import/navalivay.db`):
   ```bash
   node ops/beta/prepare-beta-db.mjs \
     --source /root/staging-import/navalivay.db \
     --target /var/www/NAVALIVAY-BETA/shared/data/navalivay.db
   ```
4. Копирование вложений:
   ```bash
   rsync -a /root/staging-import/files/uploads/ /var/www/NAVALIVAY-BETA/shared/uploads/
   chown -R navalivay-beta:navalivay-beta /var/www/NAVALIVAY-BETA/shared/uploads
   ```
5. Заполнение `/var/www/NAVALIVAY-BETA/shared/secrets/.env.beta` на основе `ops/beta/.env.beta.example` и создание `/var/www/NAVALIVAY-BETA/shared/secrets/admin.json` с отдельным паролем администратора (bcrypt).
6. Установка `systemd`-юнитов из `ops/beta/systemd/` и конфигурации Nginx из `ops/beta/nginx-beta.conf`.

---

## 5. Авторизация тестового юзербота

Сессия юзербота создаётся владельцем интерактивно на BETA-сервере от имени пользователя `navalivay-beta` (коды из SMS/Telegram и пароль 2FA нигде не сохраняются):

```bash
ssh -i ~/.ssh/navalivay-beta root@62.192.137.167
cd /var/www/NAVALIVAY-BETA/current/server
set -a; source /var/www/NAVALIVAY-BETA/shared/secrets/.env.beta; set +a
sudo -u navalivay-beta --preserve-env=TELEGRAM_API_ID,TELEGRAM_API_HASH,USERBOT_SESSION_FILE \
  node userbot/login-interactive.js
```

После успешной авторизации и проверки прав (`chmod 600 /var/www/NAVALIVAY-BETA/shared/secrets/userbot.session`) запустите сервис:
```bash
systemctl enable --now navalivay-beta-userbot.service
```

---

## 6. Команды управления с MacBook

Все команды запускаются из `/Users/pavelkarshankov/Documents/CRM-local/app`:

- **Публикация новой версии**:
  ```bash
  npm run deploy:beta
  ```
  Собирает `frontend/dist` локально, загружает релиз, устанавливает серверные зависимости, делает online-бэкап БД, применяет миграции, переключает `current`, перезапускает только BETA-сервисы и проверяет `/api/health`.
- **Откат на предыдущую версию**:
  ```bash
  npm run rollback:beta
  ```
  Возвращает симлинк `current` на предыдущий релиз и выводит список pre-deploy бэкапов БД на случай несовместимой миграции.
- **Обновление копии базы с PRODUCTION (только по явному подтверждению `YES`)**:
  ```bash
  npm run sync:beta-db
  ```
  Делает read-only Online Backup на PROD, проверяет SHA-256, санитизирует очереди/сессии через `prepare-beta-db.mjs`, сохраняет бэкап текущей BETA-БД и переключает базу.
- **Статус, логи и перезапуск**:
  ```bash
  npm run status:beta
  npm run logs:beta
  npm run restart:beta
  ```

---

## 7. Управление тестировщиками

1. Откройте `https://beta.navalivay.store/admin` → **Настройки** → блок **«Окружение и версия сборки»**.
2. В разделе **«Разрешённые тестировщики BETA»** укажите числовой Telegram ID, заметку и флаг «Разрешить исходящие».
3. Участники, заданные в `BETA_ALLOWED_TELEGRAM_IDS` в `.env.beta`, закреплены и не могут быть случайно удалены через UI.

---

## 8. Диагностика ошибок

- **Статус сервисов и ресурсов**: `npm run status:beta`
- **Логи сервисов**: `npm run logs:beta` (или `journalctl -u navalivay-beta-server -f`)
- **Проверка блокировок исходящих**: таблица `beta_blocked_sends_log` или блок «Последние заблокированные исходящие» в настройках CRM.
- **Проверка доступа к Telegram API с сервера**:
  ```bash
  curl -I --max-time 8 https://api.telegram.org
  # Если таймаут — проверьте TELEGRAM_HTTP_PROXY / proxychains4
  ```
- **Ошибка запуска `beta_isolation_violation`**: проверьте `.env.beta` — сработала защита от подключения к prod-БД, prod-домену или отсутствия `BETA_ALLOWED_TELEGRAM_IDS`.

---

## 9. Чек-лист безопасности

- [ ] `APP_ENV=beta` и `BASE_URL=https://beta.navalivay.store` в `.env.beta`.
- [ ] `DATABASE_FILE` и `UPLOADS_DIR` указывают строго в `/var/www/NAVALIVAY-BETA/shared/`.
- [ ] `SESSION_SECRET`, `STAFF_PIN_PEPPER`, `USERBOT_SECRET` уникальны и не совпадают с PRODUCTION.
- [ ] `ALLOW_TEST_TELEGRAM_AUTH=0` и `ALLOW_INSECURE_TELEGRAM_AUTH=0`.
- [ ] Весь `/uploads/` закрыт через Nginx `auth_request /_beta_auth_check`.
- [ ] При первом запуске `BETA_OUTGOING_ENABLED=0`; после включения отправка идёт только в белый список.
- [ ] Секреты, `.env.beta`, `admin.json`, `userbot.session` и `.db` не добавлены в Git.
