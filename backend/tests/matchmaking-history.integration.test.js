'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

if (process.env.APP_ENV !== 'test' || process.env.DB_NAME !== 'sportbooking_test') {
  throw new Error(
    'Matchmaking history integration tests require APP_ENV=test and DB_NAME=sportbooking_test.'
  );
}

const { closePool, getPool } = require('../src/config/database');
const { createApp } = require('../src/app');

function localDateOffset(days) {
  const date = new Date(Date.now() + 7 * 60 * 60 * 1000);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function cookiePair(setCookie) {
  assert.ok(setCookie, 'Login must set a session cookie.');
  return setCookie.split(';', 1)[0];
}

async function requestJson(baseUrl, endpoint, {
  method = 'GET',
  body,
  cookie
} = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

test('history APIs return owner and joiner data, filters and pagination only for the viewer', async () => {
  const pool = getPool();
  const suffix = crypto.randomUUID();
  const password = crypto.randomBytes(24).toString('base64url');
  const userIds = [];
  const bookingIds = [];
  const requestIds = [];
  const slotIds = [];
  const simulateMissingAutoRelax = process.env.MATCH_TEST_MISSING_AUTO_RELAX === 'true';
  let autoRelaxDropped = false;
  let facilityId;
  let courtId;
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

    async function createUser(fullName, label) {
      const email = `match-history-${label}-${suffix}@example.test`;
      const phone = `+84${String(crypto.randomInt(100000000, 1000000000))}`;
      const registration = await requestJson(baseUrl, '/api/v1/auth/register', {
        method: 'POST',
        body: {
          fullName,
          email,
          phone,
          password,
          termsAccepted: true
        }
      });
      assert.equal(registration.status, 201, await registration.clone().text());
      const registered = await registration.json();
      const userId = String(registered.user.id);
      userIds.push(userId);
      await pool.execute(
        `UPDATE users SET account_status = 'ACTIVE', updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
        [userId]
      );
      const login = await requestJson(baseUrl, '/api/v1/auth/login', {
        method: 'POST',
        body: { email, password }
      });
      assert.equal(login.status, 200);
      return { userId, email, phone, cookie: cookiePair(login.headers.get('set-cookie')) };
    }

    const owner = await createUser('Trúc Lam', 'owner');
    const joiner = await createUser('Thanh Hiền', 'joiner');
    const otherOwner = await createUser('Người tạo khác', 'other');

    const [facilityResult] = await pool.execute(
      `INSERT INTO facilities
         (name, address, district, amenities, is_active, is_seed, created_at, updated_at)
       VALUES (?, ?, ?, ?, TRUE, FALSE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [`Match history test ${suffix}`, 'Test address', 'Test district', '[]']
    );
    facilityId = String(facilityResult.insertId);
    const [courtResult] = await pool.execute(
      `INSERT INTO courts
         (facility_id, name, sport_type, price_normal, price_peak, is_active, is_seed,
          created_at, updated_at)
       VALUES (?, ?, 'BADMINTON', 120000, 150000, TRUE, FALSE,
               UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [facilityId, `Match history court ${suffix}`]
    );
    courtId = String(courtResult.insertId);

    const serviceDate = localDateOffset(2);
    for (const [startsAt, endsAt] of [
      ['18:00:00', '19:00:00'],
      ['19:00:00', '20:00:00'],
      ['20:00:00', '21:00:00']
    ]) {
      const [slotResult] = await pool.execute(
        `INSERT INTO time_slots
           (court_id, service_date, starts_at, ends_at, price, status,
            created_at, updated_at)
         VALUES (?, ?, ?, ?, 120000, 'AVAILABLE', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [courtId, serviceDate, startsAt, endsAt]
      );
      slotIds.push(String(slotResult.insertId));
    }

    async function createPaidRequest(user, slotId, matchPreference) {
      const bookingResponse = await requestJson(baseUrl, '/api/v1/bookings', {
        method: 'POST',
        cookie: user.cookie,
        body: {
          slot_ids: [slotId],
          payment_option: 'FULL',
          match_preference: matchPreference
        }
      });
      assert.equal(bookingResponse.status, 201, await bookingResponse.clone().text());
      const bookingId = String((await bookingResponse.json()).booking_id);
      bookingIds.push(bookingId);
      const paymentResponse = await requestJson(
        baseUrl,
        `/api/v1/bookings/${bookingId}/payment-attempts`,
        {
          method: 'POST',
          cookie: user.cookie,
          body: { method: 'MOMO', simulation_result: 'SUCCESS' }
        }
      );
      assert.equal(paymentResponse.status, 201, await paymentResponse.clone().text());
      const paymentBody = await paymentResponse.json();
      assert.equal(paymentBody.match_request.status, 'SEARCHING');
      requestIds.push(String(paymentBody.match_request.id));
      return requestIds.at(-1);
    }

    const ownerRequestId = await createPaidRequest(owner, slotIds[0], {
      mode: 'CRITERIA',
      gender: 'FEMALE',
      skill: 'GOOD',
      format: 'SINGLES'
    });
    const matchedRequestId = await createPaidRequest(otherOwner, slotIds[1], {
      mode: 'RANDOM',
      format: 'SINGLES'
    });
    const expiredRequestId = await createPaidRequest(otherOwner, slotIds[2], {
      mode: 'RANDOM',
      format: 'SINGLES'
    });

    await pool.execute(
      `UPDATE match_requests
       SET status = 'MATCHED', matched_user_id = ?, match_code = ?,
           matched_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3),
           created_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 2 MINUTE)
       WHERE id = ?`,
      [joiner.userId, `SPB-MATCH-${suffix.slice(0, 8)}A`, matchedRequestId]
    );
    await pool.execute(
      `INSERT INTO match_request_events
         (booking_id, match_request_id, actor_user_id, event_type, event_key,
          from_status, to_status, created_at)
       VALUES (?, ?, ?, 'JOIN_REQUESTED', ?, 'SEARCHING', 'MATCHED', UTC_TIMESTAMP(3))`,
      [bookingIds[1], matchedRequestId, joiner.userId, `history:${suffix}:matched`]
    );
    await pool.execute(
      `UPDATE match_requests
       SET status = 'EXPIRED', matched_user_id = NULL, match_code = NULL,
           updated_at = UTC_TIMESTAMP(3),
           created_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 MINUTE)
       WHERE id = ?`,
      [expiredRequestId]
    );
    await pool.execute(
      `INSERT INTO match_request_events
         (booking_id, match_request_id, actor_user_id, event_type, event_key,
          from_status, to_status, created_at)
       VALUES (?, ?, ?, 'JOIN_REQUESTED', ?, 'SEARCHING', 'SEARCHING', UTC_TIMESTAMP(3))`,
      [bookingIds[2], expiredRequestId, joiner.userId, `history:${suffix}:expired`]
    );

    const ownerHistory = await requestJson(
      baseUrl,
      '/api/v1/match-requests/owned?history=1&status=SEARCHING&page=1&page_size=10',
      { cookie: owner.cookie }
    );
    assert.equal(ownerHistory.status, 200, await ownerHistory.clone().text());
    const ownerBody = await ownerHistory.json();
    assert.equal(ownerBody.pagination.total, 1);
    assert.equal(ownerBody.match_requests[0].id, ownerRequestId);
    assert.equal(ownerBody.match_requests[0].search_mode, 'CRITERIA');
    assert.equal(ownerBody.match_requests[0].skill_criterion, 'GOOD');
    assert.equal(ownerBody.match_requests[0].format, 'SINGLES');

    const ownerRequestDetail = await requestJson(
      baseUrl,
      `/api/v1/match-requests/${ownerRequestId}`,
      { cookie: owner.cookie }
    );
    assert.equal(ownerRequestDetail.status, 200, await ownerRequestDetail.clone().text());
    const ownerRequestDetailBody = await ownerRequestDetail.json();
    assert.equal(ownerRequestDetailBody.match_request.status, 'SEARCHING');
    assert.equal(ownerRequestDetailBody.match_request.skill_criterion, 'GOOD');
    assert.equal(ownerRequestDetailBody.match_request.format, 'SINGLES');

    const ownerBookingDetail = await requestJson(
      baseUrl,
      `/api/v1/bookings/${bookingIds[0]}`,
      { cookie: owner.cookie }
    );
    assert.equal(ownerBookingDetail.status, 200, await ownerBookingDetail.clone().text());
    const ownerBookingDetailBody = await ownerBookingDetail.json();
    assert.equal(ownerBookingDetailBody.match_request.status, 'SEARCHING');
    assert.equal(ownerBookingDetailBody.match_request.search_mode, 'CRITERIA');

    const joinerHistory = await requestJson(
      baseUrl,
      '/api/v1/match-requests/mine?history=1&page=1&page_size=1',
      { cookie: joiner.cookie }
    );
    assert.equal(joinerHistory.status, 200, await joinerHistory.clone().text());
    const joinerBody = await joinerHistory.json();
    assert.equal(joinerBody.pagination.total, 2);
    assert.equal(joinerBody.pagination.total_pages, 2);
    assert.equal(joinerBody.match_requests[0].id, expiredRequestId);
    for (const request of joinerBody.match_requests) {
      assert.equal(Object.hasOwn(request, 'phone'), false);
      assert.equal(Object.hasOwn(request, 'email'), false);
    }

    for (const [status, expectedId] of [
      ['MATCHED', matchedRequestId],
      ['EXPIRED', expiredRequestId]
    ]) {
      const filtered = await requestJson(
        baseUrl,
        `/api/v1/match-requests/mine?history=1&status=${status}&page=1&page_size=10`,
        { cookie: joiner.cookie }
      );
      assert.equal(filtered.status, 200, await filtered.clone().text());
      const filteredBody = await filtered.json();
      assert.equal(filteredBody.pagination.total, 1);
      assert.equal(filteredBody.match_requests[0].id, expectedId);
    }

    const otherOwnerHistory = await requestJson(
      baseUrl,
      '/api/v1/match-requests/owned?history=1&page=1&page_size=10',
      { cookie: otherOwner.cookie }
    );
    assert.equal(otherOwnerHistory.status, 200);
    assert.equal((await otherOwnerHistory.json()).pagination.total, 2);

    const ownerCannotSeeJoinerHistory = await requestJson(
      baseUrl,
      '/api/v1/match-requests/mine?history=1&page=1&page_size=10',
      { cookie: owner.cookie }
    );
    assert.equal(ownerCannotSeeJoinerHistory.status, 200);
    assert.equal((await ownerCannotSeeJoinerHistory.json()).pagination.total, 0);

    const joinerOwnRequests = await requestJson(
      baseUrl,
      '/api/v1/match-requests/owned?history=1&page=1&page_size=10',
      { cookie: joiner.cookie }
    );
    assert.equal(joinerOwnRequests.status, 200);
    assert.equal((await joinerOwnRequests.json()).pagination.total, 0);

    const ownerOpenRequest = await requestJson(
      baseUrl,
      `/api/v1/bookings/${bookingIds[0]}/match-requests`,
      { method: 'POST', cookie: owner.cookie }
    );
    assert.equal(ownerOpenRequest.status, 200, await ownerOpenRequest.clone().text());
    assert.equal((await ownerOpenRequest.json()).match_request.status, 'SEARCHING');

    for (const [user, expectedOpponent, expectedEmail, expectedPhone] of [
      [otherOwner, 'Thanh Hiền', joiner.email, joiner.phone],
      [joiner, 'Người tạo khác', otherOwner.email, otherOwner.phone]
    ]) {
      const resultResponse = await requestJson(
        baseUrl,
        `/api/v1/match-requests/${matchedRequestId}/result`,
        { cookie: user.cookie }
      );
      assert.equal(resultResponse.status, 200, await resultResponse.clone().text());
      const result = await resultResponse.json();
      assert.equal(result.match_request.effective_status, 'MATCHED');
      assert.equal(result.match_request.opponent.full_name, expectedOpponent);
      assert.equal(result.match_request.opponent.email, expectedEmail);
      assert.equal(result.match_request.opponent.phone, expectedPhone);
      assert.equal(result.match_request.owner_user_id, undefined);
      assert.equal(result.match_request.booking_id, undefined);
    }

    const thirdPartyResult = await requestJson(
      baseUrl,
      `/api/v1/match-requests/${matchedRequestId}/result`,
      { cookie: owner.cookie }
    );
    assert.equal(thirdPartyResult.status, 404);
    assert.equal((await thirdPartyResult.json()).error.code, 'MATCH_REQUEST_NOT_FOUND');

    if (simulateMissingAutoRelax) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      server = null;
      await pool.execute('ALTER TABLE match_requests DROP COLUMN auto_relax');
      autoRelaxDropped = true;

      const fallbackApp = createApp({
        pool,
        env: {
          ...process.env,
          MATCHMAKING_ENABLED: 'true',
          SLOT_GENERATOR_ENABLED: 'false'
        }
      });
      server = fallbackApp.listen(0, '127.0.0.1');
      await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
      const fallbackBaseUrl = `http://127.0.0.1:${server.address().port}`;

      const fallbackDetail = await requestJson(
        fallbackBaseUrl,
        `/api/v1/bookings/${bookingIds[0]}`,
        { cookie: owner.cookie }
      );
      assert.equal(fallbackDetail.status, 200, await fallbackDetail.clone().text());
      const fallbackDetailBody = await fallbackDetail.json();
      assert.equal(fallbackDetailBody.match_request.status, 'SEARCHING');
      assert.equal(Number(fallbackDetailBody.match_request.auto_relax), 0);

      const fallbackList = await requestJson(
        fallbackBaseUrl,
        '/api/v1/match-requests',
        { cookie: joiner.cookie }
      );
      assert.equal(fallbackList.status, 200, await fallbackList.clone().text());
      assert.ok(Array.isArray((await fallbackList.json()).match_requests));

      for (const [endpoint, cookie] of [
        ['/api/v1/match-requests/owned', owner.cookie],
        ['/api/v1/match-requests/owned?history=1', owner.cookie],
        ['/api/v1/match-requests/mine', joiner.cookie],
        ['/api/v1/match-requests/mine?history=1', joiner.cookie],
        [`/api/v1/match-requests/${ownerRequestId}`, owner.cookie],
        [`/api/v1/match-requests/${matchedRequestId}/result`, joiner.cookie],
        [`/api/v1/courts/${courtId}/time-slots?date=${serviceDate}`, owner.cookie],
        [`/api/v1/bookings/${bookingIds[0]}/payments`, owner.cookie],
        ['/api/v1/bookings?mine=true&page=1&page_size=10', owner.cookie]
      ]) {
        const response = await requestJson(fallbackBaseUrl, endpoint, { cookie });
        assert.equal(response.status, 200, `${endpoint}: ${await response.clone().text()}`);
      }

      await pool.execute(
        'UPDATE users SET role = ? WHERE id = ?',
        ['ADMIN', otherOwner.userId]
      );
      const adminDashboard = await requestJson(
        fallbackBaseUrl,
        '/api/v1/admin/dashboard',
        { cookie: otherOwner.cookie }
      );
      assert.equal(adminDashboard.status, 200, await adminDashboard.clone().text());
      const adminEvents = await requestJson(
        fallbackBaseUrl,
        '/api/v1/admin/match-requests/events',
        { cookie: otherOwner.cookie }
      );
      assert.equal(adminEvents.status, 200, await adminEvents.clone().text());

      const fallbackResult = await requestJson(
        fallbackBaseUrl,
        `/api/v1/match-requests/${matchedRequestId}/result`,
        { cookie: joiner.cookie }
      );
      assert.equal(fallbackResult.status, 200, await fallbackResult.clone().text());
      assert.equal((await fallbackResult.json()).match_request.opponent.full_name, 'Người tạo khác');

      await pool.execute(
        'DELETE FROM match_request_events WHERE match_request_id = ?',
        [ownerRequestId]
      );
      await pool.execute('DELETE FROM match_requests WHERE id = ?', [ownerRequestId]);
      const schemaBlockedOpen = await requestJson(
        fallbackBaseUrl,
        `/api/v1/bookings/${bookingIds[0]}/match-requests`,
        { method: 'POST', cookie: owner.cookie }
      );
      assert.equal(schemaBlockedOpen.status, 503, await schemaBlockedOpen.clone().text());
      assert.deepEqual(await schemaBlockedOpen.json(), {
        error: {
          code: 'MATCH_SCHEMA_NOT_READY',
          message: 'Cơ sở dữ liệu chưa cập nhật, hãy chạy migration cho Module 11',
          details: {}
        }
      });
    }
  } finally {
    const cleanupErrors = [];
    const cleanup = async (operation) => {
      try {
        await operation();
      } catch (error) {
        cleanupErrors.push(error);
      }
    };
    if (autoRelaxDropped) {
      await cleanup(() => pool.execute(
        'ALTER TABLE match_requests ADD COLUMN auto_relax BOOLEAN NOT NULL DEFAULT FALSE'
      ));
    }
    if (server) {
      await cleanup(() => new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      }));
    }
    if (requestIds.length > 0) {
      const requestMarks = requestIds.map(() => '?').join(', ');
      await cleanup(() => pool.execute(
        `DELETE FROM notifications
         WHERE resource_type = 'MATCH_REQUEST' AND resource_id IN (${requestMarks})`,
        requestIds
      ));
      if (bookingIds.length > 0) {
        const bookingMarks = bookingIds.map(() => '?').join(', ');
        await cleanup(() => pool.execute(
          `DELETE FROM match_request_events WHERE booking_id IN (${bookingMarks})`,
          bookingIds
        ));
        await cleanup(() => pool.execute(
          `DELETE FROM match_requests WHERE booking_id IN (${bookingMarks})`,
          bookingIds
        ));
      }
    }
    if (bookingIds.length > 0) {
      const bookingMarks = bookingIds.map(() => '?').join(', ');
      await cleanup(() => pool.execute(
        `DELETE FROM booking_tickets WHERE booking_id IN (${bookingMarks})`,
        bookingIds
      ));
      await cleanup(async () => {
        const [paymentRows] = await pool.execute(
          `SELECT id FROM payments WHERE booking_id IN (${bookingMarks})`,
          bookingIds
        );
        if (paymentRows.length > 0) {
          const paymentIds = paymentRows.map((row) => String(row.id));
          const paymentMarks = paymentIds.map(() => '?').join(', ');
          await pool.execute(
            `DELETE FROM payment_attempts WHERE payment_id IN (${paymentMarks})`,
            paymentIds
          );
        }
      });
      await cleanup(() => pool.execute(
        `DELETE FROM booking_slots WHERE booking_id IN (${bookingMarks})`,
        bookingIds
      ));
      await cleanup(() => pool.execute(
        `UPDATE time_slots
         SET current_booking_id = NULL, lock_expires_at = NULL, status = 'AVAILABLE'
         WHERE current_booking_id IN (${bookingMarks})`,
        bookingIds
      ));
      await cleanup(() => pool.execute(
        `DELETE FROM payments WHERE booking_id IN (${bookingMarks})`,
        bookingIds
      ));
      await cleanup(() => pool.execute(
        `DELETE FROM bookings WHERE id IN (${bookingMarks})`,
        bookingIds
      ));
    }
    for (const slotId of slotIds) {
      await cleanup(() => pool.execute('DELETE FROM time_slots WHERE id = ?', [slotId]));
    }
    if (courtId) await cleanup(() => pool.execute('DELETE FROM courts WHERE id = ?', [courtId]));
    if (facilityId) await cleanup(() => pool.execute('DELETE FROM facilities WHERE id = ?', [facilityId]));
    for (const userId of userIds) {
      await cleanup(() => pool.execute('DELETE FROM user_sessions WHERE user_id = ?', [userId]));
      await cleanup(() => pool.execute('DELETE FROM users WHERE id = ?', [userId]));
    }
    await cleanup(() => closePool());
    if (cleanupErrors.length > 0) {
      throw new AggregateError(cleanupErrors, 'Matchmaking history integration cleanup failed.');
    }
  }
});
