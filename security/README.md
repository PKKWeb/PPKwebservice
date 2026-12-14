# Security Module Integration Guide

Модуль `./security/` забезпечує комплексну серверну та клієнтську безпеку CRM-системи «Пивна Кают Компанія» (TypeScript / React 19 / Express 4 / Vercel Serverless).

## Архітектура файлів

| Файл | Призначення | Середовище |
| --- | --- | --- |
| `security/password.ts` | Хешування паролів `crypto.scrypt` (`N=16384, r=8, p=1`), 16-байтна унікальна сіль, `crypto.timingSafeEqual` | Node / Vercel |
| `security/session.ts` | HMAC-SHA256 підписані токени, cookie (`HttpOnly`, `Secure`, `SameSite`, `Partitioned`), миттєве відкликання (`sid`), перевірка `Origin` та `X-Requested-With` | Node / Vercel |
| `security/rateLimit.ts` | Захист від brute-force атак (ковзне вікно по IP та `IP:identifier`, блокування `429` з `Retry-After`) | Node / Vercel |
| `security/validation.ts` | Сувора валідація JSON-схем, типів, довжин, білого списку полів, обмеження розміру тіла (`64kb`, `413`), перевірка `Content-Type: application/json` (`415`) | Node / Vercel |
| `security/sanitize.ts` | Детектор та фільтр prototype pollution (`__proto__`, `constructor`, `prototype`) | Node / Vercel |
| `security/headers.ts` | HTTP-заголовки безпеки (`Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` для API) | Node / Vercel |
| `security/errors.ts` | Санітизація відповідей помилок (`AppSecurityError`, приховування стек-трейсів, шляхів до файлів та секретів) | Node / Vercel |
| `security/employeeAuth.ts` | Сервіс серверної авторизації співробітників, первинна активація паролів, захист від підміни ролі та `actorClassId` контроль | Node / Vercel |
| `security/authRouter.ts` | Маршрути `/api/auth/session`, `/api/auth/setup`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/switch-employee`, `/api/auth/change-password` | Express |
| `security/xss.ts` | Безпечне очищення контрольних символів / bidi-перевизначень, перевірка URL (`sanitizeSafeUrl`), екранування HTML та санітизація відповідей ШІ | Shared (Browser + Node) |
| `security/clientAuth.ts` | Клієнтський API-шар для React (`credentials: 'same-origin'`, `X-Requested-With: XMLHttpRequest`, жодного клієнтського довіреного `role`/`userContext`) | Browser (React) |

## Інтеграція в сервер (`api/index.ts` і `server.ts`)

1. У `server.ts` обов'язково:
   - Увімкніть `app.set('trust proxy', 1)` і `app.disable('x-powered-by')`.
   - Підключіть `securityHeadersMiddleware` до монтування `apiApp` і Vite/статики.
   - Не додавайте глобальний `express.json({ limit: '10mb' })` до `apiApp` — парсинг з лімітом `64kb` виконується всередині `api/index.ts`.
   - Підключіть `safeErrorMiddleware` останнім middleware.

2. У `api/index.ts` застосовано послідовний ланцюг захисту для всіх API-шляхів (`/api`, `/ai`, `/auth`, `/assistant`):
   ```ts
   app.use(apiPrefixes, securityHeadersMiddleware);
   app.use(apiPrefixes, enforceMaxPayloadBytes(DEFAULT_MAX_BYTES));
   app.use(apiPrefixes, requireJsonContentType);
   app.use(apiPrefixes, validateOriginAndCsrf);
   app.use(apiPrefixes, express.json({ limit: DEFAULT_JSON_BODY_LIMIT, strict: true }));
   app.use(apiPrefixes, prototypePollutionGuard);
   ```

3. Захищені маршрути (наприклад, `POST /api/assistant/chat`) використовують `requireAuthSession`, а контекст користувача (`roleName`, `userName`, `outlet`) формується виключно з підписаної серверної сесії, ігноруючи та блокуючи будь-які клієнтські поля ролі (`forbiddenSpoofFields`).

## Змінні середовища

- `AUTH_SESSION_SECRET` — секрет для HMAC-підпису сесійних cookie (щонайменше 32 символи). Якщо не заданий (наприклад, у локальній розробці), генерується криптостійкий випадковий ключ у пам'яті процесу (`crypto.randomBytes(32)`).
- `APP_URL` — публічний URL застосунку (використовується для білого списку `Origin`).
- `GEMINI_API_KEY` — серверний ключ Gemini AI (ніколи не передається у клієнтський бандл).
- `EMPLOYEE_PASSWORD_HASHES_JSON` *(опційно)* — JSON-мапа `{ "emp-1": "scrypt$..." }` для попередньо активованих облікових записів у production/Vercel.
- `REQUIRE_EMPLOYEE_PASSWORDS` *(опційно)* — встановіть `'true'`, щоб увімкнути обов’язковий ввід пароля при вході (за замовчуванням для демонстрації пароль не обов’язковий).

## Інтеграція у React (`src/`)

- Імпортуйте клієнтські функції лише з `security/clientAuth.ts` або `security/xss.ts` (ніколи не імпортуйте `security/index.ts` у клієнтський код, щоб у бандл не потрапили `node:crypto` та `express`).
- Стан авторизації та клас доступу (`classId`) в `App.tsx` завантажуються виключно через `fetchAuthSession()` (`GET /api/auth/session`), без довіри до `localStorage`/`sessionStorage`.

## Запуск автотестів безпеки

```bash
npx --yes tsx --test security/security.test.ts
```
