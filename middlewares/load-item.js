const service = require('../services/transactions.service');

async function loadItem(req, res, next) {
  const item = await service.getById(req.params.id);
  if (!item) {
    const err = new Error('Transaction not found.');
    err.name = 'NotFound';
    err.status = 404;
    return next(err);
  }
  req.item = item;
  res.locals.item = item;
  next();
}

module.exports = loadItem;
