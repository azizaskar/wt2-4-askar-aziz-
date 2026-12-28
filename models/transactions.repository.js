const { pool, query } = require('../db/pool');

const SORT_COLUMN_MAP = {
  date: 't.date',
  amount: 't.amount',
  createdAt: 't.created_at'
};

function makeBalanceError(message) {
  const err = new Error(message);
  err.name = 'ValidationError';
  err.status = 400;
  err.details = { amount: message };
  return err;
}

function mapTransactionRow(row) {
  return {
    id: row.id,
    accountId: row.account_id,
    accountName: row.account_name,
    categoryId: row.category_id,
    category: row.category_name,
    amount: Number(row.amount),
    type: row.type,
    currency: row.currency.trim(),
    amountKzt: row.amount_kzt !== null && row.amount_kzt !== undefined ? Number(row.amount_kzt) : null,
    date: row.date,
    note: row.note,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at
  };
}

function signedDelta(type, amount) {
  return type === 'income' ? Number(amount) : -Number(amount);
}

async function findAllPaginated({
  q = '',
  type = '',
  category = '',
  accountId = '',
  sort = 'date',
  order = 'desc',
  page = 1,
  limit = 10
} = {}) {
  const conditions = [];
  const params = [];

  if (q) {
    params.push(`%${q}%`);
    conditions.push(
      `(t.note ILIKE $${params.length} OR c.name ILIKE $${params.length} OR t.currency ILIKE $${params.length} OR a.name ILIKE $${params.length})`
    );
  }
  if (type) {
    params.push(type);
    conditions.push(`t.type = $${params.length}`);
  }
  if (category) {
    params.push(category);
    conditions.push(`lower(c.name) = lower($${params.length})`);
  }
  if (accountId) {
    params.push(accountId);
    conditions.push(`t.account_id = $${params.length}`);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sortCol = SORT_COLUMN_MAP[sort] || SORT_COLUMN_MAP.date;
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';

  const countResult = await query(
    `SELECT COUNT(*)::int AS total
     FROM transactions t
     JOIN accounts a ON a.id = t.account_id
     JOIN categories c ON c.id = t.category_id
     ${whereSql}`,
    params
  );
  const total = countResult.rows[0].total;

  const offset = (page - 1) * limit;
  const listParams = [...params, limit, offset];

  const { rows } = await query(
    `SELECT
       t.id,
       t.account_id,
       a.name AS account_name,
       t.category_id,
       c.name AS category_name,
       t.amount,
       t.type,
       t.currency,
       t.amount_kzt,
       to_char(t.date, 'YYYY-MM-DD') AS date,
       t.note,
       t.created_at,
       t.updated_at
     FROM transactions t
     JOIN accounts a ON a.id = t.account_id
     JOIN categories c ON c.id = t.category_id
     ${whereSql}
     ORDER BY ${sortCol} ${sortDir}, t.created_at DESC, t.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams
  );

  return {
    data: rows.map(mapTransactionRow),
    total
  };
}

// Single JOIN query for GET /api/transactions/:id
async function findById(id) {
  const { rows } = await query(
    `SELECT
       t.id,
       t.account_id,
       a.name AS account_name,
       t.category_id,
       c.name AS category_name,
       t.amount,
       t.type,
       t.currency,
       t.amount_kzt,
       to_char(t.date, 'YYYY-MM-DD') AS date,
       t.note,
       t.created_at,
       t.updated_at
     FROM transactions t
     JOIN accounts a ON a.id = t.account_id
     JOIN categories c ON c.id = t.category_id
     WHERE t.id = $1`,
    [id]
  );
  return rows[0] ? mapTransactionRow(rows[0]) : null;
}

// R6: Real two-table SQL transaction (INSERT into transactions + atomic UPDATE on accounts.balance)
async function createWithBalanceUpdate({
  accountId,
  categoryId,
  amount,
  type,
  currency,
  amountKzt,
  accountDeltaAmount,
  date,
  note
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Lock the target account row to prevent concurrent balance race conditions
    const accRes = await client.query(
      `SELECT id, name, currency, balance
       FROM accounts
       WHERE id = $1
       FOR UPDATE`,
      [accountId]
    );
    if (accRes.rows.length === 0) {
      const err = new Error('Referenced account does not exist.');
      err.name = 'ValidationError';
      err.status = 400;
      err.details = { accountId: 'Account not found.' };
      throw err;
    }

    const account = accRes.rows[0];
    const effectiveDelta = signedDelta(type, accountDeltaAmount !== undefined ? accountDeltaAmount : amount);
    const nextBalance = Number(account.balance) + effectiveDelta;

    if (nextBalance < 0) {
      throw makeBalanceError(
        `Insufficient balance on account "${account.name}" (available: ${Number(account.balance).toFixed(2)} ${account.currency.trim()}).`
      );
    }

    // 2. Insert transaction row
    const insertRes = await client.query(
      `INSERT INTO transactions (account_id, category_id, amount, type, currency, amount_kzt, date, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [accountId, categoryId, amount, type, currency, amountKzt, date, note]
    );

    // 3. Atomically update account balance in the same SQL transaction
    await client.query(
      `UPDATE accounts
       SET balance = balance + $1,
           updated_at = now()
       WHERE id = $2`,
      [effectiveDelta, accountId]
    );

    await client.query('COMMIT');
    return findById(insertRes.rows[0].id);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Atomic two-table update: reverts old balance effect, applies new balance effect, updates transaction
async function updateWithBalanceUpdate(
  id,
  { accountId, categoryId, amount, type, currency, amountKzt, oldAccountDeltaAmount, newAccountDeltaAmount, date, note }
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query(
      `SELECT id, account_id, amount, type, currency
       FROM transactions
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );
    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return null;
    }
    const existing = existingRes.rows[0];

    // Lock involved accounts in deterministic order to avoid deadlocks
    const accountIds = Array.from(new Set([existing.account_id, accountId])).sort();
    const lockedAccounts = new Map();
    for (const accId of accountIds) {
      const res = await client.query(
        `SELECT id, name, currency, balance
         FROM accounts
         WHERE id = $1
         FOR UPDATE`,
        [accId]
      );
      if (res.rows.length === 0) {
        const err = new Error('Referenced account does not exist.');
        err.name = 'ValidationError';
        err.status = 400;
        err.details = { accountId: 'Account not found.' };
        throw err;
      }
      lockedAccounts.set(accId, res.rows[0]);
    }

    const revertDelta = -signedDelta(
      existing.type,
      oldAccountDeltaAmount !== undefined ? oldAccountDeltaAmount : Number(existing.amount)
    );
    const applyDelta = signedDelta(
      type,
      newAccountDeltaAmount !== undefined ? newAccountDeltaAmount : amount
    );

    if (existing.account_id === accountId) {
      const acc = lockedAccounts.get(accountId);
      const netDelta = revertDelta + applyDelta;
      if (Number(acc.balance) + netDelta < 0) {
        throw makeBalanceError(`Insufficient balance on account "${acc.name}" after updating transaction.`);
      }
      await client.query(
        `UPDATE accounts SET balance = balance + $1, updated_at = now() WHERE id = $2`,
        [netDelta, accountId]
      );
    } else {
      const oldAcc = lockedAccounts.get(existing.account_id);
      const newAcc = lockedAccounts.get(accountId);
      if (Number(oldAcc.balance) + revertDelta < 0) {
        throw makeBalanceError(`Reverting transaction would make balance negative on account "${oldAcc.name}".`);
      }
      if (Number(newAcc.balance) + applyDelta < 0) {
        throw makeBalanceError(`Insufficient balance on account "${newAcc.name}".`);
      }
      await client.query(
        `UPDATE accounts SET balance = balance + $1, updated_at = now() WHERE id = $2`,
        [revertDelta, existing.account_id]
      );
      await client.query(
        `UPDATE accounts SET balance = balance + $1, updated_at = now() WHERE id = $2`,
        [applyDelta, accountId]
      );
    }

    await client.query(
      `UPDATE transactions
       SET account_id = $2,
           category_id = $3,
           amount = $4,
           type = $5,
           currency = $6,
           amount_kzt = $7,
           date = $8,
           note = $9,
           updated_at = now()
       WHERE id = $1`,
      [id, accountId, categoryId, amount, type, currency, amountKzt, date, note]
    );

    await client.query('COMMIT');
    return findById(id);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Atomic two-table delete: deletes transaction and restores account balance
async function removeWithBalanceUpdate(id, revertAmountOverride) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query(
      `SELECT id, account_id, amount, type
       FROM transactions
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );
    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    const existing = existingRes.rows[0];

    const accRes = await client.query(
      `SELECT id, name, balance
       FROM accounts
       WHERE id = $1
       FOR UPDATE`,
      [existing.account_id]
    );

    const revertDelta = -signedDelta(
      existing.type,
      revertAmountOverride !== undefined ? revertAmountOverride : Number(existing.amount)
    );
    const nextBalance = Number(accRes.rows[0].balance) + revertDelta;
    if (nextBalance < 0) {
      throw makeBalanceError(
        `Cannot delete income transaction because account "${accRes.rows[0].name}" balance would become negative.`
      );
    }

    await client.query(`DELETE FROM transactions WHERE id = $1`, [id]);
    await client.query(
      `UPDATE accounts SET balance = balance + $1, updated_at = now() WHERE id = $2`,
      [revertDelta, existing.account_id]
    );

    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// R7: Aggregate report query with LEFT JOIN + GROUP BY + COUNT / SUM / AVG
async function getSpendingByCategoryReport({ from = '', to = '' } = {}) {
  const joinConds = [`t.category_id = c.id`, `t.type = 'expense'`];
  const params = [];

  if (from) {
    params.push(from);
    joinConds.push(`t.date >= $${params.length}`);
  }
  if (to) {
    params.push(to);
    joinConds.push(`t.date <= $${params.length}`);
  }

  const { rows } = await query(
    `SELECT
       c.id AS category_id,
       c.name AS category,
       c.kind,
       COUNT(t.id)::int AS transaction_count,
       COALESCE(ROUND(SUM(COALESCE(t.amount_kzt, t.amount)), 2), 0)::float8 AS total_spent_kzt,
       COALESCE(ROUND(AVG(COALESCE(t.amount_kzt, t.amount)), 2), 0)::float8 AS avg_spent_kzt,
       COALESCE(MAX(b.limit_amount), 0)::float8 AS budget_limit_kzt
     FROM categories c
     LEFT JOIN transactions t
       ON ${joinConds.join(' AND ')}
     LEFT JOIN budgets b
       ON b.category_id = c.id
     WHERE c.kind IN ('expense', 'both')
     GROUP BY c.id, c.name, c.kind
     ORDER BY total_spent_kzt DESC, c.name ASC`,
    params
  );

  return rows.map((row) => {
    const totalSpentKzt = Number(row.total_spent_kzt);
    const budgetLimitKzt = Number(row.budget_limit_kzt);
    return {
      categoryId: row.category_id,
      category: row.category,
      kind: row.kind,
      transactionCount: Number(row.transaction_count),
      totalSpentKzt,
      avgSpentKzt: Number(row.avg_spent_kzt),
      budgetLimitKzt,
      budgetUsedPercent: budgetLimitKzt > 0 ? Math.round((totalSpentKzt / budgetLimitKzt) * 10000) / 100 : null
    };
  });
}

module.exports = {
  SORT_COLUMN_MAP,
  findAllPaginated,
  findById,
  createWithBalanceUpdate,
  updateWithBalanceUpdate,
  removeWithBalanceUpdate,
  getSpendingByCategoryReport
};
