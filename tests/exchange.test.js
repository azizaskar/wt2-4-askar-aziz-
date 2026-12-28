const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { getExchangeRate, clearMemoryCache } = require('../services/exchange.client');

describe('exchange.client (ExchangeRate-API)', () => {
  beforeEach(() => {
    clearMemoryCache();
  });

  it('returns cleaned response (<= 10 fields) with computed convertedAmount and caches second call', async () => {
    let fetchCount = 0;
    const fakeFetch = async () => {
      fetchCount += 1;
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            result: 'success',
            base_code: 'USD',
            time_last_update_utc: 'Sun, 28 Dec 2026 00:00:01 +0000',
            rates: { KZT: 500.25, EUR: 0.92 }
          };
        }
      };
    };

    const first = await getExchangeRate(
      { base: 'usd', target: 'kzt', amount: 100 },
      { fetchImpl: fakeFetch, useDbCache: false }
    );
    assert.equal(fetchCount, 1);
    assert.equal(first.base, 'USD');
    assert.equal(first.target, 'KZT');
    assert.equal(first.convertedAmount, 50025);
    assert.equal(first.cached, false);
    assert.ok(Object.keys(first).length <= 10);

    const second = await getExchangeRate(
      { base: 'USD', target: 'KZT', amount: 20 },
      { fetchImpl: fakeFetch, useDbCache: false }
    );
    assert.equal(fetchCount, 1);
    assert.equal(second.cached, true);
    assert.equal(second.convertedAmount, 10005);
  });

  it('rejects invalid currency code or non-positive amount with 400', async () => {
    await assert.rejects(
      () => getExchangeRate({ base: '12', target: 'KZT', amount: -5 }, { useDbCache: false }),
      (err) => err.status === 400 && err.name === 'ValidationError' && Boolean(err.details.base) && Boolean(err.details.amount)
    );
  });

  it('maps unknown target currency to 404', async () => {
    const fakeFetch = async () => ({
      ok: true,
      status: 200,
      async json() {
        return { result: 'success', base_code: 'USD', rates: { KZT: 500 } };
      }
    });

    await assert.rejects(
      () => getExchangeRate({ base: 'USD', target: 'ZZZ', amount: 10 }, { fetchImpl: fakeFetch, useDbCache: false }),
      (err) => err.status === 404
    );
  });

  it('maps upstream 500 error to 502 Bad Gateway', async () => {
    const fakeFetch = async () => ({ ok: false, status: 503 });
    await assert.rejects(
      () => getExchangeRate({ base: 'USD', target: 'KZT', amount: 10 }, { fetchImpl: fakeFetch, useDbCache: false }),
      (err) => err.status === 502
    );
  });

  it('maps AbortSignal timeout to 504 Gateway Timeout', async () => {
    const fakeFetch = async () => {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    };
    await assert.rejects(
      () => getExchangeRate({ base: 'USD', target: 'KZT', amount: 10 }, { fetchImpl: fakeFetch, useDbCache: false }),
      (err) => err.status === 504
    );
  });
});
