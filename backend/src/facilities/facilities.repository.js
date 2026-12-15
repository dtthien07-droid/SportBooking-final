'use strict';

const { TIME_BANDS, selectableSlotPredicate } = require('./slot-availability');
const { createMatchRequestSchema } = require('../matchmaking/match-request-schema');
const { attachFacilityImages } = require('./facility-images');

function escapeLike(value) {
  return value.replace(/[!%_]/g, (character) => `!${character}`);
}

function createFacilitiesRepository(pool, {
  matchRequestSchema = createMatchRequestSchema(pool)
} = {}) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A MySQL-compatible pool is required.');
  }

  function buildListQuery(filters) {
    const conditions = ['f.is_active = TRUE'];
    const parameters = [];

    if (filters.sport) {
      conditions.push('c.sport_type = ?');
      parameters.push(filters.sport);
    }

    if (filters.district) {
      conditions.push('f.district = ?');
      parameters.push(filters.district);
    }
    if (filters.q) {
      const search = `%${escapeLike(filters.q)}%`;
      conditions.push("(f.name LIKE ? ESCAPE '!' OR f.address LIKE ? ESCAPE '!')");
      parameters.push(search, search);
    }
    if (filters.date || filters.timeBands.length > 0) {
      const slotConditions = [
        'availability_c.facility_id = f.id',
        selectableSlotPredicate('availability_ts', 'availability_c', 'f')
      ];
      if (filters.sport) {
        slotConditions.push('availability_c.sport_type = ?');
        parameters.push(filters.sport);
      }
      if (filters.date) {
        slotConditions.push('availability_ts.service_date = ?');
        parameters.push(filters.date);
      } else {
        slotConditions.push(`availability_ts.service_date >=
          DATE(DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 7 HOUR))`);
        slotConditions.push(`availability_ts.service_date <
          DATE_ADD(DATE(DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 7 HOUR)), INTERVAL 14 DAY)`);
      }
      if (filters.timeBands.length > 0) {
        const timeBandConditions = filters.timeBands.map(() => (
          '(availability_ts.starts_at >= ? AND availability_ts.starts_at < ?)'
        ));
        slotConditions.push(`(${timeBandConditions.join(' OR ')})`);
        for (const timeBand of filters.timeBands) {
          parameters.push(...TIME_BANDS[timeBand]);
        }
      }
      conditions.push(`EXISTS (
        SELECT 1
        FROM courts availability_c
        INNER JOIN time_slots availability_ts
          ON availability_ts.court_id = availability_c.id
        WHERE ${slotConditions.join(' AND ')}
      )`);
    }

    return {
      from: `FROM facilities f
             INNER JOIN courts c ON c.facility_id = f.id AND c.is_active = TRUE`,
      where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
      parameters
    };
  }

  return {
    async listFacilities(filters) {
      const query = buildListQuery(filters);
      const [countRows] = await pool.execute(
        `SELECT COUNT(DISTINCT f.id) AS total
         ${query.from}
         ${query.where}`,
        query.parameters
      );
      const parsedLimit = Number.parseInt(filters.pageSize, 10);
      const safeLimit = Number.isSafeInteger(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, 100)
        : 20;
      const parsedPage = Number.parseInt(filters.page, 10);
      const parsedOffset = Number.parseInt((parsedPage - 1) * safeLimit, 10);
      const safeOffset = Number.isSafeInteger(parsedOffset) && parsedOffset >= 0
        ? parsedOffset
        : 0;
      const [rows] = await pool.execute(
        `SELECT f.id, f.name, f.address, f.district, f.opening_time, f.closing_time,
                f.hotline, f.latitude, f.longitude, f.map_url, f.description,
                f.amenities, f.image_url, f.is_active,
               (SELECT COUNT(*) FROM courts all_c WHERE all_c.facility_id = f.id) AS court_count,
               COUNT(DISTINCT c.id) AS active_court_count,
                MIN(LEAST(c.price_normal, c.price_peak)) AS price_min,
                MAX(GREATEST(c.price_normal, c.price_peak)) AS price_max,
                (
                  SELECT AVG(r.rating)
                  FROM reviews r
                  INNER JOIN courts review_court ON review_court.id = r.court_id
                  WHERE review_court.facility_id = f.id AND r.status = 'VISIBLE'
                ) AS rating,
                GROUP_CONCAT(DISTINCT c.sport_type ORDER BY c.sport_type SEPARATOR ',') AS sport_types
         ${query.from}
         ${query.where}
         GROUP BY f.id
         ORDER BY f.is_active DESC, f.name ASC, f.id ASC
         LIMIT ${safeLimit} OFFSET ${safeOffset}`,
        query.parameters
      );
      if (rows.length) {
        const facilityIds = rows.map((row) => String(row.id));
        const placeholders = facilityIds.map(() => '?').join(', ');
        const [images] = await pool.execute(
          `SELECT facility_id, image_url AS url, sort_order, is_cover
           FROM facility_images
           WHERE facility_id IN (${placeholders})
           ORDER BY facility_id ASC, sort_order ASC`,
          facilityIds
        );
        attachFacilityImages(rows, images);
      }
      return {
        rows,
        total: Number(countRows[0].total)
      };
    },

    async findFacility(id) {
      const [facilityRows] = await pool.execute(
        `SELECT id, name, address, district, opening_time, closing_time, hotline,
                latitude, longitude, map_url, description, amenities, rules,
                cancellation_policy, image_url, is_active
         FROM facilities
        WHERE id = ?
          AND is_active = TRUE
          AND EXISTS (
            SELECT 1 FROM courts active_c
            WHERE active_c.facility_id = facilities.id AND active_c.is_active = TRUE
          )
         LIMIT 1`,
        [id]
      );
      if (facilityRows.length === 0) {
        return null;
      }

      const [images] = await pool.execute(
        `SELECT facility_id, image_url AS url, sort_order, is_cover
         FROM facility_images WHERE facility_id = ? ORDER BY sort_order ASC`,
        [id]
      );
      attachFacilityImages(facilityRows, images);
      const [courtRows] = await pool.execute(
        `SELECT id, name, sport_type, price_normal, price_peak,
                survey_price_min, survey_price_max, description, is_active,
                (
                  SELECT AVG(r.rating)
                  FROM reviews r
                  WHERE r.court_id = courts.id AND r.status = 'VISIBLE'
                ) AS average_rating,
                (
                  SELECT COUNT(*)
                  FROM reviews r
                  WHERE r.court_id = courts.id AND r.status = 'VISIBLE'
                ) AS review_count
         FROM courts
         WHERE facility_id = ?
         ORDER BY id ASC`,
        [id]
      );
      return { facility: facilityRows[0], courts: courtRows };
    },

    async findCourtTimeSlots(id, serviceDate, userId, connection = pool) {
      const baseSelect = `SELECT c.id AS court_id, c.is_active AS court_is_active,
                f.is_active AS facility_is_active,
                f.opening_time, f.closing_time,
                ts.id, DATE_FORMAT(ts.service_date, '%Y-%m-%d') AS service_date,
                TIME_FORMAT(ts.starts_at, '%H:%i:%s') AS starts_at,
                TIME_FORMAT(ts.ends_at, '%H:%i:%s') AS ends_at, ts.price,
                ts.status, ts.lock_expires_at,
                CASE
                  WHEN ts.status = 'LOCKED'
                       AND ts.lock_expires_at IS NOT NULL
                       AND ts.lock_expires_at <= UTC_TIMESTAMP(3)
                  THEN 1 ELSE 0
                END AS lock_expired,
                CASE WHEN ${selectableSlotPredicate('ts', 'c', 'f')}
                     THEN 1 ELSE 0
                END AS is_selectable`;
      const fromWhere = ` FROM courts c
         INNER JOIN facilities f ON f.id = c.facility_id
         LEFT JOIN time_slots ts
           ON ts.court_id = c.id AND ts.service_date = ?
         WHERE c.id = ?
         ORDER BY ts.starts_at ASC`;
      const matchRequestSelect = `SELECT c.id AS court_id, c.is_active AS court_is_active,
                f.is_active AS facility_is_active,
                f.opening_time, f.closing_time,
                ts.id, DATE_FORMAT(ts.service_date, '%Y-%m-%d') AS service_date,
                TIME_FORMAT(ts.starts_at, '%H:%i:%s') AS starts_at,
                TIME_FORMAT(ts.ends_at, '%H:%i:%s') AS ends_at, ts.price,
                ts.status, ts.lock_expires_at,
                CASE
                  WHEN ts.status = 'LOCKED'
                       AND ts.lock_expires_at IS NOT NULL
                       AND ts.lock_expires_at <= UTC_TIMESTAMP(3)
                  THEN 1 ELSE 0
                END AS lock_expired,
                CASE WHEN ${selectableSlotPredicate('ts', 'c', 'f')}
                     THEN 1 ELSE 0
                END AS is_selectable,
                mr.id AS match_request_id, mr.search_mode,
                __RELAXED_EXPR__ AS request_relaxed,
                mr.gender_criterion, mr.skill_criterion,
                mr.format, mr.contribution_amount,
                __CYCLE_ENDS_EXPR__ AS cycle_ends_at,
                (mr.owner_user_id = ?) AS is_owner,
                participant.gender AS participant_gender,
                participant.skill_level AS participant_skill_level
         FROM courts c
         INNER JOIN facilities f ON f.id = c.facility_id
         LEFT JOIN time_slots ts
           ON ts.court_id = c.id AND ts.service_date = ?
         LEFT JOIN booking_slots match_bs ON match_bs.time_slot_id = ts.id
         LEFT JOIN match_requests mr
           ON mr.booking_id = match_bs.booking_id AND mr.status = 'SEARCHING'
         LEFT JOIN users participant ON participant.id = ?
         WHERE c.id = ?
         ORDER BY ts.starts_at ASC`;
      let rows;
      const schema = await matchRequestSchema.getStatus();
      if (!schema.tableExists || schema.missingRequiredColumns.length > 0) {
        [rows] = await connection.execute(
          `${baseSelect}${fromWhere}`,
          [serviceDate, id]
        );
        if (rows.length === 0) return null;
        return rows;
      }
      const relaxedExpression = await matchRequestSchema.columnExpression('relaxed');
      const cycleEndsExpression = await matchRequestSchema.columnExpression('cycle_ends_at');
      const cycleEndsAtExpression = cycleEndsExpression === 'mr.cycle_expires_at'
        ? cycleEndsExpression
        : `COALESCE(${cycleEndsExpression}, mr.cycle_expires_at)`;
      try {
        [rows] = await connection.execute(
          matchRequestSelect
            .replace('__RELAXED_EXPR__', relaxedExpression)
            .replace('__CYCLE_ENDS_EXPR__', cycleEndsAtExpression),
        [userId, serviceDate, userId, id]
        );
      } catch (error) {
        if (error?.code === 'ER_NO_SUCH_TABLE'
            && /match_requests/i.test(String(error.message))) {
          [rows] = await connection.execute(
            `${baseSelect}${fromWhere}`,
            [serviceDate, id]
          );
        } else {
          throw error;
        }
      }
      if (rows.length === 0) {
        return null;
      }
      return rows;
    }
  };
}

module.exports = createFacilitiesRepository;
