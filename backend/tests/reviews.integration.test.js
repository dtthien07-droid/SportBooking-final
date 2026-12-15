'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { hashPassword } = require('../src/auth/password.helper');
const { closePool, getPool, validateDatabaseConfig } = require('../src/config/database');
const { createApp } = require('../src/app');
const { createFacilityImageStorage } = require('../src/admin/facility-image-storage');

if (process.env.APP_ENV !== 'test'
    || process.env.DB_NAME !== 'sportbooking_test'
    || process.env.DB_HOST !== '127.0.0.1'
    || process.env.DB_PORT !== '3306'
    || process.env.DB_SSL !== 'false'
    || process.env.SLOT_GENERATOR_ENABLED !== 'false') {
  throw new Error(
    'Review integration tests require sportbooking_test on 127.0.0.1:3306 with SSL and slot generation disabled.'
  );
}

const databaseConfig = validateDatabaseConfig();
if (databaseConfig.host !== '127.0.0.1'
    || databaseConfig.port !== 3306
    || databaseConfig.database !== 'sportbooking_test'
    || databaseConfig.ssl !== false) {
  throw new Error('Review integration tests refuse a non-local test database.');
}

function cookiePair(setCookie) {
  assert.ok(setCookie, 'Login must set a session cookie.');
  return setCookie.split(';', 1)[0];
}

async function requestJson(baseUrl, route, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const text = await response.text();
  return {
    response,
    data: text ? JSON.parse(text) : null
  };
}

