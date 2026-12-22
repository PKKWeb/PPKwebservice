# CODEBASE_DOCUMENTATION — POS/ERP «Пивна Кают Компанія»

> **Призначення:** первинний аудит і довідкова карта кодової бази для побудови приватної інтерактивної бази знань `/docslib` (відповідно до `POS_Knowledge_Docs_Spec_d728aa8a.md`, Етап 0).
> **Мова:** українська (технічні ідентифікатори — як у коді).
> **Секрети:** жодні значення секретів, токенів, паролів або ключів не включені — лише назви змінних оточення.

---

## 1. Метадані аудиту (Audit Metadata)

| Параметр | Значення | Рівень підтвердження |
| :--- | :--- | :--- |
| Дата аудиту | `2026-12-20` | `VERIFIED-RUNTIME` |
| Робочий каталог | `/app/applet` (у файлових інструментах `/`) | `VERIFIED-RUNTIME` |
| Стан Git-репозиторію | **Не є Git-репозиторієм** (`fatal: not a git repository`) — гілка та commit SHA недоступні | `VERIFIED-RUNTIME` |
| Назва застосунку | POS/ERP «Пивна Кают Компанія» (Одеса) | `VERIFIED-IN-CODE` |
| Технологічний стек | React 19 + Vite 8 + TypeScript + Tailwind CSS 4 (`@tailwindcss/vite`) + Express 4 (`tsx server.ts`) + PostgreSQL (`pg`) + Cloudflare R2 (`@aws-sdk/client-s3`) + WebSocket (`ws`) + Telegram MTProto (`telegram`) + Gemini SDK (`@google/genai`) | `VERIFIED-IN-CODE` (`package.json#L16-L42`) |
| Всього файлів у репозиторії | **133** (122 текстових / 71 709 рядків / 3 286 393 байти; 11 бінарних / 1 823 435 байт) | `VERIFIED-RUNTIME` (`/tmp/repo_inventory.txt`) |
| Зовнішній Go Auth Core | **Відсутній** у репозиторії | `VERIFIED-IN-CODE` |
| Прогін автотестів (19 тестових файлів) | `tests: 92`, `pass: 91`, `fail: 1` (duration ~6.7s) | `VERIFIED-BY-TEST` |
| Єдиний тест, що впав | `db/catalogParser.test.ts:52` — `ENOENT: public/assets/aistudio/beer_catalog_1000_c232edd7.csv` | `VERIFIED-BY-TEST` |

---

## 2. Інвентаризація репозиторію (Repository Inventory)

Виключаючи `node_modules`, `dist`, `.git` (відсутній), повна інвентаризація з підрахунком рядків, розміру в байтах та SHA-256 збережена під час аудиту в `/tmp/repo_inventory.txt`.

| Категорія / Директорія | Кількість файлів | Текстових файлів | Рядків тексту | Основний зміст |
| :--- | :---: | :---: | :---: | :--- |
| `Root & Runtime Config` | 9 | 9 | 291 | `package.json`, `server.ts`, `vite.config.ts`, `tsconfig.json`, `vercel.json`, `index.html`, `metadata.json`, `.env.example`, `src/main.tsx` |
| `Security Layer` (`security/`) | 15 | 15 | 4 589 | Сесії `pinta_sid`, `scrypt` паролі, CSRF/Origin Guard, CSP/заголовки, rate limit, sanitization, XSS, `clientAuth.ts`, `security.test.ts` |
| `Backend API & Services` (`api/`) | 12 | 12 | 11 840 | Головний Express-роутер `api/index.ts`, R2 Document Vault, PUMB test gateway, `/simsales`, TeamChat WS, Telegram MTProto WS |
| `Database Layer` (`db/`) | 8 | 8 | 4 196 | PostgreSQL пули та схеми (`erpDb.ts`, `documentVaultDb.ts`, `uploadCatalog.ts`), парсер CSV, seed SQL |
| `Frontend Core` (`src/App.tsx`, `src/index.css`) | 2 | 2 | 3 060 | Оболонка SPA, маршрутизація екранів, гідратація сесії та даних, тема, глобальний пошук |
| `Frontend Types` (`src/types/`) | 3 | 3 | 1 190 | `crm.ts`, `teamChat.ts`, `telegram.ts` |
| `Frontend Hooks` (`src/hooks/`) | 3 | 3 | 1 224 | `useTeamChat.ts`, `useTelegramChat.ts`, `useKanbanDragScroll.ts` |
| `Frontend Utils & Tests` (`src/utils/`) | 23 | 23 | 8 114 | Бізнес-логіка, ФОП-3, дисконт, швидкі товари POS, Vault, зарплати, Kanban DnD, стан чатів та тести |
| `Seed Data` (`src/data/`) | 5 | 5 | 2 658 | `employeesData.ts`, `fop3SeedData.ts`, `payrollSeedData.ts`, `discountSeedData.ts`, `seedData.ts` |
| `UI Components` (`src/components/`) | 10 | 10 | 5 420 | `Sidebar`, `BrandLogo`, `Charts`, `GlobalSearchModal`, `KanbanDndPrimitives`, `PersonalSalaryCard`, `UserProfileModal`, `fop3/*` |
| `UI Screens` (`src/screens/`) | 16 | 16 | 18 232 | Усі екрани POS/ERP включно з `PosScreen.tsx`, `LoginScreen.tsx`, `DiscountsScreen.tsx`, `VaultScreen.tsx`, `FinanceScreen.tsx`, `StaffScreen.tsx`, `ChatsScreen.tsx`, `AssistantScreen.tsx` |
| `SimSales & PUMB Test UI` (`src/simsales/`) | 6 | 6 | 3 244 | Симулятор продажів `/simsales`, `PumbTestTab.tsx`, `ShiftReportTab.tsx`, `simSalesEngine.ts` + тест |
| `Docs & Specs` (`docs/`, `*.md`) | 7 | 7 | 6 788 | `ACCOUNTING_ARCHITECTURE_FOP3.md`, `COMPANY_DOCUMENT_STORAGE_ARCHITECTURE.md`, `docs/*`, `prompt.md`, ТЗ |
| `Other / Assets / Lock / Env` | 14 | 3 | 863 | `bun.lock`, `.env`, `.gitignore`, `favicon.ico`, бінарні асети у `.aistudio/` |
| **РАЗОМ** | **133** | **122** | **71 709** | Повний зріз робочого дерева |

