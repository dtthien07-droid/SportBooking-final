'use strict';

function createEmailVerificationRepository(pool) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A MySQL-compatible pool is required.');
  }

  return {
    async findPendingByEmail(email) {
      const [rows] = await pool.execute(
        `SELECT id, email, account_status
         FROM users
         WHERE LOWER(TRIM(email)) = LOWER(TRIM(?))
         LIMIT 1`,
        [email]
      );
      return rows[0] || null;
    },

    async createToken(userId, tokenHash, expiresAt) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        await connection.execute(
          `UPDATE email_verification_tokens
           SET used_at = UTC_TIMESTAMP(3)
           WHERE user_id = ? AND used_at IS NULL`,
          [userId]
        );
        const [result] = await connection.execute(
          `INSERT INTO email_verification_tokens
             (user_id, token_hash, expires_at, used_at, created_at)
           VALUES (?, ?, ?, NULL, UTC_TIMESTAMP(3))`,
          [userId, tokenHash, expiresAt]
        );
        await connection.commit();
        return result.insertId;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },

    async verifyToken(tokenHash) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(
          `SELECT t.id, t.user_id
           FROM email_verification_tokens AS t
           INNER JOIN users AS u ON u.id = t.user_id
           WHERE t.token_hash = ?
             AND t.used_at IS NULL
             AND t.expires_at > UTC_TIMESTAMP(3)
             AND u.account_status = 'PENDING_VERIFICATION'
           LIMIT 1`,
          [tokenHash]
        );
        if (!rows[0]) {
          await connection.rollback();
          return false;
        }
        await connection.execute(
          `UPDATE email_verification_tokens
           SET used_at = UTC_TIMESTAMP(3)
           WHERE user_id = ? AND used_at IS NULL`,
          [rows[0].user_id]
        );
        await connection.execute(
          `UPDATE users
           SET account_status = 'ACTIVE', updated_at = UTC_TIMESTAMP(3)
           WHERE id = ?`,
          [rows[0].user_id]
        );
        await connection.commit();
        return true;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
  };
}

module.exports = createEmailVerificationRepository;
