const service = require('../services/transactions.service');

const MSG_LABELS = {
  created: 'Transaction created successfully.',
  updated: 'Transaction updated successfully.',
  deleted: 'Transaction deleted successfully.'
};

async function listPage(req, res) {
  const data = await service.listPaginated(req.query);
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

function newForm(req, res) {
  res.render('transactions/form', {
    title: 'New Transaction',
    action: '/transactions',
    isEdit: false,
    categories: service.CATEGORIES,
    values: {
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

function editForm(req, res) {
  res.render('transactions/form', {
    title: 'Edit Transaction',
    action: `/transactions/${req.item.id}`,
    isEdit: true,
    categories: service.CATEGORIES,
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

// JSON endpoints (R6)
async function listJson(req, res) {
  const items = await service.listFiltered(req.query);
  res.json(items);
}

function showJson(req, res) {
  res.json(req.item);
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
  showJson
};