---

## 3. Матриця покриття кодом (Line Coverage Matrix)

| Група / Файл | Рядків | Статус вивчення | Примітка |
| :--- | :---: | :--- | :--- |
| `server.ts`, `package.json`, `vite.config.ts`, `tsconfig.json`, `vercel.json`, `index.html`, `metadata.json`, `.env.example`, `src/main.tsx` | 291 | `FULL-READ` | 100% прочитано |
| `security/*` (15 файлів: `authRouter`, `session`, `employeeAuth`, `password`, `headers`, `rateLimit`, `errors`, `validation`, `sanitize`, `xss`, `clientAuth`, `index`, docs, test) | 4 589 | `FULL-READ` | 100% реалізаційної логіки підтверджено |
| `api/index.ts` | 3 216 | `FULL-READ` | Усі 50 маршрутів API зафіксовані по рядках |
| `api/documentVault.ts` | 2 029 | `FULL-READ` | R2 S3, magic bytes, PKZIP, presign, Gemini OCR |
| `api/telegramMtproto.ts` | 2 212 | `FULL-READ` | GramJS, 5 скоупів, WS `/ws/telegram` |
| `api/teamChat.ts` | 1 099 | `FULL-READ` | Корпоративний чат + WS `/ws/team-chat` |
| `api/simsales.ts` | 820 | `FULL-READ` | Симулятор змін + тестовий PUMB callback |
| `api/pumbGateway.ts` | 546 | `FULL-READ` | Тестовий шлюз ПУМБ (HMAC-SHA256) |
| `api/telegramSessionStore.ts` | 273 | `FULL-READ` | AES-256-GCM сховище сесій (PG + `.data/`) |
| `api/geminiConfig.ts` | 109 | `FULL-READ` | Конфігурація Gemini API |
| `db/erpDb.ts`, `db/documentVaultDb.ts`, `db/uploadCatalog.ts`, `db/catalogParser.ts`, `db/generateSql.ts` | 2 868 | `FULL-READ` | Повна схема таблиць PostgreSQL |
| `db/beer_catalog_1000.sql` | 1 192 | `GENERATED` | Детермінований SQL seed (не відкривався порядково) |
| `src/App.tsx`, `src/index.css` | 3 060 | `FULL-READ` | Головний контейнер, теми, автентифікація, маршрутизація |
| `src/types/crm.ts`, `teamChat.ts`, `telegram.ts` | 1 190 | `FULL-READ` | Доменна модель TS |
| `src/screens/LoginScreen.tsx` | 661 | `FULL-READ` | Вхід, демо-режим, вибір стартового розділу |
| `src/utils/posQuickProducts.ts`, `src/utils/discountLogic.ts` | 554 | `FULL-READ` | Швидкі товари POS і розрахунок знижок |
| `src/utils/businessLogic.ts`, `src/data/employeesData.ts` | 2 458 | `TARGETED-READ` | Класи доступу, RBAC, навігація, метрики, склади |
| `src/screens/PosScreen.tsx`, `src/simsales/ShiftReportTab.tsx` | 2 040 | `TARGETED-READ` | Вкладка «Швидкі товари», модалка налаштувань, Z-звіт симулятора |
| Інші `src/screens/*`, `src/components/*`, `src/utils/*`, `src/hooks/*`, `src/data/*` | ~29 000 | `INDEXED-BY-EXPORTS` | Експорти, розміри та маршрути зняті автоматичним сканером |
| `ACCOUNTING_ARCHITECTURE_FOP3.md`, `COMPANY_DOCUMENT_STORAGE_ARCHITECTURE.md`, `docs/*` | ~1 064 | `FULL-READ` | Архітектурні специфікації (частина — цільові пропозиції) |
| Тестові файли `*.test.ts` (19 файлів) | ~4 500 | `EXECUTED` | Запущені через `npx tsx --test`: 91 pass / 1 fail |

---

## 4. Архітектура системи (As-Implemented)

```text
[Браузер: React 19 SPA (Vite 8 / Tailwind 4)]
   ├── /                  → src/App.tsx (POS/ERP, 17 модулів за RBAC)
   ├── /simsales          → lazy src/simsales/SimSalesPage.tsx (окрема точка входу)
   └── /docslib (новий)   → приватна документація (прихований URL, серверна auth)
            │
            ├── HTTP JSON (pinta_sid HttpOnly cookie + in-memory Bearer token + X-Requested-With)
            ├── WS /ws/team-chat (Origin + session)
            └── WS /ws/telegram  (Origin + session або ?authToken= + scope RBAC)
            ▼
[Express 4 сервер: server.ts (порт 3000)]
   ├── securityHeadersMiddleware (CSP, X-Content-Type-Options, CORP)
   ├── api/index.ts (apiPrefixes: /api, /ai, /auth, /assistant)
   │    ├── createAuthRouter (scrypt + HMAC-SHA256 pinta_sid)
   │    ├── createTeamChatRouter
   │    ├── createTelegramRouter (GramJS MTProto, 5 ізольованих скоупів)
   │    ├── createSimSalesRouter (тестовий шлюз ПУМБ + симуляція змін)
   │    ├── ERP / FOP-3 / Staff / Payroll / Discounts (частина in-memory, частина PG)
   │    ├── DocumentVaultService (Cloudflare R2 S3 + magic bytes + PKZIP + Gemini OCR)
   │    └── Catalog API (PostgreSQL public.catalog_products)
   ▼
[Сховища даних]
   ├── PostgreSQL (pg): ERP, каталог, дисконти, документи, чати, зашифровані TG-сесії
   ├── Cloudflare R2 (S3-compatible): бінарні файли документів (fallback: in-memory buffers)
   ├── Server In-Memory: FOP-3 Z-звіти, акти техвтрат, плани продажів, зміни, revoked SID,
   │                     PUMB test intents, хеші паролів (seed з EMPLOYEE_PASSWORD_HASHES_JSON)
   └── Local File Fallback: .data/telegram-sessions.json (права 0600, AES-256-GCM)
```

**Рівень підтвердження:** `VERIFIED-IN-CODE` (`server.ts#L1-L50`, `api/index.ts#L250-L348`, `src/main.tsx#L1-L41`).

---

## 5. Довідник Frontend

