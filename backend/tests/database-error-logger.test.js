'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { logDatabaseError } = require('../src/config/database-error-logger');
const { createApp } = require('../src/app');

test('database error logs contain safe diagnostic fields and redact sensitive text', () => {
  const messages = [];
  const error = Object.assign(
    new Error('query failed with private SQL parameters and personal data'),
    { code: 'ER_BAD_FIELD_ERROR', errno: 1054, sqlState: '42S22' }
  );

  assert.equal(logDatabaseError(error, {
    module: 'admin/facilities',
    operation: 'PATCH /:id',
    requestId: 'request-123',
    logger: { error: (message) => messages.push(message) }
  }), true);

  assert.equal(messages.length, 1);
  const record = JSON.parse(messages[0]);
  assert.equal(Number.isFinite(Date.parse(record.timestamp)), true);
  assert.equal(record.code, 'ER_BAD_FIELD_ERROR');
  assert.equal(record.errno, 1054);
  assert.equal(record.sqlState, '42S22');
  assert.equal(record.message, '[REDACTED]');
  assert.equal(record.sqlMessage, null);
  assert.equal(record.module, 'admin/facilities');
  assert.equal(record.operation, 'PATCH /:id');
  assert.equal(record.requestId, 'request-123');
  assert.doesNotMatch(messages[0], /private SQL parameters|personal data/);
  assert.doesNotMatch(messages[0], /password|token|cookie|session|parameters/i);
});

test('non-database errors are not mislabeled or logged as database failures', () => {
  const messages = [];
  assert.equal(logDatabaseError(new Error('application failure'), {
    module: 'admin',
    operation: 'PATCH /:id',
    logger: { error: (message) => messages.push(message) }
  }), false);
  assert.deepEqual(messages, []);
});

test('database request failures return a generic response and log the generated request ID', async () => {
  const messages = [];
  const error = Object.assign(
    new Error('private SQL and credential values'),
    {
      code: 'ER_ACCESS_DENIED_ERROR',
      errno: 1045,
      sqlState: '28000',
      sqlMessage: "Access denied for user 'app'@'localhost'"
    }
  );
  const app = createApp({
    pool: {
      async execute() {
        throw error;
      }
    },
    env: { APP_ENV: 'test', COOKIE_SECURE: 'false' },
    logger: { error: (message) => messages.push(message) }
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Request Test',
        email: 'request-test@example.test',
        phone: '+84901234567',
        password: 'valid-test-password',
        termsAccepted: true
      })
    });
    const body = await response.json();
    const requestId = response.headers.get('x-request-id');

    assert.equal(response.status, 500);
    assert.equal(body.error.code, 'INTERNAL_ERROR');
    assert.doesNotMatch(JSON.stringify(body), /private SQL|credential values/);
    assert.match(requestId, /^[0-9a-f-]{36}$/i);
    assert.equal(messages.length, 1);
    const record = JSON.parse(messages[0]);
    assert.equal(record.requestId, requestId);
    assert.equal(record.module, 'auth');
    assert.equal(record.operation, 'POST /register');
    assert.equal(record.code, 'ER_ACCESS_DENIED_ERROR');
    assert.equal(record.message, '[REDACTED]');
    assert.equal(record.sqlMessage, "Access denied for user 'app'@'localhost'");
    assert.doesNotMatch(messages[0], /private SQL|credential values/);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((closeError) => (closeError ? reject(closeError) : resolve()));
    });
  }
});
