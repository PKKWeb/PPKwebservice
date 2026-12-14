# AGENTS.md — Security & Engineering Guidelines («Пивна Кают Компанія»)

Цей документ описує правила розробки, архітектурні стандарти та обов'язкові вимоги безпеки для всіх агентів і розробників, що працюють із цим репозиторієм.

## 1. Технологічний стек і середовище виконання

- **Frontend:** React 19 (`src/`), TypeScript 7 (`strict`/`tsc --noEmit`), Vite 8, Tailwind CSS 4 (`@tailwindcss/vite`), Lucide Icons, `@dnd-kit/*`.
- **Backend / Serverless:** Express 4 (`server.ts` для локальної розробки на порту `3000` та `api/index.ts` як точка входу для Vercel Serverless через `vercel.json`).
- **AI SDK:** `@google/genai` (виключно на сервері в `api/index.ts`, через `process.env.GEMINI_API_KEY`).
- **Тестування та раннер:** вбудований `node:test` + `node:assert/strict`, запуск через `npx --yes tsx --test <file>`.

## 2. Межа між сервером і браузером (Strict Separation)

- **Серверні модулі безпеки (`security/index.ts`):** використовують `node:crypto`, `express` і виконуються **тільки** на сервері (`api/index.ts`, `server.ts`, тести).
- **Клієнтські/спільні модулі (`security/clientAuth.ts`, `security/xss.ts`):** не повинні містити жодних імпортів `node:*` або `express`. У компонентах React (`src/`) дозволено імпортувати лише з `security/clientAuth` або `security/xss`.
- **Секрети:** ключі API (`GEMINI_API_KEY`, `AUTH_SESSION_SECRET`) зберігаються лише в середовищі сервера. Ніколи не додавайте секрети в `VITE_*`, `.env.example` чи клієнтський код.

## 3. Обов'язкові правила безпеки при змінах

### 3.1. Авторизація та паролі (`security/password.ts`, `security/employeeAuth.ts`)
- Усі паролі співробітників хешуються виключно на сервері алгоритмом `crypto.scrypt` (`N=16384, r=8, p=1`, довжина ключа 64 байти) з унікальною 16-байтною випадковою сіллю (`crypto.randomBytes(16)`).
- Перевірка паролів виконується лише через `crypto.timingSafeEqual` після валідації формату хешу.
- Заборонено зберігати або повертати в API відкриті паролі, хеші паролів чи обходити перевірку порожнім паролем.

### 3.2. Захист від підміни ролі та ідентичності (Anti-Spoofing)
- Роль (`classId`), ідентифікатор співробітника (`employeeId`) і робоча точка (`assignedOutlet`) визначаються **виключно на сервері** з верифікованого HMAC-токена сесії (`req.authSession`).
- Клієнтський код (`localStorage`, `sessionStorage`, тіло запиту `req.body`) **не має права** встановлювати чи змінювати привілеї.
- Захищені маршрути (зокрема `POST /api/assistant/chat`) мають відхиляти спроби передати `userContext`, `role`, `classId`, `isAdmin`, `permissions` у тілі запиту (`403 IDENTITY_OR_ROLE_SPOOFING_BLOCKED`).
- Перемикання профілю (`POST /api/auth/switch-employee`) дозволене лише автентифікованому користувачу з `actorClassId === 'owner'`.

### 3.3. Захист сесій та CSRF (`security/session.ts`)
- Сесійний токен підписується HMAC-SHA256 (`AUTH_SESSION_SECRET` або криптостійкий ключ процесу в пам'яті) і передається лише в `HttpOnly` cookie:
  - HTTPS / Vercel / iframe preview: `HttpOnly; Path=/; SameSite=None; Secure; Partitioned`
  - Локальний HTTP (`localhost`): `HttpOnly; Path=/; SameSite=Lax`
- Вихід із системи (`POST /api/auth/logout`) повинен одразу додавати `sid` до списку відкликаних сесій і очищати cookie (`Max-Age=0`).
- Усі мутуючі та автентифіковані API-запити повинні проходити `validateOriginAndCsrf` (перевірка `Origin`/`Referer` проти `Host`/`X-Forwarded-Host`/`APP_URL` + обов'язковий заголовок `X-Requested-With: XMLHttpRequest` для `POST`/`PUT`/`PATCH`/`DELETE`).

### 3.4. Захист від brute-force (`security/rateLimit.ts`)
- Логін, активація пароля та зміна пароля повинні перевірятися через `LoginRateLimiter` за IP і парою `IP:identifier` до запуску криптографічного хешування.
- Після перевищення ліміту повертати HTTP `429` із заголовком `Retry-After` без розкриття внутрішніх деталей існування облікового запису.

### 3.5. Валідація JSON, Prototype Pollution та XSS (`security/validation.ts`, `security/sanitize.ts`, `security/xss.ts`, `security/headers.ts`)
- Кожен API-маршрут із тілом запиту повинен:
  - Обмежувати розмір тіла (`<= 64kb`, `enforceMaxPayloadBytes` + `express.json({ limit: '64kb', strict: true })`).
  - Вимагати `Content-Type: application/json` (`415` для інших типів).
  - Відхиляти ключі `__proto__`, `constructor`, `prototype` (`prototypePollutionGuard`).
  - Використовувати `validateStrictObject` із білим списком полів (невідомі поля та неправильні типи відхиляються зі статусом `400`).
- У React заборонено `dangerouslySetInnerHTML`, `eval`, `new Function` або прямий рендеринг неперевірених URL (`sanitizeSafeUrl` блокує `javascript:`, `data:`, `vbscript:`).
- Сервер повинен застосовувати `securityHeadersMiddleware` (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, роздільний CSP для API та документів з підтримкою iframe AI Studio).

### 3.6. Безпечна обробка помилок (`security/errors.ts`)
- Жоден API-ендпоїнт не повинен повертати клієнту `error.stack`, системні шляхи файлів, сирі JSON-помилки сторонніх SDK або змінні середовища.
- Усі помилки проходять через `AppSecurityError` / `safeErrorMiddleware` і повертають стандартизований безпечний JSON (`{ ok: false, error, message }`).

## 4. Методологія перевірки змін (Verification Workflow)

Перед завершенням будь-якого завдання обов'язково виконайте повний цикл перевірок:

1. **Автотести логіки та безпеки:**
   ```bash
   npx --yes tsx --test security/security.test.ts src/utils/businessLogic.test.ts src/utils/kanbanDrag.test.ts src/utils/kanbanDnd.test.ts
   ```
2. **Перевірка типів і продакшн-збірки:**
   - `npm run lint` (`tsc --noEmit`) — 0 помилок.
   - `npm run build` (`vite build`) — успішна збірка.
3. **Перевірка в реальному браузері:**
   - Перезапустити dev-сервер на порту `3000` і перевірити через headless Chromium (`playwright-cli`), що вхід, захисні сповіщення, `HttpOnly` cookie сесія, перегляд модулів та консольні логи працюють без помилок.
