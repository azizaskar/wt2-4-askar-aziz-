-- WT2 Assignment 3 — Variant 4: Personal Finance Tracker
-- Student: Askar Aziz (ID: 250208)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Accounts (1:N with transactions)
CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 100),
  type text NOT NULL CHECK (type IN ('cash', 'card', 'savings', 'bank')),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  balance numeric(14, 2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Categories (1:N with transactions and budgets)
CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 40),
  kind text NOT NULL CHECK (kind IN ('income', 'expense', 'both')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Transactions (links accounts and categories -> M:N between accounts and categories)
-- ON DELETE RESTRICT: deleting an account or category with existing transactions is blocked (returns 409)
-- to preserve financial audit history.
CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  type text NOT NULL CHECK (type IN ('income', 'expense')),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  amount_kzt numeric(14, 2) CHECK (amount_kzt IS NULL OR amount_kzt >= 0),
  date date NOT NULL CHECK (date <= CURRENT_DATE),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_transactions_dedup UNIQUE (account_id, category_id, date, type, amount, currency, note)
);

-- 4. Monthly Budgets per Category
-- ON DELETE CASCADE: if a category without transactions is removed, its budget targets are removed automatically.
CREATE TABLE IF NOT EXISTS budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  month char(7) NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  limit_amount numeric(14, 2) NOT NULL CHECK (limit_amount > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_budgets_category_month UNIQUE (category_id, month)
);

-- 5. External API Cache (Bonus: PostgreSQL-backed cache for ExchangeRate-API)
CREATE TABLE IF NOT EXISTS api_cache (
  cache_key text PRIMARY KEY,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

-- Indexes on every foreign key and common search/filter/sort columns
CREATE INDEX IF NOT EXISTS idx_transactions_account_id ON transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_transactions_category_id ON transactions(category_id);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);
CREATE INDEX IF NOT EXISTS idx_transactions_note_lower ON transactions(lower(note));
CREATE INDEX IF NOT EXISTS idx_budgets_category_id ON budgets(category_id);
CREATE INDEX IF NOT EXISTS idx_api_cache_expires_at ON api_cache(expires_at);
