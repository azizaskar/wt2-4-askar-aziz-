const accountsService = require('../services/accounts.service');

async function loadAccount(req, res, next) {
  const account = await accountsService.getAccountWithTransactions(req.params.id);
  if (!account) {
    const err = new Error('Account not found.');
    err.name = 'NotFound';
    err.status = 404;
    return next(err);
  }
  req.account = account;
  res.locals.account = account;
  next();
}

module.exports = loadAccount;
