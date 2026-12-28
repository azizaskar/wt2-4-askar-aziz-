const { CATEGORIES } = require('../services/transactions.service');
const accountsService = require('../services/accounts.service');

function mapDatabaseError(err, req) {
  // Invalid JSON syntax from express.json()
  if (err.type === 'entity.parse.failed') {
    return {
      status: 400,
      name: 'ValidationError',
      message: 'Malformed JSON request body.'
    };
  }

  // PostgreSQL SQLSTATE codes (R4)
  switch (err.code) {
    case '23505': {
      let message = 'A record with these unique values already exists.';
      if (err.constraint === 'accounts_name_key') {
        message = 'An account with this name already exists.';
      } else if (err.constraint === 'uq_transactions_dedup') {
        message = 'Duplicate transaction: an identical transaction already exists for this account and date.';
      } else if (err.constraint === 'categories_name_key') {
        message = 'A category with this name already exists.';
      } else if (err.constraint === 'uq_budgets_category_month') {
        message = 'A budget for this category and month already exists.';
      }
      return { status: 409, name: 'ConflictError', message };
    }
    case '23001':
    case '23503': {
      if (req.method === 'DELETE' || err.code === '23001') {
        return {
          status: 409,
          name: 'ConflictError',
          message: 'Cannot delete this resource because related transactions still reference it.'
        };
      }
      return {
        status: 400,
        name: 'ValidationError',
        message: 'Referenced resource does not exist.'
      };
    }
    case '23514':
      return {
        status: 400,
        name: 'ValidationError',
        message: 'Input violates a database validation constraint.'
      };
    case '22P02':
      return {
        status: 400,
        name: 'ValidationError',
        message: 'Invalid identifier or value format (expected a valid UUID).'
      };
    case 'ECONNREFUSED':
    case '57P01':
    case '28P01':
      return {
        status: 503,
        name: 'ServiceUnavailable',
        message: 'Database service is currently unavailable.'
      };
    default:
      return null;
  }
}

async function errorHandler(err, req, res, next) {
  const mapped = mapDatabaseError(err, req);
  const status = mapped ? mapped.status : err.status || 500;
  const errorName = mapped ? mapped.name : err.name || (status === 404 ? 'NotFound' : 'ServerError');
  const publicMessage = mapped
    ? mapped.message
    : status < 500 || status === 502 || status === 504
      ? err.message
      : 'Internal server error';

  const isApi = req.originalUrl.startsWith('/api/');

  if (status >= 500) {
    console.error(`[${status}] ${req.method} ${req.originalUrl}:`, err.stack || err.message || err);
  }

  if (isApi) {
    return res.status(status).json({
      error: errorName,
      message: publicMessage,
      ...(err.details && !mapped ? { details: err.details } : {})
    });
  }

  // Re-render form with errors and preserved values for 400 / 409 on create/update
  if ((status === 400 || status === 409) && req.formMeta) {
    const errors = err.details && !mapped ? err.details : { form: publicMessage };
    const values = { ...(req.item || {}), ...(req.body || {}) };
    const accounts = await accountsService.listAllSimple().catch(() => []);
    return res.status(status).render('transactions/form', {
      title: req.formMeta.isEdit ? 'Edit Transaction' : 'New Transaction',
      action: req.formMeta.isEdit ? `/transactions/${req.params.id}` : '/transactions',
      isEdit: req.formMeta.isEdit,
      categories: CATEGORIES,
      accounts,
      values,
      errors
    });
  }

  return res.status(status).render('error', {
    title: `${status} Error`,
    status,
    message: status < 500 ? publicMessage : 'Something went wrong on the server.'
  });
}

module.exports = errorHandler;
