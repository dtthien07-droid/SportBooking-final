'use strict';

function createPasswordResetRepository(pool) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A MySQL-compatible pool is required.');
  }

  return {
    async findUserByEmail(email) {
      const [rows] = await pool.execute(
        `SELECT id, email, full_name, account_status
         FROM users
         WHERE LOWER(TRIM(email)) = LOWER(TRIM(?))
         LIMIT 1`,
        [email]
      );
      return rows[0] || null;
    },

    async findUserById(userId) {
      const [rows] = await pool.execute(
        `SELECT id, email, full_name, account_status
         FROM users WHERE id = ? LIMIT 1`,
        [userId]
      );
      return rows[0] || null;
    },

    async createToken(userId, tokenHash, expiresAt) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        await connection.execute(
          `UPDATE password_reset_tokens
           SET used_at = UTC_TIMESTAMP(3)
           WHERE user_id = ? AND used_at IS NULL`,
          [userId]
        );
        const [result] = await connection.execute(
          `INSERT INTO password_reset_tokens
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

    async resetPassword(tokenHash, passwordHash) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(
          `SELECT t.id, t.user_id, t.used_at,
                  t.expires_at > UTC_TIMESTAMP(3) AS is_unexpired,
                  u.account_status
           FROM password_reset_tokens AS t
           INNER JOIN users AS u ON u.id = t.user_id
           WHERE t.token_hash = ?
           LIMIT 1`,
          [tokenHash]
        );
        if (!rows[0]) {
          await connection.rollback();
          return { status: 'INVALID' };
        }
        const token = rows[0];
        if (token.used_at !== null) {
          await connection.rollback();
          return { status: 'USED' };
        }
        if (!['ACTIVE', 'PENDING_VERIFICATION'].includes(token.account_status)) {
          await connection.rollback();
          return { status: 'INVALID' };
        }
        if (!token.is_unexpired) {
          await connection.rollback();
          return { status: 'EXPIRED' };
        }
        await connection.execute(
          `UPDATE users
           SET password_hash = ?, account_status = 'ACTIVE',
               failed_login_count = 0, login_locked_until = NULL,
               updated_at = UTC_TIMESTAMP(3)
           WHERE id = ?`,
          [passwordHash, token.user_id]
        );
        await connection.execute(
          `UPDATE password_reset_tokens
           SET used_at = UTC_TIMESTAMP(3)
           WHERE user_id = ? AND used_at IS NULL`,
          [token.user_id]
        );
        await connection.execute(
          `UPDATE password_reset_tokens
           SET used_at = UTC_TIMESTAMP(3)
           WHERE id = ? AND used_at IS NULL`,
          [token.id]
        );
        await connection.execute(
          `UPDATE user_sessions
           SET revoked_at = UTC_TIMESTAMP(3)
           WHERE user_id = ? AND revoked_at IS NULL`,
          [token.user_id]
        );
        await connection.commit();
        return { status: 'VALID', userId: token.user_id };
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    }
  };
}

module.exports = createPasswordResetRepository;
