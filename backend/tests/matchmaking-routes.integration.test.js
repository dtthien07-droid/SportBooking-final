'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

if (process.env.APP_ENV !== 'test' || process.env.DB_NAME !== 'sportbooking_test') {
  throw new Error(
    'Matchmaking route integration tests require APP_ENV=test and DB_NAME=sportbooking_test.'
  );
}

const { closePool, getPool } = require('../src/config/database');
const { createApp } = require('../src/app');
const matchmakingApi = require('../../frontend/matchmaking/matchmaking-api');

function cookiePair(setCookie) {
  assert.ok(setCookie, 'Login must set a session cookie.');
  return setCookie.split(';', 1)[0];
}

async function requestJson(baseUrl, endpoint, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

test('matchmaking static routes stay ahead of id routes on createApp', async () => {
  const pool = getPool();
  const userEmail = `match-routes-${crypto.randomUUID()}@example.test`;
  const password = crypto.randomBytes(24).toString('base64url');
  let userId;
  let server;

  try {
    const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
    assert.equal(databaseRows[0].database_name, 'sportbooking_test');

    const app = createApp({
      pool,
      env: {
        ...process.env,
        MATCHMAKING_ENABLED: 'true',
        SLOT_GENERATOR_ENABLED: 'false'
      }
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const registration = await requestJson(baseUrl, '/api/v1/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Matchmaking Route Test',
        email: userEmail,
        phone: `+84${String(crypto.randomInt(100000000, 1000000000))}`,
        password,
        termsAccepted: true
      }
    });
    assert.equal(registration.status, 201);
    userId = String((await registration.json()).user.id);
    await pool.execute(
      `UPDATE users SET account_status = 'ACTIVE', updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
      [userId]
    );

    const login = await requestJson(baseUrl, '/api/v1/auth/login', {
      method: 'POST',
      body: { email: userEmail, password }
    });
    assert.equal(login.status, 200);
    const cookie = cookiePair(login.headers.get('set-cookie'));

    const frontendRoot = path.resolve(__dirname, '..', '..', 'frontend');
    const apiSource = fs.readFileSync(
      path.join(frontendRoot, 'matchmaking', 'matchmaking-api.js'),
      'utf8'
    );
    const homeScriptSource = fs.readFileSync(
      path.join(frontendRoot, 'trangchu-user.js'),
      'utf8'
    );
    const homeHtmlSource = fs.readFileSync(
      path.join(frontendRoot, 'trangchu-user.html'),
      'utf8'
    );
    const waitingRoomSource = fs.readFileSync(
      path.join(frontendRoot, 'phong-cho.html'),
      'utf8'
    );
    assert.match(homeScriptSource, /getOwnedRequests|listRequests/);
    assert.match(homeHtmlSource, /matchmaking-api\.js/);
    assert.match(waitingRoomSource, /matchmaking-api\.js/);

    for (const contract of matchmakingApi.endpointContract) {
      const endpoint = contract.path
        .replace(':bookingId', 'not-a-number')
        .replace(':requestId', 'not-a-number');
      const withQuery = ['getMyMatches', 'getOwnedRequests'].includes(contract.name)
        ? `${endpoint}?history=1&page=1&page_size=10`
        : contract.name === 'listRequests'
          ? `${endpoint}?page=1&page_size=12`
          : endpoint;
      const body = contract.name === 'joinRequest'
        ? { format: 'SINGLES' }
        : contract.name === 'setAutoRelax'
          ? { auto_relax: false }
          : undefined;
      const response = await requestJson(
        baseUrl,
        withQuery,
        {
          method: contract.method,
          body,
          ...(contract.authenticated ? { cookie } : {})
        }
      );
      const expectedStatus = contract.path.includes(':') ? 400 : 200;
      assert.equal(response.status, expectedStatus, contract.path);
      const result = await response.json();
      assert.notEqual(result?.error?.code, 'ROUTE_NOT_FOUND', contract.path);
      if ([
        'getMatchConfig',
        'getMyMatches',
        'getOwnedRequests'
      ].includes(contract.name)) {
        assert.equal(response.headers.get('cache-control'), 'no-store');
      }
      if (contract.name === 'getMatchConfig') {
        assert.equal(typeof result.min_decision_minutes, 'number');
      }
    }
    assert.match(apiSource, /\/api\/v1\/match-requests\/mine/);
    assert.match(apiSource, /\/api\/v1\/match-requests\/owned/);
    assert.match(apiSource, /setAutoRelax\(requestId, enabled\)/);

    const invalidIdRoutes = [
      { endpoint: '/api/v1/match-requests/not-a-number', method: 'GET' },
      {
        endpoint: '/api/v1/match-requests/not-a-number/join',
        method: 'POST',
        body: { format: 'SINGLES' }
      },
      { endpoint: '/api/v1/match-requests/not-a-number/relax', method: 'POST' },
      { endpoint: '/api/v1/match-requests/not-a-number/cancel', method: 'POST' },
      {
        endpoint: '/api/v1/match-requests/not-a-number/auto-relax',
        method: 'PATCH',
        body: { auto_relax: true }
      }
    ];
    for (const route of invalidIdRoutes) {
      const response = await requestJson(baseUrl, route.endpoint, {
        method: route.method,
        body: route.body,
        cookie
      });
      assert.equal(response.status, 400, route.endpoint);
      assert.deepEqual(await response.json(), {
        error: {
          code: 'INVALID_MATCH_REQUEST_ID',
          message: 'Yêu cầu tìm đối không hợp lệ.',
          details: {}
        }
      });
    }

    const unknownRoute = await requestJson(
      baseUrl,
      '/api/v1/match-requests/not-a-route/actions',
      { cookie }
    );
    assert.equal(unknownRoute.status, 404);
    assert.equal((await unknownRoute.json()).error.code, 'ROUTE_NOT_FOUND');

    const missingRequest = await requestJson(
      baseUrl,
      '/api/v1/match-requests/999999999',
      { cookie }
    );
    assert.equal(missingRequest.status, 404);
    assert.equal((await missingRequest.json()).error.code, 'MATCH_REQUEST_NOT_FOUND');
  } finally {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
    if (userId) {
      await pool.execute('DELETE FROM user_sessions WHERE user_id = ?', [userId]);
      await pool.execute('DELETE FROM users WHERE id = ?', [userId]);
    }
    await closePool();
  }
});
