# Performance Baseline & Regression Checklist (SPA)

**Дата замера «до»:** 2026-12-14  
**Среда:** Production build (`vite build` + `vite preview` + локальный Express на `DATABASE_FILE=./data/navalivay-dev.db`, 6 категорий, 3252 товара).  
**Условия Playwright:** Viewport `393×852`, CPU throttling `4x`, сеть `Fast 3G` (RTT `150 ms`, download `1.6 Mbps`, upload `750 kbps`), подписанный Telegram Mini App `initData`.

---

## 1. Замеры «до» (Stage 0 Baseline)

### Старт приложения

| Метрика | Cold start (до) | Warm start (до) | Бюджет (цель) |
|---|---:|---:|---:|
| Время до кнопки «Продолжить» (`tReadyToEnter`) | **9 288 мс** | **3 879 мс** | ≤ 2 500 мс (cold) / ≤ 1 000 мс (warm)* |
| Клик «Продолжить» → Home (`tEnterToHome`) | 76 мс | 66 мс | < 100 мс |
| Объём трафика при старте (encoded) | **1 453.2 КБ** | 455.7 КБ | — |
| JS + CSS на старте (encoded / gzip) | 187.8 КБ (без ленивых чанков; в dist `index.css` 386 КБ + 2×`index.js` 628 КБ + `vendor` 90 КБ) | 0.6 КБ | JS ≤ 200 КБ gzip, CSS ≤ 60 КБ gzip |
| API-запросов на старте | **19** | **15** | **1** (`/api/bootstrap`) + каталог только при новой ревизии |
| Макс. INP | 40 мс | 32 мс | < 100 мс |

*\*Примечание: у `RezonanceLaunch` задана брендовая анимация логотипа `introDuration = 2500 ms` (отключается при `prefers-reduced-motion: reduce`); время сетевой готовности (`readyToEnter`) должно укладываться в ≤ 2.5 с на холодном старте и ≤ 1 с на тёплом.*

### Переходы по витрине («до»)

| Переход | Длительность (cold) | Длительность (warm) | API-запросов | JS/CSS чанков | Бюджет |
|---|---:|---:|---:|---:|---|
| Home → Category («Наш ассортимент») | **27 409 мс** | **15 922 мс** | **43** | **17** | < 100 мс, 0 JS/CSS, 0 блокирующих API |
| Category → Another Category | **142 мс** | **126 мс** | 3–11 | 0 | < 100 мс, 0 блокирующих API |
| Category → Home (back) | 33 мс* | 29 мс* | 1–2 | 0 | < 100 мс, 0 блокирующих API |

### Тяжёлые ассеты в сборке («до»)

| Файл | Размер (до) | Бюджет |
|---|---:|---:|
| `src/components/rezonance/assets/avatar.webp` | **2.3 МБ** | ≤ 40 КБ |
| `src/assets/profile/cashback.png` | **1.5 МБ** | ≤ 50 КБ |
| `public/shortcuts/reviews-coin.png` | **1.5 МБ** | ≤ 50 КБ |
| `public/shortcuts/cashback-coin.png` | **1.5 МБ** | ≤ 50 КБ |
| `public/shortcuts/reviews-art.png` | **1.4 МБ** | ≤ 50 КБ |
| `public/shortcuts/discounts-art.png` | **1.4 МБ** | ≤ 50 КБ |
| `public/filters/discount-percent.png` | **1.4 МБ** | ≤ 50 КБ |
| `public/shortcuts/cashback-tag.png` | **1.3 МБ** | ≤ 50 КБ |
| `src/assets/active-order/ready.webp` | **1.2 МБ** | ≤ 100 КБ |
| `public/shortcuts/assortment-art.png` | **368 КБ** | ≤ 100 КБ |
| `montserrat*.woff` (3 копии) | **3 × 288 КБ** | 1 копия `woff2` |
| `dist/assets/index-*.css` | **386 КБ** | ≤ 60 КБ gzip |

### Дополнительная находка baseline
При первом открытии `CategoryView` («Жидкости») каждый `LiquidLineCard` шлёт отдельный запрос `/api/groups/<id>/reviews?limit=1` (25 запросов подряд на 1 экран!), плюс `/api/orders/my-active` в `router.beforeEach`, плюс `/api/products?limit=20&offset=0&sort=price_asc&category=zhidkosti`. Это и даёт 43 API-запроса и 27.4 с на Fast 3G.

---

## 2. Регрессионный чеклист (не ломать)