async function requestImage(baseUrl, route, { method = 'POST', contentType, bytes, cookie } = {}) {
  const headers = { 'content-type': contentType };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${baseUrl}${route}`, { method, headers, body: bytes });
  const text = await response.text();
  return {
    response,
    data: text ? JSON.parse(text) : null
  };
}

function placeholders(values) {
  return values.map(() => '?').join(', ');
}

test('review HTTP integration uses only fixtures in sportbooking_test', { timeout: 60000 }, async (t) => {
  const pool = getPool();
  const token = crypto.randomUUID().replace(/-/g, '');
  const password = crypto.randomBytes(24).toString('base64url');
  const emails = {
    owner: `reviews-owner-${token}@example.test`,
    other: `reviews-other-${token}@example.test`,
    admin: `reviews-admin-${token}@example.test`
  };
  const created = {
    userIds: [],
    facilityId: null,
    courtIds: [],
    bookingIds: [],
    timeSlotIds: [],
    reviewImageUrls: []
  };
  const imageStorage = createFacilityImageStorage({
    env: { ...process.env, UPLOAD_STORAGE: 'local' }
  });
  let server;
  let adminUserId;
  const reviewByBooking = new Map();
  const ratingByReview = new Map();

  async function addUser(fullName, email, role) {
    const [result] = await pool.execute(
      `INSERT INTO users
         (full_name, email, password_hash, role, created_at, updated_at)
       VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [fullName, email, await hashPassword(password), role]
    );
    created.userIds.push(result.insertId);
    if (role === 'ADMIN') adminUserId = result.insertId;
    return result.insertId;
  }

  let slotSequence = 0;
  async function addBooking(userId, status, label, slotCount = 1) {
    const bookingCode = `R9${token.slice(0, 18)}${label}`;
    const [bookingResult] = await pool.execute(
      `INSERT INTO bookings
         (booking_code, user_id, status, total_amount, created_at, updated_at)
       VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [bookingCode, userId, status, 50000 * slotCount]
    );
    const bookingId = bookingResult.insertId;
    created.bookingIds.push(bookingId);
    for (let index = 0; index < slotCount; index += 1) {
      const startMinutes = 6 * 60 + slotSequence * 30;
      slotSequence += 1;
      const formatTime = (minutes) => (
        `${String(Math.floor(minutes / 60)).padStart(2, '0')}:`
        + `${String(minutes % 60).padStart(2, '0')}:00`
      );
      const [slotResult] = await pool.execute(
        `INSERT INTO time_slots
           (court_id, service_date, starts_at, ends_at, price, created_at, updated_at)
         VALUES (?, '2020-01-02', ?, ?, 50000, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [created.courtIds[0], formatTime(startMinutes), formatTime(startMinutes + 60)]
      );
      const timeSlotId = slotResult.insertId;
      created.timeSlotIds.push(timeSlotId);
      await pool.execute(
        `INSERT INTO booking_slots
           (booking_id, time_slot_id, court_id, price_at_booking, created_at)
         VALUES (?, ?, ?, 50000, UTC_TIMESTAMP(3))`,
        [bookingId, timeSlotId, created.courtIds[0]]
      );
    }
    return bookingId;
  }

  async function cleanup() {
    const errors = [];
    const safely = async (operation) => {
      try {
        await operation();
      } catch (error) {
        errors.push(error);
      }
    };

    for (const url of created.reviewImageUrls) {
      await safely(() => imageStorage.deleteByUrl(url));
    }
    if (created.bookingIds.length > 0) {
      const bookingMarks = placeholders(created.bookingIds);
      const [reviewRows] = await pool.execute(
        `SELECT id FROM reviews WHERE booking_id IN (${bookingMarks})`,
        created.bookingIds
      );
      const reviewIds = reviewRows.map((row) => row.id);
      if (reviewIds.length > 0 && adminUserId) {
        await safely(() => pool.execute(
          `DELETE FROM admin_audit_logs
           WHERE admin_user_id = ?
             AND action = 'HIDE_REVIEW'
             AND resource_type = 'review'
             AND resource_id IN (${placeholders(reviewIds)})`,
          [adminUserId, ...reviewIds]
        ));
      }
      await safely(() => pool.execute(
        `DELETE FROM reviews WHERE booking_id IN (${bookingMarks})`,
        created.bookingIds
      ));
      await safely(() => pool.execute(
        `DELETE FROM booking_slots WHERE booking_id IN (${bookingMarks})`,
        created.bookingIds
      ));
      await safely(() => pool.execute(
        `DELETE FROM bookings WHERE id IN (${bookingMarks})`,
        created.bookingIds
      ));
    }
    if (created.timeSlotIds.length > 0) {
      await safely(() => pool.execute(
        `DELETE FROM time_slots WHERE id IN (${placeholders(created.timeSlotIds)})`,
        created.timeSlotIds
      ));
    }
    if (created.courtIds.length > 0) {
      await safely(() => pool.execute(
        `DELETE FROM courts WHERE id IN (${placeholders(created.courtIds)})`,
        created.courtIds
      ));
    }
    if (created.facilityId) {
      await safely(() => pool.execute('DELETE FROM facilities WHERE id = ?', [created.facilityId]));
    }
    if (created.userIds.length > 0) {
      const userMarks = placeholders(created.userIds);
      await safely(() => pool.execute(
        `DELETE FROM user_sessions WHERE user_id IN (${userMarks})`,
        created.userIds
      ));
      await safely(() => pool.execute(
        `DELETE FROM users WHERE id IN (${userMarks})`,
        created.userIds
      ));
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, 'Review integration fixture cleanup failed.');
    }
  }

  try {
    const [identityRows] = await pool.execute(
      'SELECT DATABASE() AS database_name, @@port AS server_port, VERSION() AS server_version'
    );
    assert.equal(identityRows[0].database_name, 'sportbooking_test');
    assert.equal(Number(identityRows[0].server_port), 3306);
    assert.match(identityRows[0].server_version, /10\.4\.32-MariaDB/);

    const ownerId = await addUser('Review Integration Owner', emails.owner, 'USER');
    const otherId = await addUser('Review Integration Other', emails.other, 'USER');
    const adminId = await addUser('Review Integration Admin', emails.admin, 'ADMIN');
    const [facilityResult] = await pool.execute(
      `INSERT INTO facilities
         (name, address, district, amenities, created_at, updated_at)
       VALUES (?, 'Local integration fixture', 'Test', '[]', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [`Review Integration ${token}`]
    );
    created.facilityId = facilityResult.insertId;

    for (const [name, initialRating] of [['Review Court', 4.9], ['Empty Review Court', 4.8]]) {
      const [courtResult] = await pool.execute(
        `INSERT INTO courts
           (facility_id, name, sport_type, price_normal, price_peak, initial_rating,
            created_at, updated_at)
         VALUES (?, ?, 'BADMINTON', 50000, 60000, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [created.facilityId, `${name} ${token.slice(0, 8)}`, initialRating]
      );
      created.courtIds.push(courtResult.insertId);
    }

    const validBookings = [];
    for (let index = 0; index < 12; index += 1) {
      validBookings.push(await addBooking(ownerId, 'COMPLETED', `V${index}`, index === 0 ? 2 : 1));
    }
    const concurrentBooking = await addBooking(ownerId, 'COMPLETED', 'RACE');
    const validationBooking = await addBooking(ownerId, 'COMPLETED', 'VALID');
    const pendingBooking = await addBooking(ownerId, 'CONFIRMED', 'PENDING');
    const otherOwnerBooking = await addBooking(otherId, 'COMPLETED', 'OTHER');

    const app = createApp({
      pool,
      env: { ...process.env, UPLOAD_STORAGE: 'local' }
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    async function login(email) {
      const { response } = await requestJson(baseUrl, '/api/v1/auth/login', {
        method: 'POST',
        body: { email, password }
      });
      assert.equal(response.status, 200);
      return cookiePair(response.headers.get('set-cookie'));
    }

    const ownerCookie = await login(emails.owner);
    const otherCookie = await login(emails.other);
    const adminCookie = await login(emails.admin);

    await t.test('public empty state and API validation errors are distinguishable', async () => {
      const emptyCourtId = created.courtIds[1];
      const summary = await requestJson(
        baseUrl,
        `/api/v1/courts/${emptyCourtId}/reviews/summary`
      );
      assert.equal(summary.response.status, 200);
      assert.equal(summary.data.averageRating, null);
      assert.equal(summary.data.totalReviews, 0);

      const emptyList = await requestJson(
        baseUrl,
        `/api/v1/courts/${emptyCourtId}/reviews`
      );
      assert.equal(emptyList.response.status, 200);
      assert.deepEqual(emptyList.data.reviews, []);
      assert.equal(emptyList.data.pagination.total, 0);

      const protectedFacility = await requestJson(
        baseUrl,
        `/api/v1/facilities/${created.facilityId}`
      );
      assert.equal(protectedFacility.response.status, 401);

      const unknownReviewPath = await requestJson(
        baseUrl,
        `/api/v1/courts/${emptyCourtId}/reviews/unknown`
      );
      assert.equal(unknownReviewPath.response.status, 404);

      const invalidPage = await requestJson(
        baseUrl,
        `/api/v1/courts/${emptyCourtId}/reviews?page=0`
      );
      assert.equal(invalidPage.response.status, 400);
      assert.equal(invalidPage.data.error.code, 'INVALID_PAGE');
    });

    await t.test('authentication, booking owner, and completion are enforced', async () => {
      const unauthenticated = await requestJson(
        baseUrl,
        `/api/v1/bookings/${validBookings[0]}/reviews`,
        { method: 'POST', body: { rating: 5 } }
      );
      assert.equal(unauthenticated.response.status, 401);

      const unauthenticatedUpdate = await requestJson(
        baseUrl,
        `/api/v1/bookings/${validBookings[0]}/reviews`,
        { method: 'PUT', body: { rating: 5 } }
      );
      assert.equal(unauthenticatedUpdate.response.status, 401);

      const wrongOwner = await requestJson(
        baseUrl,
        `/api/v1/bookings/${otherOwnerBooking}/reviews`,
        { method: 'POST', body: { rating: 5 }, cookie: ownerCookie }
      );
      assert.equal(wrongOwner.response.status, 403);

      const incomplete = await requestJson(
        baseUrl,
        `/api/v1/bookings/${pendingBooking}/reviews`,
        { method: 'POST', body: { rating: 5 }, cookie: ownerCookie }
      );
      assert.equal(incomplete.response.status, 409);
      assert.equal(incomplete.data.error.code, 'BOOKING_NOT_COMPLETED');
    });

    await t.test('rating, comment, and spoofed identifiers are validated', async () => {
      const invalidBodies = [
        {},
        { rating: 0 },
        { rating: 6 },
        { rating: 1.5 },
        { rating: '5' },
        { rating: 5, comment: 'x'.repeat(1001) },
        { rating: 5, user_id: ownerId },
        { rating: 5, court_id: created.courtIds[1] }
      ];
      for (const body of invalidBodies) {
        const result = await requestJson(
          baseUrl,
          `/api/v1/bookings/${validationBooking}/reviews`,
          { method: 'POST', body, cookie: ownerCookie }
        );
        assert.equal(result.response.status, 400);
      }
    });

    await t.test('owner can create ratings 1-5 and server derives the court', async () => {
      for (let index = 0; index < validBookings.length; index += 1) {
        const rating = (index % 5) + 1;
        const result = await requestJson(
          baseUrl,
          `/api/v1/bookings/${validBookings[index]}/reviews`,
          {
            method: 'POST',
            body: { rating, comment: `  review-${index}  ` },
            cookie: ownerCookie
          }
        );
        assert.equal(result.response.status, 201);
        assert.equal(result.data.rating, rating);
        assert.equal(result.data.court_id, String(created.courtIds[0]));
        assert.equal(result.data.comment, `review-${index}`);
        assert.deepEqual(result.data.images, []);
        reviewByBooking.set(String(validBookings[index]), result.data.id);
        ratingByReview.set(result.data.id, rating);
      }

      const [storedRows] = await pool.execute(
        `SELECT r.user_id, r.court_id, r.comment, COUNT(bs.id) AS slot_count
         FROM reviews r
         JOIN booking_slots bs ON bs.booking_id = r.booking_id
         WHERE r.booking_id = ?
         GROUP BY r.id, r.user_id, r.court_id, r.comment`,
        [validBookings[0]]
      );
      assert.equal(String(storedRows[0].user_id), String(ownerId));
      assert.equal(String(storedRows[0].court_id), String(created.courtIds[0]));
      assert.equal(storedRows[0].comment, 'review-0');
      assert.equal(Number(storedRows[0].slot_count), 2);
    });

    await t.test('review images validate bytes, enforce owner and cap, and can be removed', async () => {
      const reviewId = reviewByBooking.get(String(validBookings[0]));
      const imagePath = `/api/v1/reviews/${reviewId}/images`;
      const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
      const anonymousReview = await requestJson(
        baseUrl,
        `/api/v1/bookings/${validBookings[0]}/reviews`,
        {
          method: 'PUT',
          body: { rating: 5, is_anonymous: true },
          cookie: ownerCookie
        }
      );
      assert.equal(anonymousReview.response.status, 200);
      assert.equal(anonymousReview.data.is_anonymous, true);

      const wrongOwner = await requestImage(baseUrl, imagePath, {
        contentType: 'image/png',
        bytes: png,
        cookie: otherCookie
      });
      assert.equal(wrongOwner.response.status, 403);

      const invalidSignature = await requestImage(baseUrl, imagePath, {
        contentType: 'image/png',
        bytes: Buffer.from('not an image'),
        cookie: ownerCookie
      });
      assert.equal(invalidSignature.response.status, 400);
      assert.equal(invalidSignature.data.error.code, 'INVALID_IMAGE');

      const invalidMime = await requestImage(baseUrl, imagePath, {
        contentType: 'application/octet-stream',
        bytes: png,
        cookie: ownerCookie
      });
      assert.equal(invalidMime.response.status, 400);
      assert.equal(invalidMime.data.error.code, 'INVALID_IMAGE');

      const oversized = await requestImage(baseUrl, imagePath, {
        contentType: 'image/png',
        bytes: Buffer.concat([png, Buffer.alloc((5 * 1024 * 1024) + 1)]),
        cookie: ownerCookie
      });
      assert.equal(oversized.response.status, 413);
      assert.equal(oversized.data.error.code, 'IMAGE_TOO_LARGE');

      const accepted = [];
      for (let index = 0; index < 3; index += 1) {
        const uploaded = await requestImage(baseUrl, imagePath, {
          contentType: 'image/png',
          bytes: png,
          cookie: ownerCookie
        });
        assert.equal(uploaded.response.status, 201);
        assert.equal(uploaded.data.image_order, index + 1);
        created.reviewImageUrls.push(uploaded.data.url);
        accepted.push(uploaded.data);
      }

      const tooMany = await requestImage(baseUrl, imagePath, {
        contentType: 'image/png',
        bytes: png,
        cookie: ownerCookie
      });
      assert.equal(tooMany.response.status, 409);
      assert.equal(tooMany.data.error.code, 'REVIEW_IMAGE_LIMIT');

      const forbiddenDelete = await requestJson(
        baseUrl,
        `${imagePath}/${accepted[0].id}`,
        { method: 'DELETE', cookie: otherCookie }
      );
      assert.equal(forbiddenDelete.response.status, 403);

      const deleted = await requestJson(
        baseUrl,
        `${imagePath}/${accepted[0].id}`,
        { method: 'DELETE', cookie: ownerCookie }
      );
      assert.equal(deleted.response.status, 200);
      created.reviewImageUrls = created.reviewImageUrls.filter((url) => url !== accepted[0].url);

      const replacement = await requestImage(baseUrl, imagePath, {
        contentType: 'image/png',
        bytes: png,
        cookie: ownerCookie
      });
      assert.equal(replacement.response.status, 201);
      assert.equal(replacement.data.image_order, 3);
      created.reviewImageUrls.push(replacement.data.url);

      const ownReview = await requestJson(
        baseUrl,
        `/api/v1/bookings/${validBookings[0]}/reviews`,
        { cookie: ownerCookie }
      );
      assert.equal(ownReview.response.status, 200);
      assert.equal(ownReview.data.review.images.length, 3);

      const publicList = await requestJson(
        baseUrl,
        `/api/v1/courts/${created.courtIds[0]}/reviews?limit=50`
      );
      const publicReview = publicList.data.reviews.find((review) => review.id === reviewId);
      assert.equal(publicReview.reviewer_name, 'Người chơi ẩn danh');
      assert.equal(publicReview.reviewer_avatar_url, null);
      assert.equal(publicReview.images.length, 3);
      assert.ok(publicReview.images.every((image) => (
        !image.url.includes(emails.owner) && !image.url.includes('Review Integration Owner')
      )));
    });

    await t.test('duplicate and concurrent submissions create at most one review', async () => {
      const duplicate = await requestJson(
        baseUrl,
        `/api/v1/bookings/${validBookings[0]}/reviews`,
        { method: 'POST', body: { rating: 4 }, cookie: ownerCookie }
      );
      assert.equal(duplicate.response.status, 409);
      assert.equal(duplicate.data.error.code, 'REVIEW_ALREADY_EXISTS');

      const competing = await Promise.all([1, 2].map((rating) => requestJson(
        baseUrl,
        `/api/v1/bookings/${concurrentBooking}/reviews`,
        { method: 'POST', body: { rating, comment: 'race' }, cookie: ownerCookie }
      )));
      assert.deepEqual(competing.map((entry) => entry.response.status).sort(), [201, 409]);
      const success = competing.find((entry) => entry.response.status === 201);
      reviewByBooking.set(String(concurrentBooking), success.data.id);
      ratingByReview.set(success.data.id, success.data.rating);
    });

    await t.test('owner can update; another user cannot; delete is unavailable', async () => {
      const bookingId = validBookings[1];
      const updated = await requestJson(
        baseUrl,
        `/api/v1/bookings/${bookingId}/reviews`,
        { method: 'PUT', body: { rating: 5, comment: '  edited  ' }, cookie: ownerCookie }
      );
      assert.equal(updated.response.status, 200);
      assert.equal(updated.data.rating, 5);
      assert.equal(updated.data.comment, 'edited');
      ratingByReview.set(updated.data.id, 5);

      const forbidden = await requestJson(
        baseUrl,
        `/api/v1/bookings/${bookingId}/reviews`,
        { method: 'PUT', body: { rating: 2 }, cookie: otherCookie }
      );
      assert.equal(forbidden.response.status, 403);

      const deleted = await requestJson(
        baseUrl,
        `/api/v1/bookings/${bookingId}/reviews`,
        { method: 'DELETE', cookie: ownerCookie }
      );
      assert.equal(deleted.response.status, 404);
      assert.ok(reviewByBooking.has(String(bookingId)));
    });

    await t.test('admin access, hide audit, and hidden review cannot be restored', async () => {
      const reviewId = reviewByBooking.get(String(validBookings[0]));
      const unauthenticatedHide = await requestJson(
        baseUrl,
        `/api/v1/admin/reviews/${reviewId}/hide`,
        { method: 'PATCH', body: {} }
      );
      assert.equal(unauthenticatedHide.response.status, 401);

      const forbiddenList = await requestJson(baseUrl, '/api/v1/admin/reviews', {
        cookie: ownerCookie
      });
      assert.equal(forbiddenList.response.status, 403);

      const beforeHide = await requestJson(baseUrl, '/api/v1/admin/reviews', {
        cookie: adminCookie
      });
      assert.equal(beforeHide.response.status, 200);
      assert.equal(beforeHide.data.pagination.total, 13);

      const hidden = await requestJson(
        baseUrl,
        `/api/v1/admin/reviews/${reviewId}/hide`,
        { method: 'PATCH', body: {}, cookie: adminCookie }
      );
      assert.equal(hidden.response.status, 200);
      assert.equal(hidden.data.status, 'HIDDEN');

      const restoreAttempt = await requestJson(
        baseUrl,
        `/api/v1/bookings/${validBookings[0]}/reviews`,
        { method: 'PUT', body: { rating: 5 }, cookie: ownerCookie }
      );
      assert.equal(restoreAttempt.response.status, 409);
      assert.equal(restoreAttempt.data.error.code, 'REVIEW_HIDDEN');

      const [auditRows] = await pool.execute(
        `SELECT action, resource_type, resource_id
         FROM admin_audit_logs
         WHERE admin_user_id = ? AND action = 'HIDE_REVIEW'
           AND resource_type = 'review' AND resource_id = ?`,
        [adminId, reviewId]
      );
      assert.equal(auditRows.length, 1);
      assert.equal(auditRows[0].action, 'HIDE_REVIEW');

      const hiddenAgain = await requestJson(
        baseUrl,
        `/api/v1/admin/reviews/${reviewId}/hide`,
        { method: 'PATCH', body: {}, cookie: adminCookie }
      );
      assert.equal(hiddenAgain.response.status, 409);
    });

    await t.test('public list, summary, and pagination exclude hidden reviews', async () => {
      const courtId = created.courtIds[0];
      const firstPage = await requestJson(
        baseUrl,
        `/api/v1/courts/${courtId}/reviews?page=1&limit=10`
      );
      assert.equal(firstPage.response.status, 200);
      assert.equal(firstPage.data.pagination.total, 12);
      assert.equal(firstPage.data.pagination.totalPages, 2);
      assert.equal(firstPage.data.reviews.length, 10);
      assert.ok(firstPage.data.reviews.every((review) => review.id !== reviewByBooking.get(String(validBookings[0]))));

      const secondPage = await requestJson(
        baseUrl,
        `/api/v1/courts/${courtId}/reviews?page=2&limit=10`
      );
      assert.equal(secondPage.response.status, 200);
      assert.equal(secondPage.data.reviews.length, 2);
      const allPublic = [...firstPage.data.reviews, ...secondPage.data.reviews];
      for (let index = 1; index < allPublic.length; index += 1) {
        const previous = allPublic[index - 1];
        const current = allPublic[index];
        const previousTime = Date.parse(previous.created_at);
        const currentTime = Date.parse(current.created_at);
        assert.ok(previousTime >= currentTime);
        if (previousTime === currentTime) assert.ok(BigInt(previous.id) > BigInt(current.id));
      }

      const hiddenReviewId = reviewByBooking.get(String(validBookings[0]));
      assert.equal(allPublic.some((review) => review.id === hiddenReviewId), false);
      const expectedRatings = [...ratingByReview.entries()]
        .filter(([id]) => id !== hiddenReviewId)
        .map(([, rating]) => rating);
      const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      for (const rating of expectedRatings) distribution[rating] += 1;
      const summary = await requestJson(
        baseUrl,
        `/api/v1/courts/${courtId}/reviews/summary`
      );
      assert.equal(summary.response.status, 200);
      assert.equal(summary.data.totalReviews, expectedRatings.length);
      assert.equal(summary.data.averageRating, Number(
        (expectedRatings.reduce((sum, rating) => sum + rating, 0) / expectedRatings.length).toFixed(1)
      ));
      assert.deepEqual(summary.data.ratingDistribution, distribution);

      const adminHidden = await requestJson(
        baseUrl,
        '/api/v1/admin/reviews?status=HIDDEN',
        { cookie: adminCookie }
      );
      assert.equal(adminHidden.response.status, 200);
      assert.equal(adminHidden.data.pagination.total, 1);
      assert.equal(adminHidden.data.reviews[0].status, 'HIDDEN');
      assert.equal(adminHidden.data.reviews[0].images.length, 3);
      assert.ok(adminHidden.data.reviews[0].images.every((image) => (
        image.url.startsWith('/uploads/reviews/review-')
      )));
    });
  } finally {
    try {
      if (server) {
        await new Promise((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve());
        });
      }
    } finally {
      try {
        await cleanup();
      } finally {
        await closePool();
      }
    }
  }
});
