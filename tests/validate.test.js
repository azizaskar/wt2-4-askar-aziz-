const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const validate = require('../middlewares/validate');
const { TRANSACTION_SCHEMA } = require('../services/transactions.service');

describe('validate(TRANSACTION_SCHEMA) middleware', () => {
  it('passes valid transaction input and normalizes currency', () => {
    const req = {
      body: {
        amount: '4500.50',
        type: 'expense',
        category: 'food',
        date: '2026-12-10',
        currency: 'kzt',
        note: 'Lunch'
      }
    };
    let nextErr = null;
    validate(TRANSACTION_SCHEMA)(req, {}, (err) => {
      nextErr = err;
    });
    assert.equal(nextErr, undefined);
    assert.equal(req.validated.amount, 4500.5);
    assert.equal(req.validated.currency, 'KZT');
  });

  it('collects all errors at once for invalid fields', () => {
    const req = {
      body: {
        amount: '-10',
        type: 'invalid',
        category: 'unknown',
        date: 'not-a-date',
        currency: '12',
        note: 'ok'
      }
    };
    let nextErr = null;
    validate(TRANSACTION_SCHEMA)(req, {}, (err) => {
      nextErr = err;
    });
    assert.equal(nextErr.status, 400);
    assert.ok(nextErr.details.amount);
    assert.ok(nextErr.details.type);
    assert.ok(nextErr.details.category);
    assert.ok(nextErr.details.date);
    assert.ok(nextErr.details.currency);
  });
});
