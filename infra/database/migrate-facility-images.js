'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { getAllowedPool, readDatabaseTarget } = require('./facilities-db');

const REQUIRED_COLUMNS = [
  'id', 'facility_id', 'image_url', 'sort_order', 'is_cover', 'created_at'
];

async function applyMigration(pool, databaseName) {
  const [tableRows] = await pool.execute(
    `SELECT engine FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = 'facility_images'`
  );
  if (!tableRows.length) {
    const migration = await fs.readFile(
      path.join(__dirname, 'migrations', '014-create-facility-images.sql'),
      'utf8'
    );
    for (const statement of migration.split(';').map((part) => part.trim()).filter(Boolean)) {
      await pool.query(statement);
    }
  }

  const [verifiedTables] = await pool.execute(
    `SELECT engine FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = 'facility_images'`
  );
  const [columnRows] = await pool.execute(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 'facility_images'`
  );
  const [foreignKeyRows] = await pool.execute(
    `SELECT constraint_name FROM information_schema.referential_constraints
     WHERE constraint_schema = DATABASE()
       AND constraint_name = 'fk_facility_images_facility'`
  );
  const columns = new Set(columnRows.map((row) => row.column_name));
  if (verifiedTables.length !== 1 || verifiedTables[0].engine !== 'InnoDB'
      || REQUIRED_COLUMNS.some((column) => !columns.has(column))
      || foreignKeyRows.length !== 1) {
    throw new Error(`${databaseName}: migration 014 verification failed; schema was not changed further.`);
  }
  console.log(`${databaseName}: migration 014 is present and verified.`);
}

async function main() {
  const databaseName = readDatabaseTarget();
  if (!['sportbooking_dev', 'sportbooking_test'].includes(databaseName)) {
    throw new Error('Migration 014 is restricted to sportbooking_dev or sportbooking_test. Production was not changed.');
  }
  const pool = getAllowedPool(databaseName);
  try {
    await applyMigration(pool, databaseName);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
