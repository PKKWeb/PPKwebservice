import type {
  DocTreeNode,
  KnowledgeObject,
  KnowledgeRelation,
  ObjectTypeDef,
  RelationTypeDef,
} from '../types.ts';

export const OBJECT_TYPE_DEFS: ObjectTypeDef[] = [
  {
    id: 'module',
    label: 'Модуль',
    labelPlural: 'Модулі',
    color: '#8B6BFF',
    description: 'Архітектурні підсистеми POS/ERP «Пивна Кают Компанія».',
  },
  {
    id: 'screen',
    label: 'Екран',
    labelPlural: 'Екрани',
    color: '#3B9EFF',
    description: 'Користувацькі екрани та інтерфейси SPA.',
  },
  {
    id: 'component',
    label: 'Компонент',
    labelPlural: 'Компоненти',
    color: '#5CC9F5',
    description: 'Ключові повторно використовувані модулі та сервіси.',
  },
  {
    id: 'endpoint',
    label: 'API-ендпоїнт',
    labelPlural: 'API-ендпоїнти',
    color: '#2CC79B',
    description: 'HTTP REST та WebSocket маршрути сервера Express.',
  },
  {
    id: 'table',
    label: 'Таблиця БД',
    labelPlural: 'Таблиці БД',
    color: '#F59E0B',
    description: 'Схеми PostgreSQL та in-memory структури даних.',
  },
  {
    id: 'entity',
    label: 'Сутність',
    labelPlural: 'Доменні сутності',
    color: '#EC6FA8',
    description: 'Ключові бізнес-сутності та контракти TypeScript.',
  },
  {
    id: 'process',
    label: 'Процес',
    labelPlural: 'Бізнес-процеси',
    color: '#A995FF',
    description: 'Покрокові сценарії роботи та життєві цикли.',
  },
  {
    id: 'integration',
    label: 'Інтеграція',
    labelPlural: 'Зовнішні інтеграції',
    color: '#F97316',
    description: 'Зовнішні сервіси, протоколи та платіжні шлюзи.',
  },
  {
    id: 'role',
    label: 'Роль / RBAC',
    labelPlural: 'Ролі та права',
    color: '#10B981',
    description: 'Класи співробітників та правила розмежування доступу.',
  },
  {
    id: 'adr',
    label: 'Рішення (ADR)',
    labelPlural: 'Архітектурні рішення',
    color: '#C084FC',
    description: 'Зафіксовані технічні рішення та компроміси.',
  },
  {
    id: 'runbook',
    label: 'Інструкція',
    labelPlural: 'Runbooks & Ops',
    color: '#EF4444',
    description: 'Експлуатація, конфігурація оточення та деплой.',
  },
  {
    id: 'glossary',
    label: 'Термін',
    labelPlural: 'Глосарій',
    color: '#94A3B8',
    description: 'Словник предметної області пивного роздрібу та ФОП-3.',
  },
  {
    id: 'test_suite',
    label: 'Тести',
    labelPlural: 'Тестові набори',
    color: '#84CC16',
    description: 'Автоматизовані тести та фактичний статус проходження.',
  },
];

export const RELATION_TYPE_DEFS: RelationTypeDef[] = [
  { id: 'contains', label: 'містить', inverseLabel: 'входить до', description: 'Ієрархічне включення модуля або документа.' },
  { id: 'calls', label: 'викликає', inverseLabel: 'викликається з', description: 'Прямий виклик API або сервісу.' },
  { id: 'reads', label: 'читає', inverseLabel: 'читається', description: 'Отримання даних зі сховища або таблиці.' },
  { id: 'writes', label: 'записує', inverseLabel: 'оновлюється', description: 'Зміна або збереження даних.' },
  { id: 'renders', label: 'відображає', inverseLabel: 'рендериться в', description: 'UI-рендеринг екрана або компонента.' },
  { id: 'depends_on', label: 'залежить від', inverseLabel: 'потрібен для', description: 'Технічна або логічна залежність.' },
  { id: 'governed_by', label: 'регулюється', inverseLabel: 'регулює', description: 'Регламентується політикою, ADR або роллю.' },
  { id: 'authorized_by', label: 'авторизується через', inverseLabel: 'авторизує', description: 'Механізм перевірки доступу.' },
  { id: 'integrates_with', label: 'інтегрується з', inverseLabel: 'інтегрований у', description: 'Зв’язок із зовнішнім сервісом.' },
  { id: 'documented_by', label: 'документується в', inverseLabel: 'документує', description: 'Посилання на інструкцію або довідку.' },
  { id: 'verified_by', label: 'перевіряється тестами', inverseLabel: 'перевіряє', description: 'Покриття автотестами.' },
  { id: 'replaces', label: 'замінює', inverseLabel: 'замінено на', description: 'Оновлення або витіснення підходу.' },
  { id: 'related_to', label: 'пов’язаний з', inverseLabel: 'пов’язаний з', description: 'Смисловий зв’язок між об’єктами.' },
];

const AUDIT_DATE = '2026-12-20';

