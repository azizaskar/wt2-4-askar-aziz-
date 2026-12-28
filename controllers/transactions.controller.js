const service = require('../services/transactions.service');
const accountsService = require('../services/accounts.service');

const MSG_LABELS = {
  created: 'Transaction created successfully.',
  updated: 'Transaction updated successfully.',
  deleted: 'Transaction deleted successfully.'
};

// A2 EJS server-rendered views (preserved & powered by PostgreSQL)
async function listPage(req, res) {
  const data = await service.listPaginated(req.query, { defaultLimit: 6 });
  res.render('transactions/list', {
    title: 'Transactions',
    items: data.items,
    pagination: {
      page: data.page,
      limit: data.limit,
      total: data.total,
      totalPages: data.totalPages
    },
    filters: {
      q: req.query.q || '',
      type: req.query.type || '',
      category: req.query.category || '',
      sort: req.query.sort || 'date',
      order: req.query.order || 'desc'
    },
    categories: service.CATEGORIES,
    types: service.TYPES,
    flash: MSG_LABELS[req.query.msg] || null
  });
}

async function newForm(req, res) {
  const accounts = await accountsService.listAllSimple();
  res.render('transactions/form', {
    title: 'New Transaction',
    action: '/transactions',
    isEdit: false,
    categories: service.CATEGORIES,
    accounts,
    values: {
      accountId: accounts[0] ? accounts[0].id : '',
      amount: '',
      type: 'expense',
      category: 'food',
      date: new Date().toISOString().slice(0, 10),
      currency: 'KZT',
      note: ''
    },
    errors: {}
  });
}

async function create(req, res) {
  const created = await service.createTransaction(req.validated);
  res.redirect(303, `/transactions/${created.id}?msg=created`);
}

function showPage(req, res) {
  res.render('transactions/show', {
    title: 'Transaction Details',
    item: req.item,
    flash: MSG_LABELS[req.query.msg] || null
  });
}

async function editForm(req, res) {
  const accounts = await accountsService.listAllSimple();
  res.render('transactions/form', {
    title: 'Edit Transaction',
    action: `/transactions/${req.item.id}`,
    isEdit: true,
    categories: service.CATEGORIES,
    accounts,
    values: req.item,
    errors: {}
  });
}

async function update(req, res) {
  const updated = await service.updateTransaction(req.item.id, req.validated);
  res.redirect(303, `/transactions/${updated.id}?msg=updated`);
}

async function remove(req, res) {
  await service.deleteTransaction(req.item.id);
  res.redirect(303, '/transactions?msg=deleted');
}

// A3 JSON REST API endpoints (R5 & R7)
async function listJson(req, res) {
  const result = await service.listPaginated(req.query, { defaultLimit: 10 });
  res.json({
    data: result.data,
    meta: result.meta
  });
}

function showJson(req, res) {
  res.json(req.item);
}

async function createJson(req, res) {
  const created = await service.createTransaction(req.validated);
  res.status(201).location(`/api/transactions/${created.id}`).json(created);
}

async function updateJson(req, res) {
  const updated = await service.updateTransaction(req.item.id, req.validated);
  res.json(updated);
}

async function deleteJson(req, res) {
  await service.deleteTransaction(req.item.id);
  res.status(204).end();
}

async function reportJson(req, res) {
  const report = await service.getSpendingReport(req.query);
  res.json(report);
}

module.exports = {
  listPage,
  newForm,
  create,
  showPage,
  editForm,
  update,
  remove,
  listJson,
  showJson,
  createJson,
  updateJson,
  deleteJson,
  reportJson
};
