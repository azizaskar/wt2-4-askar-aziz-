const crypto = require('node:crypto');
const repo = require('../models/transactions.repository');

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

const TRANSACTION_SCHEMA = {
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

function makeError(status, name, message, details) {
  const err = new Error(message);
  err.name = name;
  err.status = status;
  if (details) err.details = details;
  return err;
}

function assertBusinessRules(data, allItems, ignoreId = null) {
  const today = new Date().toISOString().slice(0, 10);
  if (data.date > today) {
    throw makeError(400, 'ValidationError', 'Transaction date cannot be in the future.', {
      date: 'Transaction date cannot be in the future.'
    });
  }

  const normalizedNote = (data.note || '').trim().toLowerCase();
  const duplicate = allItems.find(
    (item) =>
      item.id !== ignoreId &&
      item.date === data.date &&
      item.type === data.type &&
      item.category === data.category &&
      item.amount === data.amount &&
      item.currency === data.currency &&
      (item.note || '').trim().toLowerCase() === normalizedNote
  );

  if (duplicate) {
    throw makeError(
      409,
      'ConflictError',
      'Duplicate transaction: an identical transaction already exists for this date.'
    );
  }
}

async function listFiltered(query = {}) {
  const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
  const type = typeof query.type === 'string' ? query.type.trim() : '';
  const category = typeof query.category === 'string' ? query.category.trim() : '';
  const sort = typeof query.sort === 'string' && query.sort.trim() !== '' ? query.sort.trim() : 'date';
  const order = typeof query.order === 'string' && query.order.trim() !== '' ? query.order.trim() : 'desc';

  const queryErrors = {};
  if (type && !TYPES.includes(type)) {
    queryErrors.type = `Invalid type filter. Allowed: ${TYPES.join(', ')}.`;
  }
  if (category && !CATEGORIES.includes(category)) {
    queryErrors.category = `Invalid category filter. Allowed: ${CATEGORIES.join(', ')}.`;
  }
  if (!SORT_FIELDS.includes(sort)) {
    queryErrors.sort = `Invalid sort field. Allowed: ${SORT_FIELDS.join(', ')}.`;
  }
  if (!SORT_ORDERS.includes(order)) {
    queryErrors.order = 'Invalid order. Allowed: asc, desc.';
  }

  if (Object.keys(queryErrors).length > 0) {
    throw makeError(400, 'ValidationError', 'Invalid query parameters.', queryErrors);
  }

  let items = await repo.findAll();

  if (q) {
    items = items.filter(
      (item) =>
        (item.note || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.currency.toLowerCase().includes(q)
    );
  }
  if (type) {
    items = items.filter((item) => item.type === type);
  }
  if (category) {
    items = items.filter((item) => item.category === category);
  }

  const dir = order === 'asc' ? 1 : -1;
  items.sort((a, b) => {
    if (sort === 'amount') {
      return (a.amount - b.amount) * dir;
    }
    return String(a[sort]).localeCompare(String(b[sort])) * dir;
  });

  return items;
}

async function listPaginated(query = {}) {
  const items = await listFiltered(query);
  const limitRaw = query.limit !== undefined && query.limit !== '' ? Number(query.limit) : 6;
  const pageRaw = query.page !== undefined && query.page !== '' ? Number(query.page) : 1;

  if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > 50) {
    throw makeError(400, 'ValidationError', 'Invalid limit parameter.', { limit: 'Limit must be 1–50.' });
  }
  if (!Number.isInteger(pageRaw) || pageRaw < 1) {
    throw makeError(400, 'ValidationError', 'Invalid page parameter.', { page: 'Page must be >= 1.' });
  }

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limitRaw));
  const page = Math.min(pageRaw, totalPages);
  const start = (page - 1) * limitRaw;

  return {
    items: items.slice(start, start + limitRaw),
    page,
    limit: limitRaw,
    total,
    totalPages
  };
}

async function getById(id) {
  return repo.findById(id);
}

async function createTransaction(data) {
  const allItems = await repo.findAll();
  assertBusinessRules(data, allItems, null);

  const now = new Date().toISOString();
  const record = {
    id: crypto.randomUUID(),
    ...data,
    createdAt: now,
    updatedAt: now
  };
  return repo.create(record);
}

async function updateTransaction(id, data) {
  const allItems = await repo.findAll();
  assertBusinessRules(data, allItems, id);

  return repo.update(id, {
    ...data,
    updatedAt: new Date().toISOString()
  });
}

async function deleteTransaction(id) {
  return repo.remove(id);
}

module.exports = {
  TYPES,
  CATEGORIES,
  SORT_FIELDS,
  SORT_ORDERS,
  TRANSACTION_SCHEMA,
  listFiltered,
  listPaginated,
  getById,
  createTransaction,
  updateTransaction,
  deleteTransaction
};