export const KNOWLEDGE_OBJECTS: KnowledgeObject[] = [
  {
    id: 'overview',
    slug: 'overview',
    title: 'Огляд POS/ERP «Пивна Кают Компанія»',
    summary: 'Зведена карта системи, технологічний стек, результати аудиту 133 файлів та чесні обмеження поточного стану.',
    objectType: 'module',
    module: 'core',
    status: 'verified',
    owner: 'Архітектура системи',
    visibility: 'internal',
    aliases: ['головна', 'home', 'огляд системи', 'pos erp'],
    tags: ['overview', 'architecture', 'audit'],
    sourceRefs: ['package.json#L1-L54', 'server.ts#L1-L50', 'CODEBASE_DOCUMENTATION.md#L1-L30'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Призначення системи

**«Пивна Кают Компанія»** (Одеса) — внутрішня POS/ERP-система мережі роздрібних пивних магазинів («Центр», «Таїрова», «Привоз») та головного складу.

> [!INFO] Джерело правди
> Усі сторінки цієї бази знань побудовані за результатами первинного аудиту кодової бази (\`CODEBASE_DOCUMENTATION.md\`). Жодні секрети, токени або паролі не включені.

## Фактичний масштаб кодової бази

| Показник | Значення |
| :--- | :--- |
| Всього файлів (без \`node_modules\`, \`dist\`) | **133** (122 текстових / 71 709 рядків) |
| Стан Git | Не ініціалізовано (commit SHA недоступний) |
| REST API + WS | 50 HTTP-маршрутів + 2 WebSocket-канали |
| Автотести | 92 тести: **91 успішний**, **1 провалений** (див. [[tests-audit]]) |

## Основні підсистеми

- [[architecture|Архітектура та потоки даних]] — як пов’язані React SPA, Express, PostgreSQL і R2.
- [[pos-screen|Каса POS]] та [[pos-quick-products|Швидкі товари]] — щоденна робота касира.
- [[discount-system|Дисконтна система]] — картки, штрихкоди, телефони, таргетування на категорії пива.
- [[fop3-finance|ФОП-3 і фінанси]] — Z-звіти, податковий облік та акти техвтрат.
- [[document-vault|Е-Архів документів (R2)]] — S3-сумісне сховище, OCR та пакет для ДПС.
- [[auth-security|Безпека, сесії та RBAC]] — \`pinta_sid\`, \`scrypt\`, 5 класів доступу.
- [[telegram-chats|Чати колективу та Telegram MTProto]] — двоканальна комунікація в реальному часі.
- [[simsales-pumb|Симулятор змін /simsales і тест ПУМБ]] — тестове середовище еквайрингу.`,
  },
  {
    id: 'architecture',
    slug: 'architecture',
    title: 'Архітектура системи (As-Implemented)',
    summary: 'Монорепозиторний full-stack застосунок: React 19 + Vite 8 + Express 4 + PostgreSQL + Cloudflare R2 + WebSockets.',
    objectType: 'module',
    module: 'core',
    status: 'verified',
    owner: 'Архітектура системи',
    visibility: 'internal',
    aliases: ['архітектура', 'stack', 'стек', 'server.ts'],
    tags: ['architecture', 'express', 'react', 'vite'],
    sourceRefs: ['server.ts#L1-L50', 'api/index.ts#L250-L348', 'src/main.tsx#L1-L41'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Контур виконання

Запуск відбувається через \`server.ts\` на порту \`3000\`:

1. \`securityHeadersMiddleware\` додає CSP, \`X-Content-Type-Options: nosniff\`, \`Cross-Origin-Resource-Policy: same-origin\`.
2. \`apiApp\` (\`api/index.ts\`) монтує REST-роутери з префіксами \`/api\`, \`/ai\`, \`/auth\`, \`/assistant\`.
3. Для \`/docslib\` та \`/docslib/*\` сервер перевіряє сесію \`pinta_sid\` і виставляє \`X-Robots-Tag: noindex, nofollow\` та \`Cache-Control: private, no-store\`.
4. У dev-режимі підключається \`vite.middlewares\`, у production — статика \`dist/\`.
5. Паралельно піднімаються два WebSocket-сервери: \`/ws/team-chat\` та \`/ws/telegram\`.

## Ключові точки входу

| Шлях | Компонент | Авторизація |
| :--- | :--- | :--- |
| \`/\` | \`src/App.tsx\` | Екран входу \`LoginScreen\`, далі сесія POS |
| \`/simsales\` | \`src/simsales/SimSalesPage.tsx\` (lazy) | Публічний симулятор змін |
| \`/docslib/*\` | \`src/docslib/DocsLibApp.tsx\` (lazy) | **Обов’язкова серверна сесія POS** |

> [!WARNING] Чого НЕМАЄ в поточному репозиторії
> Зовнішнього **Go Auth Core** немає. Уся автентифікація працює всередині Node.js/Express (\`security/\`).`,
  },
  {
    id: 'frontend-core',
    slug: 'frontend-core',
    title: 'Frontend-оболонка (React 19 SPA)',
    summary: 'Структура src/App.tsx, гідратація сесії, маршрутизація 17 екранів за RBAC, глобальний пошук Ctrl+K та теми.',
    objectType: 'component',
    module: 'frontend',
    status: 'verified',
    owner: 'Frontend команда',
    visibility: 'internal',
    aliases: ['frontend', 'App.tsx', 'SPA', 'React'],
    tags: ['frontend', 'react', 'tailwind', 'ui'],
    sourceRefs: ['src/App.tsx#L176-L255', 'src/App.tsx#L401-L413', 'src/App.tsx#L734-L797'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Основні відповідальності \`src/App.tsx\`

- Гідратація серверної сесії через \`fetchAuthSession()\` при старті застосунку.
- Відображення \`LoginScreen\` для неавторизованих користувачів із підтримкою безпечного повернення \`?next=/docslib...\`.
- Фільтрація бокового меню за масивом \`allowedScreens\` поточного класу співробітника ([[rbac-roles]]).
- Глобальний пошук \`Ctrl+K\` / \`Cmd+K\` через \`GlobalSearchModal\`.
- Управління темою (світла / темна) з синхронізацією класу \`dark\` на \`document.documentElement\`.

## Ключові модулі UI

- [[pos-screen|Каса POS]] (\`PosScreen.tsx\`)
- [[discount-system|Дисконтна система]] (\`DiscountsScreen.tsx\`)
- [[fop3-finance|Фінанси та ФОП-3]] (\`FinanceScreen.tsx\` + \`components/fop3/*\`)
- [[document-vault|Е-Архів]] (\`VaultScreen.tsx\`)
- [[telegram-chats|Чати]] (\`ChatsScreen.tsx\`)
- [[ai-assistant|ШІ-Асистент]] (\`AssistantScreen.tsx\`)`,
  },
  {
    id: 'backend-api',
    slug: 'backend-api',
    title: 'Backend API та сервіси (Express 4)',
    summary: 'Каталог 50 REST-маршрутів у api/index.ts та дочірніх роутерах, захист запитів і відомі винятки.',
    objectType: 'endpoint',
    module: 'backend',
    status: 'verified',
    owner: 'Backend команда',
    visibility: 'restricted',
    allowedRoles: ['owner', 'manager', 'accountant'],
    aliases: ['API', 'REST', 'endpoints', 'express'],
    tags: ['backend', 'api', 'express', 'rest'],
    sourceRefs: ['api/index.ts#L286-L348', 'api/index.ts#L680-L3163', 'security/authRouter.ts#L219-L230'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Middleware-конвеєр

Кожен запит до \`/api\`, \`/ai\`, \`/auth\`, \`/assistant\` проходить:
1. \`securityHeadersMiddleware\`
2. Ліміт розміру payload (за замовчуванням компактний, \`35mb\` лише для \`POST /api/vault/upload\`)
3. \`requireJsonContentType\`
4. \`validateOriginAndCsrf\` (виняток: HMAC-підписані callback-и ПУМБ/термінала)
5. \`prototypePollutionGuard\`

## Групи маршрутів

| Префікс | Кількість | Авторизація |
| :--- | :---: | :--- |
| \`/api/auth/*\` | 6 (+aliases) | Публічні login/setup/logout, інші — session |
| \`/api/erp/*\` | 29 | \`requireAuthSession\` + перевірка ролі |
| \`/api/vault/*\` | 13 | \`requireAuthSession\` (крім \`/objects/:token\`, який перевіряє signed token) |
| \`/api/catalog/*\` | 3 | \`/status\` публічний, інші — \`requireAuthSession\` |
| \`/api/team-chat/*\` | 6 | \`requireAuthSession\` |
| \`/api/telegram/*\` | 14 | \`requireAuthSession\` + scope RBAC |
| \`/api/docs/*\` | 10 | \`requireAuthSession\` + ACL + \`noindex/no-store\` |
| \`/api/simsales/*\`, \`/api/payments/pumb/test/*\` | 5 | **Без \`requireAuthSession\`** ([[auth-security]]) |`,
  },
  {
    id: 'database-schema',
    slug: 'database-schema',
    title: 'База даних PostgreSQL та In-Memory стан',
    summary: 'Повна схема таблиць public.*, зовнішні ключі та чесний перелік даних, які досі живуть лише в пам’яті сервера.',
    objectType: 'table',
    module: 'database',
    status: 'verified',
    owner: 'Backend команда',
    visibility: 'restricted',
    allowedRoles: ['owner', 'manager', 'accountant'],
    aliases: ['база даних', 'postgresql', 'sql', 'схема бд', 'in-memory'],
    tags: ['database', 'postgresql', 'schema'],
    sourceRefs: ['db/erpDb.ts', 'db/documentVaultDb.ts', 'db/uploadCatalog.ts', 'api/index.ts#L254-L265'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Таблиці PostgreSQL

| Модуль | Таблиці |
| :--- | :--- |
| \`db/uploadCatalog.ts\` | \`public.catalog_products\` |
| \`db/erpDb.ts\` | \`erp_outlets\`, \`erp_employees\`, \`erp_shifts\`, \`erp_receipts\`, \`erp_receipt_items\`, \`erp_transactions\`, \`erp_activity_logs\`, \`discount_outlets\`, \`discount_rules\`, \`discount_cards\` |
| \`db/documentVaultDb.ts\` | \`company_documents\` (GIN FTS), \`document_entity_links\`, \`document_versions\`, \`document_audit_log\` |
| \`api/teamChat.ts\` | \`erp_team_channels\`, \`erp_team_messages\`, \`erp_team_channel_reads\` |
| \`api/telegramSessionStore.ts\` | \`erp_telegram_sessions\` (AES-256-GCM) |

> [!WARNING] Дані, які НЕ зберігаються в PostgreSQL
> - FOP-3 конфіг, Z-звіти (\`SEED_Z_REPORTS\`), акти техвтрат, плани продажів та зміни касирів живуть лише в оперативній пам’яті \`api/index.ts#L254-L264\`.
> - Відкликані сесії (\`MAX_REVOKED_SESSIONS = 10000\`) зберігаються у пам’яті процесу.
> - Платіжні інтенти ПУМБ (\`MAX_STORED_INTENTS = 200\`) — у пам’яті процесу.
> - Швидкі товари POS зберігаються в браузерному \`localStorage\` (\`pinta_pos_quick_products_v1\`).`,
  },
  {
    id: 'auth-security',
    slug: 'auth-security',
    title: 'Авторизація, сесії та безпека',
    summary: 'HttpOnly cookie pinta_sid, in-memory Bearer token, scrypt-паролі, CSRF/Origin Guard та виявлені під час аудиту прогалини.',
    objectType: 'module',
    module: 'security',
    status: 'verified',
    owner: 'Безпека системи',
    visibility: 'restricted',
    allowedRoles: ['owner', 'manager', 'accountant'],
    aliases: ['безпека', 'security', 'auth', 'pinta_sid', 'scrypt', 'csrf'],
    tags: ['security', 'auth', 'session', 'csrf'],
    sourceRefs: ['security/session.ts', 'security/headers.ts#L3-L41', 'security/clientAuth.ts', 'security/authRouter.ts#L219-L230'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Механізм сесій

- **Cookie:** \`pinta_sid\` (\`HttpOnly\`), підписаний \`HMAC-SHA256\`.
- **Ключ підпису:** \`AUTH_SESSION_SECRET\` (від 32 символів). Якщо змінна не задана, генерується випадковий ключ на час роботи процесу — усі сесії скидаються після рестарту.
- **Клієнтський токен:** \`security/clientAuth.ts\` зберігає \`inMemoryAccessToken\` **виключно в JS-пам’яті** (ніколи в \`localStorage\`) для коректної роботи в iframe.
- **Паролі:** \`scrypt\` із унікальною сіллю (\`security/password.ts\`).
- **Заголовки:** \`Content-Security-Policy\`, \`X-Content-Type-Options: nosniff\`, \`Cross-Origin-Resource-Policy: same-origin\`, а для \`/docslib\` та \`/api/docs/*\` — \`X-Robots-Tag: noindex, nofollow\` і \`Cache-Control: private, no-store\`.

## Виявлені обмеження та ризики

1. **Демо-режим входу:** якщо \`passwordRequired === false\`, \`LoginScreen\` дозволяє вхід у 1 клік без пароля.
2. **Публічні маршрути симулятора:** \`/api/simsales/*\` та \`/api/payments/pumb/test/*\` не мають \`requireAuthSession\`.
3. **Revocation list:** \`revokedSessions\` тримається лише в пам’яті сервера.`,
  },
  {
    id: 'rbac-roles',
    slug: 'rbac-roles',
    title: 'Ролі користувачів та RBAC',
    summary: '5 класів співробітників (owner, manager, warehouse_keeper, cashier, accountant), їхні доступні екрани та ACL у /docslib.',
    objectType: 'role',
    module: 'security',
    status: 'verified',
    owner: 'Безпека системи',
    visibility: 'internal',
    aliases: ['ролі', 'rbac', 'доступ', 'права', 'cashier', 'owner'],
    tags: ['rbac', 'roles', 'permissions'],
    sourceRefs: ['src/data/employeesData.ts#L9-L172', 'src/utils/discountLogic.ts#L34-L36'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Матриця 5 ролей системи

| Роль (\`classId\`) | Екранів | Основний фокус | Доступ до \`restricted\` у \`/docslib\` |
| :--- | :---: | :--- | :---: |
| \`owner\` (Власник) | 17 | Повний податковий і управлінський контроль | Так |
| \`manager\` (Керівник) | 14 | Операційне керування, дисконти, P&L точок | Так |
| \`accountant\` (Бухгалтер) | 11 | ФОП-3, 3-стороння звірка, Е-Архів | Так |
| \`warehouse_keeper\` (Комірник) | 9 | Склад, прийом, відвантаження, переміщення | Ні |
| \`cashier\` (Касир) | 8 | Лише власна точка \`assignedOutlet\` у POS | Ні |

## Критичні перевірки прав

- Управління дисконтними точками, правилами та картками (\`canManageDiscounts\`) — **тільки \`owner\` і \`manager\`**.
- Касир заблокований на своїй торговій точці (\`resolvePosOutletForUser\`).
- Власник має доступ до всіх 5 Telegram-скоупів; касир — лише до власного.`,
  },
  {
    id: 'pos-screen',
    slug: 'pos-screen',
    title: 'Каса POS (PosScreen)',
    summary: 'Основний екран продажу розливного/пляшкового пива та снеків із головною вкладкою «Швидкі товари», дисконтом та Z-звітами.',
    objectType: 'screen',
    module: 'pos',
    status: 'verified',
    owner: 'Команда POS',
    visibility: 'internal',
    aliases: ['каса', 'pos', 'продаж', 'чек', 'PosScreen'],
    tags: ['pos', 'retail', 'screen'],
    sourceRefs: ['src/screens/PosScreen.tsx#L96-L220'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Ключові можливості

- **Головна вкладка за замовчуванням:** [[pos-quick-products|«Швидкі товари»]] — перша позиція у \`POS_CATEGORIES\`.
- **Кнопка налаштування** у правій частині верхньої панелі \`main\` відкриває модальне вікно відбору й сортування швидких товарів для обраної точки.
- **Фільтрація за 6 категоріями:** \`Пиво розливне\`, \`Пиво пляшкове\`, \`Риба\`, \`М’ясні снеки\`, \`Горіхи та сухарики\`, \`Чипси\`.
- **Вибір літражу / ваги** через bottom-sheet (для розливного та вагових снеків).
- **Дисконт у кошику:** пошук за номером картки, штрихкодом або телефоном гостя ([[discount-system]]).
- **Оплата:** \`Готівка\` або \`Картка\` → \`POST /api/erp/pos/sale\`.
- **Закриття зміни:** формування Z-звіту (\`POST /api/erp/z-reports\`) та експорт чеків у CSV для 1С.

> [!NOTE] X-звіт
> Окремого backend-ендпоїнту для X-звіту у POS зараз немає. Живий X-звіт реалізований лише у симуляторі [[simsales-pumb|/simsales]] (\`ShiftReportTab.tsx\`).`,
  },
  {
    id: 'pos-quick-products',
    slug: 'pos-quick-products',
    title: 'Швидкі товари на касі POS',
    summary: 'Per-outlet набір обраних товарів, що відкривається головним у розділі «Каса», зі збереженням у localStorage.',
    objectType: 'process',
    module: 'pos',
    status: 'verified',
    owner: 'Команда POS',
    visibility: 'internal',
    aliases: ['швидкі товари', 'quick products', 'pinta_pos_quick_products_v1'],
    tags: ['pos', 'quick-products', 'localStorage'],
    sourceRefs: ['src/utils/posQuickProducts.ts#L1-L160', 'src/screens/PosScreen.tsx#L136-L218'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Поведінка

1. При першому відкритті точки, якщо набір ще не збережений, \`getDefaultQuickProductIds\` формує **6 дефолтних позицій** (пріоритет: 2 розливного пива + по 1 з інших категорій).
2. Налаштування зберігаються під ключем \`pinta_pos_quick_products_v1\` окремо для кожної точки (\`Точка «Центр»\`, \`«Таїрова»\`, \`«Привоз»\`).
3. У модалці налаштувань можна додавати/прибирати позиції, змінювати порядок (\`moveQuickProductId\`) та скидати на дефолт.
4. Логіка покрита модульним тестом \`src/utils/posQuickProducts.test.ts\`.

> [!WARNING] Обмеження синхронізації
> Оскільки збереження працює через браузерний \`localStorage\`, набір швидких товарів не синхронізується автоматично між різними касовими пристроями.`,
  },
  {
    id: 'discount-system',
    slug: 'discount-system',
    title: 'Дисконтна система',
    summary: 'Дисконт за картками, штрихкодами та телефоном з таргетуванням на вибрані категорії товарів (у т.ч. розливне пиво) по точках.',
    objectType: 'module',
    module: 'discounts',
    status: 'verified',
    owner: 'Команда POS',
    visibility: 'internal',
    aliases: ['дисконт', 'знижки', 'картки', 'штрихкод', 'discount'],
    tags: ['discounts', 'loyalty', 'pos', 'rbac'],
    sourceRefs: ['src/utils/discountLogic.ts#L15-L395', 'src/screens/DiscountsScreen.tsx', 'api/index.ts#L1810-L2428'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Основні сутності

- \`DiscountOutletConfig\` — список точок, підключених до дисконтної програми (\`discount_outlets\`).
- \`OutletDiscountRule\` — правило знижки (% знижки, вибрані категорії на кшталт \`Пиво розливне\`, мінімальна сума чека, період дії, дозволені способи ідентифікації) (\`discount_rules\`).
- \`DiscountCardRecord\` — картка гостя: \`cardNumber\`, \`barcode\`, \`phone\`, статус \`active\` (\`discount_cards\`).

## Пошук та ідемпотентний розрахунок

1. \`lookupDiscountCard\` послідовно перевіряє нормалізований **номер картки**, **штрихкод** (≥ 6 цифр) та **телефон** (повний міжнародний або останні 9 цифр).
2. \`calculateCartDiscounts\` завжди рахує від базової ціни \`item.originalPrice ?? item.price\`, що гарантує ідемпотентність при повторному перерахунку кошика.
3. Якщо підходять кілька правил на одну категорію, застосовується правило з найбільшим \`discountPercent\`.

## Обмеження доступу

Керувати точками, правилами та картками можуть **виключно \`owner\` та \`manager\`** (\`canManageDiscounts\`).`,
  },
  {
    id: 'fop3-finance',
    slug: 'fop3-finance',
    title: 'Податковий та фінансовий контур ФОП-3',
    summary: 'Облік 5% ЄП + 1% ВЗ + 5% роздрібного акцизу, Z-звіти, Форма № 496 та акти техвтрат.',
    objectType: 'module',
    module: 'finance',
    status: 'needs_verification',
    owner: 'Бухгалтерія / Власник',
    visibility: 'restricted',
    allowedRoles: ['owner', 'manager', 'accountant'],
    aliases: ['фоп', 'податки', 'z-звіт', '496', 'акциз', 'fop3'],
    tags: ['finance', 'fop3', 'tax', 'z-report'],
    sourceRefs: ['ACCOUNTING_ARCHITECTURE_FOP3.md', 'api/index.ts#L870-L1155', 'src/components/fop3/ZReportsReconciliationTab.tsx'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Реалізовані компоненти

- \`GET /api/erp/fop3/state\`, \`PUT /api/erp/fop3/config\` — конфігурація ФОП.
- \`POST /api/erp/z-reports\`, \`POST /api/erp/z-reports/:id/reconcile\`, \`DELETE /api/erp/z-reports/:id\` — життєвий цикл Z-звітів.
- \`POST /api/erp/tech-loss/:id/approve\` — погодження актів техвтрат пива (норма ≤ 3% — керівник, понад — власник).
- UI-вкладки: \`ZReportsReconciliationTab\`, \`Form496RegistryTab\`, \`TaxComplianceAuditTab\`.

> [!WARNING] Статус: \`needs_verification\` для production
> 1. Усі записи \`serverZReports\`, \`serverFopConfig\` та \`serverTechLossActs\` зберігаються **в пам’яті сервера** (\`api/index.ts#L254-L264\`), не в PostgreSQL.
> 2. Пряма фіскалізація на сервер ДПС та накладання КЕП \`.p7s\` описані в \`ACCOUNTING_ARCHITECTURE_FOP3.md\`, але **ще не реалізовані в коді**.`,
  },
  {
    id: 'document-vault',
    slug: 'document-vault',
    title: 'Е-Архів документів та Cloudflare R2',
    summary: 'S3-сумісне файлове сховище Cloudflare R2, перевірка magic bytes, presigned URLs, OCR Gemini та PKZIP-пакет ДПС.',
    objectType: 'integration',
    module: 'vault',
    status: 'verified',
    owner: 'Backend команда',
    visibility: 'restricted',
    allowedRoles: ['owner', 'manager', 'accountant'],
    aliases: ['r2', 'vault', 's3', 'архів', 'дпс', 'pkzip', 'ocr'],
    tags: ['r2', 's3', 'vault', 'ocr', 'dps'],
    sourceRefs: ['api/documentVault.ts#L1-L2029', 'db/documentVaultDb.ts', 'api/index.ts#L2475-L3009'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Архітектура сховища

- **Клієнт:** \`@aws-sdk/client-s3\` із \`region: 'auto'\` і \`forcePathStyle: true\`.
- **Нормалізація endpoint:** якщо \`R2_ENDPOINT\` містить назву bucket у шляху, сервіс автоматично обрізає суфікс до origin.
- **Fallback:** при відсутності R2-креденшалів документи тимчасово кешуються в пам’яті (\`objectBuffers\`).
- **Метадані:** PostgreSQL таблиці \`company_documents\` (GIN FTS), \`document_entity_links\`, \`document_versions\`, \`document_audit_log\`.

## Захист файлів та функції

- **Magic-bytes перевірка:** блокує виконувані файли (EXE, ELF, \`#!\` скрипти) та вбудований HTML/script.
- **Presigned URLs:** час життя обмежено інтервалом \`60–300 сек\`.
- **OCR:** \`gemini-2.5-flash\` (\`api/documentVault.ts#L1734\`) із детермінованим XML/евристичним fallback.
- **Пакет для перевірки ДПС:** pure Node PKZIP-збірка через \`POST /api/vault/dps-bundle\`.`,
  },
  {
    id: 'telegram-chats',
    slug: 'telegram-chats',
    title: 'Командний чат та Telegram MTProto',
    summary: 'Внутрішні канали (/ws/team-chat) та 5 ізольованих скоупів Telegram GramJS (/ws/telegram) з AES-256-GCM сховищем сесій.',
    objectType: 'integration',
    module: 'chats',
    status: 'verified',
    owner: 'Backend команда',
    visibility: 'internal',
    aliases: ['telegram', 'mtproto', 'gramjs', 'чати', 'team chat'],
    tags: ['telegram', 'websocket', 'chat', 'mtproto'],
    sourceRefs: ['api/telegramMtproto.ts#L1834-L2212', 'api/telegramSessionStore.ts', 'api/teamChat.ts#L872-L1099'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## 5 ізольованих Telegram-скоупів

\`office\`, \`center\`, \`tairova\`, \`privoz\`, \`warehouse\`:
- Власник (\`owner\`) може перемикатися між усіма 5 скоупами.
- Касир та комірник можуть самостійно підключити/перепідключити **лише власний скоуп**.
- Сесійні рядки MTProto шифруються \`AES-256-GCM\` у \`public.erp_telegram_sessions\` (fallback: \`.data/telegram-sessions.json\` із правами \`0600\`).

## WebSocket-протоколи

- \`/ws/team-chat\` — Origin check + \`pinta_sid\`/Bearer; presence, typing та оновлення каналів.
- \`/ws/telegram\` — Origin check + \`pinta_sid\`/Bearer або \`?authToken=\` + \`resolveAuthorizedTelegramContext\`.`,
  },
  {
    id: 'ai-assistant',
    slug: 'ai-assistant',
    title: 'ШІ-Асистент (Gemini)',
    summary: 'Корпоративний помічник із живим контекстом ERP через Google Gemini SDK та захищеним server-side ключем.',
    objectType: 'integration',
    module: 'ai',
    status: 'verified',
    owner: 'Backend команда',
    visibility: 'internal',
    aliases: ['ai', 'gemini', 'асистент', 'assistant'],
    tags: ['ai', 'gemini', 'assistant'],
    sourceRefs: ['api/geminiConfig.ts', 'api/index.ts#L347-L677', 'src/screens/AssistantScreen.tsx'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Потік даних

- \`GET /api/ai/status\` — публічний індикатор доступності (без витоку ключа).
- \`GET /api/assistant/context\` — живий зріз контексту ERP для авторизованого працівника (вимагає право \`assistant\`).
- \`POST /api/assistant/chat\` — серверний проксі-запит до \`@google/genai\` з ключем \`GEMINI_API_KEY\`.`,
  },
  {
    id: 'simsales-pumb',
    slug: 'simsales-pumb',
    title: 'Симулятор /simsales і тестовий шлюз ПУМБ',
    summary: 'Ізольована точка входу для двоагентної симуляції змін, live X-звіту та TEST-only симулятора еквайрингу ПУМБ.',
    objectType: 'integration',
    module: 'simsales',
    status: 'needs_verification',
    owner: 'Команда POS',
    visibility: 'internal',
    aliases: ['simsales', 'пумб', 'pumb', 'еквайринг', 'термінал'],
    tags: ['simsales', 'pumb', 'test-only', 'x-report'],
    sourceRefs: ['api/simsales.ts#L138-L406', 'api/pumbGateway.ts', 'src/simsales/ShiftReportTab.tsx#L60-L107'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Важливе застереження

> [!WARNING] ЛИШЕ TEST-РЕЖИМ
> Шлюз \`api/pumbGateway.ts\` використовує \`DEFAULT_PUMB_TEST_SECRET\` і зберігає інтенти в пам’яті (\`MAX_STORED_INTENTS = 200\`). Це **не production-еквайринг банку ПУМБ**.

## Особливості

- Webhook-и \`/api/payments/pumb/callback\` та \`/api/payments/terminal/callback\` перевіряють \`HMAC-SHA256\` та 300-секундне вікно від replay-атак.
- Маршрути \`/api/simsales/*\` і \`/api/payments/pumb/test/*\` наразі **не вимагають \`requireAuthSession\`**.
- У \`ShiftReportTab.tsx\` показується живий **X-звіт** для активної зміни та фіксується **Z-звіт** із JSON-експортом.`,
  },
  {
    id: 'ops-env-deploy',
    slug: 'ops-env-deploy',
    title: 'Конфігурація оточення та деплой',
    summary: 'Повний перелік назв змінних оточення (без значень), npm-скрипти та зауваження щодо запуску server.ts.',
    objectType: 'runbook',
    module: 'ops',
    status: 'needs_verification',
    owner: 'DevOps / Власник',
    visibility: 'restricted',
    allowedRoles: ['owner', 'manager', 'accountant'],
    aliases: ['env', 'deploy', 'деплой', 'змінні оточення', 'runbook'],
    tags: ['ops', 'env', 'deployment'],
    sourceRefs: ['package.json#L6-L15', '.env.example', 'server.ts#L1-L50'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Назви змінних оточення (без значень!)

| Група | Ключі |
| :--- | :--- |
| База та сервер | \`PORT\`, \`NODE_ENV\`, \`APP_URL\`, \`DATABASE_URL\` |
| Безпека | \`AUTH_SESSION_SECRET\`, \`EMPLOYEE_PASSWORD_HASHES_JSON\` |
| Cloudflare R2 | \`R2_ENDPOINT\`, \`R2_ACCESS_KEY_ID\`, \`R2_SECRET_ACCESS_KEY\`, \`R2_BUCKET\` |
| Gemini ШІ | \`GEMINI_API_KEY\` |
| Telegram | \`TELEGRAM_API_ID\`, \`TELEGRAM_API_HASH\`, \`TELEGRAM_SESSION_ENCRYPTION_KEY\` |
| Платежі (TEST) | \`PUMB_CALLBACK_SECRET\` |

## Команди \`package.json\`

- \`npm run dev\` → \`tsx server.ts\`
- \`npm run build\` → \`vite build\`
- \`npm run lint\` → \`tsc --noEmit\`
- \`npm start\` → \`node server.ts\` *(для Node без type-stripping може знадобитись \`tsx\` — \`NEEDS-VERIFICATION\` на хостингу)*`,
  },
  {
    id: 'tests-audit',
    slug: 'tests-audit',
    title: 'Автоматизовані тести та якість коду',
    summary: 'Результати прогону 19 тестових файлів (91 pass / 1 fail) та причина помилки з відсутнім CSV-асетом.',
    objectType: 'test_suite',
    module: 'qa',
    status: 'needs_verification',
    owner: 'QA / Розробка',
    visibility: 'internal',
    aliases: ['тести', 'tests', 'qa', 'coverage'],
    tags: ['tests', 'qa', 'catalog'],
    sourceRefs: ['db/catalogParser.test.ts#L52-L57', 'CODEBASE_DOCUMENTATION.md#L14'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-BY-TEST',
    body: `## Підсумок запуску (\`npx tsx --test\`)

| Метрика | Значення |
| :--- | :---: |
| Тестових файлів | 19 |
| Всього тестів | **92** |
| Пройдено | **91** |
| Провалено | **1** |

## Єдиний провалений тест

- **Файл:** \`db/catalogParser.test.ts:52\`
- **Назва:** *Full 1000-row beer catalog CSV parses cleanly and generates valid PostgreSQL SQL*
- **Причина:** \`ENOENT\` — у робочому дереві відсутній файл \`public/assets/aistudio/beer_catalog_1000_c232edd7.csv\`.`,
  },
  {
    id: 'adr-docslib-security',
    slug: 'adr-docslib-security',
    title: 'ADR-001: Ізоляція та приватність бази знань /docslib',
    summary: 'Рішення публікувати інтерактивну документацію на тому ж origin під прихованим URL із fail-closed серверною авторизацією.',
    objectType: 'adr',
    module: 'security',
    status: 'verified',
    owner: 'Архітектура системи',
    visibility: 'internal',
    aliases: ['adr', 'docslib', 'приватна документація'],
    tags: ['adr', 'security', 'docslib'],
    sourceRefs: ['server.ts', 'api/docslib.ts', 'src/docslib/utils/safeReturnUrl.ts'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Контекст

Інтерактивна документація містить внутрішню архітектуру, перелік API, схем БД та відомих технічних обмежень. Вона не повинна індексуватись пошуковиками чи бути доступною анонімним користувачам.

## Рішення

1. Розміщувати під прихованим URL \`/docslib\` без додавання в головне меню POS.
2. Перевіряти сесію \`pinta_sid\` **на сервері** як для HTML-навігації (302-редирект на \`/?next=/docslib...\`), так і для кожного \`/api/docs/*\` (\`401\` анонімним, \`403\` при браку прав).
3. Виставляти заголовки \`X-Robots-Tag: noindex, nofollow\` та \`Cache-Control: private, no-store, no-cache, must-revalidate\`.
4. Фільтрувати \`restricted\` документи на сервері у дереві, пошуку, графі та зворотних посиланнях.
5. Рендерити Markdown безпечно через React-елементи (без \`dangerouslySetInnerHTML\`).`,
  },
  {
    id: 'glossary-terms',
    slug: 'glossary-terms',
    title: 'Глосарій предметної області',
    summary: 'Ключові терміни пивного роздрібу, ПРРО, ФОП-3 та внутрішньої архітектури.',
    objectType: 'glossary',
    module: 'core',
    status: 'verified',
    owner: 'Архітектура системи',
    visibility: 'internal',
    aliases: ['глосарій', 'терміни', 'словник'],
    tags: ['glossary', 'domain'],
    sourceRefs: ['ACCOUNTING_ARCHITECTURE_FOP3.md', 'CODEBASE_DOCUMENTATION.md'],
    updatedAt: AUDIT_DATE,
    lastVerifiedAt: AUDIT_DATE,
    evidenceLevel: 'VERIFIED-IN-CODE',
    body: `## Основні терміни

- **ПРРО** — програмний реєстратор розрахункових операцій.
- **Z-звіт** — фінальний фіскальний звіт зміни, що закриває зміну та фіксує підсумки дня.
- **X-звіт** — проміжний звіт без обнулення зміни (зараз реалізований лише у [[simsales-pumb|/simsales]]).
- **Форма № 496** — облік товарних запасів для ФОП за Наказом Мінфіну № 496.
- **WORM** — *Write-Once-Read-Many*, політика незмінного зберігання архівних файлів.
- **MTProto** — протокол Telegram, який використовується через GramJS для робочих чатів.
- **ACL** — контроль доступу на рівні окремого об’єкта документації (\`internal\` / \`restricted\`).
- **\`pinta_sid\`** — HttpOnly cookie підписаної сесії співробітника.`,
  },
];

export const KNOWLEDGE_RELATIONS: KnowledgeRelation[] = [
  { id: 'r1', sourceId: 'overview', targetId: 'architecture', type: 'contains' },
  { id: 'r2', sourceId: 'overview', targetId: 'pos-screen', type: 'contains' },
  { id: 'r3', sourceId: 'overview', targetId: 'discount-system', type: 'contains' },
  { id: 'r4', sourceId: 'overview', targetId: 'fop3-finance', type: 'contains' },
  { id: 'r5', sourceId: 'overview', targetId: 'document-vault', type: 'contains' },
  { id: 'r6', sourceId: 'overview', targetId: 'auth-security', type: 'contains' },
  { id: 'r7', sourceId: 'overview', targetId: 'telegram-chats', type: 'contains' },
  { id: 'r8', sourceId: 'overview', targetId: 'simsales-pumb', type: 'contains' },
  { id: 'r9', sourceId: 'architecture', targetId: 'frontend-core', type: 'contains' },
  { id: 'r10', sourceId: 'architecture', targetId: 'backend-api', type: 'contains' },
  { id: 'r11', sourceId: 'architecture', targetId: 'database-schema', type: 'depends_on' },
  { id: 'r12', sourceId: 'frontend-core', targetId: 'pos-screen', type: 'renders' },
  { id: 'r13', sourceId: 'frontend-core', targetId: 'auth-security', type: 'authorized_by' },
  { id: 'r14', sourceId: 'frontend-core', targetId: 'backend-api', type: 'calls' },
  { id: 'r15', sourceId: 'backend-api', targetId: 'database-schema', type: 'reads' },
  { id: 'r16', sourceId: 'backend-api', targetId: 'database-schema', type: 'writes' },
  { id: 'r17', sourceId: 'backend-api', targetId: 'auth-security', type: 'governed_by' },
  { id: 'r18', sourceId: 'auth-security', targetId: 'rbac-roles', type: 'governed_by' },
  { id: 'r19', sourceId: 'pos-screen', targetId: 'pos-quick-products', type: 'contains' },
  { id: 'r20', sourceId: 'pos-screen', targetId: 'discount-system', type: 'calls' },
  { id: 'r21', sourceId: 'pos-screen', targetId: 'fop3-finance', type: 'writes' },
  { id: 'r22', sourceId: 'discount-system', targetId: 'rbac-roles', type: 'authorized_by' },
  { id: 'r23', sourceId: 'discount-system', targetId: 'database-schema', type: 'writes' },
  { id: 'r24', sourceId: 'document-vault', targetId: 'database-schema', type: 'writes' },
  { id: 'r25', sourceId: 'document-vault', targetId: 'ai-assistant', type: 'integrates_with' },
  { id: 'r26', sourceId: 'fop3-finance', targetId: 'document-vault', type: 'integrates_with' },
  { id: 'r27', sourceId: 'telegram-chats', targetId: 'auth-security', type: 'authorized_by' },
  { id: 'r28', sourceId: 'telegram-chats', targetId: 'database-schema', type: 'writes' },
  { id: 'r29', sourceId: 'ai-assistant', targetId: 'backend-api', type: 'calls' },
  { id: 'r30', sourceId: 'simsales-pumb', targetId: 'pos-screen', type: 'related_to' },
  { id: 'r31', sourceId: 'adr-docslib-security', targetId: 'auth-security', type: 'depends_on' },
  { id: 'r32', sourceId: 'adr-docslib-security', targetId: 'rbac-roles', type: 'governed_by' },
  { id: 'r33', sourceId: 'ops-env-deploy', targetId: 'architecture', type: 'documented_by' },
  { id: 'r34', sourceId: 'tests-audit', targetId: 'pos-quick-products', type: 'verified_by' },
  { id: 'r35', sourceId: 'tests-audit', targetId: 'discount-system', type: 'verified_by' },
  { id: 'r36', sourceId: 'tests-audit', targetId: 'database-schema', type: 'verified_by' },
  { id: 'r37', sourceId: 'glossary-terms', targetId: 'overview', type: 'related_to' },
];

export const DOC_TREE_TEMPLATE: DocTreeNode[] = [
  {
    id: 'group-start',
    label: 'Початок та архітектура',
    children: [
      { id: 'overview', label: 'Огляд POS/ERP', slug: 'overview', objectType: 'module' },
      { id: 'architecture', label: 'Архітектура системи', slug: 'architecture', objectType: 'module' },
      { id: 'frontend-core', label: 'Frontend SPA', slug: 'frontend-core', objectType: 'component' },
      { id: 'backend-api', label: 'Backend API (50 маршрутів)', slug: 'backend-api', objectType: 'endpoint' },
      { id: 'database-schema', label: 'База даних та In-Memory', slug: 'database-schema', objectType: 'table' },
    ],
  },
  {
    id: 'group-pos',
    label: 'Роздріб, POS і дисконти',
    children: [
      { id: 'pos-screen', label: 'Каса POS', slug: 'pos-screen', objectType: 'screen' },
      { id: 'pos-quick-products', label: 'Швидкі товари', slug: 'pos-quick-products', objectType: 'process' },
      { id: 'discount-system', label: 'Дисконтна система', slug: 'discount-system', objectType: 'module' },
      { id: 'simsales-pumb', label: 'Симулятор /simsales і ПУМБ', slug: 'simsales-pumb', objectType: 'integration' },
    ],
  },
  {
    id: 'group-finance',
    label: 'Фінанси, архів та інтеграції',
    children: [
      { id: 'fop3-finance', label: 'ФОП-3 і Z-звіти', slug: 'fop3-finance', objectType: 'module' },
      { id: 'document-vault', label: 'Е-Архів (Cloudflare R2)', slug: 'document-vault', objectType: 'integration' },
      { id: 'telegram-chats', label: 'Чати та Telegram MTProto', slug: 'telegram-chats', objectType: 'integration' },
      { id: 'ai-assistant', label: 'ШІ-Асистент (Gemini)', slug: 'ai-assistant', objectType: 'integration' },
    ],
  },
  {
    id: 'group-security',
    label: 'Безпека, експлуатація та QA',
    children: [
      { id: 'auth-security', label: 'Авторизація та сесії', slug: 'auth-security', objectType: 'module' },
      { id: 'rbac-roles', label: 'Ролі та RBAC', slug: 'rbac-roles', objectType: 'role' },
      { id: 'adr-docslib-security', label: 'ADR-001: Захист /docslib', slug: 'adr-docslib-security', objectType: 'adr' },
      { id: 'ops-env-deploy', label: 'Оточення та деплой', slug: 'ops-env-deploy', objectType: 'runbook' },
      { id: 'tests-audit', label: 'Автотести (91/92)', slug: 'tests-audit', objectType: 'test_suite' },
      { id: 'glossary-terms', label: 'Глосарій', slug: 'glossary-terms', objectType: 'glossary' },
    ],
  },
];
