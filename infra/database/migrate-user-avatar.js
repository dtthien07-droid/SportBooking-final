'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { getAllowedPool, readDatabaseTarget } = require('./facilities-db');

async function findAvatarColumn(pool) {
  const [rows] = await pool.execute(
    `SELECT DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE, COLUMN_DEFAULT
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'users'
       AND COLUMN_NAME = 'avatar_url'`
  );
  return rows[0] || null;
}

async function applyAvatarMigration(pool, databaseName) {
  if (!['sportbooking_test', 'sportbooking_dev'].includes(databaseName)) {
    throw new Error('Migration 016 only supports sportbooking_test or sportbooking_dev.');
  }
  const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
  if (!databaseRows[0] || databaseRows[0].database_name !== databaseName) {
    throw new Error(`Connected database does not match requested target ${databaseName}.`);
  }

  let column = await findAvatarColumn(pool);
  if (!column) {
    const migration = await fs.readFile(
      path.join(__dirname, 'migrations', '016-add-users-avatar-url.sql'),
      'utf8'
    );
    await pool.query(migration);
    column = await findAvatarColumn(pool);
  }
  if (!column
      || column.DATA_TYPE !== 'varchar'
      || Number(column.CHARACTER_MAXIMUM_LENGTH) !== 1000
      || column.IS_NULLABLE !== 'YES'
      || (column.COLUMN_DEFAULT !== null && String(column.COLUMN_DEFAULT).toUpperCase() !== 'NULL')) {
    throw new Error(`${databaseName}: migration 016 verification failed.`);
  }
  console.log(`${databaseName}: migration 016 avatar_url is present and verified.`);
}

async function main() {
  const databaseName = readDatabaseTarget();
  if (!['sportbooking_test', 'sportbooking_dev'].includes(databaseName)) {
    throw new Error('Migration 016 is restricted to sportbooking_test or sportbooking_dev.');
  }
  const pool = getAllowedPool(databaseName);
  try {
    await applyAvatarMigration(pool, databaseName);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Migration 016 failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { applyAvatarMigration };
