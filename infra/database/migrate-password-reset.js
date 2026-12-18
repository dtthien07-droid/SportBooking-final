'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { getAllowedPool, readDatabaseTarget } = require('./facilities-db');

async function applyPasswordResetMigration(pool, databaseName) {
  if (!['sportbooking_test', 'sportbooking_dev'].includes(databaseName)) {
    throw new Error('Migration 018 only supports sportbooking_test or sportbooking_dev.');
  }
  const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
  if (!databaseRows[0] || databaseRows[0].database_name !== databaseName) {
    throw new Error(`Connected database does not match requested target ${databaseName}.`);
  }

  const [tableRows] = await pool.execute(
    `SELECT ENGINE FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'password_reset_tokens'`
  );
  if (tableRows.length === 0) {
    const migration = await fs.readFile(
      path.join(__dirname, 'migrations', '018-create-password-reset-tokens.sql'),
      'utf8'
    );
    await pool.query(migration);
  }

  const [columns] = await pool.execute(
    `SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'password_reset_tokens'`
  );
  const expected = new Map([
    ['id', ['bigint', 'NO']],
    ['user_id', ['bigint', 'NO']],
    ['token_hash', ['varchar', 'NO']],
    ['expires_at', ['datetime', 'NO']],
    ['used_at', ['datetime', 'YES']],
    ['created_at', ['datetime', 'NO']]
  ]);
  if (columns.length !== expected.size) {
    throw new Error(`${databaseName}: migration 018 created unexpected columns.`);
  }
  for (const column of columns) {
    const wanted = expected.get(column.COLUMN_NAME);
    if (!wanted || wanted[0] !== column.DATA_TYPE || wanted[1] !== column.IS_NULLABLE) {
      throw new Error(`${databaseName}: migration 018 column verification failed for ${column.COLUMN_NAME}.`);
    }
  }
  console.log(`${databaseName}: migration 018 password_reset_tokens is present and verified.`);
}

async function main() {
  const databaseName = readDatabaseTarget();
  const pool = getAllowedPool(databaseName);
  try {
    await applyPasswordResetMigration(pool, databaseName);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Migration 018 failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { applyPasswordResetMigration };
