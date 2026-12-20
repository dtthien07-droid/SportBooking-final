'use strict';

const path = require('node:path');
require('dotenv').config({
  path: path.resolve(__dirname, '..', '..', 'backend', '.env')
});

const { getPool } = require('../../backend/src/config/database');

async function main() {
  const pool = getPool();
  try {
    const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
    const databaseName = databaseRows[0]?.database_name;
    if (!databaseName) {
      throw new Error('No database is selected for this connection.');
    }

    const [tables] = await pool.execute(
      `SELECT t.TABLE_NAME AS table_name,
              COUNT(c.COLUMN_NAME) AS column_count
       FROM information_schema.TABLES AS t
       LEFT JOIN information_schema.COLUMNS AS c
         ON c.TABLE_SCHEMA = t.TABLE_SCHEMA
         AND c.TABLE_NAME = t.TABLE_NAME
       WHERE t.TABLE_SCHEMA = DATABASE()
         AND t.TABLE_TYPE = 'BASE TABLE'
       GROUP BY t.TABLE_NAME
       ORDER BY t.TABLE_NAME`
    );

    console.log(`Database: ${databaseName}`);
    for (const table of tables) {
      console.log(`${table.table_name}\t${table.column_count}`);
    }
    console.log(`Total tables: ${tables.length}`);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Schema inspection failed: ${error.message}`);
    process.exitCode = 1;
  });
}
