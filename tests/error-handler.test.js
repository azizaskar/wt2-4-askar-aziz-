const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const errorHandler = require('../middlewares/error-handler');

function makeMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

describe('errorHandler PostgreSQL SQLSTATE mapping', () => {
  it('maps 23505 unique violation to 409 Conflict without leaking raw SQL detail', async () => {
    const err = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
      constraint: 'accounts_name_key',
      detail: 'Key (name)=(Kaspi) already exists.'
    });
    const req = { method: 'POST', originalUrl: '/api/accounts' };
    const res = makeMockRes();

    await errorHandler(err, req, res, () => {});
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.error, 'ConflictError');
    assert.ok(!res.body.message.includes('duplicate key value'));
  });

  it('maps 23503 foreign key violation on DELETE to 409 and on POST to 400', async () => {
    const err = Object.assign(new Error('update or delete on table violates foreign key'), {
      code: '23503'
    });

    const resDelete = makeMockRes();
    await errorHandler(err, { method: 'DELETE', originalUrl: '/api/accounts/1' }, resDelete, () => {});
    assert.equal(resDelete.statusCode, 409);

    const resPost = makeMockRes();
    await errorHandler(err, { method: 'POST', originalUrl: '/api/transactions' }, resPost, () => {});
    assert.equal(resPost.statusCode, 400);
  });

  it('maps 22P02 invalid UUID syntax and 23514 check violation to 400', async () => {
    const resUuid = makeMockRes();
    await errorHandler(
      Object.assign(new Error('invalid input syntax for type uuid'), { code: '22P02' }),
      { method: 'GET', originalUrl: '/api/transactions/bad-id' },
      resUuid,
      () => {}
    );
    assert.equal(resUuid.statusCode, 400);
    assert.equal(resUuid.body.error, 'ValidationError');

    const resCheck = makeMockRes();
    await errorHandler(
      Object.assign(new Error('new row violates check constraint'), { code: '23514' }),
      { method: 'POST', originalUrl: '/api/transactions' },
      resCheck,
      () => {}
    );
    assert.equal(resCheck.statusCode, 400);
  });
});
