'use strict';

const assert = require('node:assert/strict');
const express = require('express');
const test = require('node:test');
const { createAdminFacilitiesService } = require('../src/admin/facilities.service');
const createAdminRouter = require('../src/admin/admin.routes');
const createRequireAdmin = require('../src/auth/middleware/require-admin');

const expectedUpdatedAt = '2026-12-01T10:00:00.000Z';

function createDeletePool({ bookingRows = [], updatedAt = new Date(expectedUpdatedAt) } = {}) {
  const events = [];
  const connection = {
    async beginTransaction() {
      events.push('begin');
    },
    async commit() {
      events.push('commit');
    },
    async rollback() {
      events.push('rollback');
    },
    release() {
      events.push('release');
    },
    async execute(sql, parameters = []) {
      const statement = sql.replace(/\s+/g, ' ').trim();
      events.push(statement);
      if (statement.startsWith('SELECT facility_id FROM courts')) {
        return [[{ facility_id: '7' }]];
      }
      if (statement.startsWith('SELECT id FROM facilities WHERE id = ? FOR UPDATE')) {
        return [[{ id: '7' }]];
      }
      if (statement.startsWith('SELECT * FROM courts WHERE id = ? FOR UPDATE')) {
        return [[{
          id: '22',
          facility_id: '7',
          name: 'Sân kiểm thử',
          updated_at: updatedAt
        }]];
      }
      if (statement.startsWith('SELECT id FROM time_slots WHERE court_id = ?')) {
        return [[{ id: '101' }, { id: '102' }]];
      }
      if (statement.startsWith('SELECT booking_id FROM booking_slots WHERE court_id = ?')) {
        return [bookingRows];
      }
      if (statement.startsWith('DELETE FROM time_slots WHERE court_id = ?')) {
        return [{ affectedRows: 2 }];
      }
      if (statement.startsWith('DELETE FROM courts WHERE id = ?')) {
        return [{ affectedRows: 1 }];
      }
      if (statement.startsWith('INSERT INTO admin_audit_logs')) {
        return [{ affectedRows: 1 }];
      }
      throw new Error(`Unexpected SQL in test: ${statement}; params=${parameters.length}`);
    }
  };
  return {
    events,
    pool: { getConnection: async () => connection }
  };
}

test('court deletion locks and removes only unreferenced slots and writes audit in one transaction', async () => {
  const { events, pool } = createDeletePool();
  const service = createAdminFacilitiesService(pool);
  const result = await service.deleteCourt('22', {
    expected_updated_at: expectedUpdatedAt
  }, '9');

  assert.deepEqual(result, { id: '22', name: 'Sân kiểm thử' });
  assert.ok(events.indexOf('begin') < events.findIndex((event) => (
    event.startsWith('SELECT id FROM time_slots')
  )));
  assert.ok(events.findIndex((event) => event.startsWith('DELETE FROM time_slots'))
    < events.findIndex((event) => event.startsWith('DELETE FROM courts')));
  assert.ok(events.findIndex((event) => event.startsWith('DELETE FROM courts'))
    < events.findIndex((event) => event.startsWith('INSERT INTO admin_audit_logs')));
  assert.equal(events.at(-2), 'commit');
  assert.equal(events.at(-1), 'release');
});

test('court deletion refuses booking history and rolls back without deleting data', async () => {
  const { events, pool } = createDeletePool({
    bookingRows: [{ booking_id: '41' }, { booking_id: '41' }, { booking_id: '42' }]
  });
  const service = createAdminFacilitiesService(pool);

  await assert.rejects(
    service.deleteCourt('22', { expected_updated_at: expectedUpdatedAt }, '9'),
    (error) => error.status === 409
      && error.code === 'COURT_HAS_BOOKING_HISTORY'
      && error.details.booking_count === 2
  );
  assert.equal(events.some((event) => event.startsWith('DELETE FROM time_slots')), false);
  assert.equal(events.some((event) => event.startsWith('DELETE FROM courts')), false);
  assert.equal(events.some((event) => event.startsWith('INSERT INTO admin_audit_logs')), false);
  assert.ok(events.includes('rollback'));
});

test('court deletion rejects stale timestamps before touching slots', async () => {
  const { events, pool } = createDeletePool({
    updatedAt: new Date('2026-12-02T10:00:00.000Z')
  });
  const service = createAdminFacilitiesService(pool);

  await assert.rejects(
    service.deleteCourt('22', { expected_updated_at: expectedUpdatedAt }, '9'),
    { status: 409, code: 'ADMIN_STALE_DATA' }
  );
  assert.equal(events.some((event) => event.startsWith('SELECT id FROM time_slots')), false);
  assert.ok(events.includes('rollback'));
});

test('court delete route requires authentication and admin role before calling the service', async () => {
  const calls = [];
  const app = express();
  app.use(express.json());
  app.use('/api/v1/admin', createAdminRouter({
    adminFacilitiesService: {
      async deleteCourt(id, body, adminUserId) {
        calls.push({ id, body, adminUserId });
        return { id, name: 'Sân kiểm thử' };
      }
    },
    requireAuth(request, response, next) {
      const role = request.get('x-test-role');
      if (!role) return response.status(401).json({ error: 'Unauthenticated' });
      request.auth = { user: { id: '9', role } };
      return next();
    },
    requireAdmin: createRequireAdmin()
  }));
  app.use((error, request, response, next) => {
    response.status(error.status || 500).json({
      error: { code: error.code || 'INTERNAL_ERROR' }
    });
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const url = `http://127.0.0.1:${server.address().port}/api/v1/admin/courts/22`;
    const options = {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expected_updated_at: expectedUpdatedAt })
    };
    assert.equal((await fetch(url, options)).status, 401);
    assert.equal((await fetch(url, {
      ...options,
      headers: { ...options.headers, 'x-test-role': 'USER' }
    })).status, 403);
    const adminResponse = await fetch(url, {
      ...options,
      headers: { ...options.headers, 'x-test-role': 'ADMIN' }
    });

    assert.equal(adminResponse.status, 200);
    assert.deepEqual(await adminResponse.json(), { id: '22', name: 'Sân kiểm thử' });
    assert.deepEqual(calls, [{
      id: '22',
      body: { expected_updated_at: expectedUpdatedAt },
      adminUserId: '9'
    }]);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
