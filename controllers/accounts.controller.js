const accountsService = require('../services/accounts.service');
const transactionsService = require('../services/transactions.service');

async function listJson(req, res) {
  const result = await accountsService.listAccounts(req.query);
  res.json(result);
}

function showJson(req, res) {
  res.json(req.account);
}

async function createJson(req, res) {
  const created = await accountsService.createAccount(req.validated);
  res.status(201).location(`/api/accounts/${created.id}`).json(created);
}

async function updateJson(req, res) {
  const updated = await accountsService.updateAccount(req.account.id, req.validated);
  res.json(updated);
}

async function deleteJson(req, res) {
  await accountsService.deleteAccount(req.account.id);
  res.status(204).end();
}

async function listTransactionsJson(req, res) {
  const result = await transactionsService.listPaginated(
    { ...req.query, accountId: req.account.id },
    { defaultLimit: 10 }
  );
  res.json({
    data: result.data,
    meta: result.meta
  });
}

async function createTransactionJson(req, res) {
  const created = await transactionsService.createTransaction({
    ...req.validated,
    accountId: req.account.id
  });
  res.status(201).location(`/api/transactions/${created.id}`).json(created);
}

module.exports = {
  listJson,
  showJson,
  createJson,
  updateJson,
  deleteJson,
  listTransactionsJson,
  createTransactionJson
};