| Модуль / Файл | Роль | Ключові факти |
| :--- | :--- | :--- |
| `src/main.tsx` | Точка входу | Розділяє `/` (SPA ERP) і `/simsales` (`lazy SimSalesPage`) (`src/main.tsx#L8-L40`) |
| `src/App.tsx` | Головний контейнер | Гідратує сесію через `fetchAuthSession()`, обробляє `Ctrl+K`/`Cmd+K` (`src/App.tsx#L735-L744`), перемикає темну тему, тримає стан доменів |
| `src/screens/LoginScreen.tsx` | Вхід / Активація | Підтримує `login` / `setup`, опційний демо-вхід в 1 клік коли `!passwordRequired`, вибір стартового розділу |
| `src/screens/PosScreen.tsx` | Каса POS | Перша й активна за замовчуванням вкладка — **«Швидкі товари»** (`src/screens/PosScreen.tsx#L96-L136`), кнопка налаштування швидких товарів для точки, кошик, дисконт за карткою/штрихкодом/телефоном, закриття зміни (Z-звіт), експорт 1С CSV |
| `src/screens/DiscountsScreen.tsx` | Дисконтна система | Управління точками, правилами знижок по категоріях та картками (доступ лише `owner` та `manager` через `canManageDiscounts`) |
| `src/screens/FinanceScreen.tsx` + `src/components/fop3/*` | ФОП-3 і фінанси | `Form496RegistryTab`, `TaxComplianceAuditTab`, `ZReportsReconciliationTab` |
| `src/screens/VaultScreen.tsx` | Е-Архів (R2) | Завантаження, OCR, верифікація, пакет перевірки ДПС (PKZIP) |
| `src/screens/ChatsScreen.tsx` | Чати | Командний чат (WS) + мульти-точковий Telegram MTProto (WS) |
| `src/screens/AssistantScreen.tsx` | ШІ-Асистент | Чат із Gemini з живим контекстом `/api/assistant/context` |
| `src/screens/OrdersScreen.tsx`, `OrderDetailScreen.tsx`, `TransfersScreen.tsx`, `WarehouseScreen.tsx`, `ClientsAndCatalogScreens.tsx`, `StaffScreen.tsx`, `TasksScreen.tsx`, `SettingsScreen.tsx`, `HomeScreen.tsx` | Операційні модулі | Склад, переміщення `Склад→Точка` / `Точка↔Точка`, замовлення, клієнти, персонал/зарплати, задачі (Kanban `@dnd-kit`), налаштування |
| `src/simsales/*` | Симулятор змін | Окремий інтерфейс `/simsales`, вкладки `ShiftReportTab` (live X-звіт / закритий Z-звіт, JSON-експорт) та `PumbTestTab` |

**Рівень підтвердження:** `VERIFIED-IN-CODE` (за винятком внутрішньої верстки нечитаних екранів — `INFERRED` з експортів та типів).

---

## 6. Довідник Backend

