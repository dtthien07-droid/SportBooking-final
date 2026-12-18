'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { getAllowedPool, readDatabaseTarget } = require('./facilities-db');

async function applyEmailVerificationMigration(pool, databaseName) {
  if (!['sportbooking_test', 'sportbooking_dev'].includes(databaseName)) {
    throw new Error('Migration 019 only supports sportbooking_test or sportbooking_dev.');
  }
  const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
  if (!databaseRows[0] || databaseRows[0].database_name !== databaseName) {
    throw new Error(`Connected database does not match requested target ${databaseName}.`);
  }

  const [columns] = await pool.execute(
    `SELECT COLUMN_TYPE
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'users'
       AND COLUMN_NAME = 'account_status'`
  );
  if (!columns[0] || !String(columns[0].COLUMN_TYPE).includes('PENDING_VERIFICATION')) {
    await pool.query(
      `ALTER TABLE users
       MODIFY account_status ENUM('ACTIVE','ADMIN_LOCKED','PENDING_VERIFICATION')
       NOT NULL DEFAULT 'ACTIVE'`
    );
  }

  const [tables] = await pool.execute(
    `SELECT ENGINE
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'email_verification_tokens'`
  );
  if (tables.length === 0) {
    const sql = await fs.readFile(
      path.join(__dirname, 'migrations', '019-add-email-verification.sql'),
      'utf8'
    );
    await pool.query(sql);
  }

  const [verifiedStatus] = await pool.execute(
    `SELECT COLUMN_TYPE
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'users'
       AND COLUMN_NAME = 'account_status'`
  );
  if (!String(verifiedStatus[0]?.COLUMN_TYPE || '').includes('PENDING_VERIFICATION')) {
    throw new Error(`${databaseName}: migration 019 account_status verification failed.`);
  }
  console.log(`${databaseName}: migration 019 email verification is present and verified.`);
}

async function main() {
  const databaseName = readDatabaseTarget();
  const pool = getAllowedPool(databaseName);
  try {
    await applyEmailVerificationMigration(pool, databaseName);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Migration 019 failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { applyEmailVerificationMigration };
