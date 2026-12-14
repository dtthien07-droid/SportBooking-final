'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');
const { closePool, getPool } = require('../src/config/database');

if (process.env.APP_ENV !== 'test' || process.env.DB_NAME !== 'sportbooking_test') {
  throw new Error(
    'Favorite sport migration integration tests require APP_ENV=test and DB_NAME=sportbooking_test.'
  );
}

test('favorite sport migration is idempotent and adds only its nullable column', async () => {
  const pool = getPool();
  const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
  assert.equal(databaseRows[0].database_name, 'sportbooking_test');

  const [beforeRows] = await pool.execute(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
     ORDER BY ORDINAL_POSITION`
  );
  const beforeColumns = beforeRows.map((row) => row.COLUMN_NAME);
  const [beforeValues] = beforeColumns.includes('favorite_sport')
    ? await pool.execute('SELECT id, favorite_sport FROM users ORDER BY id')
    : [[]];

  try {
    const repositoryRoot = path.resolve(__dirname, '..', '..');
    const migrationPath = path.join(
      repositoryRoot,
      'infra',
      'database',
      'migrate-user-favorite-sport.js'
    );
    for (let run = 1; run <= 2; run += 1) {
      const result = spawnSync(
        process.execPath,
        [migrationPath, '--database=sportbooking_test'],
        {
          cwd: repositoryRoot,
          env: process.env,
          encoding: 'utf8',
          timeout: 120000
        }
      );
      assert.equal(
        result.status,
        0,
        `Migration run ${run} failed.\n${result.stdout || ''}\n${result.stderr || ''}`
      );
    }

    const [afterRows] = await pool.execute(
      `SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, IS_NULLABLE
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
       ORDER BY ORDINAL_POSITION`
    );
    const afterColumns = afterRows.map((row) => row.COLUMN_NAME);
    const newColumns = afterColumns.filter((column) => !beforeColumns.includes(column));
    assert.ok(newColumns.length === 0 || newColumns.every((column) => column === 'favorite_sport'));
    assert.ok(beforeColumns.every((column) => afterColumns.includes(column)));
    assert.ok(afterColumns.includes('favorite_sport'));
    const favoriteSport = afterRows.find((row) => row.COLUMN_NAME === 'favorite_sport');
    assert.deepEqual(
      [favoriteSport.DATA_TYPE, Number(favoriteSport.CHARACTER_MAXIMUM_LENGTH), favoriteSport.IS_NULLABLE],
      ['varchar', 32, 'YES']
    );

    const [afterValues] = await pool.execute(
      'SELECT id, favorite_sport FROM users ORDER BY id'
    );
    if (beforeColumns.includes('favorite_sport')) {
      assert.deepEqual(afterValues, beforeValues);
    } else {
      assert.ok(afterValues.every((row) => row.favorite_sport === null));
    }
  } finally {
    await closePool();
  }
});
