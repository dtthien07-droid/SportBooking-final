'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createApp } = require('../src/app');
const { getSecureCookieSetting } = require('../src/auth/session.cookie');

test('production requires secure session cookies and development can use localhost cookies', () => {
  assert.throws(
    () => getSecureCookieSetting({ APP_ENV: 'production' }),
    /Production requires COOKIE_SECURE=true/
  );
  assert.throws(
    () => getSecureCookieSetting({ APP_ENV: 'production', COOKIE_SECURE: 'false' }),
    /Production requires COOKIE_SECURE=true/
  );
  assert.equal(getSecureCookieSetting({
    APP_ENV: 'production',
    COOKIE_SECURE: 'true'
  }), true);
  assert.equal(getSecureCookieSetting({ APP_ENV: 'development' }), false);
  assert.equal(getSecureCookieSetting({
    APP_ENV: 'development',
    COOKIE_SECURE: 'false'
  }), false);
});

test('app construction rejects production without secure session cookies', () => {
  const pool = { async execute() { return [[], []]; } };
  for (const COOKIE_SECURE of [undefined, 'false']) {
    assert.throws(
      () => createApp({
        pool,
        env: { APP_ENV: 'production', COOKIE_SECURE }
      }),
      /Production requires COOKIE_SECURE=true/
    );
  }
});
