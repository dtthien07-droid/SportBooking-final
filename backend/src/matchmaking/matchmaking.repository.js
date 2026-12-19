'use strict';

const { createMatchRequestSchema } = require('./match-request-schema');

function toSafeInt(value, { min = 0, max = 1000, fallback = 0 } = {}) {
  const n = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

function createMatchmakingRepository(pool, {
  matchRequestSchema = createMatchRequestSchema(pool)
} = {}) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A MySQL-compatible pool is required.');
  }

  async function matchRequestProjection(alias = 'mr') {
    return matchRequestSchema.projection(alias);
  }

  async function withTransaction(callback) {
    if (typeof pool.getConnection !== 'function') {
      throw new TypeError('The database pool must support transactions.');
    }
    const connection = await pool.getConnection();
    let committed = false;
    try {
      await connection.beginTransaction();
      const result = await callback(connection);
      await connection.commit();
      committed = true;
      return result;
    } catch (error) {
      if (!committed) {
        try {
          await connection.rollback();
        } catch (rollbackError) {
          throw new AggregateError(
            [error, rollbackError],
            'Matchmaking transaction and rollback both failed.'
          );
        }
      }
      throw error;
    } finally {
      connection.release();
    }
  }

  async function getBookingSlots(connection, bookingId) {
    const [rows] = await connection.execute(
      `SELECT bs.time_slot_id, bs.court_id, bs.price_at_booking,
              DATE_FORMAT(ts.service_date, '%Y-%m-%d') AS service_date,
              TIME_FORMAT(ts.starts_at, '%H:%i:%s') AS starts_at,
              TIME_FORMAT(ts.ends_at, '%H:%i:%s') AS ends_at,
              c.name AS court_name, c.sport_type,
              f.id AS facility_id, f.name AS facility_name,
              f.address AS facility_address, f.district AS facility_district
       FROM booking_slots AS bs
       INNER JOIN time_slots AS ts ON ts.id = bs.time_slot_id
       INNER JOIN courts AS c ON c.id = bs.court_id
       INNER JOIN facilities AS f ON f.id = c.facility_id
       WHERE bs.booking_id = ?
       ORDER BY ts.service_date ASC, ts.starts_at ASC, ts.id ASC`,
      [bookingId]
    );
    return rows;
  }

  function localSlotRange(slots) {
    if (slots.length === 0) return null;
    const first = slots[0];
    const last = slots[slots.length - 1];
    const lastDate = last.ends_at === '24:00:00'
      ? (() => {
        const date = new Date(`${last.service_date}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() + 1);
        return date.toISOString().slice(0, 10);
      })()
      : last.service_date;
    const lastTime = last.ends_at === '24:00:00' ? '00:00:00' : last.ends_at;
    return {
      firstStartLocal: `${first.service_date} ${first.starts_at}`,
      lastEndLocal: `${lastDate} ${lastTime}`
    };
  }

  return {
    withTransaction,

    async lockBooking(connection, bookingId) {
      const [rows] = await connection.execute(
        `SELECT b.id, b.booking_code, b.user_id, b.status, b.total_amount,
                b.match_preference, p.id AS payment_id, p.status AS payment_status
         FROM bookings AS b
         LEFT JOIN payments AS p ON p.booking_id = b.id
         WHERE b.id = ?
         FOR UPDATE`,
        [bookingId]
      );
      return rows[0] || null;
    },

    async getBookingSlots(connection, bookingId) {
      return getBookingSlots(connection, bookingId);
    },

    localSlotRange,

    async getBookingContext(connection, bookingId) {
      const booking = await this.lockBooking(connection, bookingId);
      if (!booking) return null;
      const slots = await getBookingSlots(connection, bookingId);
      return {
        ...booking,
        slots,
        slot_range: localSlotRange(slots),
        snapshot_total: slots.reduce(
          (total, slot) => total + BigInt(String(slot.price_at_booking)),
          0n
        ).toString()
      };
    },

    getMatchRequestSchemaStatus: () => matchRequestSchema.getStatus(),
    assertMatchRequestSchemaReady: () => matchRequestSchema.assertReadable(),

    async lockUser(connection, userId) {
      const [rows] = await connection.execute(
        `        SELECT id, full_name, gender, skill_level, role, account_status
         FROM users
         WHERE id = ?
         FOR UPDATE`,
        [userId]
      );
      return rows[0] || null;
    },

    async getUserProfile(userId) {
      const [rows] = await pool.execute(
        `SELECT id, full_name, gender, skill_level
         FROM users WHERE id = ?`,
        [userId]
      );
      return rows[0] || null;
    },

    async lockMatchRequest(connection, requestId) {
      const projection = await matchRequestProjection();
      const [rows] = await connection.execute(
        `SELECT ${projection}
         FROM match_requests AS mr
         WHERE mr.id = ?
         FOR UPDATE`,
        [requestId]
      );
      return rows[0] || null;
    },

    async findMatchRequestHeader(connection, requestId) {
      const [rows] = await connection.execute(
        'SELECT id, booking_id FROM match_requests WHERE id = ?',
        [requestId]
      );
      return rows[0] || null;
    },

    async findMatchRequestByBooking(connection, bookingId) {
      const projection = await matchRequestProjection();
      const [rows] = await connection.execute(
        `SELECT ${projection}
         FROM match_requests AS mr
         WHERE mr.booking_id = ?`,
        [bookingId]
      );
      return rows[0] || null;
    },

    async findMatchRequestByBookingId(bookingId, connection = pool) {
      const projection = await matchRequestProjection();
      const [rows] = await connection.execute(
        `SELECT ${projection}
         FROM match_requests AS mr
         WHERE mr.booking_id = ?`,
        [bookingId]
      );
      return rows[0] || null;
    },

    async findRequestCreationEvent(bookingId, connection = pool) {
      const [rows] = await connection.execute(
        `SELECT event_type, error_code, request_id, created_at
         FROM match_request_events
         WHERE booking_id = ? AND event_type = 'REQUEST_NOT_CREATED'
         ORDER BY created_at DESC, id DESC
         LIMIT 1`,
        [bookingId]
      );
      return rows[0] || null;
    },

    async createMatchRequest(connection, request) {
      const [result] = await connection.execute(
        `INSERT INTO match_requests
           (booking_id, owner_user_id, status, search_mode, gender_criterion,
            skill_criterion, format, message, contribution_amount,
            auto_relax, cycle_no, cycle_started_at, cycle_expires_at, cycle_ends_at,
            created_at, updated_at)
         VALUES (?, ?, 'SEARCHING', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [
          request.bookingId,
          request.ownerUserId,
          request.searchMode,
          request.genderCriterion,
          request.skillCriterion,
          request.format,
          request.message,
          request.contributionAmount,
          request.autoRelax,
          request.cycleStartedAt,
          request.cycleExpiresAt,
          request.cycleExpiresAt
        ]
      );
      return String(result.insertId);
    },

    async setRequestMatched(connection, {
      requestId,
      participantId,
      participantKind,
      matchCode
    }) {
      const [result] = await connection.execute(
        `UPDATE match_requests
         SET status = 'MATCHED', participant_kind = ?, matched_user_id = ?,
             match_code = ?, matched_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND status = 'SEARCHING'
           AND cycle_expires_at > UTC_TIMESTAMP(3)`,
        [participantKind, participantId, matchCode, requestId]
      );
      return result.affectedRows === 1;
    },

    async setRequestRelaxed(connection, { requestId, cycleStartedAt, cycleExpiresAt }) {
      const [result] = await connection.execute(
        `UPDATE match_requests
         SET status = 'SEARCHING', gender_criterion = NULL, skill_criterion = NULL,
             relaxed = TRUE, relaxation_count = 1, cycle_no = 2,
             cycle_started_at = ?, cycle_expires_at = ?,
             cycle_ends_at = ?, relax_decision_expires_at = NULL,
             decision_ends_at = NULL, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND status = 'WAITING_RELAX'
           AND relaxation_count = 0
           AND relax_decision_expires_at > UTC_TIMESTAMP(3)`,
        [cycleStartedAt, cycleExpiresAt, cycleExpiresAt, requestId]
      );
      return result.affectedRows === 1;
    },

    async setRequestAutoRelaxed(connection, { requestId, cycleStartedAt, cycleExpiresAt }) {
      const [result] = await connection.execute(
        `UPDATE match_requests
         SET status = 'SEARCHING', gender_criterion = NULL, skill_criterion = NULL,
             relaxed = TRUE, relaxation_count = 1, cycle_no = 2,
             cycle_started_at = ?, cycle_expires_at = ?,
             cycle_ends_at = ?, relax_decision_expires_at = NULL,
             decision_ends_at = NULL, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND status = 'SEARCHING' AND cycle_no = 1
           AND auto_relax = TRUE AND cycle_expires_at <= UTC_TIMESTAMP(3)`,
        [cycleStartedAt, cycleExpiresAt, cycleExpiresAt, requestId]
      );
      return result.affectedRows === 1;
    },

    async setAutoRelax(connection, {
      bookingId,
      requestId,
      enabled,
      matchPreference
    }) {
      const [requestResult] = await connection.execute(
        `UPDATE match_requests
         SET auto_relax = ?, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND booking_id = ? AND status = 'SEARCHING'
           AND cycle_no = 1 AND cycle_expires_at > UTC_TIMESTAMP(3)`,
        [enabled, requestId, bookingId]
      );
      if (requestResult.affectedRows !== 1) return false;
      const [bookingResult] = await connection.execute(
        'UPDATE bookings SET match_preference = ? WHERE id = ?',
        [JSON.stringify(matchPreference), bookingId]
      );
      return bookingResult.affectedRows === 1;
    },

    async setRequestStatus(connection, {
      requestId,
      fromStatus,
      toStatus
    }) {
      const [result] = await connection.execute(
        `UPDATE match_requests
         SET status = ?, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND status = ?`,
        [toStatus, requestId, fromStatus]
      );
      return result.affectedRows === 1;
    },

    async setRequestWaitingRelax(connection, { requestId, decisionExpiresAt }) {
      const [result] = await connection.execute(
        `UPDATE match_requests
         SET status = 'WAITING_RELAX', relax_decision_expires_at = ?,
             decision_ends_at = ?,
             updated_at = UTC_TIMESTAMP(3)
         WHERE id = ? AND status = 'SEARCHING' AND cycle_no = 1
           AND cycle_expires_at <= UTC_TIMESTAMP(3)`,
        [decisionExpiresAt, decisionExpiresAt, requestId]
      );
      return result.affectedRows === 1;
    },

    async insertEvent(connection, {
      bookingId,
      requestId,
      actorUserId,
      eventType,
      eventKey,
      fromStatus,
      toStatus,
      errorCode,
      requestIdForLog
    }) {
      const [result] = await connection.execute(
        `INSERT INTO match_request_events
           (booking_id, match_request_id, actor_user_id, event_type, event_key,
            from_status, to_status, error_code, request_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
        [
          bookingId,
          requestId,
          actorUserId,
          eventType,
          eventKey,
          fromStatus,
          toStatus,
          errorCode,
          requestIdForLog
        ]
      );
      return String(result.insertId);
    },

    async findEventByKey(connection, eventKey) {
      const [rows] = await connection.execute(
        'SELECT id FROM match_request_events WHERE event_key = ?',
        [eventKey]
      );
      return rows[0] || null;
    },

    async insertNotification(connection, {
      userId,
      title,
      body,
      requestId
    }) {
      await connection.execute(
        `INSERT INTO notifications
           (user_id, category, title, body, resource_type, resource_id, created_at)
         VALUES (?, 'MATCH', ?, ?, 'MATCH_REQUEST', ?, UTC_TIMESTAMP(3))`,
        [userId, title, body, requestId]
      );
    },

    async hasBookingConflict(connection, userId, firstStartLocal, lastEndLocal) {
      const [rows] = await connection.execute(
        `SELECT b.id
         FROM bookings AS b
         INNER JOIN booking_slots AS bs ON bs.booking_id = b.id
         INNER JOIN time_slots AS ts ON ts.id = bs.time_slot_id
         WHERE b.user_id = ?
           AND (b.status = 'CONFIRMED'
             OR (b.status = 'PENDING' AND b.lock_expires_at > UTC_TIMESTAMP(3)))
           AND TIMESTAMP(ts.service_date, ts.starts_at) < ?
           AND CASE
             WHEN TIME(ts.ends_at) = '24:00:00'
               THEN TIMESTAMP(DATE_ADD(ts.service_date, INTERVAL 1 DAY), '00:00:00')
             ELSE TIMESTAMP(ts.service_date, ts.ends_at)
           END > ?
         LIMIT 1`,
        [userId, lastEndLocal, firstStartLocal]
      );
      return rows.length > 0;
    },

    async hasMatchedRequestConflict(connection, userId, firstStartLocal, lastEndLocal) {
      const [rows] = await connection.execute(
        `SELECT mr.id
         FROM match_requests AS mr
         INNER JOIN bookings AS b ON b.id = mr.booking_id
         INNER JOIN booking_slots AS bs ON bs.booking_id = b.id
         INNER JOIN time_slots AS ts ON ts.id = bs.time_slot_id
         WHERE mr.matched_user_id = ?
           AND mr.status = 'MATCHED'
           AND TIMESTAMP(ts.service_date, ts.starts_at) < ?
           AND CASE
             WHEN TIME(ts.ends_at) = '24:00:00'
               THEN TIMESTAMP(DATE_ADD(ts.service_date, INTERVAL 1 DAY), '00:00:00')
             ELSE TIMESTAMP(ts.service_date, ts.ends_at)
           END > ?
         LIMIT 1`,
        [userId, lastEndLocal, firstStartLocal]
      );
      return rows.length > 0;
    },

    async getMyMatches(connection, userId) {
      const [rows] = await connection.execute(
        `SELECT mr.id, mr.owner_user_id, mr.status, mr.match_code,
                mr.contribution_amount,
                mr.matched_at, mr.format, mr.message,
                b.id AS booking_id,
                c.id AS court_id, c.name AS court_name,
                c.sport_type, f.id AS facility_id, f.name AS facility_name,
                f.address AS facility_address, f.district AS facility_district,
                DATE_FORMAT(MIN(ts.service_date), '%Y-%m-%d') AS service_date,
                TIME_FORMAT(MIN(ts.starts_at), '%H:%i:%s') AS starts_at,
                TIME_FORMAT(MAX(ts.ends_at), '%H:%i:%s') AS ends_at
         FROM match_requests AS mr
         INNER JOIN bookings AS b ON b.id = mr.booking_id
         INNER JOIN booking_slots AS bs ON bs.booking_id = b.id
         INNER JOIN time_slots AS ts ON ts.id = bs.time_slot_id
         INNER JOIN courts AS c ON c.id = bs.court_id
         INNER JOIN facilities AS f ON f.id = c.facility_id
         WHERE mr.matched_user_id = ? AND mr.status = 'MATCHED'
         GROUP BY mr.id, mr.owner_user_id, mr.status, mr.match_code,
                  mr.contribution_amount, mr.matched_at, mr.format, mr.message,
                  b.id, c.id, c.name, c.sport_type, f.id, f.name,
                  f.address, f.district
         ORDER BY mr.matched_at DESC, mr.id DESC`,
        [userId]
      );
      return rows;
    },

    async getMyMatchHistory(connection, userId, { page, pageSize, status }) {
      const offset = (page - 1) * pageSize;
      const safeLimit = toSafeInt(pageSize, { min: 1, max: 50, fallback: 10 });
      const safeOffset = toSafeInt(offset, {
        min: 0,
        max: Number.MAX_SAFE_INTEGER,
        fallback: 0
      });
      const statusSql = status ? 'AND mr.status = ?' : '';
      const values = status ? [userId, status] : [userId];
      const [countRows] = await connection.execute(
        `SELECT COUNT(DISTINCT mr.id) AS total
         FROM match_requests AS mr
         INNER JOIN match_request_events AS joined_event
           ON joined_event.match_request_id = mr.id
          AND joined_event.actor_user_id = ?
          AND joined_event.event_type = 'JOIN_REQUESTED'
         WHERE 1 = 1 ${statusSql}`,
        values
      );
      const [rows] = await connection.execute(
        `SELECT mr.id, mr.owner_user_id, mr.status, mr.match_code,
                mr.contribution_amount, mr.matched_at, mr.search_mode,
                mr.gender_criterion, mr.skill_criterion, mr.format, mr.message,
                mr.created_at, mr.updated_at,
                b.id AS booking_id,
                c.id AS court_id, c.name AS court_name,
                c.sport_type, f.id AS facility_id, f.name AS facility_name,
                f.address AS facility_address, f.district AS facility_district,
                owner.full_name AS partner_name,
                owner.avatar_url AS partner_avatar_url,
                DATE_FORMAT(MIN(ts.service_date), '%Y-%m-%d') AS service_date,
                TIME_FORMAT(MIN(ts.starts_at), '%H:%i:%s') AS starts_at,
                TIME_FORMAT(MAX(ts.ends_at), '%H:%i:%s') AS ends_at
         FROM match_requests AS mr
         INNER JOIN match_request_events AS joined_event
           ON joined_event.match_request_id = mr.id
          AND joined_event.actor_user_id = ?
          AND joined_event.event_type = 'JOIN_REQUESTED'
         INNER JOIN bookings AS b ON b.id = mr.booking_id
         INNER JOIN booking_slots AS bs ON bs.booking_id = b.id
         INNER JOIN time_slots AS ts ON ts.id = bs.time_slot_id
         INNER JOIN courts AS c ON c.id = bs.court_id
         INNER JOIN facilities AS f ON f.id = c.facility_id
         INNER JOIN users AS owner ON owner.id = mr.owner_user_id
         WHERE 1 = 1 ${statusSql}
         GROUP BY mr.id, mr.owner_user_id, mr.status, mr.match_code,
                  mr.contribution_amount, mr.matched_at, mr.search_mode,
                  mr.gender_criterion, mr.skill_criterion, mr.format, mr.message,
                  mr.created_at, mr.updated_at, b.id, c.id, c.name,
                  c.sport_type, f.id, f.name, f.address, f.district,
                  owner.full_name, owner.avatar_url
         ORDER BY mr.created_at DESC, mr.id DESC
         LIMIT ${safeLimit} OFFSET ${safeOffset}`,
        values
      );
      return { rows, total: Number(countRows[0].total) };
    },

    async getOwnedRequests(connection, userId) {
      const [rows] = await connection.execute(
        `SELECT mr.id, mr.booking_id, mr.status, mr.search_mode,
                mr.gender_criterion, mr.skill_criterion, mr.format,
                mr.contribution_amount, mr.cycle_expires_at,
                mr.relax_decision_expires_at,
                c.id AS court_id, c.name AS court_name,
                c.sport_type, f.id AS facility_id, f.name AS facility_name,
                f.address AS facility_address, f.district AS facility_district,
                DATE_FORMAT(MIN(ts.service_date), '%Y-%m-%d') AS service_date,
                TIME_FORMAT(MIN(ts.starts_at), '%H:%i:%s') AS starts_at,
                TIME_FORMAT(MAX(ts.ends_at), '%H:%i:%s') AS ends_at
         FROM match_requests AS mr
         INNER JOIN bookings AS b ON b.id = mr.booking_id
         INNER JOIN booking_slots AS bs ON bs.booking_id = b.id
         INNER JOIN time_slots AS ts ON ts.id = bs.time_slot_id
         INNER JOIN courts AS c ON c.id = bs.court_id
         INNER JOIN facilities AS f ON f.id = c.facility_id
         INNER JOIN payments AS p ON p.booking_id = b.id
         WHERE mr.owner_user_id = ?
           AND mr.status IN ('SEARCHING', 'WAITING_RELAX')
           AND b.status = 'CONFIRMED' AND p.status = 'PAID'
           AND c.is_active = TRUE AND f.is_active = TRUE
         GROUP BY mr.id, mr.booking_id, mr.status, mr.search_mode,
                  mr.gender_criterion, mr.skill_criterion, mr.format,
                  mr.contribution_amount, mr.cycle_expires_at,
                  mr.relax_decision_expires_at,
                  c.id, c.name, c.sport_type, f.id, f.name,
                  f.address, f.district
         ORDER BY MIN(ts.service_date) ASC, MIN(ts.starts_at) ASC, mr.id DESC`,
        [userId]
      );
      return rows;
    },

    async getOwnedRequestHistory(connection, userId, { page, pageSize, status }) {
      const offset = (page - 1) * pageSize;
      const safeLimit = toSafeInt(pageSize, { min: 1, max: 50, fallback: 10 });
      const safeOffset = toSafeInt(offset, {
        min: 0,
        max: Number.MAX_SAFE_INTEGER,
        fallback: 0
      });
      let statusSql = '';
      let statusValues = [];
      if (status === 'SEARCHING') {
        statusSql = "AND mr.status IN ('SEARCHING', 'WAITING_RELAX')";
      } else if (status) {
        statusSql = 'AND mr.status = ?';
        statusValues = [status];
      }
      const [countRows] = await connection.execute(
        `SELECT COUNT(DISTINCT mr.id) AS total
         FROM match_requests AS mr
         WHERE mr.owner_user_id = ? ${statusSql}`,
        [userId, ...statusValues]
      );
      const [rows] = await connection.execute(
        `SELECT mr.id, mr.booking_id, mr.status, mr.search_mode,
                mr.gender_criterion, mr.skill_criterion, mr.format,
                mr.contribution_amount, mr.match_code, mr.matched_at,
                mr.created_at, mr.updated_at,
                matched.full_name AS partner_name,
                matched.avatar_url AS partner_avatar_url,
                c.id AS court_id, c.name AS court_name,
                c.sport_type, f.id AS facility_id, f.name AS facility_name,
                f.address AS facility_address, f.district AS facility_district,
                DATE_FORMAT(MIN(ts.service_date), '%Y-%m-%d') AS service_date,
                TIME_FORMAT(MIN(ts.starts_at), '%H:%i:%s') AS starts_at,
                TIME_FORMAT(MAX(ts.ends_at), '%H:%i:%s') AS ends_at
         FROM match_requests AS mr
         INNER JOIN bookings AS b ON b.id = mr.booking_id
         INNER JOIN booking_slots AS bs ON bs.booking_id = b.id
         INNER JOIN time_slots AS ts ON ts.id = bs.time_slot_id
         INNER JOIN courts AS c ON c.id = bs.court_id
         INNER JOIN facilities AS f ON f.id = c.facility_id
         LEFT JOIN users AS matched ON matched.id = mr.matched_user_id
         WHERE mr.owner_user_id = ? ${statusSql}
         GROUP BY mr.id, mr.booking_id, mr.status, mr.search_mode,
                  mr.gender_criterion, mr.skill_criterion, mr.format,
                  mr.contribution_amount, mr.match_code, mr.matched_at,
                  mr.created_at, mr.updated_at, matched.full_name, matched.avatar_url,
                  c.id, c.name, c.sport_type, f.id, f.name, f.address, f.district
         ORDER BY mr.created_at DESC, mr.id DESC
         LIMIT ${safeLimit} OFFSET ${safeOffset}`,
        [userId, ...statusValues]
      );
      return { rows, total: Number(countRows[0].total) };
    },

    async getActiveRequests(connection, {
      userId,
      courtId,
      serviceDate,
      slotId,
      sport,
      area,
      mode,
      skill,
      startTime,
      page,
      pageSize
    }) {
      const offset = (page - 1) * pageSize;
      const safeLimit = toSafeInt(pageSize, { min: 1, max: 50, fallback: 50 });
      const safeOffset = toSafeInt(offset, {
        min: 0,
        max: Number.MAX_SAFE_INTEGER,
        fallback: 0
      });
      const parameters = [
        courtId,
        courtId,
        serviceDate,
        serviceDate,
        slotId,
        slotId,
        sport,
        sport,
        area,
        area,
        mode,
        mode,
        skill,
        skill,
        startTime,
        startTime
      ];
      const [countRows] = await connection.execute(
        `SELECT COUNT(DISTINCT mr.id) AS total
         FROM match_requests AS mr
         INNER JOIN bookings AS b ON b.id = mr.booking_id
         INNER JOIN booking_slots AS bs ON bs.booking_id = b.id
         INNER JOIN time_slots AS ts ON ts.id = bs.time_slot_id
         INNER JOIN courts AS c ON c.id = bs.court_id
         INNER JOIN facilities AS f ON f.id = c.facility_id
         INNER JOIN payments AS p ON p.booking_id = b.id
         INNER JOIN users AS owner ON owner.id = mr.owner_user_id
         WHERE mr.status = 'SEARCHING'
           AND mr.cycle_expires_at > UTC_TIMESTAMP(3)
           AND mr.owner_user_id <> ?
           AND b.status = 'CONFIRMED' AND p.status = 'PAID'
           AND c.is_active = TRUE AND f.is_active = TRUE
           AND (SELECT MIN(TIMESTAMP(first_ts.service_date, first_ts.starts_at))
                FROM booking_slots AS first_bs
                INNER JOIN time_slots AS first_ts ON first_ts.id = first_bs.time_slot_id
                WHERE first_bs.booking_id = mr.booking_id) > UTC_TIMESTAMP(3)
           AND (? IS NULL OR c.id = ?)
           AND (? IS NULL OR ts.service_date = ?)
           AND (? IS NULL OR EXISTS (
             SELECT 1 FROM booking_slots AS selected_bs
             WHERE selected_bs.booking_id = mr.booking_id
               AND selected_bs.time_slot_id = ?
           ))
           AND (? IS NULL OR c.sport_type = ?)
           AND (? IS NULL OR CONCAT_WS(' ', f.district, f.address) LIKE CONCAT('%', ?, '%'))
           AND (? IS NULL OR mr.search_mode = ?)
           AND (? IS NULL OR mr.skill_criterion = ?)
           AND (? IS NULL OR EXISTS (
             SELECT 1
             FROM booking_slots AS start_bs
             INNER JOIN time_slots AS start_ts ON start_ts.id = start_bs.time_slot_id
             WHERE start_bs.booking_id = mr.booking_id
               AND TIME(start_ts.starts_at) = ?
           ))`,
        [userId, ...parameters]
      );
      const [rows] = await connection.execute(
        `SELECT mr.id, mr.status, mr.owner_user_id = ? AS is_owner,
                mr.search_mode,
                mr.gender_criterion, mr.skill_criterion, mr.format,
                mr.contribution_amount, mr.cycle_no, mr.cycle_expires_at,
                c.id AS court_id, c.name AS court_name,
                c.sport_type, f.id AS facility_id, f.name AS facility_name,
                f.address AS facility_address, f.district AS facility_district,
                owner.full_name AS owner_name,
                owner.avatar_url AS owner_avatar_url,
                DATE_FORMAT(MIN(ts.service_date), '%Y-%m-%d') AS service_date,
                TIME_FORMAT(MIN(ts.starts_at), '%H:%i:%s') AS starts_at,
                TIME_FORMAT(MAX(ts.ends_at), '%H:%i:%s') AS ends_at,
                mr.created_at
         FROM match_requests AS mr
         INNER JOIN bookings AS b ON b.id = mr.booking_id
         INNER JOIN booking_slots AS bs ON bs.booking_id = b.id
         INNER JOIN time_slots AS ts ON ts.id = bs.time_slot_id
         INNER JOIN courts AS c ON c.id = bs.court_id
         INNER JOIN facilities AS f ON f.id = c.facility_id
         INNER JOIN payments AS p ON p.booking_id = b.id
         INNER JOIN users AS owner ON owner.id = mr.owner_user_id
         WHERE mr.status = 'SEARCHING'
           AND mr.cycle_expires_at > UTC_TIMESTAMP(3)
           AND mr.owner_user_id <> ?
           AND b.status = 'CONFIRMED' AND p.status = 'PAID'
           AND c.is_active = TRUE AND f.is_active = TRUE
           AND (SELECT MIN(TIMESTAMP(first_ts.service_date, first_ts.starts_at))
                FROM booking_slots AS first_bs
                INNER JOIN time_slots AS first_ts ON first_ts.id = first_bs.time_slot_id
                WHERE first_bs.booking_id = mr.booking_id) > UTC_TIMESTAMP(3)
           AND (? IS NULL OR c.id = ?)
           AND (? IS NULL OR ts.service_date = ?)
           AND (? IS NULL OR EXISTS (
             SELECT 1 FROM booking_slots AS selected_bs
             WHERE selected_bs.booking_id = mr.booking_id
               AND selected_bs.time_slot_id = ?
           ))
           AND (? IS NULL OR c.sport_type = ?)
           AND (? IS NULL OR CONCAT_WS(' ', f.district, f.address) LIKE CONCAT('%', ?, '%'))
           AND (? IS NULL OR mr.search_mode = ?)
           AND (? IS NULL OR mr.skill_criterion = ?)
           AND (? IS NULL OR EXISTS (
             SELECT 1
             FROM booking_slots AS start_bs
             INNER JOIN time_slots AS start_ts ON start_ts.id = start_bs.time_slot_id
             WHERE start_bs.booking_id = mr.booking_id
               AND TIME(start_ts.starts_at) = ?
           ))
         GROUP BY mr.id, mr.status, mr.owner_user_id, mr.search_mode,
                  mr.gender_criterion, mr.skill_criterion, mr.format,
                  mr.contribution_amount, mr.cycle_no, mr.cycle_expires_at,
                  c.id, c.name, c.sport_type, f.id, f.name,
                  f.address, f.district,
                  owner.full_name, owner.avatar_url,
                  mr.created_at
         ORDER BY MIN(ts.service_date) ASC, MIN(ts.starts_at) ASC, mr.id DESC
         LIMIT ${safeLimit} OFFSET ${safeOffset}`,
        [
          userId,
          userId,
          ...parameters
        ]
      );
      return { rows, total: Number(countRows[0].total) };
    },

    async getRequestDetails(connection, requestId) {
      const projection = await matchRequestProjection();
      const [rows] = await connection.execute(
        `SELECT ${projection}, b.booking_code, b.status AS booking_status,
                p.status AS payment_status,
                (SELECT latest.event_type
                   FROM match_request_events AS latest
                  WHERE latest.match_request_id = mr.id
                    AND latest.event_type IN ('CANCELLED', 'BOOKING_CANCELLED')
                  ORDER BY latest.id DESC LIMIT 1) AS cancellation_source,
                CASE
                  WHEN mr.status = 'CANCELLED' THEN 'CANCELLED'
                  WHEN mr.status = 'EXPIRED' THEN 'EXPIRED'
                  WHEN b.status IN ('CANCELLED', 'EXPIRED')
                    AND mr.status IN ('SEARCHING', 'WAITING_RELAX', 'MATCHED')
                    THEN 'CANCELLED'
                  WHEN mr.status = 'SEARCHING'
                    AND mr.cycle_expires_at <= UTC_TIMESTAMP(3)
                    AND mr.cycle_no = 1 THEN 'WAITING_RELAX'
                  WHEN mr.status IN ('SEARCHING', 'WAITING_RELAX')
                    AND mr.cycle_expires_at <= UTC_TIMESTAMP(3)
                    AND mr.cycle_no > 1 THEN 'EXPIRED'
                  WHEN mr.status = 'WAITING_RELAX'
                    AND mr.relax_decision_expires_at <= UTC_TIMESTAMP(3) THEN 'EXPIRED'
                  WHEN mr.status IN ('SEARCHING', 'WAITING_RELAX')
                    AND NOT EXISTS (
                      SELECT 1 FROM booking_slots AS active_bs
                      WHERE active_bs.booking_id = mr.booking_id
                    ) THEN 'EXPIRED'
                  WHEN mr.status IN ('SEARCHING', 'WAITING_RELAX')
                    AND (SELECT MIN(TIMESTAMP(active_ts.service_date, active_ts.starts_at))
                         FROM booking_slots AS active_bs
                         INNER JOIN time_slots AS active_ts ON active_ts.id = active_bs.time_slot_id
                         WHERE active_bs.booking_id = mr.booking_id) <= UTC_TIMESTAMP(3)
                    THEN 'EXPIRED'
                  ELSE mr.status
                END AS effective_status,
                (mr.status = 'SEARCHING'
                  AND mr.cycle_expires_at > UTC_TIMESTAMP(3)
                  AND b.status = 'CONFIRMED' AND p.status = 'PAID'
                  AND (SELECT MIN(TIMESTAMP(active_ts.service_date, active_ts.starts_at))
                       FROM booking_slots AS active_bs
                       INNER JOIN time_slots AS active_ts ON active_ts.id = active_bs.time_slot_id
                       WHERE active_bs.booking_id = mr.booking_id) > UTC_TIMESTAMP(3))
                  AS can_join
         FROM match_requests AS mr
         INNER JOIN bookings AS b ON b.id = mr.booking_id
         INNER JOIN payments AS p ON p.booking_id = b.id
         WHERE mr.id = ?`,
        [requestId]
      );
      if (!rows[0]) return null;
      const slots = await getBookingSlots(connection, rows[0].booking_id);
      return { ...rows[0], slots };
    },

    async getRequestDetailsById(requestId, connection = pool) {
      return this.getRequestDetails(connection, requestId);
    },

    async getParticipantProfile(connection, userId) {
      const [rows] = await connection.execute(
        `SELECT id, full_name, gender, skill_level, avatar_url
         FROM users WHERE id = ?`,
        [userId]
      );
      return rows[0] || null;
    },

    async getParticipantContactProfile(userId, connection = pool) {
      const [rows] = await connection.execute(
        `SELECT id, full_name, email, phone, gender, skill_level
         FROM users WHERE id = ?`,
        [userId]
      );
      return rows[0] || null;
    },

    async getParticipantProfileById(userId, connection = pool) {
      const [rows] = await connection.execute(
        `SELECT id, full_name, gender, skill_level, avatar_url
         FROM users WHERE id = ?`,
        [userId]
      );
      return rows[0] || null;
    },

    async getDueRequestIds(connection, limit) {
      const safeLimit = toSafeInt(limit, { min: 1, max: 500, fallback: 100 });
      const [rows] = await connection.execute(
        `SELECT id
         FROM match_requests
         WHERE (status = 'SEARCHING' AND cycle_expires_at <= UTC_TIMESTAMP(3))
            OR (status = 'WAITING_RELAX' AND relax_decision_expires_at <= UTC_TIMESTAMP(3))
         ORDER BY cycle_expires_at ASC, id ASC
         LIMIT ${safeLimit}`
      );
      return rows.map((row) => String(row.id));
    },

    async getDueRequestIdsForUser(connection, userId, relation, limit) {
      if (!['owner_user_id', 'matched_user_id'].includes(relation)) {
        throw new TypeError('Invalid matchmaking user relation.');
      }
      const safeLimit = toSafeInt(limit, { min: 1, max: 500, fallback: 100 });
      const [rows] = await connection.execute(
        `SELECT id
         FROM match_requests
         WHERE ${relation} = ?
           AND ((status = 'SEARCHING' AND cycle_expires_at <= UTC_TIMESTAMP(3))
             OR (status = 'WAITING_RELAX'
               AND relax_decision_expires_at <= UTC_TIMESTAMP(3)))
         ORDER BY cycle_expires_at ASC, id ASC
         LIMIT ${safeLimit}`,
        [userId]
      );
      return rows.map((row) => String(row.id));
    },

    async getDueRequestIdsForCourtDate(connection, courtId, serviceDate, limit) {
      const safeLimit = toSafeInt(limit, { min: 1, max: 500, fallback: 100 });
      const [rows] = await connection.execute(
        `SELECT DISTINCT mr.id
         FROM match_requests AS mr
         INNER JOIN booking_slots AS bs ON bs.booking_id = mr.booking_id
         INNER JOIN time_slots AS ts ON ts.id = bs.time_slot_id
         WHERE bs.court_id = ? AND ts.service_date = ?
           AND ((mr.status = 'SEARCHING'
                 AND mr.cycle_expires_at <= UTC_TIMESTAMP(3))
             OR (mr.status = 'WAITING_RELAX'
                 AND mr.relax_decision_expires_at <= UTC_TIMESTAMP(3)))
         ORDER BY mr.id ASC
         LIMIT ${safeLimit}`,
        [courtId, serviceDate]
      );
      return rows.map((row) => String(row.id));
    },

    async getAdminSummary({ from, to } = {}, connection = pool) {
      let rows;
      let overdueRows;
      const schema = await matchRequestSchema.getStatus();
      if (!schema.tableExists) {
        return {
          searching: 0,
          waiting_relax: 0,
          matched: 0,
          expired: 0,
          cancelled: 0,
          new_requests: 0,
          overdue_unprocessed: 0
        };
      }
      if (schema.missingRequiredColumns.length > 0) {
        await matchRequestSchema.assertReadable();
      }
      try {
        const cycleEndsAt = await matchRequestSchema.columnExpression('cycle_ends_at');
        const decisionEndsAt = await matchRequestSchema.columnExpression('decision_ends_at');
        [rows] = await connection.execute(
          `SELECT
             SUM(status = 'SEARCHING') AS searching,
             SUM(status = 'WAITING_RELAX') AS waiting_relax,
             SUM(status = 'MATCHED' AND updated_at >= ? AND updated_at < ?) AS matched,
             SUM(status = 'EXPIRED' AND updated_at >= ? AND updated_at < ?) AS expired,
             SUM(status = 'CANCELLED' AND updated_at >= ? AND updated_at < ?) AS cancelled,
             SUM(created_at >= ? AND created_at < ?) AS new_requests
           FROM match_requests`,
          [from, to, from, to, from, to, from, to]
        );
        [overdueRows] = await connection.execute(
          `SELECT COUNT(*) AS total
           FROM match_requests AS mr
           WHERE (mr.status = 'SEARCHING'
                  AND ${cycleEndsAt} < UTC_TIMESTAMP(3) - INTERVAL 2 MINUTE)
              OR (mr.status = 'WAITING_RELAX'
                  AND ${decisionEndsAt} < UTC_TIMESTAMP(3) - INTERVAL 2 MINUTE)`
        );
      } catch (error) {
        if (error?.code !== 'ER_NO_SUCH_TABLE'
            || !/match_requests|match_request_events/i.test(String(error.message))) {
          throw error;
        }
        rows = [{
          searching: 0,
          waiting_relax: 0,
          matched: 0,
          expired: 0,
          cancelled: 0,
          new_requests: 0
        }];
        overdueRows = [{ total: 0 }];
      }
      return {
        searching: Number(rows[0].searching),
        waiting_relax: Number(rows[0].waiting_relax),
        matched: Number(rows[0].matched),
        expired: Number(rows[0].expired),
        cancelled: Number(rows[0].cancelled),
        new_requests: Number(rows[0].new_requests),
        overdue_unprocessed: Number(overdueRows[0].total)
      };
    },

    async listAdminEvents({ eventType, bookingId, requestId, page, pageSize }) {
      const safeLimit = toSafeInt(pageSize, { min: 1, max: 100, fallback: 20 });
      const safeOffset = toSafeInt((page - 1) * pageSize, {
        min: 0,
        max: Number.MAX_SAFE_INTEGER,
        fallback: 0
      });
      const conditions = [];
      const values = [];
      if (eventType) {
        conditions.push('event_type = ?');
        values.push(eventType);
      }
      if (bookingId) {
        conditions.push('booking_id = ?');
        values.push(bookingId);
      }
      if (requestId) {
        conditions.push('match_request_id = ?');
        values.push(requestId);
      }
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const [countRows] = await pool.execute(
        `SELECT COUNT(*) AS total FROM match_request_events ${where}`,
        values
      );
      const [rows] = await pool.execute(
        `SELECT id, booking_id, match_request_id, actor_user_id, event_type,
                from_status, to_status, error_code, request_id, created_at
         FROM match_request_events ${where}
         ORDER BY created_at DESC, id DESC
         LIMIT ${safeLimit} OFFSET ${safeOffset}`,
        values
      );
      return { rows, total: Number(countRows[0].total) };
    }
  };
}

module.exports = { createMatchmakingRepository };
