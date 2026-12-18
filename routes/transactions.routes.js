const express = require('express');
const controller = require('../controllers/transactions.controller');
const validate = require('../middlewares/validate');
const loadItem = require('../middlewares/load-item');
const { TRANSACTION_SCHEMA } = require('../services/transactions.service');

const router = express.Router();

function markForm(isEdit) {
  return (req, res, next) => {
    req.formMeta = { isEdit };
    next();
  };
}

router.get('/', controller.listPage);
router.get('/new', controller.newForm);
router.post('/', markForm(false), validate(TRANSACTION_SCHEMA), controller.create);

router.get('/:id', loadItem, controller.showPage);
router.get('/:id/edit', loadItem, controller.editForm);
router.post('/:id', loadItem, markForm(true), validate(TRANSACTION_SCHEMA), controller.update);
router.post('/:id/delete', loadItem, controller.remove);

module.exports = router;
