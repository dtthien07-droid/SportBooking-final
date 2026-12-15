'use strict';

function createReviewsRepository(pool) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('Cần một kết nối pool tương thích với MySQL.');
  }

  async function withTransaction(callback) {
    if (typeof pool.getConnection !== 'function') {
      throw new TypeError('Pool cơ sở dữ liệu phải hỗ trợ giao dịch.');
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
            'Giao dịch đánh giá và thao tác hoàn tác đều thất bại.'
          );
        }
      }
      throw error;
    } finally {
      connection.release();
    }
  }

  async function findBookingForReview(connection, bookingId) {
    const [bookingRows] = await connection.execute(
      `SELECT id, user_id, status
       FROM bookings
       WHERE id = ?
       FOR UPDATE`,
      [bookingId]
    );
    if (!bookingRows.length) return null;
    const [slotRows] = await connection.execute(
      `SELECT DISTINCT court_id
       FROM booking_slots
       WHERE booking_id = ?
       ORDER BY court_id`,
      [bookingId]
    );
    return {
      ...bookingRows[0],
      court_ids: slotRows.map((row) => String(row.court_id))
    };
  }

  async function findReviewByBooking(connection, bookingId) {
    const [rows] = await connection.execute(
      `SELECT id, booking_id, user_id, court_id, rating, comment, is_anonymous, status, created_at, updated_at
       FROM reviews
       WHERE booking_id = ?
       FOR UPDATE`,
      [bookingId]
    );
    return rows[0] || null;
  }

  async function listReviewImagesByReviewIds(reviewIds) {
    const ids = [...new Set(reviewIds.map((id) => String(id)))];
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(', ');
    const [rows] = await pool.execute(
      `SELECT id, review_id, url, image_order, created_at
       FROM review_images
       WHERE review_id IN (${placeholders})
       ORDER BY review_id, image_order, id`,
      ids
    );
    return rows;
  }

  return {
    withTransaction,
    findBookingForReview,
    findReviewByBooking,
    listReviewImagesByReviewIds,

    async findReviewForImages(connection, reviewId) {
      const [rows] = await connection.execute(
        `SELECT id, user_id, status
         FROM reviews
         WHERE id = ?
         FOR UPDATE`,
        [reviewId]
      );
      return rows[0] || null;
    },

    async countReviewImages(connection, reviewId) {
      const [rows] = await connection.execute(
        `SELECT COUNT(*) AS image_count
         FROM review_images
         WHERE review_id = ?`,
        [reviewId]
      );
      return Number(rows[0].image_count);
    },

    async insertReviewImage(connection, { reviewId, url, imageOrder }) {
      const [result] = await connection.execute(
        `INSERT INTO review_images (review_id, url, image_order, created_at)
         VALUES (?, ?, ?, UTC_TIMESTAMP(3))`,
        [reviewId, url, imageOrder]
      );
      const [rows] = await connection.execute(
        `SELECT id, review_id, url, image_order, created_at
         FROM review_images
         WHERE id = ?`,
        [result.insertId]
      );
      return rows[0];
    },

    async findReviewImageForUpdate(connection, reviewId, imageId) {
      const [rows] = await connection.execute(
        `SELECT ri.id, ri.review_id, ri.url, ri.image_order, ri.created_at,
                r.user_id, r.status AS review_status
         FROM review_images AS ri
         INNER JOIN reviews AS r ON r.id = ri.review_id
         WHERE ri.review_id = ? AND ri.id = ?
         FOR UPDATE`,
        [reviewId, imageId]
      );
      return rows[0] || null;
    },

    async deleteReviewImage(connection, reviewId, imageId) {
      await connection.execute('DELETE FROM review_images WHERE id = ?', [imageId]);
      const [rows] = await connection.execute(
        `SELECT id
         FROM review_images
         WHERE review_id = ?
         ORDER BY image_order, id
         FOR UPDATE`,
        [reviewId]
      );
      for (let index = 0; index < rows.length; index += 1) {
        await connection.execute(
          'UPDATE review_images SET image_order = ? WHERE id = ?',
          [index + 1, rows[index].id]
        );
      }
    },

    async getOwnReview({ bookingId, userId }) {
      const [rows] = await pool.execute(
        `        SELECT r.id, r.booking_id, r.user_id, r.court_id, r.rating, r.comment, r.is_anonymous,
                r.status, r.created_at, r.updated_at,
                b.status AS booking_status
         FROM bookings AS b
         LEFT JOIN reviews AS r ON r.booking_id = b.id
         WHERE b.id = ? AND b.user_id = ?`,
        [bookingId, userId]
      );
      if (!rows.length) return { kind: 'NOT_FOUND' };
      if (!rows[0].id) return { kind: 'NONE', bookingStatus: rows[0].booking_status };
      return { kind: 'FOUND', review: rows[0], bookingStatus: rows[0].booking_status };
    },

    async createReview({ bookingId, userId, courtId, rating, comment, isAnonymous }) {
      return withTransaction(async (connection) => {
        const booking = await findBookingForReview(connection, bookingId);
        if (!booking) return { kind: 'BOOKING_NOT_FOUND' };
        if (String(booking.user_id) !== String(userId)) return { kind: 'FORBIDDEN' };
        if (booking.status !== 'COMPLETED') return { kind: 'NOT_COMPLETED', status: booking.status };
        if (booking.court_ids.length !== 1) return { kind: 'INVALID_COURT' };
        if (String(booking.court_ids[0]) !== String(courtId)) return { kind: 'INVALID_COURT' };
        if (await findReviewByBooking(connection, bookingId)) return { kind: 'DUPLICATE' };

        try {
          const [result] = await connection.execute(
            `INSERT INTO reviews
               (booking_id, user_id, court_id, rating, comment, is_anonymous, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'VISIBLE', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
            [bookingId, userId, courtId, rating, comment, isAnonymous ? 1 : 0]
          );
          const [rows] = await connection.execute(
            `SELECT id, booking_id, user_id, court_id, rating, comment, is_anonymous, status, created_at, updated_at
             FROM reviews
             WHERE id = ?`,
            [result.insertId]
          );
          return { kind: 'CREATED', review: rows[0] };
        } catch (error) {
          if (error?.code === 'ER_DUP_ENTRY') return { kind: 'DUPLICATE' };
          throw error;
        }
      });
    },

    async updateReview({ bookingId, userId, rating, comment, is_anonymous }) {
      return withTransaction(async (connection) => {
        const [rows] = await connection.execute(
          `SELECT r.id, r.booking_id, r.user_id, r.court_id, r.rating, r.comment, r.is_anonymous,
                  r.status, r.created_at, r.updated_at,
                  b.status AS booking_status
           FROM reviews AS r
           INNER JOIN bookings AS b ON b.id = r.booking_id
           WHERE r.booking_id = ?
           FOR UPDATE`,
          [bookingId]
        );
        if (!rows.length) return { kind: 'NOT_FOUND' };
        const review = rows[0];
        if (String(review.user_id) !== String(userId)) return { kind: 'FORBIDDEN' };
        if (review.status === 'HIDDEN') return { kind: 'HIDDEN' };
        if (review.booking_status !== 'COMPLETED') return { kind: 'NOT_COMPLETED' };
        await connection.execute(
          `UPDATE reviews
           SET rating = ?, comment = ?, is_anonymous = ?, updated_at = UTC_TIMESTAMP(3)
           WHERE id = ? AND status = 'VISIBLE'`,
          [rating, comment, is_anonymous ? 1 : 0, review.id]
        );
        const [updatedRows] = await connection.execute(
          `SELECT id, booking_id, user_id, court_id, rating, comment, is_anonymous, status, created_at, updated_at
           FROM reviews
           WHERE id = ?`,
          [review.id]
        );
        return { kind: 'UPDATED', review: updatedRows[0] };
      });
    },

    async getSummary(courtId) {
      const [rows] = await pool.execute(
        `SELECT COUNT(*) AS total_reviews,
                COALESCE(AVG(r.rating), 0) AS average_rating
         FROM reviews AS r
         WHERE r.court_id = ? AND r.status = 'VISIBLE'`,
        [courtId]
      );
      const [distributionRows] = await pool.execute(
        `SELECT rating, COUNT(*) AS total
         FROM reviews
         WHERE court_id = ? AND status = 'VISIBLE'
         GROUP BY rating
         ORDER BY rating DESC`,
        [courtId]
      );
      const total = Number(rows[0].total_reviews);
      const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      for (const row of distributionRows) distribution[Number(row.rating)] = Number(row.total);
      return {
        averageRating: total > 0 ? Number(Number(rows[0].average_rating).toFixed(1)) : null,
        totalReviews: total,
        ratingDistribution: distribution
      };
    },

    async listPublic(courtId, page, limit) {
      const [countRows] = await pool.execute(
        `SELECT COUNT(*) AS total
         FROM reviews
         WHERE court_id = ? AND status = 'VISIBLE'`,
        [courtId]
      );
      const total = Number(countRows[0].total);
      const offset = (page - 1) * limit;
      const [rows] = await pool.execute(
        `        SELECT r.id, r.rating, r.comment, r.is_anonymous,
               r.created_at, r.updated_at,
               CASE WHEN r.is_anonymous = TRUE
                 THEN 'Người chơi ẩn danh' ELSE u.full_name END AS reviewer_name,
               CASE WHEN r.is_anonymous = TRUE THEN NULL ELSE u.avatar_url END
                 AS reviewer_avatar_url
         FROM reviews AS r
         INNER JOIN users AS u ON u.id = r.user_id
         WHERE r.court_id = ? AND r.status = 'VISIBLE'
         ORDER BY r.created_at DESC, r.id DESC
         LIMIT ${limit} OFFSET ${offset}`,
        [courtId]
      );
      return { rows, total };
    },

    async listAdmin({ facilityId, courtId, rating, status, page, limit }) {
      const values = [];
      const conditions = [];
      if (facilityId) {
        conditions.push('c.facility_id = ?');
        values.push(facilityId);
      }
      if (courtId) {
        conditions.push('r.court_id = ?');
        values.push(courtId);
      }
      if (rating) {
        conditions.push('r.rating = ?');
        values.push(rating);
      }
      if (status) {
        conditions.push('r.status = ?');
        values.push(status);
      }
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const [countRows] = await pool.execute(
        `SELECT COUNT(*) AS total
         FROM reviews AS r
         INNER JOIN courts AS c ON c.id = r.court_id
         ${where}`,
        values
      );
      const total = Number(countRows[0].total);
      const offset = (page - 1) * limit;
      const [rows] = await pool.execute(
        `SELECT r.id, r.booking_id, r.user_id, r.court_id, r.rating, r.comment,
                r.is_anonymous, r.status, r.created_at, r.updated_at,
                CASE WHEN r.is_anonymous = TRUE
                  THEN 'Người chơi ẩn danh' ELSE u.full_name END AS reviewer_name,
                c.name AS court_name,
                f.name AS facility_name
         FROM reviews AS r
         INNER JOIN users AS u ON u.id = r.user_id
         INNER JOIN courts AS c ON c.id = r.court_id
         INNER JOIN facilities AS f ON f.id = c.facility_id
         ${where}
         ORDER BY r.created_at DESC, r.id DESC
         LIMIT ${limit} OFFSET ${offset}`,
        values
      );
      return { rows, total };
    },

    async hideReview(reviewId, adminUserId, writeAudit) {
      return withTransaction(async (connection) => {
        const [rows] = await connection.execute(
          `SELECT id, status
           FROM reviews
           WHERE id = ?
           FOR UPDATE`,
          [reviewId]
        );
        if (!rows.length) return { kind: 'NOT_FOUND' };
        if (rows[0].status === 'HIDDEN') return { kind: 'ALREADY_HIDDEN' };
        await connection.execute(
          `UPDATE reviews
           SET status = 'HIDDEN', updated_at = UTC_TIMESTAMP(3)
           WHERE id = ?`,
          [reviewId]
        );
        await writeAudit(connection, {
          adminUserId,
          action: 'HIDE_REVIEW',
          resourceType: 'review',
          resourceId: reviewId,
          details: { reason: 'ADMIN_HIDDEN' }
        });
        return { kind: 'HIDDEN' };
      });
    }
  };
}

module.exports = { createReviewsRepository };
