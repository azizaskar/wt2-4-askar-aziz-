const express = require('express');
const transactionsController = require('../controllers/transactions.controller');
const accountsController = require('../controllers/accounts.controller');
const externalController = require('../controllers/external.controller');
const calculatorController = require('../controllers/calculator.controller');
const validate = require('../middlewares/validate');
const loadItem = require('../middlewares/load-item');
const loadAccount = require('../middlewares/load-account');
const { API_TRANSACTION_SCHEMA } = require('../services/transactions.service');
const { ACCOUNT_SCHEMA } = require('../services/accounts.service');

const router = express.Router();

// Main resource: Transactions CRUD (R5 + R6 SQL Transaction)
router.get('/transactions', transactionsController.listJson);
router.post('/transactions', validate(API_TRANSACTION_SCHEMA), transactionsController.createJson);
router.get('/transactions/:id', loadItem, transactionsController.showJson);
router.put('/transactions/:id', loadItem, validate(API_TRANSACTION_SCHEMA), transactionsController.updateJson);
router.delete('/transactions/:id', loadItem, transactionsController.deleteJson);

// Secondary resource: Accounts CRUD + Nested Transactions (R5)
router.get('/accounts', accountsController.listJson);
router.post('/accounts', validate(ACCOUNT_SCHEMA), accountsController.createJson);
router.get('/accounts/:id', loadAccount, accountsController.showJson);
router.put('/accounts/:id', loadAccount, validate(ACCOUNT_SCHEMA), accountsController.updateJson);
router.delete('/accounts/:id', loadAccount, accountsController.deleteJson);
router.get('/accounts/:id/transactions', loadAccount, accountsController.listTransactionsJson);
router.post(
  '/accounts/:id/transactions',
  loadAccount,
  validate(API_TRANSACTION_SCHEMA),
  accountsController.createTransactionJson
);

// Aggregate Report (R7)
router.get('/reports/spending-by-category', transactionsController.reportJson);

// External API: ExchangeRate-API (R8)
router.get('/external/rates', externalController.getRates);

// A1 / A2 Deposit Calculator API (preserved)
router.get('/calculate', calculatorController.calculateApi);

module.exports = router;