| Файл | Рядків | Відповідальність |
| :--- | :---: | :--- |
| `server.ts` | 50 | HTTP сервер на порту `3000`, `trust proxy`, `securityHeadersMiddleware`, монтує `apiApp`, Vite dev middleware або `dist/`, підключає обидва WS сервери |
| `api/index.ts` | 3 216 | Express app: middleware (`apiPrefixes = ['/api','/ai','/auth','/assistant']`), ліміт JSON `35mb` лише для `POST /api/vault/upload`, CSRF Guard (виняток — HMAC webhook ПУМБ/термінала), `prototypePollutionGuard`, 50 маршрутів |
| `api/documentVault.ts` | 2 029 | `DocumentVaultService`: S3 client для Cloudflare R2 (`region: 'auto'`, `forcePathStyle: true`, обрізає bucket suffix з `R2_ENDPOINT`), перевірка magic bytes (блокує EXE/ELF/#! та HTML/script), presigned URL 60–300s, pure Node PKZIP для пакету ДПС, OCR через `gemini-2.5-flash` із детермінованим fallback |
| `api/telegramMtproto.ts` | 2 212 | GramJS клієнт для 5 ізольованих скоупів (`office`, `center`, `tairova`, `privoz`, `warehouse`), QR/SMS auth, медіа, аватарки, WS `/ws/telegram` |
| `api/telegramSessionStore.ts` | 273 | Шифрування MTProto session strings алгоритмом `AES-256-GCM` (PG `public.erp_telegram_sessions` + fallback `.data/telegram-sessions.json` `0600`) |
| `api/teamChat.ts` | 1 099 | Корпоративний чат (канали, повідомлення, прочитання, presence, typing) + WS `/ws/team-chat` |
| `api/simsales.ts` | 820 | Двоагентна симуляція змін + маршрути тестового еквайрингу ПУМБ |
| `api/pumbGateway.ts` | 546 | Тестовий симулятор шлюзу ПУМБ (`DEFAULT_PUMB_TEST_SECRET`, HMAC-SHA256, 300s replay window, ліміт `MAX_STORED_INTENTS = 200` в пам’яті) |
| `api/geminiConfig.ts` | 109 | Читання `GEMINI_API_KEY`, статуси готовності ШІ |

---

## 7. Каталог API (HTTP & WebSocket)

### 7.1. Auth (`security/authRouter.ts`)
- `GET /api/auth/session` (alias `/auth/session`) — поточна сесія, `passwordRequired`, `passwordStatus` (`security/authRouter.ts#L219-L220`)
- `POST /api/auth/setup` (alias `/auth/setup`) — первинна активація пароля (`#L221-L222`)
- `POST /api/auth/login` (alias `/auth/login`) — вхід (`#L223-L224`)
- `POST /api/auth/logout` (alias `/auth/logout`) — вихід + відкликання SID (`#L225-L226`)
- `POST /api/auth/switch-employee` (alias `/auth/switch-employee`) — перемикання профілю (auth required) (`#L227-L228`)
- `POST /api/auth/change-password` (alias `/auth/change-password`) — зміна пароля (auth required) (`#L229-L230`)

### 7.2. AI & Assistant (`api/index.ts`)
- `GET /api/ai/status` (alias `/ai/status`) — публічний статус Gemini (`#L347-L348`)
- `GET /api/assistant/context` — auth required + право `assistant` (`#L351`)
- `POST /api/assistant/chat` (alias `/assistant/chat`) — auth required (`#L676-L677`)

### 7.3. ERP, POS, FOP-3, Staff, Discounts (`api/index.ts`, усі `requireAuthSession`)
- `GET /api/erp/state` (`#L680`), `POST /api/erp/pos/sale` (`#L703`), `POST /api/erp/1c/export` (`#L778`), `POST /api/erp/log` (`#L797`), `POST /api/erp/reset` (`#L840`)
- `GET /api/erp/fop3/state` (`#L870`), `PUT /api/erp/fop3/config` (`#L896`), `POST /api/erp/z-reports` (`#L951`), `POST /api/erp/z-reports/:id/reconcile` (`#L1093`), `DELETE /api/erp/z-reports/:id` (`#L1141`), `POST /api/erp/tech-loss/:id/approve` (`#L1155`)
- `GET /api/erp/staff/state` (`#L1281`), `GET /api/erp/payroll/my` (`#L1311`), `POST /api/erp/staff/employees` (`#L1358`), `PUT /api/erp/staff/employees/:id` (`#L1488`), `PUT /api/erp/staff/plans/:monthIso` (`#L1622`), `POST /api/erp/staff/shifts` (`#L1727`)
- `GET /api/erp/discounts` (`#L1810`), `POST /api/erp/discounts/lookup` (`#L1858`), `POST /api/erp/discounts/outlets` (`#L1914`), `PATCH /api/erp/discounts/outlets/:id` (`#L1971`), `DELETE /api/erp/discounts/outlets/:id` (`#L2024`), `POST /api/erp/discounts/rules` (`#L2060`), `PATCH /api/erp/discounts/rules/:id` (`#L2200`), `DELETE /api/erp/discounts/rules/:id` (`#L2298`), `POST /api/erp/discounts/cards` (`#L2330`), `PATCH /api/erp/discounts/cards/:id` (`#L2397`), `DELETE /api/erp/discounts/cards/:id` (`#L2428`)
- `POST /api/erp/transfers/archive` (`#L3009`)
- **Примітка:** окремого backend-маршруту для X-звіту **немає** (`VERIFIED-IN-CODE`).

### 7.4. Document Vault & Catalog (`api/index.ts`)
- `GET /api/vault/status` (`#L2475`), `POST /api/vault/sync-r2` (`#L2484`), `GET /api/vault/documents` (`#L2504`), `POST /api/vault/upload` (`#L2545`), `POST /api/vault/presign-upload` (`#L2648`), `POST /api/vault/documents/:id/confirm-upload` (`#L2725`), `POST /api/vault/documents/:id/presign-download` (`#L2746`), `GET /api/vault/objects/:token` (signed token, без cookie auth) (`#L2785`), `POST /api/vault/documents/:id/verify` (`#L2808`), `POST /api/vault/documents/:id/ocr` (`#L2859`), `GET /api/vault/documents/:id/audit` (`#L2889`), `DELETE /api/vault/documents/:id` (`#L2920`), `POST /api/vault/dps-bundle` (`#L2950`)
- `GET /api/catalog/status` (публічний) (`#L3053`), `GET /api/catalog/products` (`requireAuthSession`) (`#L3084`), `POST /api/catalog/upload` (`requireAuthSession`) (`#L3163`)

### 7.5. TeamChat (`api/teamChat.ts`, усі `requireAuthSession`) & Telegram (`api/telegramMtproto.ts`, усі `requireAuthSession`)
- TeamChat: `GET /api/team-chat/bootstrap` (`#L872`), `POST /api/team-chat/channels` (`#L882`), `POST /api/team-chat/channels/:channelId/messages` (`#L907`), `PATCH .../messages/:messageId` (`#L942`), `DELETE .../messages/:messageId` (`#L967`), `POST .../read` (`#L989`)
- Telegram: `GET /api/telegram/status` (`#L1834`), `POST /api/telegram/auth/send-code` (`#L1852`), `verify-code` (`#L1870`), `qr/start` (`#L1888`), `cancel` (`#L1901`), `logout` (`#L1914`), `GET /api/telegram/dialogs` (`#L1927`), `GET .../messages` (`#L1942`), `POST .../messages` (`#L1970`), `PATCH .../messages/:messageId` (`#L2002`), `DELETE .../messages/:messageId` (`#L2031`), `POST .../read` (`#L2051`), `GET .../avatar` (`#L2073`), `GET .../media` (`#L2099`)

### 7.6. SimSales & PUMB Test Gateway (`api/simsales.ts`)
- `GET /api/simsales/catalog` (`#L138`)
- `GET /api/payments/pumb/test/intents` (`#L181`)
- `POST /api/payments/pumb/test/invoice` (`#L202`)
- `POST /api/payments/pumb/callback` (`#L336`) та `POST /api/payments/terminal/callback` (`#L337`) — перевірка HMAC-SHA256 + 300s replay window (TEST mode)
- `POST /api/payments/pumb/test/simulate-callback` (`#L339`)
- `POST /api/simsales/visit/turn` (`#L406`)
- **Важливий факт безпеки (`VERIFIED-IN-CODE`):** маршрути `/api/simsales/*` і `/api/payments/pumb/test/*` **не захищені** `requireAuthSession`.

### 7.7. WebSocket
- `/ws/team-chat` (`api/teamChat.ts#L1022-L1099`): перевірка Origin + `readSessionFromRequest` (`pinta_sid`/Bearer).
- `/ws/telegram` (`api/telegramMtproto.ts#L2134-L2212`): перевірка Origin + `readSessionFromRequest` або `?authToken=` + scope RBAC (`resolveAuthorizedTelegramContext`).

---

## 8. Довідник бази даних (PostgreSQL та In-Memory)

### 8.1. Таблиці PostgreSQL (`VERIFIED-IN-CODE`)
| Модуль | Таблиці | Особливості |
| :--- | :--- | :--- |
| `db/uploadCatalog.ts` | `public.catalog_products` | Каталог товарів; авто-імпорт з CSV (файл відсутній у поточному дереві) або `db/beer_catalog_1000.sql` |
| `db/erpDb.ts` | `public.erp_outlets`, `public.erp_employees`, `public.erp_shifts`, `public.erp_receipts`, `public.erp_receipt_items`, `public.erp_transactions`, `public.erp_activity_logs`, `public.discount_outlets`, `public.discount_rules`, `public.discount_cards` | Зовнішні ключі між точками, працівниками, змінами, чеками та дисконтами |
| `db/documentVaultDb.ts` | `public.company_documents` (з GIN FTS індексом), `public.document_entity_links`, `public.document_versions`, `public.document_audit_log` | Метадані, версії, зв’язки з сутностями та аудит-лог Е-Архіву |
| `api/teamChat.ts` | `public.erp_team_channels`, `public.erp_team_messages`, `public.erp_team_channel_reads` | Командні канали, повідомлення, курсори прочитання |
| `api/telegramSessionStore.ts` | `public.erp_telegram_sessions` | AES-256-GCM зашифровані MTProto session strings |

### 8.2. Стан ТІЛЬКИ в оперативній пам’яті сервера (НЕ в PostgreSQL!)
- FOP-3 конфіг (`serverFopConfig`), Z-звіти (`SEED_Z_REPORTS`), акти техвтрат (`SEED_BEER_TECH_LOSS_ACTS`), місячні плани (`SEED_MONTHLY_SALES_PLANS`), зміни касирів (`SEED_SHIFT_CASH_RECORDS`) (`api/index.ts#L254-L264`).
- Відкликані ID сесій (`MAX_REVOKED_SESSIONS = 10000`) (`security/session.ts`).
- Хеші паролів працівників (ініціалізуються з `EMPLOYEE_PASSWORD_HASHES_JSON` або в пам’яті під час `setup`).
- Тестові платіжні інтенти ПУМБ (`MAX_STORED_INTENTS = 200`) (`api/pumbGateway.ts`).
- Fallback-буфери `ObjectVault` (`objectBuffers`, `tempBundles`), коли R2 недоступний.
- **Швидкі товари POS (`pinta_pos_quick_products_v1`)** зберігаються лише в браузерному `localStorage` окремо для кожної точки (`src/utils/posQuickProducts.ts#L3`).

---

## 9. Каталог доменних об’єктів

| Доменна сутність | Джерело визначення | Короткий опис |
| :--- | :--- | :--- |
| `EmployeeClassId` / `UserProfile` | `src/types/crm.ts`, `src/data/employeesData.ts#L9-L172` | 5 ролей: `owner`, `manager`, `warehouse_keeper`, `cashier`, `accountant` |
| `Product` / `ProductCategory` | `src/types/crm.ts`, `src/utils/discountLogic.ts#L15-L22` | 6 категорій: `Пиво розливне`, `Пиво пляшкове`, `Риба`, `М’ясні снеки`, `Горіхи та сухарики`, `Чипси` |
| `RetailOutlet` | `src/utils/businessLogic.ts#L43-L47` | `Точка «Центр»`, `Точка «Таїрова»`, `Точка «Привоз»` |
| `PosReceipt` / `PosCartItem` | `src/types/crm.ts`, `src/screens/PosScreen.tsx` | Чеки POS, знижки, оплати `Готівка` / `Картка` |
| `DiscountOutletConfig` / `OutletDiscountRule` / `DiscountCardRecord` | `src/types/crm.ts`, `src/utils/discountLogic.ts` | Дисконтні точки, правила по категоріях/сумі/датах, картки/штрихкоди/телефони |
| `FopEntityConfig` / `ZReportRecord` / `BeerTechLossAct` | `src/types/crm.ts`, `src/data/fop3SeedData.ts` | Податковий контур ФОП 3-ї групи (5% ЄП + 1% ВЗ + 5% акциз) |
| `CompanyDocument` | `db/documentVaultDb.ts`, `src/utils/documentVaultLogic.ts` | Документ у R2 Е-Архіві з ретеншеном, версіями та аудитом |
| `StoreTransfer` | `src/types/crm.ts`, `ACCOUNTING_ARCHITECTURE_FOP3.md` | Переміщення `Склад → Точка` та `Точка ↔ Точка` |
| `TeamChannel` / `TeamMessage` | `src/types/teamChat.ts` | Корпоративний чат |
| `TelegramScopeId` / `TelegramDialogSummary` | `src/types/telegram.ts` | 5 ізольованих скоупів Telegram MTProto |

---

## 10. Ключові бізнес-процеси (Walkthroughs)

1. **Авторизація співробітника:** `POST /api/auth/login` (або `setup`) → перевірка `scrypt`-хешу (або демо-режим без обов’язкового пароля, якщо вимкнено `passwordRequired`) → підпис `pinta_sid` (HMAC-SHA256 HttpOnly cookie + `accessToken` у JS-пам’яті `security/clientAuth.ts` для iframe) → `fetchAuthSession()` при старті.
2. **Швидкий продаж на касі POS:** `PosScreen.tsx` за замовчуванням відкриває вкладку **«Швидкі товари»** (`localStorage` `pinta_pos_quick_products_v1` per-outlet з дефолтними 6 позиціями) → опційний пошук дисконтної картки/штрихкоду/телефону (`lookupDiscountCard` + `calculateCartDiscounts`, ідемпотентно від `originalPrice`) → `POST /api/erp/pos/sale` → збереження у `erp_receipts` / `erp_receipt_items`.
3. **Управління дисконтами:** лише `owner` та `manager` (`canManageDiscounts`) створюють/редагують/видаляють точки, правила знижок на вибрані категорії (включно з розливним пивом), мінімальну суму чеку та дисконтні картки.
4. **Закриття зміни / Z-звіт:** `PosScreen` викликає `onCloseShiftZReport` → `POST /api/erp/z-reports` (зберігається в `serverZReports` у пам’яті сервера). У `/simsales` є живий `X-звіт` (обчислюється клієнтськи через `buildShiftReport`) і закритий `Z-звіт` з експортом JSON.
5. **Документообіг та пакет ДПС:** завантаження через `POST /api/vault/upload` (до 35 MB JSON) або presigned upload → перевірка magic bytes → запис у Cloudflare R2 (або in-memory fallback) → метадані в `public.company_documents` → `POST /api/vault/dps-bundle` пакує PKZIP.

---

## 11. Авторизація та безпека (Auth & Security)

- **Cookie & Token:** `pinta_sid` (`HttpOnly`, HMAC-SHA256, секрет з `AUTH_SESSION_SECRET` ≥ 32 символи або випадкові байти в пам’яті на час процесу). Клієнт тримає `inMemoryAccessToken` **лише в JS-пам’яті**, ніколи не в `localStorage` (`security/clientAuth.ts`).
- **Паролі:** `scrypt` з унікальною сіллю (`security/password.ts`).
- **CSRF / Origin / Headers:** `validateOriginAndCsrf`, `X-Requested-With: XMLHttpRequest`, `prototypePollutionGuard`, `Content-Security-Policy` (`security/headers.ts#L3-L18`), `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`.
- **RBAC (5 ролей):** `owner` (17 екранів), `manager` (14 екранів), `accountant` (11 екранів), `warehouse_keeper` (9 екранів), `cashier` (8 екранів, прив’язка до `assignedOutlet`).
- **Вразливості / прогалини, виявлені під час аудиту (`VERIFIED-IN-CODE`):**
  1. `/api/simsales/*` і `/api/payments/pumb/test/*` не перевіряють `requireAuthSession`.
  2. `server.ts` віддає SPA для будь-якого шляху без перевірки auth (додається серверний захист спеціально для `/docslib` та `/docslib/*`).
  3. Секрет сесій без `AUTH_SESSION_SECRET` регенерується при перезапуску сервера (усі активні сесії скидаються).
  4. Відкликання сесій (`revokedSessions`) зберігається в пам’яті процесу.
  5. `LoginScreen` працює в демо-режимі без пароля, якщо не увімкнено обов’язковий пароль через env/налаштування.

---

## 12. Зовнішні інтеграції

| Сервіс | Модуль | Статус реалізації |
| :--- | :--- | :--- |
| PostgreSQL (`pg`) | `db/erpDb.ts`, `db/documentVaultDb.ts`, `db/uploadCatalog.ts` | Реальна інтеграція через `DATABASE_URL` |
| Cloudflare R2 (S3 API) | `api/documentVault.ts` | Реальна інтеграція (`@aws-sdk/client-s3`), є fallback у пам’ять |
| Google Gemini (`@google/genai`) | `api/index.ts`, `api/documentVault.ts`, `api/simsales.ts` | Реальна інтеграція (`GEMINI_API_KEY`); OCR використовує `gemini-2.5-flash` (`api/documentVault.ts#L1734`) |
| Telegram MTProto (GramJS) | `api/telegramMtproto.ts`, `api/telegramSessionStore.ts` | Реальна інтеграція (`telegram` + `ws` + AES-256-GCM) |
| ПУМБ еквайринг / POS-термінал | `api/pumbGateway.ts`, `api/simsales.ts` | **Лише TEST-режим / симулятор** (`DEFAULT_PUMB_TEST_SECRET`, без production-ключів банку) |
| 1С / BAS | `src/utils/businessLogic.ts`, `api/index.ts#L778` | Експорт CSV |
| ДПС / ПРРО | `src/utils/fop3Accounting.ts`, `api/documentVault.ts` | Генерація розрахунків та пакету PKZIP; **прямої відправки у фіскальний сервер ДПС немає** |

---

## 13. Конфігурація та деплой

Виявлені імена змінних оточення (без значень!):
- **У `.env` (наявні ключі):** `GEMINI_API_KEY`, `APP_URL`.
- **З коду та `.env.example`:** `PORT`, `NODE_ENV`, `DATABASE_URL`, `AUTH_SESSION_SECRET`, `EMPLOYEE_PASSWORD_HASHES_JSON`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, `TELEGRAM_SESSION_ENCRYPTION_KEY`, `PUMB_CALLBACK_SECRET`.
- **Скрипти (`package.json#L6-L15`):** `dev` (`tsx server.ts`), `build` (`vite build`), `start` (`node server.ts`), `lint` (`tsc --noEmit`), `db:generate-sql`, `db:upload-catalog`.
- **Примітка по `start`:** `server.ts` є TypeScript-файлом, тоді як `package.json` вказує `"start": "node server.ts"` (у Node 22+ потребує type-stripping або запуску через `tsx`). `NEEDS-VERIFICATION` у цільовому хостингу.

---

## 14. Тести та якість

Запуск усіх 19 `*.test.ts` файлів через `npx --yes tsx --test`:
- **Всього тестів:** 92
- **Успішних:** 91 (`VERIFIED-BY-TEST`)
- **Провалених:** 1 (`VERIFIED-BY-TEST`)
  - Файл: `db/catalogParser.test.ts:52`
  - Тест: *Full 1000-row beer catalog CSV parses cleanly and generates valid PostgreSQL SQL*
  - Причина: `ENOENT` — відсутній файл `public/assets/aistudio/beer_catalog_1000_c232edd7.csv` у робочому дереві.
- **Прогалини покриття:** немає E2E-тестів, немає автотестів для `api/index.ts` напряму на всіх 50 ендпоїнтах.

---

## 15. Залежності та граф викликів

Ключові runtime-залежності (`package.json#L16-L42`):
- **Frontend:** `react`, `react-dom`, `lucide-react`, `motion`, `@dnd-kit/core`, `@dnd-kit/sortable`, `@chatscope/chat-ui-kit-react`, `qrcode`.
- **Backend:** `express`, `pg`, `ws`, `dotenv`, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@google/genai`, `telegram`.
- **Tooling:** `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tailwindcss`, `typescript`, `tsx`, `esbuild`.

Основні зв’язки модулів:
- `server.ts` → `security/headers.ts`, `api/index.ts`, `api/teamChat.ts`, `api/telegramMtproto.ts`.
- `api/index.ts` → `security/*`, `db/erpDb.ts`, `db/documentVaultDb.ts`, `db/uploadCatalog.ts`, `api/documentVault.ts`, `api/simsales.ts`, `api/geminiConfig.ts`.
- `src/App.tsx` → `security/clientAuth.ts`, `src/screens/*`, `src/components/*`, `src/utils/*`, `src/hooks/*`.
- `src/screens/PosScreen.tsx` → `src/utils/posQuickProducts.ts`, `src/utils/discountLogic.ts`, `src/utils/fop3Accounting.ts`, `src/utils/businessLogic.ts`.

---

## 16. Відомі прогалини та невизначеності

| № | Прогалина / Невизначеність | Статус |
| :---: | :--- | :--- |
| 1 | Відсутній Git-репозиторій (немає branch / commit SHA) | `VERIFIED-RUNTIME` |
| 2 | Відсутній CSV `public/assets/aistudio/beer_catalog_1000_c232edd7.csv` (1 failing test) | `VERIFIED-BY-TEST` |
| 3 | FOP-3 Z-звіти, акти техвтрат, плани, зміни та revoked sessions зберігаються лише в пам’яті сервера | `VERIFIED-IN-CODE` |
| 4 | Еквайринг ПУМБ — лише TEST-симулятор, не production-інтеграція | `VERIFIED-IN-CODE` |
| 5 | `/api/simsales/*` і `/api/payments/pumb/test/*` без `requireAuthSession` | `VERIFIED-IN-CODE` |
| 6 | Go Auth Core відсутній | `VERIFIED-IN-CODE` |
| 7 | Окремого API-ендпоїнту X-звіту немає (X-звіт існує лише як live-розрахунок у `/simsales`) | `VERIFIED-IN-CODE` |
| 8 | Швидкі товари POS зберігаються в `localStorage`, не синхронізуються між пристроями через PostgreSQL | `VERIFIED-IN-CODE` |
| 9 | Пряма інтеграція з фіскальним сервером ДПС (XML/КЕП `.p7s`) у коді відсутня (є лише архітектурна специфікація) | `NEEDS-VERIFICATION` |

---

## 17. Індекс доказів (Evidence Index)

- `package.json#L6-L42` — скрипти збірки/запуску та залежності.
- `server.ts#L1-L50` — ініціалізація Express, Vite/dist fallback, WS-серверів.
- `security/headers.ts#L3-L41` — CSP та HTTP-заголовки безпеки.
- `security/authRouter.ts#L219-L230` — усі auth-ендпоїнти.
- `security/clientAuth.ts` — in-memory Bearer token та CSRF header.
- `security/session.ts` — `pinta_sid` HMAC-SHA256 та in-memory revoked sessions.
- `api/index.ts#L254-L286` — in-memory стан FOP-3/staff та `apiPrefixes`.
- `api/index.ts#L302-L348` — ланцюг middleware та підключення роутерів.
- `api/index.ts#L680-L3163` — повний набір ERP, FOP-3, Staff, Discounts, Vault та Catalog маршрутів.
- `api/documentVault.ts#L1734` — використання `gemini-2.5-flash` для OCR.
- `api/pumbGateway.ts` — тестовий шлюз ПУМБ, HMAC-SHA256, `MAX_STORED_INTENTS = 200`.
- `api/simsales.ts#L138-L406` — маршрути симулятора продажів та PUMB test API.
- `api/teamChat.ts#L872-L1099` — TeamChat REST + `/ws/team-chat`.
- `api/telegramMtproto.ts#L1834-L2212` — Telegram MTProto REST + `/ws/telegram`.
- `api/telegramSessionStore.ts` — AES-256-GCM сховище сесій Telegram.
- `db/erpDb.ts`, `db/documentVaultDb.ts`, `db/uploadCatalog.ts` — схема PostgreSQL.
- `db/catalogParser.test.ts#L52-L57` — причина єдиного проваленого тесту.
- `src/main.tsx#L8-L40` — lazy-завантаження `/simsales`.
- `src/App.tsx#L401-L413`, `#L735-L797` — гідратація сесії, `Ctrl+K`, `handleLogin`.
- `src/data/employeesData.ts#L9-L172` — визначення 5 класів RBAC.
- `src/utils/posQuickProducts.ts#L1-L160` — логіка швидких товарів POS.
- `src/utils/discountLogic.ts#L15-L395` — логіка дисконтної системи та перевірка `canManageDiscounts`.
- `src/screens/PosScreen.tsx#L96-L220` — вкладка «Швидкі товари» за замовчуванням та налаштування.
- `src/simsales/ShiftReportTab.tsx#L60-L107` — live X-звіт / закриття Z-звіту в симуляторі.

---

## 18. Реєстр важливих і неповоротних дій та підтверджень

Усі критичні, фінансові, фіскальні, облікові та деструктивні дії в застосунку захищені єдиним внутрішнім модальним вікном підтвердження `ConfirmDialog` (`src/components/ConfirmDialog.tsx` — хук `useConfirm()`, провайдер `ConfirmProvider`, без `window.confirm` / `window.alert`). Режим **fail-closed**: якщо підтвердження не отримано або модалку закрито клавішею `Escape` / кліком по фону, операція скасовується.

Для особливо чутливих неповоротних операцій увімкнено:
- індикатор **«Неповоротна дія»** (`irreversible: true`),
- обов’язковий чекбокс усвідомленого підтвердження (`requireAckCheckbox: true`),
- блок ключових параметрів операції (`details`: суми, точки, документи, користувач, хеш SHA-256).

### 18.1 Повний перелік захищених дій

| № | Модуль / Екран | Дія | Тип ризику | Тон | Неповоротна | Чекбокс | Файл реалізації |
| :---: | :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| 1 | Каса (POS) | Проведення чеку та запис оплати | Фіскальна / фінансова | `primary` | Так | Ні | `src/screens/PosScreen.tsx` |
| 2 | Каса (POS) | Закриття зміни та формування WORM Z-звіту (5 років) | Фіскальна (WORM) | `danger` | Так | Так | `src/screens/PosScreen.tsx` |
| 3 | Каса (POS) | Експорт фіскальних чеків у 1С (CSV) | Облік / експорт | `warning` | Ні | Ні | `src/screens/PosScreen.tsx` |
| 4 | Фінанси → Z-звіти | 3-стороння звірка Z-звіту з випискою IBAN (вкл. розбіжність) | Фінансовий контроль | `warning` / `danger` | Так | При розбіжності | `src/components/fop3/ZReportsReconciliationTab.tsx` |
| 5 | Фінанси → Форма № 496 | Верифікація первинної накладної (Форма № 496) | Податковий облік | `warning` | Так | Так | `src/components/fop3/Form496RegistryTab.tsx` + `src/App.tsx` |
| 6 | Фінанси → Форма № 496 | Затвердження акта технологічних втрат пива (`≤3%` / `>3%`) | Списання / податки | `warning` / `danger` | Так | Якщо `> 3%` | `src/components/fop3/Form496RegistryTab.tsx` |
| 7 | Фінанси → Податки і аудит | Зміна системи оподаткування ФОП | Податковий режим | `warning` / `danger` | Ні | Так | `src/components/fop3/TaxComplianceAuditTab.tsx` |
| 8 | Фінанси → Податки і аудит | Перемикання звільнення від ЄСВ | Податковий розрахунок | `warning` | Ні | Ні | `src/components/fop3/TaxComplianceAuditTab.tsx` |
| 9 | Фінанси → Операції | Експорт фінансових операцій у 1С | Облік / експорт | `warning` | Ні | Ні | `src/screens/FinanceScreen.tsx` |
| 10 | Е-Архів (WORM) | Верифікація документа в архіві (з прев’ю SHA-256) | Аудит / WORM | `warning` | Так | Так | `src/screens/VaultScreen.tsx` |
| 11 | Деталі замовлення | Зміна статусу оплати (`не оплачено → оплачено` / `оплачено → не оплачено`) | Фінансова | `warning` / `danger` | При знятті оплати | Ні | `src/screens/OrderDetailScreen.tsx` |
| 12 | Деталі замовлення | Переведення замовлення у «Брак» | Операційна | `warning` | Ні | Ні | `src/screens/OrderDetailScreen.tsx` |
| 13 | Деталі замовлення | Скасування замовлення | Операційна / фінансова | `danger` | Так | Ні | `src/screens/OrderDetailScreen.tsx` |
| 14 | Склад | Оприбуткування товару (прибуткова накладна) | Залишки / облік | `primary` | Так | Ні | `src/screens/WarehouseScreen.tsx` |
| 15 | Склад | Коригування інвентаризаційних залишків (з дельтою) | Залишки / ревізія | `warning` | Так | Ні | `src/screens/WarehouseScreen.tsx` |
| 16 | Склад | Завершення відвантаження (склад → точка) | Перенесення залишків | `warning` | Так | Ні | `src/screens/WarehouseScreen.tsx` |
| 17 | Переміщення між точками | Приймання переміщення (`received`: списання/зарахування залишків + WORM архів) | Товарний облік / WORM | `warning` | Так | Ні | `src/App.tsx` |
| 18 | Переміщення між точками | Верифікація переміщення бухгалтером (Форма № 496, канбан і таблиця) | Податковий облік | `warning` | Так | Так | `src/App.tsx` |
| 19 | Дисконтна система | Видалення торгової точки з програми лояльності | Конфігурація / видалення | `danger` | Так | Ні | `src/screens/DiscountsScreen.tsx` |
| 20 | Дисконтна система | Видалення правила знижки | Конфігурація / видалення | `danger` | Так | Ні | `src/screens/DiscountsScreen.tsx` |
| 21 | Дисконтна система | Видалення дисконтної картки клієнта | Клієнтські дані / видалення | `danger` | Так | Ні | `src/screens/DiscountsScreen.tsx` |
| 22 | Дисконтна система | Деактивація активної дисконтної картки | Клієнтський сервіс | `warning` | Ні | Ні | `src/screens/DiscountsScreen.tsx` |
| 23 | Персонал і KPI | Створення або зміна профілю співробітника (роль/ставка) | HR / RBAC / ЗП | `warning` | Ні | Ні | `src/screens/StaffScreen.tsx` |
| 24 | Персонал і KPI | Оновлення місячного плану продажів (перерахунок бонусів KPI) | Мотивація / ЗП | `warning` | Ні | Ні | `src/screens/StaffScreen.tsx` |
| 25 | Персонал і KPI | Ручне додавання запису каси зміни співробітника | Розрахунок ЗП | `warning` | Ні | Ні | `src/screens/StaffScreen.tsx` |
| 26 | Чати (Telegram) | Відключення Telegram-акаунта | Сесія інтеграції | `warning` | Так | Ні | `src/screens/ChatsScreen.tsx` |
| 27 | Чати (Telegram) | Видалення повідомлення в Telegram | Зовнішня комунікація | `danger` | Так | Ні | `src/screens/ChatsScreen.tsx` |
| 28 | Налаштування → RBAC | Зміна прав доступу класу ролей до модуля | Безпека / RBAC | `warning` | Ні | Ні | `src/screens/SettingsScreen.tsx` |
| 29 | Налаштування | Повне скидання операційних даних ERP (лише Власник) | Масове видалення БД | `danger` | Так | Так | `src/screens/SettingsScreen.tsx` |
| 30 | Канбан (4 дошки) | Перетягування картки на «Кошик» або кнопка видалення на картці | Soft-delete | `danger` | Ні (у Кошик) | Ні | `OrdersScreen`, `TasksScreen`, `TransfersScreen`, `WarehouseScreen`, `src/App.tsx` |
| 31 | Кошик | Остаточне видалення одного елемента | Безповоротне видалення | `danger` | Так | Ні | `src/screens/ClientsAndCatalogScreens.tsx`, `src/App.tsx` |
| 32 | Кошик | Повне очищення Кошика | Масове безповоротне видалення | `danger` | Так | Так | `src/screens/ClientsAndCatalogScreens.tsx`, `src/App.tsx` |
| 33 | Сесія ERP | Вихід з облікового запису | Сесія | `warning` | Ні | Ні | `src/App.tsx` |
| 34 | Симулятор `/simsales` | Закриття поточної зміни (Z-звіт) та запуск наступної зміни | Симуляція зміни | `danger` / `warning` | Закриття — так | Ні | `src/simsales/SimSalesPage.tsx` |

### 18.2 Видалення карток із канбану перетягуванням на «Кошик»

Реалізовано спільну drop-зону `src/utils/trashDropZone.ts`, прив’язану до закріпленої кнопки **«Кошик»** у нижній панелі навігації (`src/components/Sidebar.tsx`, `data-testid="sidebar-trash-dropzone"`):

- Підтримуються всі 4 канбан-дошки: **Замовлення** (`OrdersScreen`), **Задачі** (`TasksScreen`), **Переміщення** (`TransfersScreen`, для бухгалтера в режимі read-only видалення заблоковане), **Відвантаження** (`WarehouseScreen`).
- Під час перетягування картки над кнопкою «Кошик» вона підсвічується червоним індикатором із підказкою «Відпустіть у Кошик».
- При відпусканні на «Кошик» картка **повертається у свою вихідну колонку**, доки користувач не підтвердить дію в `ConfirmDialog`.
- На кожній картці також додано пряму кнопку видалення (`Trash2`, із `data-no-dnd="true"` та `stopPropagation`), щоб можна було видаляти без drag-and-drop.
- Видалення працює як **soft-delete** у `TrashScreen` (`localStorage` ключ `pinta_trash_items_v1`) з живим лічильником на іконці «Кошик» у сайдбарі. У розділі **Кошик** доступні: **Відновити**, **Назавжди** (з підтвердженням) та **Очистити кошик** (з підтвердженням і чекбоксом).
- Для верифікованих бухгалтером переміщень (Форма № 496) діалог видалення показує додаткове попередження.