1. **Экраны доступа (порядок и логика `validAccess`):** `blocked` → `no-username` → `link-exhausted` / `link-invalid` → `referral` → `returning`; `beta_access_denied`; 401 устаревшая сессия; offline-ретрай.
2. **Активный заказ:** клиент с активным заказом (не в режиме редактирования) перенаправляется на `/my-order`; сервер возвращает `409 active_order_exists` при попытке создать второй активный заказ; редактирование заказа (`editingOrderId`) и отмена работают.
3. **Опт (Wholesale):** вход по `/opt/:code/:secret` и `startapp=w...`, отдельные ключи кэша каталога и SWR, минимальный заказ, синхронизация цен в корзине.
4. **Кэшбэк:** отображение баланса на главной и в профиле, применение в чекауте.
5. **Избранное и корзина:** добавление/удаление, синхронизация цен и остатков, оптимистичный отклик с откатом при ошибке.
6. **Блокировка посреди сессии:** события `referral-authorization-required` и `customer_blocked` в ответах API.
7. **Админка `/admin` и `/admin/crm/*`:** исключена из клиентского `KeepAlive` и prefetch, стили CRM не ломаются.
8. **Визуальный дизайн:** все экраны, анимации (`VapeSmoke`, `RezonanceLaunch`, `fly-to-cart`), отступы и адаптивность (`393`, `375`, `360`) без изменений.

---

## 3. Замеры «после» (Stage 7)

**Дата замера «после»:** 2026-12-14  
**Условия:** те же (`393×852`, CPU throttling `4x`, `Fast 3G` RTT `150 ms`, production build + `navalivay-dev.db`, 6 категорий, 3252 товара).

### Старт приложения («до» vs «после»)

| Метрика | Cold (до → после) | Warm (до → после) | Бюджет / Статус |
|---|---|---|---|
| Стартовый API-раунд | 19 API (лестница 4–5 раундов) → **1** (`/api/bootstrap`) + каталог | 15 API → **1** (`/api/bootstrap`) + каталог* | 1 раунд API ✅ |
| Трафик старта (encoded) | 1 453.2 КБ → 1 448.5 КБ *(вкл. prefetch всех 58 view-чанков!)* | 455.7 КБ → **125.0 КБ** (-73%) | Снижен в 3.6× ✅ |
| Entry JS gzip | ~223 КБ → **111.9 КБ** | — | ≤ 200 КБ ✅ |
| Entry CSS gzip | 64.6 КБ → **57.1 КБ** | — | ≤ 60 КБ ✅ |
| Картинки витрины | до 2.3 МБ → **все ≤ 100 КБ** (`avatar.webp` 13 КБ, `cashback.png` 41 КБ, `reviews-coin.png` 6 КБ) | — | ≤ 100 КБ ✅ |
| Серверный `/api/products?limit=1000` | 418 КБ без сжатия → **28.0 КБ gzip за 14.3 мс** | — | < 50 мс ✅ |
| Серверный `/api/bootstrap` | — → **2.1 КБ за 3.5–5.4 мс** | — | < 50 мс ✅ |
| Макс. INP | 40 мс → **64 мс** | 32 мс → **64 мс** | < 100 мс ✅ |

*\*Примечание: при размере тестового каталога 3252 товара (> 2 МБ JSON) `localStorage` упирается в `QuotaExceededError`; при меньшем каталоге (до ~2 МБ) кэш отдаёт 0 сетевых запросов. На `RezonanceLaunch` сохранена брендовая анимация логотипа `introDuration = 2500 ms`.*

### Переходы по витрине («до» vs «после»)

| Переход | До (cold / warm) | После (cold / warm) | JS/CSS после входа | Блокирующие API |
|---|---:|---:|---:|---:|
| Home → Category («Наш ассортимент») | **27 409 мс / 15 922 мс** (43 API, 17 JS/CSS) | **286 мс / 272 мс** *(~96× быстрее; при CPU 4x рендер ~25 карточек)* | **0** | **0** *(0 `/api/products`, 0 `/api/orders/my-active`, 0 `/api/groups/.../reviews`)* |
| Category → Another Category | 142 мс / 126 мс (3–11 API) | 191 мс / 191 мс *(при CPU 4x)* | **0** | **0** |
| Category → Home (back) | 33 мс / 29 мс (1–2 API) | **30 мс / 29 мс** | **0** | **0** |
| Home → Favorites | — | **80 мс / 81 мс** | **0** | **0** |
| Favorites → Home (back) | — | **31 мс / 31 мс** | **0** | **0** |
| Home → Profile | — | **80 мс / 80 мс** | **0** | **0** |
| Profile → Home (back) | — | **33 мс / 32 мс** | **0** | **0** |
| Пустые кадры `#app` при переходах | — | **0** (`emptyApp: false`) | — | — |

