# Архітектура взаємодії POS-каси з платіжним терміналом

Цей документ описує продакшн-архітектуру карткових оплат між POS-інтерфейсом **«Пивна Кают Компанія»**, бекенд API, фізичним або хмарним платіжним терміналом (еквайринг-шлюзом) та PostgreSQL.

---

## 1. Наскрізний сценарій оплати (від натискання до чеку)

1. **Касир ініціює оплату карткою**: на екрані `Каса` (`PosScreen`) касир формує кошик (`PosCartItem[]`), обирає спосіб оплати **«Картка»** та натискає **«Записати продаж»**.
2. **Бекенд створює ідемпотентний `PaymentIntent` і відправляє рахунок на термінал**:
   - Клієнт генерує `idempotencyKey` (UUID v4) і викликає `POST /api/pos/payments/card-intent`.
   - Бекенд **ніколи не довіряє цінам чи підсумку з браузера**: він підтягує актуальні ціни SKU з PostgreSQL (включно з нормалізованими цінами за `50 г`), обчислює `amountMinor` (у копійках), створює запис у `payment_intents` зі статусом `AWAITING_TERMINAL` і надсилає інвойс-запит до шлюзу терміналу (Cloud Terminal API / WebSocket / локальний міст).
3. **Термінал прокидається, показує суму й очікує оплату**:
   - Після підтвердження інвойсу (`terminalAck`) на терміналі вмикається екран і звуковий сигнал (`WAKE`), відображається назва точки, номер чеку та сума в гривнях (наприклад, `413,00 грн`), після чого термінал чекає на безконтактну оплату, чип або Apple/Google Pay (таймаут зазвичай 60–90 секунд).
   - У цей час POS-інтерфейс показує неблокуючий стан очікування (`Очікуємо оплату на терміналі…`), підписаний на **SSE-потік** (`GET /api/pos/payments/:intentId/events`) з резервним опитуванням (polling).
4. **Асинхронний Callback (Webhook) від терміналу / еквайра**:
   - Після успішної оплати, відхилення чи скасування шлюз надсилає **підписаний HMAC-SHA256 POST-запит** на `POST /api/payments/terminal/callback`.
5. **Атомарна фіксація продажу або обробка відмови**:
   - **Якщо `APPROVED` (Успішно)**: у межах єдиної транзакції PostgreSQL бекенд перевіряє підпис, суму та валюту, переводить `payment_intents.status` з `AWAITING_TERMINAL` → `CAPTURED`, записує фіскальний/касовий чек у `pos_receipts`, створює прибуткову операцію у `finance_operations`, списує залишки на точці (`outlet_stock`) й надсилає подію `PAYMENT_APPROVED` через SSE — каса очищає кошик і підтверджує продаж.
   - **Якщо `DECLINED` / `CANCELLED` / `EXPIRED` (Відмова / Скасування / Таймаут)**: бекенд переводить статус у `FAILED` (або `CANCELLED` / `EXPIRED`), фіксує код і причину відхилення, надсилає `PAYMENT_REJECTED` через SSE та **не створює чек, не записує дохід і не списує товар**. Кошик на касі лишається незмінним — гість може прикласти іншу картку або розрахуватися готівкою.

---

## 2. Діаграма послідовності

```text
Касир / POS UI            Backend API (/api)           PostgreSQL            Шлюз терміналу        Фізичний термінал
       |                          |                         |                         |                        |
       |-- POST card-intent ----->|                         |                         |                        |
       |   (кошик, точка, key)    |-- Перерахунок цін ----->|                         |                        |
       |                          |   та INSERT intent      |                         |                        |
       |                          |   (AWAITING_TERMINAL)   |                         |                        |
       |                          |<-- intent_id, сума -----|                         |                        |
       |                          |                                                   |                        |
       |                          |-- POST /terminal/invoices ----------------------->|                        |
       |                          |   { invoiceId, amountMinor, terminalId }          |-- Підсвітити + сума -->|
       |                          |<-- 202 Accepted (terminalSessionId) --------------|   "413.00 UAH · Tap"   |
       |<-- 202 + intentId -------|                                                   |                        |
       |                          |                                                   |  [Клієнт прикладає]  |
       |-- SSE-підписка --------->|                                                   |<-- EMV / NFC Auth -----|
       |   (очікування на касі)   |                                                   |                        |
       |                          |<== POST /api/payments/terminal/callback ==========|                        |
       |                          |    Headers: X-Terminal-Signature, X-Timestamp     |                        |
       |                          |    Body: { intentId, status, rrn, authCode }      |                        |
       |                          |                                                   |                        |
       |                          | [Перевірка HMAC + Timestamp + Idempotency]        |                        |
       |                          |                                                   |                        |
       |                      alt +--- STATUS == APPROVED ----------------------------+                        |
       |                          |-- BEGIN TX -------------------------------------->|                        |
       |                          |   UPDATE payment_intents -> CAPTURED              |                        |
       |                          |   INSERT pos_receipts + finance_operations        |                        |
       |                          |   UPDATE products stock -= sold_qty               |                        |
       |                          |-- COMMIT TX ------------------------------------->|                        |
       |<-- SSE: APPROVED --------|                                                   |                        |
       |   (чек записано)         |-- 200 OK { received: true } --------------------->|                        |
       |                      else+--- STATUS == DECLINED / CANCELLED / EXPIRED ------+                        |
       |                          |-- UPDATE payment_intents -> FAILED (причина) ---->|                        |
       |<-- SSE: REJECTED --------|                                                   |                        |
       |   (кошик збережено!)     |-- 200 OK { received: true } --------------------->|                        |
```

---

## 3. Машина станів (`payment_intents.status`)

