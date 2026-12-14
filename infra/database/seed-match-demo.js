'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const { createRequire } = require('node:module');
const { getAllowedPool } = require('./facilities-db');

const backendRequire = createRequire(path.resolve(__dirname, '..', '..', 'backend', 'package.json'));
const bcrypt = backendRequire('bcrypt');

const PREFIX = 'match-demo';
const DEMO_EMAILS = [
  `${PREFIX}-a@example.test`,
  `${PREFIX}-b@example.test`,
  `${PREFIX}-c@example.test`
];

function parseArguments(args) {
  const allowDev = args.includes('--allow-dev');
  const cleanup = args.includes('--cleanup');
  const databaseArgument = args.find((argument) => argument.startsWith('--database='));
  const databaseName = databaseArgument
    ? databaseArgument.slice('--database='.length)
    : 'sportbooking_test';

  if (!['sportbooking_test', 'sportbooking_dev'].includes(databaseName)) {
    throw new Error('Database target must be sportbooking_test or sportbooking_dev.');
  }
  if (databaseName === 'sportbooking_dev' && !allowDev) {
    throw new Error('Refusing to seed sportbooking_dev without --allow-dev.');
  }
  return { allowDev, cleanup, databaseName };
}

function localDateOffset(days) {
  const date = new Date(Date.now() + 7 * 60 * 60 * 1000);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function deleteDemoData(connection) {
  const [users] = await connection.execute(
    `SELECT id FROM users WHERE email IN (?, ?, ?)`,
    DEMO_EMAILS
  );
  const userIds = users.map((row) => row.id);
  if (userIds.length === 0) return;

  const placeholders = userIds.map(() => '?').join(', ');
  const [bookings] = await connection.execute(
    `SELECT id FROM bookings WHERE user_id IN (${placeholders})`,
    userIds
  );
  const bookingIds = bookings.map((row) => row.id);

  if (bookingIds.length > 0) {
    const bookingPlaceholders = bookingIds.map(() => '?').join(', ');
    await connection.execute(
      `DELETE FROM match_request_events WHERE booking_id IN (${bookingPlaceholders})`,
      bookingIds
    );
    await connection.execute(
      `DELETE FROM match_requests WHERE booking_id IN (${bookingPlaceholders})`,
      bookingIds
    );
    await connection.execute(
      `DELETE FROM booking_slots WHERE booking_id IN (${bookingPlaceholders})`,
      bookingIds
    );
    await connection.execute(
      `DELETE FROM payments WHERE booking_id IN (${bookingPlaceholders})`,
      bookingIds
    );
    await connection.execute(
      `DELETE FROM bookings WHERE id IN (${bookingPlaceholders})`,
      bookingIds
    );
  }

  await connection.execute(
    `DELETE FROM time_slots WHERE court_id IN (
       SELECT id FROM courts WHERE name LIKE ?
     )`,
    [`${PREFIX}%`]
  );
  await connection.execute(
    `DELETE FROM courts WHERE name LIKE ?`,
    [`${PREFIX}%`]
  );
  await connection.execute(
    `DELETE FROM facilities WHERE name LIKE ?`,
    [`${PREFIX}%`]
  );
  await connection.execute(
    `DELETE FROM users WHERE email IN (?, ?, ?)`,
    DEMO_EMAILS
  );
}

async function seedDemo(connection, password) {
  const passwordHash = await bcrypt.hash(password, 10);
  const [aResult] = await connection.execute(
    `INSERT INTO users
       (full_name, email, password_hash, gender, skill_level, role, account_status,
        failed_login_count, terms_accepted_at, created_at, updated_at)
     VALUES ('Demo A', ?, ?, 'MALE', 'INTERMEDIATE', 'USER', 'ACTIVE',
             0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [DEMO_EMAILS[0], passwordHash]
  );
  const [bResult] = await connection.execute(
    `INSERT INTO users
       (full_name, email, password_hash, gender, skill_level, role, account_status,
        failed_login_count, terms_accepted_at, created_at, updated_at)
     VALUES ('Demo B', ?, ?, 'MALE', 'INTERMEDIATE', 'USER', 'ACTIVE',
             0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [DEMO_EMAILS[1], passwordHash]
  );
  await connection.execute(
    `INSERT INTO users
       (full_name, email, password_hash, gender, skill_level, role, account_status,
        failed_login_count, terms_accepted_at, created_at, updated_at)
     VALUES ('Demo C', ?, ?, 'MALE', NULL, 'USER', 'ACTIVE',
             0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [DEMO_EMAILS[2], passwordHash]
  );

  const [facilityResult] = await connection.execute(
    `INSERT INTO facilities
       (name, address, district, amenities, is_active, is_seed, created_at, updated_at)
     VALUES (?, 'Địa chỉ demo', 'Cầu Giấy', '[]', TRUE, FALSE,
             UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [`${PREFIX} facility`]
  );
  const [courtResult] = await connection.execute(
    `INSERT INTO courts
       (facility_id, name, sport_type, price_normal, price_peak, is_active, is_seed,
        created_at, updated_at)
     VALUES (?, ?, 'BADMINTON', 100000, 120000, TRUE, FALSE,
             UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [facilityResult.insertId, `${PREFIX} court`]
  );

  const serviceDate = localDateOffset(8);
  const slotIds = [];
  for (let hour = 18; hour < 22; hour += 1) {
    const [slotResult] = await connection.execute(
      `INSERT INTO time_slots
         (court_id, service_date, starts_at, ends_at, price, status,
          created_at, updated_at)
       VALUES (?, ?, ?, ?, 100000, 'BOOKED', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        courtResult.insertId,
        serviceDate,
        `${String(hour).padStart(2, '0')}:00:00`,
        `${String(hour + 1).padStart(2, '0')}:00:00`
      ]
    );
    slotIds.push(String(slotResult.insertId));
  }

  const preference = JSON.stringify({
    mode: 'CRITERIA',
    gender: 'ANY',
    skill: 'INTERMEDIATE',
    format: 'SINGLES',
    message: 'Demo match request'
  });
  const states = [
    { status: 'SEARCHING', mode: 'CRITERIA', skill: 'INTERMEDIATE', relaxed: false },
    { status: 'SEARCHING', mode: 'RANDOM', skill: null, relaxed: false },
    { status: 'WAITING_RELAX', mode: 'CRITERIA', skill: 'INTERMEDIATE', relaxed: false },
    { status: 'MATCHED', mode: 'CRITERIA', skill: 'INTERMEDIATE', relaxed: false }
  ];
  const requestIds = [];
  for (let index = 0; index < states.length; index += 1) {
    const state = states[index];
    const [bookingResult] = await connection.execute(
      `INSERT INTO bookings
         (booking_code, user_id, status, total_amount, match_preference,
          created_at, updated_at)
       VALUES (?, ?, 'CONFIRMED', 100000, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        `SPB-DEMO-${String(index + 1).padStart(2, '0')}`,
        aResult.insertId,
        state.mode === 'RANDOM'
          ? JSON.stringify({ mode: 'RANDOM', format: 'SINGLES', message: 'Demo random' })
          : preference
      ]
    );
    await connection.execute(
      `INSERT INTO payments
         (booking_id, status, amount_due, paid_amount, refunded_amount, payment_option,
          paid_at, created_at, updated_at)
       VALUES (?, 'PAID', 100000, 100000, 0, 'FULL',
               UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [bookingResult.insertId]
    );
    await connection.execute(
      `INSERT INTO booking_slots
         (booking_id, time_slot_id, court_id, price_at_booking, created_at)
       VALUES (?, ?, ?, 100000, UTC_TIMESTAMP(3))`,
      [bookingResult.insertId, slotIds[index], courtResult.insertId]
    );
    const [requestResult] = await connection.execute(
      `INSERT INTO match_requests
         (booking_id, owner_user_id, status, search_mode, gender_criterion,
          skill_criterion, format, message, participant_kind, matched_user_id,
          match_code, contribution_amount, relaxed, relaxation_count, cycle_no,
          cycle_started_at, cycle_expires_at, cycle_ends_at,
          relax_decision_expires_at, decision_ends_at, matched_at,
          created_at, updated_at)
       VALUES (?, ?, ?, ?, 'ANY', ?, 'SINGLES', 'Demo match request',
               ?, ?, ?, 50000, ?, 0, 1, UTC_TIMESTAMP(3),
               DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 72 HOUR),
               DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 72 HOUR),
               CASE WHEN ? = 'WAITING_RELAX'
                    THEN DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 6 HOUR)
                    ELSE NULL END,
               CASE WHEN ? = 'WAITING_RELAX'
                    THEN DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 6 HOUR)
                    ELSE NULL END,
               CASE WHEN ? = 'MATCHED'
                    THEN UTC_TIMESTAMP(3)
                    ELSE NULL END,
               UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        bookingResult.insertId,
        aResult.insertId,
        state.status,
        state.mode,
        state.skill,
        state.status === 'MATCHED' ? 'INDIVIDUAL' : null,
        state.status === 'MATCHED' ? bResult.insertId : null,
        state.status === 'MATCHED' ? `SPB-MATCH-DEMO${index + 1}` : null,
        state.relaxed,
        state.status,
        state.status,
        state.status
      ]
    );
    requestIds.push(String(requestResult.insertId));
  }

  return {
    aId: String(aResult.insertId),
    bId: String(bResult.insertId),
    facilityId: String(facilityResult.insertId),
    courtId: String(courtResult.insertId),
    slotIds,
    requestIds
  };
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const pool = getAllowedPool(options.databaseName);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await deleteDemoData(connection);
    if (options.cleanup) {
      await connection.commit();
      console.log(`${options.databaseName}: demo match data cleaned.`);
      return;
    }
    const password = crypto.randomBytes(12).toString('base64url');
    const result = await seedDemo(connection, password);
    await connection.commit();
    console.log(`${options.databaseName}: demo match data seeded.`);
    console.log(`A: ${DEMO_EMAILS[0]} / ${password}`);
    console.log(`B: ${DEMO_EMAILS[1]} / ${password}`);
    console.log(`C: ${DEMO_EMAILS[2]} / ${password}`);
    console.log(`IDs: ${JSON.stringify(result)}`);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Match demo seed failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { deleteDemoData, parseArguments, seedDemo };
