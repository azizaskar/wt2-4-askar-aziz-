# WT2 Assignment 3 — Personal Finance Tracker (PostgreSQL & External API)

- **Student:** Askar Aziz
- **Student ID:** 250208
- **Course:** Web Technologies 2 (Back End) — `WT (B) 1208`
- **Domain Variant:** Variant 4 — Personal Finance Tracker
- **Repository:** `https://github.com/azizaskar/wt2-4-askar-aziz-`

---

## 1. Overview & Data Access Choice

In Assignment 3, the JSON file storage from Assignment 2 (`models/transactions.repository.js`) is replaced by **PostgreSQL 18** while preserving all A1 deposit calculator tests and A2 server-rendered EJS pages.

### Why `pg` (Parameterized SQL) Instead of an ORM?
- Full control over explicit SQL queries (`JOIN`, `GROUP BY`, `SELECT ... FOR UPDATE`, `BEGIN / COMMIT / ROLLBACK`).
- Zero hidden N+1 queries: `GET /api/accounts/:id` and `GET /api/transactions/:id` execute in a single `JOIN` query.
- Every query uses parameterized placeholders (`$1, $2, ...`) and a strict column whitelist for `ORDER BY` to prevent SQL injection.
- Direct mapping of PostgreSQL SQLSTATE codes (`23505`, `23503`, `23514`, `22P02`) to clean HTTP responses (`409`, `400`).

---

## 2. Entity-Relationship (ER) Model

```mermaid
erDiagram
    ACCOUNTS {
        uuid id PK
        text name UK "NOT NULL"
        text type "cash|card|savings|bank"
        char_3 currency "ISO 4217"
        numeric_14_2 balance "CHECK >= 0"
        timestamptz created_at
        timestamptz updated_at
    }

    CATEGORIES {
        uuid id PK
        text name UK "NOT NULL"
        text kind "income|expense|both"
        timestamptz created_at
    }

    TRANSACTIONS {
        uuid id PK
        uuid account_id FK "ON DELETE RESTRICT"
        uuid category_id FK "ON DELETE RESTRICT"
        numeric_14_2 amount "CHECK > 0"
        text type "income|expense"
        char_3 currency "ISO 4217"
        numeric_14_2 amount_kzt "Nullable"
        date date "CHECK <= CURRENT_DATE"
        text note "Max 200 chars"
        timestamptz created_at
        timestamptz updated_at
    }

    BUDGETS {
        uuid id PK
        uuid category_id FK "ON DELETE CASCADE"
        char_7 month "YYYY-MM"
        numeric_14_2 limit_amount "CHECK > 0"
        timestamptz created_at
    }

    API_CACHE {
        text cache_key PK
        jsonb payload "NOT NULL"
        timestamptz fetched_at
        timestamptz expires_at
    }

    ACCOUNTS ||--o{ TRANSACTIONS : "holds (1:N)"
    CATEGORIES ||--o{ TRANSACTIONS : "classifies (1:N)"
    CATEGORIES ||--o{ BUDGETS : "limits (1:N)"
```

- **Relationships:** `accounts` (1:N) `transactions`, `categories` (1:N) `transactions` (forming an M:N link between `accounts` and `categories` through `transactions`), and `categories` (1:N) `budgets`.
- **`ON DELETE` Rules:**
  - `transactions.account_id` and `transactions.category_id` use **`ON DELETE RESTRICT`**: deleting an account or category that still has financial transactions is refused (`23503 -> 409 Conflict`) to preserve financial audit history.
  - `budgets.category_id` uses **`ON DELETE CASCADE`**: monthly spending limits have no standalone meaning once an unused category is deleted.

---

## 3. Clean Setup & Run Instructions

### Prerequisites
- Node.js 24+ (uses built-in `fetch` and `AbortSignal.timeout`)
- PostgreSQL 16+ running locally

### Steps
1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Create `.env` from `.env.example`:**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` and set your PostgreSQL credentials in `DATABASE_URL`:
   ```env
   PORT=3000
   DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/wt2_finance
   EXCHANGE_API_BASE_URL=https://open.er-api.com/v6/latest
   EXCHANGE_API_TIMEOUT_MS=5000
   EXCHANGE_CACHE_TTL_MS=600000
   ```
3. **Create tables and seed data (idempotent — safe to run twice):**
   ```bash
   npm run db:setup
   ```
   *(Automatically creates the `wt2_finance` database if it does not exist, applies `db/schema.sql`, and runs `db/seed.sql`.)*
4. **Run unit tests (A1 + A2 + A3 ExchangeRate-API):**
   ```bash
   npm test
   ```
5. **Start the server:**
   ```bash
   npm start
   ```
   Open `http://localhost:3000` in your browser or import the Postman collection from `postman/`.

---

## 4. API Reference