```text
                  +-------------------+
                  |     CREATED       |
                  +---------+---------+
                            | інвойс відправлено на термінал
                            v
                  +-------------------+   таймаут / немає відповіді
                  | AWAITING_TERMINAL |-------------------+
                  +----+----+----+----+                   |
                       |    |    |                        v
      callback:APPROVED|    |    |callback:CANCELLED  +---------+
                       |    |    +------------------> | EXPIRED |
                       |    |                         +---------+
                       |    |callback:DECLINED
                       |    v
                       |  +----------+
                       |  |  FAILED  |  (кошик лишається; можлива повторна спроба)
                       |  +----------+
                       v
                  +----------+
                  | CAPTURED |  --> атомарний запис чеку + фінансів + списання залишків
                  +----+-----+
                       | (опційне скасування / повернення)
                       v
                  +----------+
                  | REFUNDED |
                  +----------+
```

Жорстка умова оновлення в SQL (`WHERE id = $1 AND status = 'AWAITING_TERMINAL'`) гарантує: навіть якщо два однакові callback-и прийдуть одночасно, лише **перший** зафіксує продаж і спише залишки.

---

## 4. Модель даних у PostgreSQL

```sql
CREATE TABLE IF NOT EXISTS public.payment_intents (
  id UUID PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  outlet TEXT NOT NULL,
  cashier_employee_id TEXT NOT NULL,
  terminal_id TEXT NOT NULL,
  terminal_session_id TEXT,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency CHAR(3) NOT NULL DEFAULT 'UAH',
  status TEXT NOT NULL CHECK (
    status IN ('CREATED', 'AWAITING_TERMINAL', 'CAPTURED', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED')
  ),
  cart_snapshot JSONB NOT NULL,
  decline_code TEXT,
  decline_message TEXT,
  acquirer_rrn TEXT,
  auth_code TEXT,
  masked_pan TEXT,
  receipt_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  settled_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payment_intents_status_expires
  ON public.payment_intents (status, expires_at);
```

> **Мінімізація PCI-DSS**: повні номери карток (PAN), Track 2, PIN-блоки чи CVV **ніколи** не проходять через браузер або сервер CRM. У базі зберігаються лише безпечні метадані еквайра (`acquirer_rrn`, `auth_code` та за потреби маскований `masked_pan` на кшталт `4149********1234`).

---

## 5. TypeScript-контракти API

### А. Ініціація інвойсу на термінал (`POST /api/pos/payments/card-intent`)

```ts
export interface CreateCardPaymentIntentRequest {
  outlet: 'Точка «Центр»' | 'Точка «Привоз»' | 'Точка «Таїрова»';
  terminalId: string;
  idempotencyKey: string;
  items: Array<{
    productId: string;
    qty: number;
  }>;
}

export interface CreateCardPaymentIntentResponse {
  ok: true;
  intentId: string;
  status: 'AWAITING_TERMINAL';
  amountMinor: number; // наприклад, 41300 для 413,00 грн
  currency: 'UAH';
  expiresAt: string;   // ISO-8601 (createdAt + 90с)
}
```

### Б. Тіло Callback-запиту від терміналу (`POST /api/payments/terminal/callback`)

```ts
export interface TerminalCallbackPayload {
  intentId: string;
  terminalId: string;
  terminalSessionId: string;
  status: 'APPROVED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';
  amountMinor: number;
  currency: 'UAH';
  rrn?: string;
  authCode?: string;
  maskedPan?: string;
  declineCode?: string;
  declineMessage?: string;
  occurredAt: string;
}
```

---

## 6. Безпека, перевірка підписів і відмовостійкість

1. **Автентифікація Webhook (`HMAC-SHA256` + захист від replay-атак)**:
   - Кожен callback повинен містити заголовки `X-Terminal-Timestamp` (час у секундах) та `X-Terminal-Signature` (`hex(HMAC_SHA256(TERMINAL_WEBHOOK_SECRET, "${timestamp}.${rawBody}"))`).
   - Запити, старші за **300 секунд**, відхиляються; підпис звіряється через `crypto.timingSafeEqual` по сирому тілу запиту (`rawBody`).
   - Оскільки термінал надсилає webhook сервер-сервер (без браузерного cookie та `Origin`), цей маршрут захищається саме HMAC-підписом, а не `requireAuthSession`.
2. **Прив’язка терміналу до торгової точки**:
   - Сервер звіряє `terminalId` із таблицею `outlet_terminals`, щоб касир на `Точка «Таїрова»` не міг випадково чи навмисно засвітити рахунок на терміналі в `Точка «Центр»`.
3. **Звірка суми та валюти**:
   - Перед переходом у `CAPTURED` перевіряється точний збіг `callback.amountMinor === intent.amount_minor` і `callback.currency === 'UAH'`. Будь-яка розбіжність фіксується як інцидент і не допускає часткової оплати без явного дозволу.
4. **Стійкість до втрати callback-у або збою мережі**:
   - **Резервний Active Reconciler**: якщо callback не надійшов за 15 секунд, бекенд сам опитує `GET /terminal/invoices/:terminalSessionId` на боці шлюзу й запускає ту саму атомарну функцію переходу станів.
   - **Скасування з боку каси**: кнопка **«Скасувати на терміналі»** викликає `POST /api/pos/payments/:intentId/cancel`, миттєво гасить екран очікування на терміналі й повертає касу в робочий режим.
   - **Режим офлайн / блекауту**: якщо на точці зникає інтернет, оплата через хмарний термінал коректно завершується з підказкою прийняти **«Готівку»** або провести чек через автономний GSM-термінал із подальшою звіркою.
