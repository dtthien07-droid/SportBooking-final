'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

if (process.env.APP_ENV !== 'test' || process.env.DB_NAME !== 'sportbooking_test') {
  throw new Error('Matchmaking payment integration tests require APP_ENV=test and DB_NAME=sportbooking_test.');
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

async function postJson(baseUrl, path, body, cookie) {
  const headers = { 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
}

test('successful payment creates the opted-in matchmaking request', async () => {
  const pool = getPool();
  const userEmail = `match-payment-${crypto.randomUUID()}@example.test`;
  let userId;
  let facilityId;
  let courtId;
  let slotId;
  let serviceDate;
  let bookingId;
  let participantId;
  let participantIdTwo;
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
    const password = crypto.randomBytes(24).toString('base64url');
    const registration = await postJson(baseUrl, '/api/v1/auth/register', {
      fullName: 'Match Payment Integration Test',
      email: userEmail,
      phone: `+84${String(crypto.randomInt(100000000, 1000000000))}`,
      password,
      termsAccepted: true
    });
    assert.equal(registration.status, 201);
    const registrationBody = await registration.json();
    userId = String(registrationBody.user.id);

    const login = await postJson(baseUrl, '/api/v1/auth/login', { email: userEmail, password });
    assert.equal(login.status, 200);
    const cookie = cookiePair(login.headers.get('set-cookie'));

    const suffix = crypto.randomUUID();
    const [facilityResult] = await pool.execute(
      `INSERT INTO facilities
         (name, address, district, amenities, is_active, is_seed, created_at, updated_at)
       VALUES (?, ?, ?, ?, TRUE, FALSE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [`Match payment test ${suffix}`, 'Integration test address', 'Test district', '[]']
    );
    facilityId = String(facilityResult.insertId);
    const [courtResult] = await pool.execute(
      `INSERT INTO courts
         (facility_id, name, sport_type, price_normal, price_peak, is_active, is_seed,
          created_at, updated_at)
       VALUES (?, ?, 'BADMINTON', 120000, 150000, TRUE, FALSE,
               UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [facilityId, `Match payment test court ${suffix}`]
    );
    courtId = String(courtResult.insertId);
    serviceDate = localDateOffset(2);
    const [slotResult] = await pool.execute(
      `INSERT INTO time_slots
         (court_id, service_date, starts_at, ends_at, price, status,
          created_at, updated_at)
       VALUES (?, ?, '18:00:00', '19:00:00', 120000, 'AVAILABLE',
               UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [courtId, serviceDate]
    );
    slotId = String(slotResult.insertId);

    const bookingResponse = await postJson(
      baseUrl,
      '/api/v1/bookings',
      {
        slot_ids: [slotId],
        payment_option: 'FULL',
        match_preference: { mode: 'RANDOM', format: 'SINGLES' }
      },
      cookie
    );
    const bookingBodyText = await bookingResponse.clone().text();
    assert.equal(bookingResponse.status, 201, bookingBodyText);
    bookingId = String((await bookingResponse.json()).booking_id);

    const bookingDetailResponse = await fetch(`${baseUrl}/api/v1/bookings/${bookingId}`, {
      headers: { cookie }
    });
    assert.equal(bookingDetailResponse.status, 200);
    const bookingDetail = await bookingDetailResponse.json();
    assert.equal(bookingDetail.booking_id, bookingId);
    assert.equal(bookingDetail.status, 'PENDING');
    assert.equal(bookingDetail.match_preference.mode, 'RANDOM');

    const pendingHoldResponse = await fetch(`${baseUrl}/api/v1/bookings/pending`, {
      headers: { cookie }
    });
    assert.equal(pendingHoldResponse.status, 200);
    assert.equal(String((await pendingHoldResponse.json()).booking_id), bookingId);

    const paymentResponse = await postJson(
      baseUrl,
      `/api/v1/bookings/${bookingId}/payment-attempts`,
      { method: 'MOMO', simulation_result: 'SUCCESS' },
      cookie
    );
    assert.equal(paymentResponse.status, 201);
    const paymentBody = await paymentResponse.json();
    assert.equal(paymentBody.booking.status, 'CONFIRMED');
    assert.equal(paymentBody.payment.status, 'PAID');
    assert.equal(paymentBody.match_request.status, 'SEARCHING');

    const courtSlotsResponse = await fetch(
      `${baseUrl}/api/v1/courts/${courtId}/time-slots?date=${serviceDate}`,
      { headers: { cookie } }
    );
    assert.equal(courtSlotsResponse.status, 200);
    const courtSlotsBody = await courtSlotsResponse.json();
    const bookedSlot = courtSlotsBody.time_slots.find((slot) => String(slot.id) === slotId);
    assert.equal(bookedSlot.status, 'BOOKED');
    assert.equal(bookedSlot.match_request.is_owner, true);
    assert.equal(bookedSlot.match_request.can_join, false);
    assert.equal(bookedSlot.match_request.format, 'SINGLES');

    const listResponse = await fetch(
      `${baseUrl}/api/v1/match-requests?sport=BADMINTON&area=Test%20district&mode=RANDOM&start_time=18%3A00&page=1&page_size=12`,
      { headers: { cookie } }
    );
    assert.equal(listResponse.status, 200);
    const listBody = await listResponse.json();
    assert.deepEqual(listBody.match_requests, []);
    assert.deepEqual(listBody.pagination, {
      page: 1,
      page_size: 12,
      total: 0,
      total_pages: 0
    });

    const ownedResponse = await fetch(`${baseUrl}/api/v1/match-requests/owned`, {
      headers: { cookie }
    });
    assert.equal(ownedResponse.status, 200);
    const ownedBody = await ownedResponse.json();
    assert.equal(ownedBody.match_requests.length, 1);
    assert.equal(ownedBody.match_requests[0].booking_id, bookingId);
    assert.equal(ownedBody.match_requests[0].is_owner, true);
    assert.equal(ownedBody.match_requests[0].can_join, false);

    const participantEmail = `match-participant-${crypto.randomUUID()}@example.test`;
    const participantPassword = crypto.randomBytes(24).toString('base64url');
    const participantRegistration = await postJson(baseUrl, '/api/v1/auth/register', {
      fullName: 'Match Participant Integration Test',
      email: participantEmail,
      phone: `+84${String(crypto.randomInt(100000000, 1000000000))}`,
      password: participantPassword,
      termsAccepted: true
    });
    assert.equal(participantRegistration.status, 201);
    participantId = String((await participantRegistration.json()).user.id);
    const participantLogin = await postJson(baseUrl, '/api/v1/auth/login', {
      email: participantEmail,
      password: participantPassword
    });
    assert.equal(participantLogin.status, 200);
    const participantCookie = cookiePair(participantLogin.headers.get('set-cookie'));

    const participantListResponse = await fetch(
      `${baseUrl}/api/v1/match-requests?sport=BADMINTON&page=1&page_size=12`,
      { headers: { cookie: participantCookie } }
    );
    assert.equal(participantListResponse.status, 200);
    const participantListBody = await participantListResponse.json();
    assert.equal(participantListBody.match_requests.length, 1);
    assert.ok(participantListBody.match_requests[0].id);

    const participantOwnedResponse = await fetch(
      `${baseUrl}/api/v1/match-requests/owned`,
      { headers: { cookie: participantCookie } }
    );
    assert.equal(participantOwnedResponse.status, 200);
    const participantOwnedBody = await participantOwnedResponse.json();
    assert.deepEqual(participantOwnedBody.match_requests, []);

    const participantSlotsResponse = await fetch(
      `${baseUrl}/api/v1/courts/${courtId}/time-slots?date=${serviceDate}`,
      { headers: { cookie: participantCookie } }
    );
    assert.equal(participantSlotsResponse.status, 200);
    const participantSlotsBody = await participantSlotsResponse.json();
    const participantBookedSlot = participantSlotsBody.time_slots
      .find((slot) => String(slot.id) === slotId);
    assert.equal(participantBookedSlot.match_request.id, ownedBody.match_requests[0].id);
    assert.equal(participantBookedSlot.match_request.can_join, true);
    assert.equal(participantBookedSlot.match_request.is_owner, false);

    const participantEmailTwo = `match-participant-two-${crypto.randomUUID()}@example.test`;
    const participantPasswordTwo = crypto.randomBytes(24).toString('base64url');
    const participantRegistrationTwo = await postJson(baseUrl, '/api/v1/auth/register', {
      fullName: 'Match Participant Two Integration Test',
      email: participantEmailTwo,
      phone: `+84${String(crypto.randomInt(100000000, 1000000000))}`,
      password: participantPasswordTwo,
      termsAccepted: true
    });
    assert.equal(participantRegistrationTwo.status, 201);
    participantIdTwo = String((await participantRegistrationTwo.json()).user.id);
    const participantLoginTwo = await postJson(baseUrl, '/api/v1/auth/login', {
      email: participantEmailTwo,
      password: participantPasswordTwo
    });
    assert.equal(participantLoginTwo.status, 200);
    const participantCookieTwo = cookiePair(participantLoginTwo.headers.get('set-cookie'));

    const joinPayload = {
      participant_kind: 'INDIVIDUAL',
      format: 'SINGLES'
    };
    const joinResponses = await Promise.all([
      postJson(
        baseUrl,
        `/api/v1/match-requests/${participantBookedSlot.match_request.id}/join`,
        joinPayload,
        participantCookie
      ),
      postJson(
        baseUrl,
        `/api/v1/match-requests/${participantBookedSlot.match_request.id}/join`,
        joinPayload,
        participantCookieTwo
      )
    ]);
    assert.deepEqual(joinResponses.map((response) => response.status).sort(), [200, 409]);
    const successfulJoin = joinResponses.find((response) => response.status === 200);
    const joinBody = await successfulJoin.json();
    assert.equal(joinBody.match_request.status, 'MATCHED');
    assert.match(joinBody.match_request.match_code, /^SPB-MATCH-[A-Z0-9]{4}$/);
    assert.equal(joinBody.match_request.contribution_amount, '60000');

    const [participantNotifications] = await pool.execute(
      `SELECT COUNT(*) AS total
       FROM notifications
       WHERE user_id IN (?, ?) AND category = 'MATCH'`,
      [participantId, participantIdTwo]
    );
    assert.equal(Number(participantNotifications[0].total), 1);

    const [matchedRows] = await pool.execute(
      'SELECT matched_user_id FROM match_requests WHERE booking_id = ?',
      [bookingId]
    );
    const winnerCookie = String(matchedRows[0].matched_user_id) === participantId
      ? participantCookie
      : participantCookieTwo;
    const mineResponse = await fetch(`${baseUrl}/api/v1/match-requests/mine`, {
      headers: { cookie: winnerCookie }
    });
    assert.equal(mineResponse.status, 200);
    const mineBody = await mineResponse.json();
    assert.equal(mineBody.match_requests.length, 1);
    assert.equal(mineBody.match_requests[0].match_code, joinBody.match_request.match_code);

    const [stateRows] = await pool.execute(
      `SELECT b.status AS booking_status, p.status AS payment_status,
              mr.id AS match_request_id, mr.status AS match_status,
              mr.owner_user_id, COUNT(DISTINCT n.id) AS match_notification_count
       FROM bookings AS b
       INNER JOIN payments AS p ON p.booking_id = b.id
       LEFT JOIN match_requests AS mr ON mr.booking_id = b.id
       LEFT JOIN notifications AS n
         ON n.user_id = b.user_id
        AND n.category = 'MATCH'
        AND n.resource_type = 'MATCH_REQUEST'
        AND n.resource_id = mr.id
       WHERE b.id = ?
       GROUP BY b.id, p.status, mr.id, mr.status, mr.owner_user_id`,
      [bookingId]
    );
    assert.equal(stateRows.length, 1);
    assert.equal(stateRows[0].booking_status, 'CONFIRMED');
    assert.equal(stateRows[0].payment_status, 'PAID');
    assert.ok(stateRows[0].match_request_id);
    assert.equal(stateRows[0].match_status, 'MATCHED');
    assert.equal(String(stateRows[0].owner_user_id), userId);
    assert.equal(Number(stateRows[0].match_notification_count), 3);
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

    if (bookingId) {
      await cleanup(() => pool.execute(
        'DELETE FROM match_request_events WHERE booking_id = ?',
        [bookingId]
      ));
      await cleanup(() => pool.execute(
        'DELETE FROM match_requests WHERE booking_id = ?',
        [bookingId]
      ));
      await cleanup(() => pool.execute(
        `DELETE FROM notifications
         WHERE user_id = ? AND category = 'MATCH'`,
        [userId]
      ));
      await cleanup(() => pool.execute(
        'DELETE FROM booking_tickets WHERE booking_id = ?',
        [bookingId]
      ));
      await cleanup(async () => {
        const [paymentRows] = await pool.execute(
          'SELECT id FROM payments WHERE booking_id = ?',
          [bookingId]
        );
        if (paymentRows.length > 0) {
          const paymentIds = paymentRows.map((row) => String(row.id));
          const placeholders = paymentIds.map(() => '?').join(', ');
          await pool.execute(
            `DELETE FROM payment_attempts WHERE payment_id IN (${placeholders})`,
            paymentIds
          );
        }
      });
      await cleanup(() => pool.execute(
        'DELETE FROM booking_slots WHERE booking_id = ?',
        [bookingId]
      ));
      await cleanup(() => pool.execute(
        `UPDATE time_slots
         SET current_booking_id = NULL, lock_expires_at = NULL
         WHERE current_booking_id = ?`,
        [bookingId]
      ));
      await cleanup(() => pool.execute('DELETE FROM payments WHERE booking_id = ?', [bookingId]));
      await cleanup(() => pool.execute('DELETE FROM bookings WHERE id = ?', [bookingId]));
    }
    if (slotId) await cleanup(() => pool.execute('DELETE FROM time_slots WHERE id = ?', [slotId]));
    if (courtId) await cleanup(() => pool.execute('DELETE FROM courts WHERE id = ?', [courtId]));
    if (facilityId) await cleanup(() => pool.execute('DELETE FROM facilities WHERE id = ?', [facilityId]));
    if (participantId) {
      await cleanup(() => pool.execute('DELETE FROM user_sessions WHERE user_id = ?', [participantId]));
      await cleanup(() => pool.execute(
        'DELETE FROM notifications WHERE user_id = ? AND category = ?',
        [participantId, 'MATCH']
      ));
      await cleanup(() => pool.execute('DELETE FROM users WHERE id = ?', [participantId]));
    }
    if (participantIdTwo) {
      await cleanup(() => pool.execute('DELETE FROM user_sessions WHERE user_id = ?', [participantIdTwo]));
      await cleanup(() => pool.execute(
        'DELETE FROM notifications WHERE user_id = ? AND category = ?',
        [participantIdTwo, 'MATCH']
      ));
      await cleanup(() => pool.execute('DELETE FROM users WHERE id = ?', [participantIdTwo]));
    }
    if (userId) {
      await cleanup(() => pool.execute('DELETE FROM user_sessions WHERE user_id = ?', [userId]));
      await cleanup(() => pool.execute('DELETE FROM users WHERE id = ?', [userId]));
    }
    await cleanup(() => closePool());
    if (cleanupErrors.length > 0) {
      throw new AggregateError(cleanupErrors, 'Matchmaking payment integration cleanup failed.');
    }
  }
});
