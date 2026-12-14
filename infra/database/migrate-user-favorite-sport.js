'use strict';

const { getAllowedPool, readDatabaseTarget } = require('./facilities-db');

async function getFavoriteSportColumn(pool) {
  const [rows] = await pool.execute(
    `SELECT DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'users'
       AND COLUMN_NAME = 'favorite_sport'`
  );
  return rows[0] || null;
}

async function applyFavoriteSportMigration(pool, databaseName) {
  if (!['sportbooking_test', 'sportbooking_dev'].includes(databaseName)) {
    throw new Error('Favorite sport migration only supports sportbooking_test or sportbooking_dev.');
  }

  const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
  if (!databaseRows[0] || databaseRows[0].database_name !== databaseName) {
    throw new Error(`Connected database does not match requested target ${databaseName}.`);
  }

  let column = await getFavoriteSportColumn(pool);
  if (!column) {
    const migration = require('node:fs').readFileSync(
      require('node:path').join(__dirname, 'migrations', '013-add-users-favorite-sport.sql'),
      'utf8'
    );
    try {
      await pool.query(migration);
    } catch (error) {
      if (error.code !== 'ER_DUP_FIELDNAME') throw error;
    }
    column = await getFavoriteSportColumn(pool);
  }

  if (!column
      || column.DATA_TYPE !== 'varchar'
      || Number(column.CHARACTER_MAXIMUM_LENGTH) !== 32
      || column.IS_NULLABLE !== 'YES') {
    throw new Error('Favorite sport migration verification failed; expected nullable VARCHAR(32).');
  }

  console.log(`${databaseName}: favorite_sport column present and verified.`);
}

async function main() {
  const databaseName = readDatabaseTarget();
  if (!['sportbooking_test', 'sportbooking_dev'].includes(databaseName)) {
    throw new Error('Use --database=sportbooking_test or --database=sportbooking_dev.');
  }

  const pool = getAllowedPool(databaseName);
  try {
    await applyFavoriteSportMigration(pool, databaseName);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Favorite sport migration failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { applyFavoriteSportMigration };
