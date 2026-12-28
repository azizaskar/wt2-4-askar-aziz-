const repo = require('../models/transactions.repository');
const accountsRepo = require('../models/accounts.repository');
const categoriesRepo = require('../models/categories.repository');
const exchangeClient = require('./exchange.client');

const TYPES = ['income', 'expense'];
const CATEGORIES = [
  'salary',
  'freelance',
  'food',
  'transport',
  'utilities',
  'shopping',
  'health',
  'entertainment',
  'other'
];
const SORT_FIELDS = ['date', 'amount', 'createdAt'];
const SORT_ORDERS = ['asc', 'desc'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Preserved for A2 EJS forms & tests/validate.test.js compatibility
const TRANSACTION_SCHEMA = {
  accountId: {
    type: 'string',
    required: false,
    pattern: UUID_RE,
    patternMessage: 'accountId must be a valid UUID.'
  },
  amount: { type: 'number', required: true, min: 0.01, max: 1_000_000_000, decimals: 2 },
  type: { type: 'enum', required: true, values: TYPES },
  category: { type: 'enum', required: true, values: CATEGORIES },
  date: { type: 'date', required: true },
  currency: {
    type: 'string',
    required: true,
    uppercase: true,
    pattern: /^[A-Z]{3}$/,
    patternMessage: 'currency must be a 3-letter ISO 4217 code (e.g. KZT, USD).'
  },
  note: { type: 'string', required: false, max: 200, default: '' }
};

// JSON API schema: allows specifying either categoryId (UUID) or category (name)
const API_TRANSACTION_SCHEMA = {
  accountId: {
    type: 'string',
    required: false,
    pattern: UUID_RE,
    patternMessage: 'accountId must be a valid UUID.'
  },
  categoryId: {
    type: 'string',
    required: false,
    pattern: UUID_RE,
    patternMessage: 'categoryId must be a valid UUID.'
  },
  category: { type: 'enum', required: false, values: CATEGORIES },
  amount: { type: 'number', required: true, min: 0.01, max: 1_000_000_000, decimals: 2 },
  type: { type: 'enum', required: true, values: TYPES },
  date: { type: 'date', required: true },
  currency: {
    type: 'string',
    required: true,
    uppercase: true,
    pattern: /^[A-Z]{3}$/,
    patternMessage: 'currency must be a 3-letter ISO 4217 code (e.g. KZT, USD).'
  },
  note: { type: 'string', required: false, max: 200, default: '' }
};

function makeError(status, name, message, details) {
  const err = new Error(message);
  err.name = name;
  err.status = status;
  if (details) err.details = details;
  return err;
}

function assertNotFutureDate(dateStr) {
  const today = new Date().toISOString().slice(0, 10);
  if (dateStr > today) {
    throw makeError(400, 'ValidationError', 'Transaction date cannot be in the future.', {
      date: 'Transaction date cannot be in the future.'
    });
  }
}

async function resolveAccount(accountId) {
  if (accountId) {
    const account = await accountsRepo.findById(accountId);
    if (!account) {
      throw makeError(400, 'ValidationError', 'Referenced account not found.', {
        accountId: 'Account does not exist.'
      });
    }
    return account;
  }
  const fallback = await accountsRepo.findDefault();
  if (!fallback) {
    throw makeError(400, 'ValidationError', 'No accounts available. Create an account first.', {
      accountId: 'An account is required.'
    });
  }
  return fallback;
}

async function resolveCategory({ categoryId, category }) {
  if (categoryId) {
    const found = await categoriesRepo.findById(categoryId);
    if (!found) {
      throw makeError(400, 'ValidationError', 'Referenced category not found.', {
        categoryId: 'Category does not exist.'
      });
    }
    return found;
  }
  if (category) {
    const found = await categoriesRepo.findByName(category);
    if (!found) {
      throw makeError(400, 'ValidationError', 'Referenced category not found.', {
        category: `Category "${category}" does not exist.`
      });
    }
    return found;
  }
  throw makeError(400, 'ValidationError', 'Either category or categoryId is required.', {
    category: 'category or categoryId is required.'
  });
}

async function computeEnrichedAmounts(amount, txCurrency, accountCurrency) {
  let amountKzt = null;
  try {
    const kztConv = await exchangeClient.convertAmount(amount, txCurrency, 'KZT');
    amountKzt = kztConv.convertedAmount;
  } catch {
    // Keep core CRUD resilient if ExchangeRate-API is temporarily offline
    amountKzt = txCurrency === 'KZT' ? amount : null;
  }

  let accountDeltaAmount = amount;
  if (txCurrency !== accountCurrency) {
    try {
      const accConv = await exchangeClient.convertAmount(amount, txCurrency, accountCurrency);
      accountDeltaAmount = accConv.convertedAmount;
    } catch {
      accountDeltaAmount = amount;
    }
  }

  return { amountKzt, accountDeltaAmount };
}

async function listPaginated(query = {}, options = {}) {
  const defaultLimit = options.defaultLimit || 10;
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const type = typeof query.type === 'string' ? query.type.trim() : '';
  const category = typeof query.category === 'string' ? query.category.trim() : '';
  const accountId = typeof query.accountId === 'string' ? query.accountId.trim() : '';
  const sort = typeof query.sort === 'string' && query.sort.trim() !== '' ? query.sort.trim() : 'date';
  const order = typeof query.order === 'string' && query.order.trim() !== '' ? query.order.trim() : 'desc';
  const limit = query.limit !== undefined && query.limit !== '' ? Number(query.limit) : defaultLimit;
  const page = query.page !== undefined && query.page !== '' ? Number(query.page) : 1;

  const queryErrors = {};
  if (type && !TYPES.includes(type)) {
    queryErrors.type = `Invalid type filter. Allowed: ${TYPES.join(', ')}.`;
  }
  if (category && !CATEGORIES.includes(category.toLowerCase())) {
    queryErrors.category = `Invalid category filter. Allowed: ${CATEGORIES.join(', ')}.`;
  }
  if (accountId && !UUID_RE.test(accountId)) {
    queryErrors.accountId = 'accountId filter must be a valid UUID.';
  }
  if (!SORT_FIELDS.includes(sort)) {
    queryErrors.sort = `Invalid sort field. Allowed: ${SORT_FIELDS.join(', ')}.`;
  }
  if (!SORT_ORDERS.includes(order)) {
    queryErrors.order = 'Invalid order. Allowed: asc, desc.';
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    queryErrors.limit = 'limit must be an integer between 1 and 50.';
  }
  if (!Number.isInteger(page) || page < 1) {
    queryErrors.page = 'page must be an integer >= 1.';
  }

  if (Object.keys(queryErrors).length > 0) {
    throw makeError(400, 'ValidationError', 'Invalid query parameters.', queryErrors);
  }

  const { data, total } = await repo.findAllPaginated({
    q,
    type,
    category,
    accountId,
    sort,
    order,
    page,
    limit
  });

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    data,
    items: data,
    meta: { page, limit, total },
    page,
    limit,
    total,
    totalPages
  };
}

