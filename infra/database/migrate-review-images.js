'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { getAllowedPool, readDatabaseTarget } = require('./facilities-db');

async function applyReviewImagesMigration(pool, databaseName) {
  if (!['sportbooking_test', 'sportbooking_dev'].includes(databaseName)) {
    throw new Error('Migration 017 only supports sportbooking_test or sportbooking_dev.');
  }
  const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
  if (!databaseRows[0] || databaseRows[0].database_name !== databaseName) {
    throw new Error(`Connected database does not match requested target ${databaseName}.`);
  }

  const [tableRows] = await pool.execute(
    `SELECT ENGINE
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'review_images'`
  );
  if (tableRows.length === 0) {
    const migration = await fs.readFile(
      path.join(__dirname, 'migrations', '017-create-review-images.sql'),
      'utf8'
    );
    await pool.query(migration);
  }

  const [verifiedTables] = await pool.execute(
    `SELECT ENGINE
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'review_images'`
  );
  if (verifiedTables.length !== 1 || verifiedTables[0].ENGINE !== 'InnoDB') {
    throw new Error(`${databaseName}: migration 017 InnoDB verification failed.`);
  }

  const [columns] = await pool.execute(
    `SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, CHARACTER_MAXIMUM_LENGTH
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'review_images'`
  );
  const columnMap = new Map(columns.map((column) => [column.COLUMN_NAME, column]));
  const expectedColumns = {
    id: ['bigint', 'NO'],
    review_id: ['bigint', 'NO'],
    url: ['varchar', 'NO'],
    image_order: ['smallint', 'NO'],
    created_at: ['datetime', 'NO']
  };
  for (const [name, [dataType, nullable]] of Object.entries(expectedColumns)) {
    const column = columnMap.get(name);
    if (!column || column.DATA_TYPE !== dataType || column.IS_NULLABLE !== nullable) {
      throw new Error(`${databaseName}: migration 017 verification failed for ${name}.`);
    }
  }
  if (columns.length !== Object.keys(expectedColumns).length
      || Number(columnMap.get('url')?.CHARACTER_MAXIMUM_LENGTH) !== 1000) {
    throw new Error(`${databaseName}: migration 017 created unexpected columns.`);
  }

  const [foreignKeys] = await pool.execute(
    `SELECT REFERENCED_TABLE_NAME, DELETE_RULE
     FROM information_schema.REFERENTIAL_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = DATABASE()
       AND TABLE_NAME = 'review_images'
       AND CONSTRAINT_NAME = 'fk_review_images_review'`
  );
  if (foreignKeys.length !== 1
      || foreignKeys[0].REFERENCED_TABLE_NAME !== 'reviews'
      || foreignKeys[0].DELETE_RULE !== 'CASCADE') {
    throw new Error(`${databaseName}: migration 017 review cascade verification failed.`);
  }
  console.log(`${databaseName}: migration 017 review_images is present and verified.`);
}

async function main() {
  const databaseName = readDatabaseTarget();
  if (!['sportbooking_test', 'sportbooking_dev'].includes(databaseName)) {
    throw new Error('Migration 017 is restricted to sportbooking_test or sportbooking_dev.');
  }
  const pool = getAllowedPool(databaseName);
  try {
    await applyReviewImagesMigration(pool, databaseName);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Migration 017 failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { applyReviewImagesMigration };
