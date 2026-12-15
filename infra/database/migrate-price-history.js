'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { getAllowedPool, readDatabaseTarget } = require('./facilities-db');

const REQUIRED_COLUMNS = [
  'id', 'facility_id', 'court_id', 'facility_name', 'court_name', 'price_type',
  'old_price', 'new_price', 'changed_at', 'applies_from', 'applies_until',
  'changed_by', 'changed_by_name'
];

async function applyMigration(pool, databaseName) {
  const [tableRows] = await pool.execute(
    `SELECT engine FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = 'price_history'`
  );
  if (!tableRows.length) {
    const migration = await fs.readFile(
      path.join(__dirname, 'migrations', '015-create-price-history.sql'),
      'utf8'
    );
    for (const statement of migration.split(';').map((part) => part.trim()).filter(Boolean)) {
      await pool.query(statement);
    }
  }
  const [verifiedTables] = await pool.execute(
    `SELECT engine FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = 'price_history'`
  );
  const [columnRows] = await pool.execute(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 'price_history'`
  );
  const columns = new Set(columnRows.map((row) => row.column_name));
  if (verifiedTables.length !== 1 || verifiedTables[0].engine !== 'InnoDB'
      || REQUIRED_COLUMNS.some((column) => !columns.has(column))) {
    throw new Error(`${databaseName}: migration 015 verification failed.`);
  }
  console.log(`${databaseName}: migration 015 is present and verified.`);
}

async function main() {
  const databaseName = readDatabaseTarget();
  if (!['sportbooking_dev', 'sportbooking_test'].includes(databaseName)) {
    throw new Error('Migration 015 is restricted to sportbooking_dev or sportbooking_test. Production was not changed.');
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