| Method | Endpoint | Description | Status Codes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/transactions` | List transactions (`?q=`, `type`, `category`, `accountId`, `sort`, `order`, `page`, `limit <= 50`) | `200`, `400` |
| `POST` | `/api/transactions` | Create transaction + atomically update `accounts.balance` (`Location` header) | `201`, `400`, `409` |
| `GET` | `/api/transactions/:id` | Single transaction via `JOIN` (supports `?include=external`) | `200`, `400`, `404`, `502`, `504` |
| `PUT` | `/api/transactions/:id` | Update transaction + atomically adjust account balance(s) | `200`, `400`, `404`, `409` |
| `DELETE` | `/api/transactions/:id` | Delete transaction + atomically restore account balance | `204`, `400`, `404` |
| `GET` | `/api/accounts` | List accounts with transaction counts (`?q=`, `type`, `currency`, `sort`, `order`, `page`, `limit`) | `200`, `400` |
| `POST` | `/api/accounts` | Create account (`Location` header) | `201`, `400`, `409` |
| `GET` | `/api/accounts/:id` | Single account + related `transactions` array in one `LEFT JOIN` query | `200`, `400`, `404` |
| `PUT` | `/api/accounts/:id` | Update account details | `200`, `400`, `404`, `409` |
| `DELETE` | `/api/accounts/:id` | Delete account (`409` if transactions reference it) | `204`, `400`, `404`, `409` |
| `GET` | `/api/accounts/:id/transactions` | Paginated transactions for a specific account | `200`, `400`, `404` |
| `POST` | `/api/accounts/:id/transactions` | Create transaction directly under an account | `201`, `400`, `404`, `409` |
| `GET` | `/api/reports/spending-by-category` | Aggregate expense report (`?from=YYYY-MM-DD&to=YYYY-MM-DD`) | `200`, `400` |
| `GET` | `/api/external/rates` | Live ExchangeRate-API conversion (`?base=USD&target=KZT&amount=100`) | `200`, `400`, `404`, `502`, `504` |
| `GET` | `/api/calculate` | A1/A2 deposit calculator JSON | `200`, `400` |

---

## 5. SQL Transaction & Aggregate Report Details

### Multi-Table SQL Transaction (`BEGIN / COMMIT / ROLLBACK`)
Creating, updating, or deleting a transaction in `models/transactions.repository.js` executes inside an explicit PostgreSQL transaction:
1. `BEGIN`
2. `SELECT id, name, currency, balance FROM accounts WHERE id = $1 FOR UPDATE` (row-level lock prevents race conditions)
3. Verifies the resulting balance stays `>= 0` (otherwise throws `400` and triggers `ROLLBACK`)
4. Inserts/updates/deletes the row in `transactions`
5. Updates `accounts.balance` atomically in the same transaction
6. `COMMIT` (or `ROLLBACK` on any error such as `23505` duplicate or `23514` check violation)

### Aggregate Report SQL (`GET /api/reports/spending-by-category`)
```sql
SELECT
  c.id AS category_id,
  c.name AS category,
  c.kind,
  COUNT(t.id)::int AS transaction_count,
  COALESCE(ROUND(SUM(COALESCE(t.amount_kzt, t.amount)), 2), 0)::float8 AS total_spent_kzt,
  COALESCE(ROUND(AVG(COALESCE(t.amount_kzt, t.amount)), 2), 0)::float8 AS avg_spent_kzt,
  COALESCE(MAX(b.limit_amount), 0)::float8 AS budget_limit_kzt
FROM categories c
LEFT JOIN transactions t
  ON t.category_id = c.id
  AND t.type = 'expense'
  AND t.date >= $1
  AND t.date <= $2
LEFT JOIN budgets b
  ON b.category_id = c.id
WHERE c.kind IN ('expense', 'both')
GROUP BY c.id, c.name, c.kind
ORDER BY total_spent_kzt DESC, c.name ASC;
```

---

## 6. External API Integration (ExchangeRate-API)

- **Upstream URL:** Configured via `EXCHANGE_API_BASE_URL` in `.env` (`https://open.er-api.com/v6/latest`).
- **Timeout:** `AbortSignal.timeout(5000)` via Node.js native `fetch`.
- **Cleaned Response (8 fields):** `provider`, `base`, `target`, `rate`, `amount`, `convertedAmount` (server-computed), `updatedAtUtc`, `cached`.
- **Domain Enrichment:**
  - On create/update: computes and stores `amount_kzt` for every transaction.
  - On read (`GET /api/transactions/:id?include=external`): attaches live conversion rates under `external`.
- **Caching (Bonus — PostgreSQL `api_cache`):** Caches upstream responses per base currency for 10 minutes (`600000ms`) in the PostgreSQL `api_cache` table with an in-memory fallback.

---

## 7. Postman Collection

Import both files into Postman:
- Collection: `postman/wt2-variant4-a3.postman_collection.json`
- Environment: `postman/local.postman_environment.json`

Includes full CRUD flow tests (saving created IDs into variables and cleaning up via `DELETE`) plus **7 negative tests** covering `400` validation, `400` invalid UUID (`22P02`), `404` unknown UUID, `409` duplicate account (`23505`), `409` deleting a referenced account (`23503`), `504` external timeout, and `400` insufficient balance SQL rollback.
