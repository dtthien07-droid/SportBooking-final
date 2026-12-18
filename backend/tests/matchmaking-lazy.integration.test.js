'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

if (process.env.APP_ENV !== 'test' || process.env.DB_NAME !== 'sportbooking_test') {
  throw new Error(
    'Matchmaking lazy-transition integration tests require APP_ENV=test and DB_NAME=sportbooking_test.'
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

test('HTTP reads lazily transition auto-relax and waiting requests once', async () => {
  const pool = getPool();
  const suffix = crypto.randomUUID();
  const email = `match-lazy-${suffix}@example.test`;
  const password = crypto.randomBytes(24).toString('base64url');
  const bookings = [];
  const requests = [];
  const slots = [];
  let userId;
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
        MATCH_MIN_DECISION_MINUTES: '30',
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
        fullName: 'Match Lazy Integration Test',
        email,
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
      body: { email, password }
    });
    assert.equal(login.status, 200);
    const cookie = cookiePair(login.headers.get('set-cookie'));

    const [facilityResult] = await pool.execute(
      `INSERT INTO facilities
         (name, address, district, amenities, is_active, is_seed, created_at, updated_at)
       VALUES (?, ?, ?, ?, TRUE, FALSE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [`Match lazy test ${suffix}`, 'Integration test address', 'Test district', '[]']
    );
    facilityId = String(facilityResult.insertId);
    const [courtResult] = await pool.execute(
      `INSERT INTO courts
         (facility_id, name, sport_type, price_normal, price_peak, is_active, is_seed,
          created_at, updated_at)
       VALUES (?, ?, 'BADMINTON', 120000, 150000, TRUE, FALSE,
               UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [facilityId, `Match lazy test court ${suffix}`]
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
      slots.push(String(slotResult.insertId));
    }

    for (const [index, autoRelax] of [true, false, true].entries()) {
      const bookingResponse = await requestJson(baseUrl, '/api/v1/bookings', {
        method: 'POST',
        cookie,
        body: {
          slot_ids: [slots[index]],
          payment_option: 'FULL',
          match_preference: {
            mode: 'CRITERIA',
            gender: 'FEMALE',
            skill: 'INTERMEDIATE',
            format: 'SINGLES',
            auto_relax: autoRelax
          }
        }
      });
      assert.equal(bookingResponse.status, 201, await bookingResponse.clone().text());
      const bookingId = String((await bookingResponse.json()).booking_id);
      bookings.push(bookingId);

      const paymentResponse = await requestJson(
        baseUrl,
        `/api/v1/bookings/${bookingId}/payment-attempts`,
        {
          method: 'POST',
          cookie,
          body: { method: 'MOMO', simulation_result: 'SUCCESS' }
        }
      );
      assert.equal(paymentResponse.status, 201);
      const paymentBody = await paymentResponse.json();
      assert.equal(paymentBody.match_request.auto_relax, autoRelax ? 1 : 0);
      requests.push(String(paymentBody.match_request.id));
    }

    const configResponse = await requestJson(baseUrl, '/api/v1/match-config');
    assert.equal(configResponse.status, 200);
    assert.equal((await configResponse.json()).min_decision_minutes, 30);

    const toggleOff = await requestJson(
      baseUrl,
      `/api/v1/match-requests/${requests[0]}/auto-relax`,
      { method: 'PATCH', body: { auto_relax: false }, cookie }
    );
    assert.equal(toggleOff.status, 200);
    assert.equal((await toggleOff.json()).match_request.auto_relax, 0);
    const toggleOn = await requestJson(
      baseUrl,
      `/api/v1/match-requests/${requests[0]}/auto-relax`,
      { method: 'PATCH', body: { auto_relax: true }, cookie }
    );
    assert.equal(toggleOn.status, 200);
    assert.equal((await toggleOn.json()).match_request.auto_relax, 1);
    const updatedBooking = await requestJson(
      baseUrl,
      `/api/v1/bookings/${bookings[0]}`,
      { cookie }
    );
    assert.equal(updatedBooking.status, 200);
    assert.equal((await updatedBooking.json()).match_preference.auto_relax, true);

    for (const requestId of requests) {
      await pool.execute(
        `UPDATE match_requests
         SET cycle_expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND),
             cycle_ends_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND)
         WHERE id = ?`,
        [requestId]
      );
    }

    const shortWindowSlot = new Date(Date.now() + 7 * 60 * 60 * 1000 + 125 * 60 * 1000);
    await pool.execute(
      `UPDATE time_slots
       SET service_date = ?, starts_at = ?, ends_at = ?
       WHERE id = ?`,
      [
        shortWindowSlot.toISOString().slice(0, 10),
        `${shortWindowSlot.toISOString().slice(11, 16)}:00`,
        new Date(shortWindowSlot.getTime() + 60 * 60 * 1000).toISOString().slice(11, 19),
        slots[2]
      ]
    );

    const autoRelaxResponse = await requestJson(
      baseUrl,
      `/api/v1/match-requests/${requests[0]}`,
      { cookie }
    );
    assert.equal(autoRelaxResponse.status, 200);
    const autoRelaxRequest = (await autoRelaxResponse.json()).match_request;
    assert.equal(autoRelaxRequest.status, 'SEARCHING');
    assert.equal(autoRelaxRequest.cycle_no, 2);
    assert.equal(Number(autoRelaxRequest.relaxed), 1);
    assert.equal(autoRelaxRequest.gender_criterion, null);
    assert.equal(autoRelaxRequest.skill_criterion, null);
    assert.equal(autoRelaxRequest.format, 'SINGLES');

    const ownedResponse = await requestJson(baseUrl, '/api/v1/match-requests/owned', { cookie });
    assert.equal(ownedResponse.status, 200);
    const ownedRequests = (await ownedResponse.json()).match_requests;
    assert.equal(ownedRequests.find((request) => request.id === requests[1]).status, 'WAITING_RELAX');

    const insufficientTimeResponse = await requestJson(
      baseUrl,
      `/api/v1/match-requests/${requests[2]}`,
      { cookie }
    );
    assert.equal(insufficientTimeResponse.status, 200);
    assert.equal((await insufficientTimeResponse.json()).match_request.status, 'EXPIRED');

    const repeatedRead = await requestJson(
      baseUrl,
      `/api/v1/match-requests/${requests[0]}`,
      { cookie }
    );
    assert.equal(repeatedRead.status, 200);
    await requestJson(baseUrl, '/api/v1/match-requests/owned', { cookie });

    const expectedTransitions = [
      ['AUTO_RELAXED', 'Đã tự động nới lỏng tiêu chí'],
      ['WAITING_RELAX', 'Có thể nới lỏng tiêu chí tìm đối'],
      ['EXPIRED', 'Yêu cầu tìm đối đã hết hạn']
    ];
    for (const [index, [expectedType, expectedTitle]] of expectedTransitions.entries()) {
      const [eventRows] = await pool.execute(
        `SELECT COUNT(*) AS total
         FROM match_request_events
         WHERE match_request_id = ? AND event_type = ?`,
        [requests[index], expectedType]
      );
      assert.equal(Number(eventRows[0].total), 1);
      const [notificationRows] = await pool.execute(
        `SELECT title, body
         FROM notifications
         WHERE user_id = ? AND category = 'MATCH'
           AND resource_type = 'MATCH_REQUEST' AND resource_id = ?
           AND title = ?`,
        [userId, requests[index], expectedTitle]
      );
      assert.equal(notificationRows.length, 1);
      assert.equal(notificationRows[0].title, expectedTitle);
      if (expectedType === 'AUTO_RELAXED') {
        assert.match(notificationRows[0].body, /Hệ thống đã tự nới lỏng tiêu chí/);
      }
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
    if (server) {
      await cleanup(() => new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      }));
    }
    if (requests.length > 0) {
      const requestMarks = requests.map(() => '?').join(', ');
      await cleanup(() => pool.execute(
        `DELETE FROM notifications
         WHERE user_id = ? AND category = 'MATCH'
           AND resource_type = 'MATCH_REQUEST' AND resource_id IN (${requestMarks})`,
        [userId, ...requests]
      ));
      if (bookings.length > 0) {
        const bookingMarks = bookings.map(() => '?').join(', ');
        await cleanup(() => pool.execute(
          `DELETE FROM match_request_events
           WHERE booking_id IN (${bookingMarks})`,
          bookings
        ));
        await cleanup(() => pool.execute(
          `DELETE FROM match_requests WHERE booking_id IN (${bookingMarks})`,
          bookings
        ));
      }
    }
    if (bookings.length > 0) {
      const bookingMarks = bookings.map(() => '?').join(', ');
      await cleanup(() => pool.execute(
        `DELETE FROM booking_tickets WHERE booking_id IN (${bookingMarks})`,
        bookings
      ));
      await cleanup(async () => {
        const [paymentRows] = await pool.execute(
          `SELECT id FROM payments WHERE booking_id IN (${bookingMarks})`,
          bookings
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
        bookings
      ));
      await cleanup(() => pool.execute(
        `UPDATE time_slots
         SET current_booking_id = NULL, lock_expires_at = NULL, status = 'AVAILABLE'
         WHERE current_booking_id IN (${bookingMarks})`,
        bookings
      ));
      await cleanup(() => pool.execute(
        `DELETE FROM payments WHERE booking_id IN (${bookingMarks})`,
        bookings
      ));
      await cleanup(() => pool.execute(
        `DELETE FROM bookings WHERE id IN (${bookingMarks})`,
        bookings
      ));
    }
    for (const slotId of slots) {
      await cleanup(() => pool.execute('DELETE FROM time_slots WHERE id = ?', [slotId]));
    }
    if (courtId) await cleanup(() => pool.execute('DELETE FROM courts WHERE id = ?', [courtId]));
    if (facilityId) await cleanup(() => pool.execute('DELETE FROM facilities WHERE id = ?', [facilityId]));
    if (userId) {
      await cleanup(() => pool.execute('DELETE FROM user_sessions WHERE user_id = ?', [userId]));
      await cleanup(() => pool.execute('DELETE FROM users WHERE id = ?', [userId]));
    }
    await cleanup(() => closePool());
    if (cleanupErrors.length > 0) {
      throw new AggregateError(cleanupErrors, 'Matchmaking lazy integration cleanup failed.');
    }
  }
});
