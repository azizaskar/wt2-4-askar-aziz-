const express = require('express');
const transactionsController = require('../controllers/transactions.controller');
const calculatorController = require('../controllers/calculator.controller');
const loadItem = require('../middlewares/load-item');

const router = express.Router();

router.get('/transactions', transactionsController.listJson);
router.get('/transactions/:id', loadItem, transactionsController.showJson);
router.get('/calculate', calculatorController.calculateApi);

module.exports = router;
