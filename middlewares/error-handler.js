const { CATEGORIES } = require('../services/transactions.service');

function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  const isApi = req.originalUrl.startsWith('/api/');

  if (status >= 500) {
    console.error(err.stack || err);
  }

  if (isApi) {
    return res.status(status).json({
      error: err.name || (status === 404 ? 'NotFound' : 'ServerError'),
      message: status < 500 ? err.message : 'Internal server error',
      ...(err.details ? { details: err.details } : {})
    });
  }

  // Re-render form with errors and preserved values for 400 / 409 on create/update
  if ((status === 400 || status === 409) && req.formMeta) {
    const errors = err.details || { form: err.message };
    const values = { ...(req.item || {}), ...(req.body || {}) };
    return res.status(status).render('transactions/form', {
      title: req.formMeta.isEdit ? 'Edit Transaction' : 'New Transaction',
      action: req.formMeta.isEdit ? `/transactions/${req.params.id}` : '/transactions',
      isEdit: req.formMeta.isEdit,
      categories: CATEGORIES,
      values,
      errors
    });
  }

  return res.status(status).render('error', {
    title: `${status} Error`,
    status,
    message: status < 500 ? err.message : 'Something went wrong on the server.'
  });
}

module.exports = errorHandler;
