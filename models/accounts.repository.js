const { query } = require('../db/pool');

const SORT_COLUMN_MAP = {
  name: 'a.name',
  balance: 'a.balance',
  type: 'a.type',
  createdAt: 'a.created_at'
};

function mapAccountRow(row) {
  const mapped = {
    id: row.id,
    name: row.name,
    type: row.type,
    currency: row.currency.trim(),
    balance: Number(row.balance),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at
  };
  if (row.transaction_count !== undefined) {
    mapped.transactionCount = Number(row.transaction_count);
  }
  return mapped;
}

async function findAllSimple() {
  const { rows } = await query(
    `SELECT id, name, type, currency, balance, created_at, updated_at
     FROM accounts
     ORDER BY created_at ASC, name ASC`
  );
  return rows.map(mapAccountRow);
}

async function findDefault() {
  const { rows } = await query(
    `SELECT id, name, type, currency, balance, created_at, updated_at
     FROM accounts
     ORDER BY created_at ASC, id ASC
     LIMIT 1`
  );
  return rows[0] ? mapAccountRow(rows[0]) : null;
}

async function findAllPaginated({
  q = '',
  type = '',
  currency = '',
  sort = 'createdAt',
  order = 'desc',
  page = 1,
  limit = 10
} = {}) {
  const conditions = [];
  const params = [];

  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(a.name ILIKE $${params.length} OR a.type ILIKE $${params.length} OR a.currency ILIKE $${params.length})`);
  }
  if (type) {
    params.push(type);
    conditions.push(`a.type = $${params.length}`);
  }
  if (currency) {
    params.push(currency.toUpperCase());
    conditions.push(`a.currency = $${params.length}`);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sortCol = SORT_COLUMN_MAP[sort] || SORT_COLUMN_MAP.createdAt;
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';

  const countResult = await query(
    `SELECT COUNT(*)::int AS total FROM accounts a ${whereSql}`,
    params
  );
  const total = countResult.rows[0].total;

  const offset = (page - 1) * limit;
  const listParams = [...params, limit, offset];

  const { rows } = await query(
    `SELECT
       a.id,
       a.name,
       a.type,
       a.currency,
       a.balance,
       a.created_at,
       a.updated_at,
       COUNT(t.id)::int AS transaction_count
     FROM accounts a
     LEFT JOIN transactions t ON t.account_id = a.id
     ${whereSql}
     GROUP BY a.id
     ORDER BY ${sortCol} ${sortDir}, a.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    data: rows.map(mapAccountRow),
    total
  };
}

async function findById(id) {
  const { rows } = await query(
    `SELECT id, name, type, currency, balance, created_at, updated_at
     FROM accounts
     WHERE id = $1`,
    [id]
  );
  return rows[0] ? mapAccountRow(rows[0]) : null;
}

// Single LEFT JOIN query returning the account along with its related transactions (R5 / Walkthrough)
async function findByIdWithTransactions(id) {
  const { rows } = await query(
    `SELECT
       a.id AS account_id,
       a.name AS account_name,
       a.type AS account_type,
       a.currency AS account_currency,
       a.balance AS account_balance,
       a.created_at AS account_created_at,
       a.updated_at AS account_updated_at,
       t.id AS tx_id,
       t.amount AS tx_amount,
       t.type AS tx_type,
       t.currency AS tx_currency,
       t.amount_kzt AS tx_amount_kzt,
       to_char(t.date, 'YYYY-MM-DD') AS tx_date,
       t.note AS tx_note,
       t.created_at AS tx_created_at,
       t.updated_at AS tx_updated_at,
       c.id AS category_id,
       c.name AS category_name
     FROM accounts a
     LEFT JOIN transactions t ON t.account_id = a.id
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE a.id = $1
     ORDER BY t.date DESC NULLS LAST, t.created_at DESC NULLS LAST`,
    [id]
  );

  if (rows.length === 0) {
    return null;
  }

  const first = rows[0];
  const account = {
    id: first.account_id,
    name: first.account_name,
    type: first.account_type,
    currency: first.account_currency.trim(),
    balance: Number(first.account_balance),
    createdAt: first.account_created_at instanceof Date ? first.account_created_at.toISOString() : first.account_created_at,
    updatedAt: first.account_updated_at instanceof Date ? first.account_updated_at.toISOString() : first.account_updated_at,
    transactions: []
  };

  for (const row of rows) {
    if (row.tx_id) {
      account.transactions.push({
        id: row.tx_id,
        accountId: first.account_id,
        categoryId: row.category_id,
        category: row.category_name,
        amount: Number(row.tx_amount),
        type: row.tx_type,
        currency: row.tx_currency.trim(),
        amountKzt: row.tx_amount_kzt !== null ? Number(row.tx_amount_kzt) : null,
        date: row.tx_date,
        note: row.tx_note,
        createdAt: row.tx_created_at instanceof Date ? row.tx_created_at.toISOString() : row.tx_created_at,
        updatedAt: row.tx_updated_at instanceof Date ? row.tx_updated_at.toISOString() : row.tx_updated_at
      });
    }
  }

  return account;
}

async function create({ name, type, currency, balance }) {
  const { rows } = await query(
    `INSERT INTO accounts (name, type, currency, balance)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, type, currency, balance, created_at, updated_at`,
    [name, type, currency, balance]
  );
  return mapAccountRow(rows[0]);
}

async function update(id, { name, type, currency, balance }) {
  const { rows } = await query(
    `UPDATE accounts
     SET name = $2,
         type = $3,
         currency = $4,
         balance = $5,
         updated_at = now()
     WHERE id = $1
     RETURNING id, name, type, currency, balance, created_at, updated_at`,
    [id, name, type, currency, balance]
  );
  return rows[0] ? mapAccountRow(rows[0]) : null;
}

async function remove(id) {
  const { rows } = await query(
    `DELETE FROM accounts
     WHERE id = $1
     RETURNING id`,
    [id]
  );
  return rows.length > 0;
}

module.exports = {
  SORT_COLUMN_MAP,
  findAllSimple,
  findDefault,
  findAllPaginated,
  findById,
  findByIdWithTransactions,
  create,
  update,
  remove
};