async function getById(id, { includeExternal = false } = {}) {
  const item = await repo.findById(id);
  if (!item) {
    return null;
  }

  if (includeExternal) {
    const rateInfo = await exchangeClient.getExchangeRate({
      base: item.currency,
      target: 'KZT',
      amount: item.amount
    });
    return {
      ...item,
      external: rateInfo
    };
  }

  return item;
}

async function createTransaction(data) {
  assertNotFutureDate(data.date);
  const account = await resolveAccount(data.accountId);
  const category = await resolveCategory({ categoryId: data.categoryId, category: data.category });
  const { amountKzt, accountDeltaAmount } = await computeEnrichedAmounts(
    data.amount,
    data.currency,
    account.currency
  );

  return repo.createWithBalanceUpdate({
    accountId: account.id,
    categoryId: category.id,
    amount: data.amount,
    type: data.type,
    currency: data.currency,
    amountKzt,
    accountDeltaAmount,
    date: data.date,
    note: data.note || ''
  });
}

async function updateTransaction(id, data) {
  assertNotFutureDate(data.date);
  const existing = await repo.findById(id);
  if (!existing) {
    return null;
  }

  const targetAccountId = data.accountId || existing.accountId;
  const account = await resolveAccount(targetAccountId);
  const oldAccount = targetAccountId === existing.accountId ? account : await resolveAccount(existing.accountId);
  const category = await resolveCategory({ categoryId: data.categoryId, category: data.category });

  const { amountKzt, accountDeltaAmount: newAccountDeltaAmount } = await computeEnrichedAmounts(
    data.amount,
    data.currency,
    account.currency
  );

  let oldAccountDeltaAmount = existing.amount;
  if (existing.currency !== oldAccount.currency) {
    oldAccountDeltaAmount =
      oldAccount.currency === 'KZT' && existing.amountKzt !== null ? existing.amountKzt : existing.amount;
  }

  return repo.updateWithBalanceUpdate(id, {
    accountId: account.id,
    categoryId: category.id,
    amount: data.amount,
    type: data.type,
    currency: data.currency,
    amountKzt,
    oldAccountDeltaAmount,
    newAccountDeltaAmount,
    date: data.date,
    note: data.note || ''
  });
}

async function deleteTransaction(id) {
  const existing = await repo.findById(id);
  if (!existing) {
    return false;
  }
  const account = await accountsRepo.findById(existing.accountId);
  let revertAmount = existing.amount;
  if (account && existing.currency !== account.currency && account.currency === 'KZT' && existing.amountKzt !== null) {
    revertAmount = existing.amountKzt;
  }
  return repo.removeWithBalanceUpdate(id, revertAmount);
}

async function getSpendingReport(query = {}) {
  const from = typeof query.from === 'string' ? query.from.trim() : '';
  const to = typeof query.to === 'string' ? query.to.trim() : '';
  const errors = {};

  if (from && (!DATE_RE.test(from) || Number.isNaN(Date.parse(from)))) {
    errors.from = 'from must be a valid YYYY-MM-DD date.';
  }
  if (to && (!DATE_RE.test(to) || Number.isNaN(Date.parse(to)))) {
    errors.to = 'to must be a valid YYYY-MM-DD date.';
  }
  if (!errors.from && !errors.to && from && to && from > to) {
    errors.from = 'from date must be earlier than or equal to to date.';
  }

  if (Object.keys(errors).length > 0) {
    throw makeError(400, 'ValidationError', 'Invalid report date range.', errors);
  }

  const rows = await repo.getSpendingByCategoryReport({ from, to });
  const totalSpentKzt = Math.round(rows.reduce((sum, r) => sum + r.totalSpentKzt, 0) * 100) / 100;
  const totalTransactions = rows.reduce((sum, r) => sum + r.transactionCount, 0);

  return {
    data: rows,
    meta: {
      from: from || null,
      to: to || null,
      totalSpentKzt,
      totalTransactions,
      categoryCount: rows.length
    }
  };
}

module.exports = {
  TYPES,
  CATEGORIES,
  SORT_FIELDS,
  SORT_ORDERS,
  TRANSACTION_SCHEMA,
  API_TRANSACTION_SCHEMA,
  listPaginated,
  getById,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  getSpendingReport
};
