export type ProgressCellStatus = 'done' | 'partial' | 'in_progress' | 'planned';

export type ProgressNoteKind = 'todo' | 'comment' | 'risk' | 'done';
export type ProgressNotePriority = 'high' | 'medium' | 'low';
export type ProgressNoteState = 'open' | 'in_progress' | 'resolved';

export interface ProgressModuleDef {
  id: string;
  name: string;
  shortName: string;
  sourceRef: string;
  totalCells: number;
  summary: string;
  docsSlug?: string;
  mechanics: Array<{
    name: string;
    status: ProgressCellStatus;
    ref: string;
    detail: string;
    /** Optional sub-aspects expanded deterministically when module has more cells than named mechanics */
    aspectCount?: number;
  }>;
}

export interface ProgressCell {
  index: number; // 0..1799
  id: string; // e.g. 'pos-001'
  row: number; // 1..30
  col: number; // 1..60
  moduleId: string;
  moduleName: string;
  moduleShortName: string;
  title: string;
  aspect: string;
  status: ProgressCellStatus;
  sourceRef: string;
  detail: string;
  docsSlug?: string;
}

export interface ProgressNoteReply {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface ProgressNote {
  id: string;
  kind: ProgressNoteKind;
  priority: ProgressNotePriority;
  state: ProgressNoteState;
  moduleId: string;
  title: string;
  body: string;
  author: string;
  createdAt: string;
  linkedCellIndex?: number;
  sourceRef?: string;
  replies: ProgressNoteReply[];
  userCreated?: boolean;
}

export const MATRIX_ROWS = 30;
export const MATRIX_COLS = 60;
export const MATRIX_TOTAL_CELLS = MATRIX_ROWS * MATRIX_COLS; // 1800

const ASPECT_LABELS = [
  'UI-компонент',
  'Інтерактивний стан',
  'Валідація вводу',
  'Серверна обробка',
  'Права доступу (RBAC)',
  'Світла й темна тема',
  'Адаптивна верстка',
  'Обробка помилок',
  'Збереження стану',
  'Підтвердження дії',
];

const PLANNED_ASPECT_LABELS = [
  'Специфікація API',
  'Схема БД',
  'Серверний маршрут',
  'UI-форма й таблиця',
  'Валідація та безпека',
  'Автотести',
];

const PROGRESS_MODULES_RAW: ProgressModuleDef[] = [
  {
    id: 'core',
    name: 'Ядро SPA, теми й навігація',
    shortName: 'Ядро SPA',
    sourceRef: 'src/App.tsx',
    totalCells: 110,
    summary: 'Точка входу React 19, маршрутизація 17 розділів, світла/темна тема, глобальний пошук Ctrl+K, діалоги підтвердження.',
    docsSlug: 'frontend-core',
    mechanics: [
      { name: 'Точка входу React 19 + ErrorBoundary', status: 'done', ref: 'src/main.tsx', detail: 'Розділення /, /simsales та /docslib із перехопленням помилок рендеру.', aspectCount: 6 },
      { name: 'Гідратація сесії та профілю', status: 'done', ref: 'src/App.tsx', detail: 'Завантаження authSession, стартового екрану й ізоляція стану між користувачами.', aspectCount: 8 },
      { name: 'Бічна навігація й мобільний drawer', status: 'done', ref: 'src/components/Sidebar.tsx', detail: 'Динамічне меню за класом доступу та швидкі дії.', aspectCount: 9 },
      { name: 'Перемикач світлої та темної теми', status: 'done', ref: 'src/index.css', detail: 'Синхронні CSS-токени та Tailwind v4 @custom-variant dark.', aspectCount: 8 },
      { name: 'Глобальний пошук Ctrl+K', status: 'done', ref: 'src/components/GlobalSearchModal.tsx', detail: 'Швидкий пошук по клієнтах, товарах, замовленнях, задачах і чеках.', aspectCount: 8 },
      { name: 'Модальний ConfirmDialog (без window.confirm)', status: 'done', ref: 'src/components/ConfirmDialog.tsx', detail: 'Усі незворотні дії підтверджуються через власний діалог.', aspectCount: 9 },
      { name: 'Головний дашборд та графіки', status: 'done', ref: 'src/screens/HomeScreen.tsx', detail: 'KPI за діапазоном дат, графіки виручки й швидка статистика точок.', aspectCount: 10 },
      { name: 'Календар вибору діапазону дат', status: 'done', ref: 'src/components/DateRangeCalendarPopover.tsx', detail: 'Подвійний клік для однієї дати або два кліки для інтервалу.', aspectCount: 9 },
      { name: 'Централізований екран моніторингу помилок', status: 'done', ref: 'src/screens/ClientsAndCatalogScreens.tsx', detail: 'Живі health-check проби API, R2, Telegram, офлайн-черги POS та каналів.', aspectCount: 8 },
      { name: 'Сповіщення й тости без блокування UI', status: 'done', ref: 'src/App.tsx', detail: 'Ненав’язливі повідомлення про операції та помилки.', aspectCount: 6 },
      { name: 'Кошик відновлення видалених записів', status: 'done', ref: 'src/screens/ClientsAndCatalogScreens.tsx', detail: 'Перетягування та м’яке видалення із можливістю відкату.', aspectCount: 7 },
      { name: 'Оптимізація бандла (code-splitting)', status: 'done', ref: 'vite.config.ts', detail: 'Реалізовано всі 6 аспектів (#89–#94): React.lazy() для 17 екранів, vendor manualChunks у Vite 8/Rolldown, ScreenFallback skeleton у світлій/темній темах і ChunkErrorBoundary.', aspectCount: 6 },
      { name: 'Налаштування push/звукових сповіщень', status: 'done', ref: 'src/screens/SettingsScreen.tsx', detail: 'Реалізовано всі 4 аспекти (#95–#98): Web Notifications дозвіл і тест, Web Audio сигнал і гучність, валідація тихих годин HH:MM, збереження через GET/PUT /api/erp/preferences/notifications та localStorage.', aspectCount: 4 },
      { name: 'PWA offline shell та Service Worker', status: 'done', ref: 'vite.config.ts', detail: 'Реалізовано всі 6 аспектів (core-099..core-104): VitePWA + Workbox (devOptions enabled), Web App Manifest із роздільними any/maskable PNG 192/512 + apple-touch-icon 180, виключення /api та /docslib із fallback, PWAInstallButton + iOS гайд, OfflineIndicator та автотести.', aspectCount: 6 },
      { name: 'Локалізація EN / мультимовність інтерфейсу', status: 'done', ref: 'src/utils/i18n.ts', detail: 'Реалізовано всі 6 аспектів (core-105..core-110): словник UK/EN, LocaleProvider із синхронізацією html lang, перемикач UA/EN у меню та налаштуваннях, валідовані маршрути GET/PUT /api/erp/preferences/locale та автотести паритету ключів.', aspectCount: 6 },
    ],
  },
  {
    id: 'auth',
    name: 'Авторизація, сесії й безпека',
    shortName: 'Безпека',
    sourceRef: 'security/',
    totalCells: 140,
    summary: 'Cookie-сесії pinta_sid (HMAC-SHA256), scrypt паролі, CSRF/Origin Guard, CSP заголовки, rate limit, RBAC-матриця та санітизація.',
    docsSlug: 'auth-security',
    mechanics: [
      { name: 'Сесії pinta_sid (HttpOnly + HMAC-SHA256)', status: 'done', ref: 'security/session.ts', detail: 'Підписані сесійні токени з відкликанням SID при виході.', aspectCount: 10 },
      { name: 'Хешування паролів scrypt', status: 'done', ref: 'security/password.ts', detail: 'Стійке хешування й перевірка паролів співробітників.', aspectCount: 8 },
      { name: 'Екран входу / первинної активації', status: 'done', ref: 'src/screens/LoginScreen.tsx', detail: 'Режими login/setup, вибір стартового розділу та зміна пароля.', aspectCount: 10 },
      { name: 'CSRF та Origin Guard', status: 'done', ref: 'security/index.ts', detail: 'Перевірка X-Requested-With і Origin для мутуючих запитів.', aspectCount: 8 },
      { name: 'Заголовки безпеки (CSP, HSTS, nosniff)', status: 'done', ref: 'security/headers.ts', detail: 'Централізований middleware на всіх Express маршрутах.', aspectCount: 8 },
      { name: 'Rate limiting та захист від брутфорсу', status: 'done', ref: 'security/rateLimit.ts', detail: 'Обмеження частоти запитів на вхід і критичні маршрути.', aspectCount: 8 },
      { name: 'Prototype pollution & input sanitization', status: 'done', ref: 'security/sanitize.ts', detail: 'Фільтрація небезпечних ключів __proto__, constructor та XSS.', aspectCount: 10 },
      { name: 'RBAC-матриця для 5 класів доступу', status: 'done', ref: 'src/data/employeesData.ts', detail: 'Owner, Manager, Accountant, Cashier, Warehouse Keeper.', aspectCount: 10 },
      { name: 'Перемикання профілю співробітника', status: 'done', ref: 'security/authRouter.ts', detail: 'Швидка зміна активної сесії на касі без втрати безпеки.', aspectCount: 8 },
      { name: 'Ізоляція бази знань /docslib', status: 'done', ref: 'api/docslib.ts', detail: 'Приватні noindex/no-store заголовки та перевірка safeReturnUrl.', aspectCount: 10 },
      { name: 'Збереження відкликаних SID у PostgreSQL', status: 'partial', ref: 'security/session.ts', detail: 'Наразі список revoked SID тримається в пам’яті процесу та скидається при рестарті.', aspectCount: 8 },
      { name: 'Збереження хешів паролів у БД', status: 'partial', ref: 'security/employeeAuth.ts', detail: 'Використовується seed з EMPLOYEE_PASSWORD_HASHES_JSON та in-memory map.', aspectCount: 6 },
      { name: 'Серверний аудит усіх мутацій RBAC', status: 'in_progress', ref: 'api/index.ts', detail: 'Базові логи є, потрібне централізоване збереження в immutable таблиці БД.', aspectCount: 8 },
      { name: 'Двофакторна автентифікація (TOTP / Passkey)', status: 'planned', ref: 'security/authRouter.ts', detail: '2FA для класів Власник та Бухгалтер.', aspectCount: 10 },
      { name: 'Управління активними пристроями та сесіями', status: 'planned', ref: 'security/session.ts', detail: 'Список усіх активних логінів із кнопкою примусового виходу.', aspectCount: 8 },
      { name: 'Автоматична ротація ключів шифрування', status: 'planned', ref: 'security/', detail: 'Регламент ротації секретів без розриву Telegram-сесій.', aspectCount: 10 },
    ],
  },
  {
    id: 'pos',
    name: 'Каса POS і фіскалізація',
    shortName: 'Каса POS',
    sourceRef: 'src/screens/PosScreen.tsx',
    totalCells: 190,
    summary: 'Швидкі товари, кошик, комбінована оплата, повернення (refund), термочек 58/80 мм з QR, X-звіт, закриття зміни (Z-звіт), офлайн-черга.',
    docsSlug: 'pos-screen',
    mechanics: [
      { name: 'Вкладка «Швидкі товари» за замовчуванням', status: 'done', ref: 'src/screens/PosScreen.tsx', detail: 'Налаштування плиток швидкого продажу окремо для кожної точки.', aspectCount: 10 },
      { name: 'Кошик, ваговий і літровий розрахунок', status: 'done', ref: 'src/screens/PosScreen.tsx', detail: 'Підтримка л, кг, шт, пляшок із форматуванням кількості.', aspectCount: 10 },
      { name: 'Комбінована оплата (готівка + картка)', status: 'done', ref: 'src/screens/PosScreen.tsx', detail: 'Розподіл суми чеку на готівкову та безготівкову частини.', aspectCount: 10 },
      { name: 'Чеки повернення (refund) і скасування позицій', status: 'done', ref: 'src/components/pos/PosModals.tsx', detail: 'Модальне вікно повернення із перерахунком каси та залишків.', aspectCount: 10 },
      { name: 'Термочек 58/80 мм і QR-код чека', status: 'done', ref: 'src/components/pos/PosModals.tsx', detail: 'Генерація шаблону для термопринтера з реквізитами й QR.', aspectCount: 10 },
      { name: 'Проміжний X-звіт у самій касі', status: 'done', ref: 'src/components/pos/PosModals.tsx', detail: 'Перегляд поточних підсумків зміни без закриття.', aspectCount: 8 },
      { name: 'Закриття зміни та формування Z-звіту', status: 'done', ref: 'src/screens/PosScreen.tsx', detail: 'Обов’язкове підтвердження, розрахунок акцизу 5% і запис у журнал.', aspectCount: 10 },
      { name: 'Офлайн-черга синхронізації чеків', status: 'done', ref: 'src/utils/posOfflineQueue.ts', detail: 'Збереження чеків локально при втраті інтернету та повторна відправка.', aspectCount: 10 },
      { name: 'Пошук дисконтної картки в касі', status: 'done', ref: 'src/screens/PosScreen.tsx', detail: 'За номером картки, штрихкодом або телефоном гостя.', aspectCount: 8 },
      { name: 'Серверний запис продажу /api/erp/pos/sale', status: 'done', ref: 'api/index.ts', detail: 'Атомарне оновлення залишків, каси та чеків у ERP-стані.', aspectCount: 10 },
      { name: 'Експорт чеків для 1С (CSV UTF-8)', status: 'done', ref: 'src/utils/businessLogic.ts', detail: 'Формування вивантаження чеків із позначкою exportedTo1C.', aspectCount: 8 },
      { name: 'Сканер штрихкодів (HID-події)', status: 'partial', ref: 'src/screens/PosScreen.tsx', detail: 'Пошук за штрихкодом працює, бракує виділеного швидкого перехоплення HID-сканера.', aspectCount: 8 },
      { name: 'Підтримка серверного маршруту X-звіту', status: 'partial', ref: 'api/index.ts', detail: 'X-звіт формується клієнтськи з чеків; окремого GET/POST ендпоінта ще немає.', aspectCount: 8 },
      { name: 'Ідемпотентність синхронізації офлайн-чеків', status: 'partial', ref: 'src/utils/posOfflineQueue.ts', detail: 'Потрібен серверний idempotencyKey для захисту від дублікатів при флапінгу мережі.', aspectCount: 8 },
      { name: 'Прямий друк на ESC/POS принтер (WebUSB/LAN)', status: 'in_progress', ref: 'src/components/pos/PosModals.tsx', detail: 'Наразі використовується window.print() діалог замість прямого ESC/POS драйвера.', aspectCount: 8 },
      { name: 'Live ПРРО фіскалізація (Checkbox / Вчасно.Каса)', status: 'planned', ref: 'api/', detail: 'Реальний обмін із ДПС, фіскальні номери, КЕП/Дія.Підпис, відкладені чеки.', aspectCount: 18 },
      { name: 'Робота з фізичним POS-терміналом (еквайринг)', status: 'planned', ref: 'docs/TERMINAL_PAYMENT_ARCHITECTURE.md', detail: 'Інтеграція з бойовими терміналами ПУМБ/Приват/Mono замість тестового шлюзу.', aspectCount: 14 },
      { name: 'Інтеграція з електронними вагами на точці', status: 'planned', ref: 'src/screens/PosScreen.tsx', detail: 'Зчитування ваги риби/снеків напряму через WebSerial.', aspectCount: 10 },
      { name: 'Відкладені чеки (parked carts) між касами', status: 'planned', ref: 'src/screens/PosScreen.tsx', detail: 'Збереження відкритого чека, щоб обслужити наступного гостя.', aspectCount: 12 },
    ],
  },
  {
    id: 'discounts',
    name: 'Дисконтна система і лояльність',
    shortName: 'Дисконти',
    sourceRef: 'src/screens/DiscountsScreen.tsx',
    totalCells: 110,
    summary: 'Налаштування знижок по точках та категоріях, картки гостей, RBAC-обмеження для налаштування (Owner/Manager).',
    docsSlug: 'discount-system',
    mechanics: [
      { name: 'Правила знижок по категоріях і точках', status: 'done', ref: 'src/screens/DiscountsScreen.tsx', detail: 'Створення, редагування та видалення правил із прив’язкою до локації.', aspectCount: 10 },
      { name: 'Реєстр дисконтних карток гостей', status: 'done', ref: 'src/screens/DiscountsScreen.tsx', detail: 'CRUD карток із телефоном, штрихкодом, номером ПК-XXXX.', aspectCount: 10 },
      { name: 'Чистий рушій розрахунку знижки', status: 'done', ref: 'src/utils/discountLogic.ts', detail: 'Вибір найкращої застосовної знижки, винятки по акційних позиціях.', aspectCount: 10 },
      { name: 'Усі REST-маршрути /api/erp/discounts/*', status: 'done', ref: 'api/index.ts', detail: '10 захищених маршрутів із перевіркою canManageDiscounts.', aspectCount: 10 },
      { name: 'Серверна ізоляція доступу касира', status: 'done', ref: 'api/index.ts', detail: 'Касир може лише перевірити картку (lookup), змінювати правила — ні.', aspectCount: 10 },
      { name: 'PostgreSQL-збереження дисконтної моделі', status: 'done', ref: 'db/erpDb.ts', detail: 'Таблиці точок, правил і карток із автоматичним відновленням.', aspectCount: 10 },
      { name: 'Історія покупок у картці клієнта', status: 'done', ref: 'src/screens/ClientsAndCatalogScreens.tsx', detail: 'Відображення чеків і суми покупок конкретного гостя.', aspectCount: 8 },
      { name: 'Клієнтська база (CRUD клієнтів)', status: 'done', ref: 'src/screens/ClientsAndCatalogScreens.tsx', detail: 'Створення, редагування та видалення профілів гостей.', aspectCount: 8 },
      { name: 'Масовий імпорт/експорт карток (CSV)', status: 'partial', ref: 'src/screens/DiscountsScreen.tsx', detail: 'Базове управління працює, бракує пакетного імпорту старих баз лояльності.', aspectCount: 6 },
      { name: 'Бонусні бали та кешбек-баланс', status: 'partial', ref: 'src/utils/discountLogic.ts', detail: 'Наразі реалізовані фіксовані % знижки; накопичувальний баланс — частково.', aspectCount: 6 },
      { name: 'Автоматичні знижки до дня народження', status: 'planned', ref: 'src/screens/DiscountsScreen.tsx', detail: 'Тригер промокоду / сповіщення в Telegram за 3 дні до ДН.', aspectCount: 8 },
      { name: 'Реферальна програма та промокоди', status: 'planned', ref: 'src/utils/discountLogic.ts', detail: 'Одноразові/обмежені купони та аналітика залучень.', aspectCount: 8 },
      { name: 'Електронні картки Apple / Google Wallet', status: 'planned', ref: 'src/screens/DiscountsScreen.tsx', detail: 'Генерація passkit-файлів зі штрихкодом для смартфона гостя.', aspectCount: 6 },
    ],
  },
  {
    id: 'warehouse',
    name: 'Склад, товари, постачальники',
    shortName: 'Склад і товари',
    sourceRef: 'src/screens/WarehouseScreen.tsx',
    totalCells: 140,
    summary: 'Каталог товарів із кодами 1С, залишки по складах і точках, постачальники, чек-лист приймання, парсер 1000 SKU.',
    mechanics: [
      { name: 'Каталог товарів та залишки по локаціях', status: 'done', ref: 'src/screens/WarehouseScreen.tsx', detail: 'Відображення позицій у л/кг/шт, пошук за назвою та кодом 1С.', aspectCount: 12 },
      { name: 'CRUD товарів і цін', status: 'done', ref: 'src/components/CatalogCrudModals.tsx', detail: 'Додавання, редагування та видалення SKU безпосередньо з інтерфейсу.', aspectCount: 12 },
      { name: 'Довідник постачальників', status: 'done', ref: 'src/components/CatalogCrudModals.tsx', detail: 'Контакти, ЄДРПОУ, умови постачання та прив’язка до операцій.', aspectCount: 10 },
      { name: 'PostgreSQL каталог /api/catalog/products', status: 'done', ref: 'api/index.ts', detail: 'Завантаження з PostgreSQL із безпечним csv-fallback при збої БД.', aspectCount: 10 },
      { name: 'Чек-лист приймання товару на складі', status: 'done', ref: 'src/screens/WarehouseScreen.tsx', detail: 'Звірка кількості, контроль тари та стану кег.', aspectCount: 10 },
      { name: 'CSV парсер каталогу 1000 SKU та SQL seed', status: 'done', ref: 'db/catalogParser.ts', detail: 'Автоматична генерація db/beer_catalog_1000.sql.', aspectCount: 8 },
      { name: 'Урахування кодів УКТ ЗЕД', status: 'done', ref: 'src/types/crm.ts', detail: 'Підтримка підакцизних товарів для ФОП-3 і Z-звітів.', aspectCount: 8 },
      { name: 'Облік кег, тари і термінів придатності', status: 'partial', ref: 'src/screens/WarehouseScreen.tsx', detail: 'Є базовий опис тари, потрібний повноцінний реєстр зворотної тари та партій.', aspectCount: 10 },
      { name: 'Масове оновлення цін за прайсом постачальника', status: 'partial', ref: 'src/screens/ClientsAndCatalogScreens.tsx', detail: 'Одиночне редагування готове; потрібен імпорт прайсу XLSX/CSV.', aspectCount: 8 },
      { name: 'Сповіщення про мінімальні залишки (Re-order)', status: 'partial', ref: 'src/screens/WarehouseScreen.tsx', detail: 'Індикатори відображаються, немає автогенерації заявки постачальнику.', aspectCount: 6 },
      { name: 'Повноцінна інвентаризація (сканер + акт розбіжностей)', status: 'in_progress', ref: 'src/screens/WarehouseScreen.tsx', detail: 'Інтерфейс перевірки є, потрібне проведення актів нестач/надлишків у БД.', aspectCount: 10 },
      { name: 'Друк цінників і стікерів (термоетикетки)', status: 'planned', ref: 'src/screens/ClientsAndCatalogScreens.tsx', detail: 'Шаблони 40×25 / 58×40 мм зі штрихкодом EAN-13.', aspectCount: 10 },
      { name: 'Облік кранів розливу (Taplist + контроль втрат піни)', status: 'planned', ref: 'src/screens/WarehouseScreen.tsx', detail: 'Прив’язка конкретної кеги до крана, лічильник підключення та промивки.', aspectCount: 14 },
      { name: 'Прогнозування закупівель за сезонністю', status: 'planned', ref: 'api/', detail: 'Аналітика продажів за 4–12 тижнів для планування поставок.', aspectCount: 12 },
    ],
  },
  {
    id: 'transfers',
    name: 'Переміщення й накладні',
    shortName: 'Переміщення',
    sourceRef: 'src/screens/TransfersScreen.tsx',
    totalCells: 110,
    summary: 'Два типи переміщень (Склад→Точка та Точка↔Точка), стейт-машина, архівація у R2, автогенерація XML накладних.',
    mechanics: [
      { name: 'Переміщення Склад → Торгова точка', status: 'done', ref: 'src/screens/TransfersScreen.tsx', detail: 'Формування заявки, комплектація, відправка і підтвердження приймання.', aspectCount: 12 },
      { name: 'Внутрішні переміщення Точка ↔ Точка', status: 'done', ref: 'src/screens/TransfersScreen.tsx', detail: 'Окремий облік та підстави переміщення між локаціями.', aspectCount: 12 },
      { name: 'Перевірка залишків перед відправкою', status: 'done', ref: 'src/utils/fop3Accounting.ts', detail: 'Блокування списання понад доступний залишок на відправнику.', aspectCount: 10 },
      { name: 'Генерація XML внутрішньої накладної', status: 'done', ref: 'api/documentVault.ts', detail: 'buildTransferWaybillXml із контрольними сумами.', aspectCount: 10 },
      { name: 'Архівація накладної у R2 (/api/erp/transfers/archive)', status: 'done', ref: 'api/index.ts', detail: 'Автоматичний запис у 04_inventory_transfers із журналом.', aspectCount: 10 },
      { name: 'Підтвердження критичних змін статусу', status: 'done', ref: 'src/screens/TransfersScreen.tsx', detail: 'ConfirmDialog перед відправкою, прийманням і скасуванням.', aspectCount: 10 },
      { name: 'Стійке збереження усіх переміщень у PG', status: 'partial', ref: 'db/erpDb.ts', detail: 'Частина транзакцій тримається в локальному/in-memory стані.', aspectCount: 10 },
      { name: 'Фіксація розбіжностей (бій/недоїзд під час дороги)', status: 'in_progress', ref: 'src/screens/TransfersScreen.tsx', detail: 'Потрібен повний сценарій акту розбіжностей при прийманні.', aspectCount: 8 },
      { name: 'Друкована форма ТТН / внутрішнього акту PDF', status: 'planned', ref: 'src/screens/TransfersScreen.tsx', detail: 'Бланк А4 із підписами відправника та отримувача.', aspectCount: 12 },
      { name: 'Маршрутні листи для власної розвозки між точками', status: 'planned', ref: 'src/screens/TransfersScreen.tsx', detail: 'Групування кількох накладних в один рейс (без зовнішньої доставки).', aspectCount: 10 },
      { name: 'Фотофіксація пломби кег при відвантаженні', status: 'planned', ref: 'api/documentVault.ts', detail: 'Мобільне фото з прив’язкою напряму до накладної у R2.', aspectCount: 6 },
    ],
  },
  {
    id: 'orders',
    name: 'Замовлення і каса точок',
    shortName: 'Замовлення',
    sourceRef: 'src/screens/OrdersScreen.tsx',
    totalCells: 90,
    summary: 'Продажі виключно з власних торгових точок (без зовнішньої доставки та Нової Пошти), деталі чеків/замовлень, фільтри й статуси.',
    mechanics: [
      { name: 'Список замовлень і чеків точок', status: 'done', ref: 'src/screens/OrdersScreen.tsx', detail: 'Таблиця зі статусами, сумами, оплатами та фільтрацією по локаціях.', aspectCount: 12 },
      { name: 'Детальна картка замовлення/чеку', status: 'done', ref: 'src/screens/OrderDetailScreen.tsx', detail: 'Перегляд позицій, знижки, оплати, журналу дій і друку.', aspectCount: 12 },
      { name: 'Фільтрація за датою, статусом і точкою', status: 'done', ref: 'src/screens/OrdersScreen.tsx', detail: 'Інтеграція з DateRangeCalendarPopover.', aspectCount: 10 },
      { name: 'Статусна модель без онлайн-доставки', status: 'done', ref: 'src/utils/businessLogic.ts', detail: 'Фокус виключно на офлайн-продажах у власних точках (без Нової Пошти).', aspectCount: 10 },
      { name: 'Підтвердження повернень та анулювань', status: 'done', ref: 'src/screens/OrderDetailScreen.tsx', detail: 'ConfirmDialog із зазначенням причини скасування.', aspectCount: 10 },
      { name: 'Сортування, пошук та експорт CSV', status: 'done', ref: 'src/screens/OrdersScreen.tsx', detail: 'Швидке вивантаження вибірки для звірки.', aspectCount: 8 },
      { name: 'Передзамовлення на самовивіз із точки', status: 'partial', ref: 'src/screens/OrdersScreen.tsx', detail: 'Створення бронювання вручну є, але без автоматичного резервування на складі.', aspectCount: 10 },
      { name: 'Таймер нагадувань про бронювання', status: 'planned', ref: 'src/screens/OrdersScreen.tsx', detail: 'Зняття резерву якщо гість не забрав замовлення вчасно.', aspectCount: 8 },
      { name: 'Аналітика середнього чека за годинами доби', status: 'planned', ref: 'src/screens/HomeScreen.tsx', detail: 'Теплова карта пікових годин для кожної точки мережі.', aspectCount: 10 },
    ],
  },
  {
    id: 'finance',
    name: 'Фінанси, ФОП-3 і Z-звіти',
    shortName: 'ФОП-3 і фінанси',
    sourceRef: 'src/screens/FinanceScreen.tsx',
    totalCells: 180,
    summary: 'Податковий контур ФОП 3-ї групи (5% ЄП + 1% ВЗ + 5% акциз), Форма № 496, звірка Z-звітів, імпорт банківських виписок CSV, обмін з 1С.',
    docsSlug: 'fop3-finance',
    mechanics: [
      { name: 'Модель розрахунків ФОП-3 (5% ЄП, 1% ВЗ, акциз 5%)', status: 'done', ref: 'src/utils/fop3Accounting.ts', detail: 'Підтримка варіантів з ПДВ і без ПДВ, касовий метод визнання доходу.', aspectCount: 12 },
      { name: 'Реєстр товарних запасів (Форма № 496)', status: 'done', ref: 'src/components/fop3/Form496RegistryTab.tsx', detail: 'Первинні документи, підтвердження запису та експорт реєстру.', aspectCount: 12 },
      { name: 'Журнал і звірка Z-звітів', status: 'done', ref: 'src/components/fop3/ZReportsReconciliationTab.tsx', detail: 'Контроль розбіжностей між РРО, касою та еквайрингом.', aspectCount: 12 },
      { name: 'Вкладка податкового аудиту (Tax Compliance)', status: 'done', ref: 'src/components/fop3/TaxComplianceAuditTab.tsx', detail: 'Контроль лімітів доходу ФОП-3, 20-ОПП, ліцензій і мін. ЗП.', aspectCount: 10 },
      { name: 'Парсер банківських виписок CSV/TSV', status: 'done', ref: 'src/utils/bankStatementParser.ts', detail: 'Monobank, ПриватБанк, ПУМБ і довільна IBAN-виписка.', aspectCount: 12 },
      { name: 'Двосторонній файловий обмін з 1С (CSV/JSON)', status: 'done', ref: 'src/utils/bankStatementParser.ts', detail: 'Імпорт операцій із 1С та розширений експорт Z-звітів.', aspectCount: 10 },
      { name: 'Акти технологічних втрат (піна / бій)', status: 'done', ref: 'api/index.ts', detail: 'Створення й затвердження актів /api/erp/tech-loss/:id/approve.', aspectCount: 8 },
      { name: 'Обов’язкові підтвердження фінансових дій', status: 'done', ref: 'src/screens/FinanceScreen.tsx', detail: 'Підтвердження записів оплат, верифікації звітів і Форми № 496.', aspectCount: 10 },
      { name: 'Конфігурація ФОП-3 (ставки, РНОКПП, період)', status: 'done', ref: 'api/index.ts', detail: 'GET/PUT /api/erp/fop3/state і /config з контролем ролей.', aspectCount: 8 },
      { name: 'Персистентність Z-звітів і актів у PostgreSQL', status: 'partial', ref: 'api/index.ts', detail: 'Наразі Z-звіти, конфіг і акти техвтрат зберігаються в пам’яті сервера.', aspectCount: 14 },
      { name: 'Автозвірка виписки банку з конкретним Z-звітом', status: 'partial', ref: 'src/screens/FinanceScreen.tsx', detail: 'Імпорт виписки працює, бракує автоматичного матчингу по даті/терміналу/сумі.', aspectCount: 10 },
      { name: 'P&L управлінський звіт по точках мережі', status: 'in_progress', ref: 'src/screens/FinanceScreen.tsx', detail: 'Базовий підсумок є; потрібна повна собівартість FIFO/середньозважена.', aspectCount: 10 },
      { name: 'Open Banking API (автозавантаження виписок)', status: 'planned', ref: 'api/', detail: 'Пряме API Monobank Business, Приват24 Автоклієнт, ПУМБ Corp.', aspectCount: 14 },
      { name: 'Прямий двосторонній HTTP/OData-обмін з 1С / BAS', status: 'planned', ref: 'api/', detail: 'Синхронізація в реальному часі замість ручного CSV/JSON.', aspectCount: 14 },
      { name: 'Автоформування XML декларації ЄП та 4ДФ', status: 'planned', ref: 'src/utils/fop3Accounting.ts', detail: 'Експорт звітів для подачі в Електронний кабінет ДПС.', aspectCount: 12 },
      { name: 'Календар податкових платежів з нагадуваннями', status: 'planned', ref: 'src/screens/FinanceScreen.tsx', detail: 'Автоматичний розрахунок сум і дедлайнів квартальної сплати ЄП/ЄСВ/ВЗ.', aspectCount: 12 },
    ],
  },
  {
    id: 'vault',
    name: 'Е-Архів (Cloudflare R2 WORM)',
    shortName: 'Е-Архів R2',
    sourceRef: 'api/documentVault.ts',
    totalCells: 160,
    summary: 'S3-сумісне сховище Cloudflare R2, WORM-політики 5–75 років, пакетна вигрузка, журнали по папках, PKZIP для ДПС, OCR через Gemini.',
    docsSlug: 'document-vault',
    mechanics: [
      { name: 'S3Client з WHEN_REQUIRED checksum (fix R2)', status: 'done', ref: 'api/documentVault.ts', detail: 'Усунено конфлікт CRC32 і ContentMD5 для AWS SDK v3 ≥ 3.729.', aspectCount: 8 },
      { name: 'Таксономія 11 папок (00_system_logs … 10_exports)', status: 'done', ref: 'api/documentVault.ts', detail: 'Детерміновані ключі з перевіркою дозволених префіксів.', aspectCount: 12 },
      { name: 'Захист WORM та політики строків зберігання', status: 'done', ref: 'src/utils/documentVaultLogic.ts', detail: '5 років фіскалка/первинка, 75 років кадри, блокування видалення.', aspectCount: 10 },
      { name: 'Magic bytes валідація і SHA-256 чексуми', status: 'done', ref: 'api/documentVault.ts', detail: 'Блокування EXE/ELF/HTML/script, перевірка розміру до 25 МБ.', aspectCount: 10 },
      { name: 'Пакетне завантаження кількох файлів одночасно', status: 'done', ref: 'src/screens/VaultScreen.tsx', detail: 'Multi-file upload із прогресом і автоматичним записом журналу в папку.', aspectCount: 10 },
      { name: 'Маніфести папок (_folder_index.json) та _activity_logs/', status: 'done', ref: 'api/documentVault.ts', detail: 'Незмінні timestamped JSON-логи у кожній папці R2.', aspectCount: 12 },
      { name: 'Вкладка «Папки та журнали R2» + експорт JSON', status: 'done', ref: 'src/screens/VaultScreen.tsx', detail: 'Огляд папок, кількості файлів, завантаження маніфестів JSON.', aspectCount: 10 },
      { name: 'Пакет перевірки ДПС за 10 секунд (PKZIP)', status: 'done', ref: 'api/documentVault.ts', detail: 'Pure Node ZIP-архів із документами, реєстром і SHA-256.', aspectCount: 10 },
      { name: 'Presigned URL (60–300с) та аудит доступу', status: 'done', ref: 'api/index.ts', detail: 'Тимчасові посилання на перегляд без витоку облікових даних R2.', aspectCount: 10 },
      { name: 'RBAC-матриця доступу по категоріях архіву', status: 'done', ref: 'src/utils/documentVaultLogic.ts', detail: 'Касир бачить лише свою точку, менеджер не бачить податки/банк.', aspectCount: 8 },
      { name: 'OCR розпізнавання через Gemini (Interactions API)', status: 'done', ref: 'api/documentVault.ts', detail: 'Реалізовано всі 10 аспектів (#1171–#1180): Gemini (Interactions API, gemini-helium), валідація MIME/розміру/схеми, RBAC, стан завантаження, світла/темна і адаптивна верстка, явні fallback/error банери, збереження в PG та аудит R2, ConfirmDialog для перезапуску та застосування реквізитів.', aspectCount: 10 },
      { name: 'Бойові ключі R2 у продакшн оточенні', status: 'in_progress', ref: '.env.example', detail: 'Очікується введення дійсних 32-символьного Access Key ID і 64-символьного Secret Key на Vercel.', aspectCount: 8 },
      { name: 'Верифікація Object Lock режиму на реальному бакеті', status: 'in_progress', ref: 'api/documentVault.ts', detail: 'Перевірити COMPLIANCE vs BUCKET_DEFAULT після підключення ключів.', aspectCount: 6 },
      { name: 'Вбудований PDF/JPG переглядач у модалці', status: 'planned', ref: 'src/screens/VaultScreen.tsx', detail: 'Швидкий прев’ю сканів всередині інтерфейсу без відкриття нової вкладки.', aspectCount: 10 },
      { name: 'Фонова черга OCR для великих пачок сканів', status: 'planned', ref: 'api/documentVault.ts', detail: 'Асинхронний воркер із статусами черги та ретраями.', aspectCount: 12 },
      { name: 'Автоматичний річний бекап у друге сховище', status: 'planned', ref: 'api/documentVault.ts', detail: 'Крос-бакет реплікація критичних податкових документів.', aspectCount: 14 },
    ],
  },
  {
    id: 'staff',
    name: 'Персонал, зміни і зарплати',
    shortName: 'Персонал і ЗП',
    sourceRef: 'src/screens/StaffScreen.tsx',
    totalCells: 120,
    summary: 'Профілі співробітників, облік змін, плани продажів, формули зарплат, особиста картка зарплати.',
    mechanics: [
      { name: 'Реєстр співробітників та ролей (CRUD)', status: 'done', ref: 'src/screens/StaffScreen.tsx', detail: 'Створення/редагування профілів із жорсткими RBAC-обмеженнями.', aspectCount: 12 },
      { name: 'Графік змін і реєстрація виходу на точку', status: 'done', ref: 'src/screens/StaffScreen.tsx', detail: 'POST /api/erp/staff/shifts із контролем локацій.', aspectCount: 12 },
      { name: 'Плани продажів на місяць', status: 'done', ref: 'src/screens/StaffScreen.tsx', detail: 'Налаштування планів по точках та відстеження виконання.', aspectCount: 10 },
      { name: 'Чиста логіка розрахунку зарплат і премій', status: 'done', ref: 'src/utils/payrollLogic.ts', detail: 'Базова ставка, бонус за виконання плану, перевірка мінімальної ЗП.', aspectCount: 12 },
      { name: 'Особиста картка зарплати співробітника', status: 'done', ref: 'src/components/PersonalSalaryCard.tsx', detail: 'Кожен працівник бачить виключно власні нарахування.', aspectCount: 10 },
      { name: 'Серверна ізоляція /api/erp/payroll/my', status: 'done', ref: 'api/index.ts', detail: 'Блокування доступу менеджера до ставки Власника.', aspectCount: 10 },
      { name: 'Підтвердження змін у ставках і планах', status: 'done', ref: 'src/screens/StaffScreen.tsx', detail: 'ConfirmDialog для фінансово чутливих правок.', aspectCount: 10 },
      { name: 'Експорт відомості нарахувань для бухгалтера', status: 'done', ref: 'src/screens/StaffScreen.tsx', detail: 'Зведена таблиця по місяцю з розбивкою премій.', aspectCount: 8 },
      { name: 'Контроль критерію мін. ЗП для алколіцензії', status: 'partial', ref: 'src/utils/fop3Accounting.ts', detail: 'Попередження є; потрібно прив’язати до фактичних виплат у PG.', aspectCount: 8 },
      { name: 'Облік відпусток, лікарняних і штрафів', status: 'partial', ref: 'src/screens/StaffScreen.tsx', detail: 'Часткова підтримка в коментарях, потрібен окремий журнал.', aspectCount: 6 },
      { name: 'Автоматичний табель робочого часу (чек-ін/аут)', status: 'planned', ref: 'src/screens/StaffScreen.tsx', detail: 'Фіксація відкриття/закриття зміни з часом і фото.', aspectCount: 12 },
      { name: 'Кадровий архів заяв і наказів (75 р.) у R2', status: 'planned', ref: 'api/documentVault.ts', detail: 'Шаблони прийом/звільнення прямо з картки працівника.', aspectCount: 10 },
    ],
  },
  {
    id: 'tasks',
    name: 'Задачі Kanban і робочі потоки',
    shortName: 'Задачі Kanban',
    sourceRef: 'src/screens/TasksScreen.tsx',
    totalCells: 90,
    summary: 'Kanban-дошка (@dnd-kit), автоскрол при перетягуванні, перетягування в кошик для видалення, фільтри й пошук.',
    mechanics: [
      { name: 'Kanban-дошка із колонками статусів (@dnd-kit)', status: 'done', ref: 'src/components/KanbanDndPrimitives.tsx', detail: 'Плавне перетягування карток між колонками.', aspectCount: 12 },
      { name: 'Перетягування картки на блок видалення', status: 'done', ref: 'src/utils/trashDropZone.ts', detail: 'Перетягування на прикріплений блок видаляє задачу з підтвердженням.', aspectCount: 10 },
      { name: 'Автопрокрутка дошки при drag-and-drop', status: 'done', ref: 'src/hooks/useKanbanDragScroll.ts', detail: 'Зручна робота з великою кількістю задач.', aspectCount: 8 },
      { name: 'Створення, редагування та видалення задач', status: 'done', ref: 'src/screens/TasksScreen.tsx', detail: 'Виконавці, дедлайни, пріоритет, локація та прив’язка клієнта.', aspectCount: 12 },
      { name: 'Фільтри, пошук та календар дедлайнів', status: 'done', ref: 'src/screens/TasksScreen.tsx', detail: 'Швидка вибірка за статусом, виконавцем або текстом.', aspectCount: 10 },
      { name: 'Утиліти валідації drag-переходів', status: 'done', ref: 'src/utils/kanbanDnd.ts', detail: 'Чисті тести й детермінована логіка сортування.', aspectCount: 10 },
      { name: 'Постійне збереження Kanban у PostgreSQL', status: 'partial', ref: 'db/erpDb.ts', detail: 'Потрібно перевірити синхронізацію порядку карток між різними вкладками.', aspectCount: 8 },
      { name: 'Рекурсивні регламентні задачі (щоденні/щотижневі)', status: 'planned', ref: 'src/screens/TasksScreen.tsx', detail: 'Автостворення задач типу «Промити лінії» або «Звірити Z-звіти».', aspectCount: 10 },
      { name: 'Коментарі й вкладення всередині задачі', status: 'planned', ref: 'src/screens/TasksScreen.tsx', detail: 'Міні-чат і фотозвіт виконання з прив’язкою до R2.', aspectCount: 10 },
    ],
  },
  {
    id: 'chats',
    name: 'Чати, Telegram і канали',
    shortName: 'Чати і TG',
    sourceRef: 'src/screens/ChatsScreen.tsx',
    totalCells: 140,
    summary: 'Внутрішній командний чат (WebSocket), Telegram MTProto для 5 ізольованих скоупів із AES-256-GCM сесіями. Instagram та Viber — ще не підключені.',
    docsSlug: 'telegram-chats',
    mechanics: [
      { name: 'Внутрішній командний чат (/ws/team-chat)', status: 'done', ref: 'api/teamChat.ts', detail: 'Канали, прямі діалоги, прочитання, presence, typing-індикатори.', aspectCount: 14 },
      { name: 'Редагування й видалення повідомлень TeamChat', status: 'done', ref: 'api/teamChat.ts', detail: 'REST PATCH/DELETE із миттєвою WS-розсилкою.', aspectCount: 10 },
      { name: 'Telegram MTProto інтеграція (GramJS)', status: 'done', ref: 'api/telegramMtproto.ts', detail: 'QR та SMS вхід, діалоги, відправка/редагування/видалення.', aspectCount: 14 },
      { name: '5 ізольованих Telegram-скоупів точок', status: 'done', ref: 'api/telegramMtproto.ts', detail: 'office, center, tairova, privoz, warehouse із RBAC-перевіркою.', aspectCount: 10 },
      { name: 'AES-256-GCM шифрування сесій Telegram', status: 'done', ref: 'api/telegramSessionStore.ts', detail: 'PostgreSQL erp_telegram_sessions + локальний fallback 0600.', aspectCount: 10 },
      { name: 'Проксі аватарів і медіафайлів Telegram', status: 'done', ref: 'api/telegramMtproto.ts', detail: 'Захищені ендпоінти без витоку сирих MTProto-сесій.', aspectCount: 8 },
      { name: 'Хуки синхронізації стану чатів', status: 'done', ref: 'src/hooks/useTelegramChat.ts', detail: 'Ідемпотентне застосування WS-подій, реконект.', aspectCount: 10 },
      { name: 'Пошук і фільтри діалогів (непрочитані, категорії)', status: 'partial', ref: 'src/utils/telegramChatState.ts', detail: 'Фільтрація клієнтська; бракує серверного повнотекстового пошуку по історії.', aspectCount: 8 },
      { name: 'Шаблони швидких відповідей у чаті', status: 'partial', ref: 'src/screens/SettingsScreen.tsx', detail: 'Тексти шаблонів редагуються в налаштуваннях, потрібна кнопка вставки в поле вводу.', aspectCount: 6 },
      { name: 'Автоматичні алерти Власнику в Telegram', status: 'in_progress', ref: 'api/telegramMtproto.ts', detail: 'Сповіщення про закриття зміни, великі повернення або збій R2/БД.', aspectCount: 8 },
      { name: 'Інтеграція Instagram Direct', status: 'planned', ref: 'src/screens/ClientsAndCatalogScreens.tsx', detail: 'У моніторингу помилок позначено not_connected; потрібен Meta Graph API webhook.', aspectCount: 22 },
      { name: 'Інтеграція Viber Business', status: 'planned', ref: 'src/screens/ClientsAndCatalogScreens.tsx', detail: 'У моніторингу помилок позначено not_connected; потрібен Viber Bot API.', aspectCount: 20 },
    ],
  },
  {
    id: 'ai_sim',
    name: 'ШІ-Асистент, SimSales і ПУМБ',
    shortName: 'ШІ та SimSales',
    sourceRef: 'src/simsales/',
    totalCells: 110,
    summary: 'ШІ-Асистент на базі Gemini з живим контекстом ERP, двоагентний симулятор змін /simsales, тестовий еквайринг ПУМБ (HMAC-SHA256).',
    docsSlug: 'simsales-pumb',
    mechanics: [
      { name: 'ШІ-Асистент (Gemini API + живий контекст)', status: 'done', ref: 'src/screens/AssistantScreen.tsx', detail: 'GET /api/assistant/context і POST /api/assistant/chat із ролями.', aspectCount: 12 },
      { name: 'Безпечна конфігурація Gemini та fallback', status: 'done', ref: 'api/geminiConfig.ts', detail: 'Автоперемикання моделей і локальний fallback при недоступності API.', aspectCount: 8 },
      { name: 'Симулятор змін /simsales (окрема lazy точка)', status: 'done', ref: 'src/simsales/SimSalesPage.tsx', detail: 'Двоагентний сценарій покупець ↔ касир із живим підрахунком чеків.', aspectCount: 12 },
      { name: 'Вкладка звіту зміни в симуляторі', status: 'done', ref: 'src/simsales/ShiftReportTab.tsx', detail: 'Live X-звіт, закриття Z-звіту та JSON-експорт результатів.', aspectCount: 8 },
      { name: 'Тестовий шлюз ПУМБ із HMAC-SHA256', status: 'done', ref: 'api/pumbGateway.ts', detail: '300s replay window, імітація callback, PumbTestTab UI.', aspectCount: 10 },
      { name: 'Чистий рушій simSalesEngine', status: 'done', ref: 'src/simsales/simSalesEngine.ts', detail: 'Детермінований режим роботи без зовнішніх AI-запитів.', aspectCount: 8 },
      { name: 'Стійке збереження payment_intents у PostgreSQL', status: 'partial', ref: 'api/pumbGateway.ts', detail: 'Зараз максимум 200 записів зберігається в оперативній пам’яті.', aspectCount: 8 },
      { name: 'Очищення історії та експорт діалогів ШІ', status: 'partial', ref: 'src/screens/AssistantScreen.tsx', detail: 'Локальна історія є, бракує експорту звітів асистента у PDF/MD.', aspectCount: 6 },
      { name: 'Заміна DEFAULT_PUMB_TEST_SECRET на бойовий контур', status: 'in_progress', ref: 'api/pumbGateway.ts', detail: 'Потрібні бойові ключі мерчанта та винесення в prod env.', aspectCount: 8 },
      { name: 'Реальний інтернет-еквайринг / Tap-to-Pay QR', status: 'planned', ref: 'docs/TERMINAL_PAYMENT_ARCHITECTURE.md', detail: 'Прийом безготівкових оплат прямо на екрані планшета касира.', aspectCount: 16 },
      { name: 'ШІ-підказки закупівель і аномалій списання', status: 'planned', ref: 'src/screens/AssistantScreen.tsx', detail: 'Проактивне виявлення нестач, дивних повернень і падіння маржі.', aspectCount: 14 },
    ],
  },
  {
    id: 'docs_ops',
    name: 'База знань, тести і DevOps',
    shortName: 'Документація і QA',
    sourceRef: 'src/docslib/',
    totalCells: 110,
    summary: 'Приватна база знань /docslib з графом зв’язків, сторінкою прогресу 30×60, автотестами, TypeScript-збіркою та Vercel деплоєм.',
    docsSlug: 'ops-env-deploy',
    mechanics: [
      { name: 'Приватна база знань /docslib (19 об’єктів)', status: 'done', ref: 'src/docslib/data/registry.ts', detail: 'Повна документація модулів, зв’язки, беклінки, TOC та пошук Ctrl+K.', aspectCount: 12 },
      { name: 'Інтерактивний граф знань (mini + global)', status: 'done', ref: 'src/docslib/components/GraphCanvas.tsx', detail: 'Фільтри по модулю, типу, статусу, глибині та фокусу.', aspectCount: 10 },
      { name: 'Сторінка прогресу проєкту 30×60 та журнал', status: 'done', ref: 'src/docslib/components/ProjectProgressView.tsx', detail: '1 800 квадратиків, реальні відсотки, коментарі, беклог і експорт JSON.', aspectCount: 12 },
      { name: 'Набір модульних тестів (POS, ФОП-3, RBAC, R2)', status: 'done', ref: 'src/utils/', detail: 'Покриття дисконтів, швидких товарів, Z-звітів, vault, чатів і безпеки.', aspectCount: 14 },
      { name: 'Архітектурна документація (*.md)', status: 'done', ref: 'CODEBASE_DOCUMENTATION.md', detail: 'Аудит ФОП-3, архітектура R2, терміналів і двоагентного симулятора.', aspectCount: 6 },
      { name: 'Скрипти збірки та лінту (tsc --noEmit)', status: 'partial', ref: 'package.json', detail: 'Локально збирається чисто; на Vercel потрібно узгодити tsx і типи node/vite.', aspectCount: 8 },
      { name: 'Виправлення тесту catalogParser (CSV asset)', status: 'in_progress', ref: 'db/catalogParser.test.ts', detail: 'Єдиний тест з аудиту, що падав через відсутній beer_catalog_1000_c232edd7.csv.', aspectCount: 6 },
      { name: 'Оновлення vite.config.ts (__dirname → import.meta.dirname)', status: 'in_progress', ref: 'vite.config.ts', detail: 'Попередження у Vite 8 при збірці на Vercel.', aspectCount: 4 },
      { name: 'Синхронізація нових екранів у графі /docslib', status: 'partial', ref: 'src/docslib/data/registry.ts', detail: 'Додати окремі вузли для PosModals, BankParser, ProgressTracker і R2 Folders.', aspectCount: 8 },
      { name: 'E2E браузерні тести (Playwright smoke)', status: 'planned', ref: 'package.json', detail: 'Автоматична перевірка login → продаж → повернення → Z-звіт → R2.', aspectCount: 12 },
      { name: 'CI/CD перевірки GitHub Actions перед деплоєм', status: 'planned', ref: 'vercel.json', detail: 'Автозапуск lint + test + build на кожен push у main.', aspectCount: 10 },
      { name: 'Автоматичні бекапи PostgreSQL і моніторинг uptime', status: 'planned', ref: 'db/erpDb.ts', detail: 'Регулярний pg_dump та алерт при недоступності сервера/БД.', aspectCount: 8 },
    ],
  },
];

function buildProgressCells(): ProgressCell[] {
  const cells: ProgressCell[] = [];
  let globalIndex = 0;

  for (const mod of PROGRESS_MODULES_RAW) {
    let emittedForMod = 0;
    const namedCount = mod.mechanics.reduce((sum, m) => sum + (m.aspectCount ?? 1), 0);

    for (const mech of mod.mechanics) {
      const count = mech.aspectCount ?? 1;
      const aspectPool =
        mech.status === 'planned' ? PLANNED_ASPECT_LABELS : ASPECT_LABELS;

      for (let i = 0; i < count; i++) {
        if (emittedForMod >= mod.totalCells) break;
        const aspect =
          count === 1
            ? 'Основна функція'
            : aspectPool[i % aspectPool.length] +
              (i >= aspectPool.length ? ` (${Math.floor(i / aspectPool.length) + 1})` : '');
        const row = Math.floor(globalIndex / MATRIX_COLS) + 1;
        const col = (globalIndex % MATRIX_COLS) + 1;
        cells.push({
          index: globalIndex,
          id: `${mod.id}-${String(emittedForMod + 1).padStart(3, '0')}`,
          row,
          col,
          moduleId: mod.id,
          moduleName: mod.name,
          moduleShortName: mod.shortName,
          title: mech.name,
          aspect,
          status: mech.status,
          sourceRef: mech.ref,
          detail: mech.detail,
          docsSlug: mod.docsSlug,
        });
        globalIndex++;
        emittedForMod++;
      }
    }

    // Guarantee exact module total even if aspect counts ever drift
    while (emittedForMod < mod.totalCells && globalIndex < MATRIX_TOTAL_CELLS) {
      const row = Math.floor(globalIndex / MATRIX_COLS) + 1;
      const col = (globalIndex % MATRIX_COLS) + 1;
      const fallbackStatus: ProgressCellStatus =
        emittedForMod < namedCount ? 'partial' : 'planned';
      cells.push({
        index: globalIndex,
        id: `${mod.id}-${String(emittedForMod + 1).padStart(3, '0')}`,
        row,
        col,
        moduleId: mod.id,
        moduleName: mod.name,
        moduleShortName: mod.shortName,
        title: `${mod.shortName}: розширення покриття`,
        aspect: `Резервний підпункт ${emittedForMod + 1}`,
        status: fallbackStatus,
        sourceRef: mod.sourceRef,
        detail: mod.summary,
        docsSlug: mod.docsSlug,
      });
      globalIndex++;
      emittedForMod++;
    }
  }

  return cells;
}

export const PROGRESS_MODULES: ProgressModuleDef[] = PROGRESS_MODULES_RAW;
export const PROGRESS_CELLS: ProgressCell[] = buildProgressCells();

export const INITIAL_PROGRESS_NOTES: ProgressNote[] = [
  {
    id: 'note-r2-keys',
    kind: 'todo',
    priority: 'high',
    state: 'in_progress',
    moduleId: 'vault',
    title: 'Підключити бойові ключі Cloudflare R2 на Vercel та перевірити Object Lock',
    body: 'У коді вже виправлено S3Client (requestChecksumCalculation/responseChecksumValidation = WHEN_REQUIRED) та додано папки з журналами _activity_logs/ і _folder_index.json. Залишилося прописати дійсні 32-символьний R2_ACCESS_KEY_ID і 64-символьний R2_SECRET_ACCESS_KEY у змінних середовища Vercel та виконати контрольну синхронізацію.',
    author: 'Аудит коду',
    createdAt: '2026-12-22T10:25:00Z',
    sourceRef: 'api/documentVault.ts',
    replies: [
      {
        id: 'rep-r2-1',
        author: 'Нотатка',
        text: 'Раніше помилка довжини 53 замість 32 була через вставлення Cloudflare API Token замість S3 Access Key ID.',
        createdAt: '2026-12-22T10:26:00Z',
      },
    ],
  },
  {
    id: 'note-pg-inmemory',
    kind: 'risk',
    priority: 'high',
    state: 'open',
    moduleId: 'finance',
    title: 'Перенести in-memory стан ФОП-3, Z-звітів, змін і revoked SID у PostgreSQL',
    body: 'Зараз після перезапуску сервера скидаються: Z-звіти, акти техвтрат, плани продажів, зміни, список відкликаних сесій pinta_sid та PUMB payment_intents (макс. 200 шт.). Потрібно створити повноцінні таблиці та міграції в db/erpDb.ts.',
    author: 'Аудит коду',
    createdAt: '2026-12-22T11:00:00Z',
    sourceRef: 'db/erpDb.ts',
    replies: [],
  },
  {
    id: 'note-prro-live',
    kind: 'todo',
    priority: 'high',
    state: 'open',
    moduleId: 'pos',
    title: 'Підключити реальне ПРРО (Checkbox або Вчасно.Каса)',
    body: 'На касі вже є чеки повернення, комбінована оплата, термочек 58/80 мм з QR, X-звіт, Z-звіт і офлайн-черга. Для бойової роботи потрібна пряма інтеграція з провайдером ПРРО (КЕП, фіскальні номери, синхронізація офлайн-чеків із ДПС).',
    author: 'Аудит коду',
    createdAt: '2026-12-22T11:05:00Z',
    sourceRef: 'src/screens/PosScreen.tsx',
    replies: [],
  },
  {
    id: 'note-catalog-csv-test',
    kind: 'risk',
    priority: 'medium',
    state: 'open',
    moduleId: 'docs_ops',
    title: 'Виправити єдиний падаючий тест db/catalogParser.test.ts (відсутній CSV)',
    body: 'Тест очікує файл public/assets/aistudio/beer_catalog_1000_c232edd7.csv, який не присутній у робочій теці (ENOENT). Потрібно або перенести тестову фікстуру у db/fixtures/, або оновити шлях.',
    author: 'Аудит тестів',
    createdAt: '2026-12-22T11:10:00Z',
    sourceRef: 'db/catalogParser.test.ts',
    replies: [],
  },
  {
    id: 'note-vercel-build',
    kind: 'todo',
    priority: 'medium',
    state: 'open',
    moduleId: 'docs_ops',
    title: 'Прибрати попередження Vercel-збірки (tsx, __dirname, TS types)',
    body: 'У лозі деплою Vercel зафіксовані: дублікат "tsx" у package.json (прибрати зайвий), попередження Vite 8 про __dirname у vite.config.ts (замінити на import.meta.dirname) та помилка TS2688 про відсутні type definitions для node і vite/client у TypeScript 7.',
    author: 'Vercel Build Log',
    createdAt: '2026-12-22T11:15:00Z',
    sourceRef: 'vite.config.ts',
    replies: [],
  },
  {
    id: 'note-1c-direct',
    kind: 'todo',
    priority: 'medium',
    state: 'open',
    moduleId: 'finance',
    title: 'Прямий двосторонній HTTP/OData-обмін з 1С / BAS',
    body: 'Зараз працює файловий двосторонній обмін (імпорт CSV/JSON операцій і розширений експорт Z-звітів та чеків). Для повної автоматизації потрібне пряме API до облікової бази 1С/BAS.',
    author: 'Аудит коду',
    createdAt: '2026-12-22T11:20:00Z',
    sourceRef: 'src/utils/bankStatementParser.ts',
    replies: [],
  },
  {
    id: 'note-bank-api',
    kind: 'todo',
    priority: 'medium',
    state: 'open',
    moduleId: 'finance',
    title: 'Автоматичний імпорт банківських виписок через Open Banking API',
    body: 'Зараз користувач завантажує CSV/TSV-виписки Monobank, ПриватБанк, ПУМБ або IBAN вручну. Треба додати фоновий опитувач API та автозвірку сум еквайрингу з Z-звітами по даті і терміналу.',
    author: 'Аудит коду',
    createdAt: '2026-12-22T11:25:00Z',
    sourceRef: 'src/utils/bankStatementParser.ts',
    replies: [],
  },
  {
    id: 'note-ig-viber',
    kind: 'todo',
    priority: 'low',
    state: 'open',
    moduleId: 'chats',
    title: 'Підключити Instagram Direct та Viber Business (зараз лише Telegram)',
    body: 'Екран моніторингу помилок чесно показує обидва канали зі статусом not_connected. Для єдиного вікна переписок потрібні Meta Graph API webhooks (Instagram) і Viber Bot API.',
    author: 'Аудит коду',
    createdAt: '2026-12-22T11:30:00Z',
    sourceRef: 'src/screens/ClientsAndCatalogScreens.tsx',
    replies: [],
  },
  {
    id: 'note-pumb-prod',
    kind: 'risk',
    priority: 'high',
    state: 'open',
    moduleId: 'ai_sim',
    title: 'Перевести тестовий шлюз ПУМБ у бойовий режим',
    body: 'Наразі api/pumbGateway.ts працює із DEFAULT_PUMB_TEST_SECRET та симульованими callback-ами у /simsales. Перед запуском на реальних касах потрібно вимкнути test secret, підключити бойовий мерчант і зберігати payment_intents у PostgreSQL.',
    author: 'Аудит безпеки',
    createdAt: '2026-12-22T11:35:00Z',
    sourceRef: 'api/pumbGateway.ts',
    replies: [],
  },
  {
    id: 'note-offline-idempotency',
    kind: 'todo',
    priority: 'medium',
    state: 'open',
    moduleId: 'pos',
    title: 'Додати idempotencyKey для серверної синхронізації офлайн-черги POS',
    body: 'При нестабільному мобільному інтернеті повторна відправка чеку з офлайн-черги може викликати дублювання. Потрібна серверна дедуплікація по унікальному ключу чека.',
    author: 'Аудит коду',
    createdAt: '2026-12-22T11:40:00Z',
    sourceRef: 'src/utils/posOfflineQueue.ts',
    replies: [],
  },
  {
    id: 'note-escpos',
    kind: 'todo',
    priority: 'low',
    state: 'open',
    moduleId: 'pos',
    title: 'Прямий друк ESC/POS та інтеграція з електронними вагами',
    body: 'Зараз термочек 58/80 мм відкриває стандартний друк браузера. Для пришвидшення обслуговування черги на точках варто додати WebUSB/LAN-друк і зчитування ваги через WebSerial.',
    author: 'Операційний коментар',
    createdAt: '2026-12-22T11:45:00Z',
    sourceRef: 'src/components/pos/PosModals.tsx',
    replies: [],
  },
  {
    id: 'note-taplist',
    kind: 'todo',
    priority: 'medium',
    state: 'open',
    moduleId: 'warehouse',
    title: 'Облік кранів розливу (Taplist), кег і контролю втрат піни',
    body: 'Потрібна прив’язка конкретної кеги до номера крана, відлік залишку літрів, дати підключення, промивки ліній та автоматичне формування акту техвтрат.',
    author: 'Специфіка пивного бізнесу',
    createdAt: '2026-12-22T11:50:00Z',
    sourceRef: 'src/screens/WarehouseScreen.tsx',
    replies: [],
  },
  {
    id: 'note-bundle-split',
    kind: 'comment',
    priority: 'low',
    state: 'open',
    moduleId: 'core',
    title: 'Розбити головний JS-бандл index.js (зараз ~1.47 МБ)',
    body: 'Vite попереджає про чанки понад 500 кБ. Легке розділення через React.lazy для важких екранів (VaultScreen, FinanceScreen, StaffScreen, ChatsScreen) помітно пришвидшить холодний старт на планшетах касирів.',
    author: 'Аудит продуктивності',
    createdAt: '2026-12-22T11:55:00Z',
    sourceRef: 'vite.config.ts',
    replies: [],
  },
  {
    id: 'note-no-nova-poshta',
    kind: 'comment',
    priority: 'low',
    state: 'resolved',
    moduleId: 'orders',
    title: 'Зафіксовано обмеження: без Нової Пошти та онлайн-доставки',
    body: 'Бізнес працює виключно зі своїх роздрібних точок. Інтеграції з Новою Поштою, кур’єрськими службами та онлайн-магазином свідомо виключені зі скоупу проєкту.',
    author: 'Вимога власника',
    createdAt: '2026-12-22T12:00:00Z',
    sourceRef: 'src/screens/OrdersScreen.tsx',
    replies: [],
  },
  {
    id: 'note-vault-pdf-preview',
    kind: 'todo',
    priority: 'low',
    state: 'open',
    moduleId: 'vault',
    title: 'Вбудований прев’ю PDF/JPG та фонова черга OCR для пачок сканів',
    body: 'Зараз документ відкривається через Presigned URL у новій вкладці, а OCR виконується синхронно. Зручно додати вбудований переглядач сканів та асинхронну чергу розпізнавання.',
    author: 'UX-коментар',
    createdAt: '2026-12-22T12:05:00Z',
    sourceRef: 'src/screens/VaultScreen.tsx',
    replies: [],
  },
  {
    id: 'note-playwright-e2e',
    kind: 'todo',
    priority: 'medium',
    state: 'open',
    moduleId: 'docs_ops',
    title: 'Додати E2E smoke-тести (Playwright) та CI-перевірку перед деплоєм',
    body: 'Автоматичний прогін ключових сценаріїв: авторизація → продаж (комбінована оплата) → повернення → Z-звіт → завантаження у R2 → перегляд журналу. Це прикриє регресії при оновленнях.',
    author: 'QA-план',
    createdAt: '2026-12-22T12:10:00Z',
    sourceRef: 'package.json',
    replies: [],
  },
];
