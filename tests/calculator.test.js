const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { calculateDeposit } = require('../lib/calculator');

describe('calculateDeposit', () => {
  it('typical: monthly capitalization for 2 months', () => {
    const res = calculateDeposit({
      initialAmount: 100000,
      monthlyTopUp: 10000,
      annualRate: 12,
      months: 2,
      capitalization: 'monthly'
    });

    assert.equal(res.totalContributed, 120000);
    assert.equal(res.finalBalance, 122311);
    assert.equal(res.interestEarned, 2311);
    assert.equal(res.category, 'compound');
    assert.equal(res.schedule.length, 2);

  });

  it('typical: no capitalization (simple) for 2 months', () => {
    const res = calculateDeposit({
      initialAmount: 100000,
      monthlyTopUp: 10000,
      annualRate: 12,
      months: 2,
      capitalization: 'none'
    });

    assert.equal(res.totalContributed, 120000);
    assert.equal(res.finalBalance, 122300);
    assert.equal(res.interestEarned, 2300);
    assert.equal(res.category, 'simple');
  });

  it('boundary: 0% annual rate earns 0 interest', () => {
    const res = calculateDeposit({
      initialAmount: 50000,
      monthlyTopUp: 5000,
      annualRate: 0,
      months: 3,
      capitalization: 'monthly'
    });

    assert.equal(res.totalContributed, 65000);
    assert.equal(res.finalBalance, 65000);
    assert.equal(res.interestEarned, 0);
  });

  it('boundary: 1 month with 0 monthly top-up', () => {
    const res = calculateDeposit({
      initialAmount: 100000,
      monthlyTopUp: 0,
      annualRate: 12,
      months: 1,
      capitalization: 'monthly'
    });

    assert.equal(res.finalBalance, 101000);
    assert.equal(res.interestEarned, 1000);
  });

  it('boundary: 0 initial amount with monthly top-up only', () => {
    const res = calculateDeposit({
      initialAmount: 0,
      monthlyTopUp: 10000,
      annualRate: 12,
      months: 1,
      capitalization: 'none'
    });
    
    assert.equal(res.totalContributed, 10000);
    assert.equal(res.finalBalance, 10100);
  });

  it('category: returns compound vs simple correctly', () => {
    const c = calculateDeposit({ initialAmount: 1000, monthlyTopUp: 0, annualRate: 10, months: 1, capitalization: 'monthly' });
    const s = calculateDeposit({ initialAmount: 1000, monthlyTopUp: 0, annualRate: 10, months: 1, capitalization: 'none' });
    assert.equal(c.category, 'compound');
    assert.equal(s.category, 'simple');

  });

});