const { calculateDeposit } = require('../lib/calculator');
const { validateDepositInput } = require('../lib/validate');

function calculatorPage(req, res) {
  const hasInput = Object.keys(req.query).length > 0;
  if (!hasInput) {
    return res.render('calculator', {
      title: 'Deposit Calculator',
      values: {
        initialAmount: '100000',
        monthlyTopUp: '10000',
        annualRate: '12',
        months: '12',
        capitalization: 'monthly'
      },
      result: null,
      errors: {}
    });
  }

  const check = validateDepositInput(req.query);
  if (!check.ok) {
    return res.status(400).render('calculator', {
      title: 'Deposit Calculator',
      values: req.query,
      result: null,
      errors: check.errors
    });
  }

  const result = calculateDeposit(check.values);
  return res.render('calculator', {
    title: 'Deposit Calculator',
    values: req.query,
    result,
    errors: {}
  });
}

function calculateApi(req, res, next) {
  const check = validateDepositInput(req.query);
  if (!check.ok) {
    const err = new Error('Validation failed.');
    err.name = 'ValidationError';
    err.status = 400;
    err.details = check.errors;
    return next(err);
  }
  const result = calculateDeposit(check.values);
  return res.json({
    input: check.values,
    result,
    calculatedAt: new Date().toISOString()
  });
}

module.exports = { calculatorPage, calculateApi };
