const accountsRepo = require('../models/accounts.repository');

const ACCOUNT_TYPES = ['cash', 'card', 'savings', 'bank'];
const ACCOUNT_SORT_FIELDS = ['name', 'balance', 'type', 'createdAt'];
const SORT_ORDERS = ['asc', 'desc'];

const ACCOUNT_SCHEMA = {
  name: { type: 'string', required: true, min: 2, max: 100 },
  type: { type: 'enum', required: true, values: ACCOUNT_TYPES },
  currency: {
    type: 'string',
    required: true,
    uppercase: true,
    pattern: /^[A-Z]{3}$/,
    patternMessage: 'currency must be a 3-letter ISO 4217 code (e.g. KZT, USD).'
  },
  balance: { type: 'number', required: false, default: 0, min: 0, max: 1_000_000_000, decimals: 2 }
};

function makeError(status, name, message, details) {
  const err = new Error(message);
  err.name = name;
  err.status = status;
  if (details) err.details = details;
  return err;
}

async function listAccounts(query = {}) {
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const type = typeof query.type === 'string' ? query.type.trim() : '';
  const currency = typeof query.currency === 'string' ? query.currency.trim().toUpperCase() : '';
  const sort = typeof query.sort === 'string' && query.sort.trim() !== '' ? query.sort.trim() : 'createdAt';
  const order = typeof query.order === 'string' && query.order.trim() !== '' ? query.order.trim() : 'desc';
  const limit = query.limit !== undefined && query.limit !== '' ? Number(query.limit) : 10;
  const page = query.page !== undefined && query.page !== '' ? Number(query.page) : 1;

  const queryErrors = {};
  if (type && !ACCOUNT_TYPES.includes(type)) {
    queryErrors.type = `Invalid type filter. Allowed: ${ACCOUNT_TYPES.join(', ')}.`;
  }
  if (currency && !/^[A-Z]{3}$/.test(currency)) {
    queryErrors.currency = 'currency filter must be a 3-letter ISO code.';
  }
  if (!ACCOUNT_SORT_FIELDS.includes(sort)) {
    queryErrors.sort = `Invalid sort field. Allowed: ${ACCOUNT_SORT_FIELDS.join(', ')}.`;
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

  const { data, total } = await accountsRepo.findAllPaginated({
    q,
    type,
    currency,
    sort,
    order,
    page,
    limit
  });

  return {
    data,
    meta: { page, limit, total }
  };
}

async function listAllSimple() {
  return accountsRepo.findAllSimple();
}

async function getAccountById(id) {
  return accountsRepo.findById(id);
}

async function getAccountWithTransactions(id) {
  return accountsRepo.findByIdWithTransactions(id);
}

async function createAccount(data) {
  return accountsRepo.create(data);
}

async function updateAccount(id, data) {
  return accountsRepo.update(id, data);
}

async function deleteAccount(id) {
  return accountsRepo.remove(id);
}

module.exports = {
  ACCOUNT_TYPES,
  ACCOUNT_SORT_FIELDS,
  ACCOUNT_SCHEMA,
  listAccounts,
  listAllSimple,
  getAccountById,
  getAccountWithTransactions,
  createAccount,
  updateAccount,
  deleteAccount
};
