const exchangeClient = require('../services/exchange.client');

async function getRates(req, res) {
  const { base = 'USD', target = 'KZT', amount = '1', refresh, timeoutMs } = req.query;
  const options = {};

  if (refresh === 'true' || refresh === '1') {
    options.bypassCache = true;
  }

  if (timeoutMs !== undefined && timeoutMs !== '') {
    const parsed = Number(timeoutMs);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10_000) {
      const err = new Error('Invalid timeoutMs parameter.');
      err.name = 'ValidationError';
      err.status = 400;
      err.details = { timeoutMs: 'timeoutMs must be an integer between 1 and 10000.' };
      throw err;
    }
    options.timeoutMs = parsed;
  }

  const data = await exchangeClient.getExchangeRate({ base, target, amount }, options);
  res.json(data);
}

module.exports = {
  getRates
};
