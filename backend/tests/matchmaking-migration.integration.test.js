'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');
const { closePool, getPool } = require('../src/config/database');

if (process.env.APP_ENV !== 'test' || process.env.DB_NAME !== 'sportbooking_test') {
  throw new Error(
    'Matchmaking migration integration tests require APP_ENV=test and DB_NAME=sportbooking_test.'
  );
}

test('Module 11 migrations restore a missing auto_relax column idempotently', async () => {
  const pool = getPool();
  const [databaseRows] = await pool.execute('SELECT DATABASE() AS database_name');
  assert.equal(databaseRows[0].database_name, 'sportbooking_test');

  const [initialColumns] = await pool.execute(
    `SELECT COLUMN_NAME
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'match_requests'
       AND COLUMN_NAME = 'auto_relax'`
  );
  const hadAutoRelax = initialColumns.length > 0;
  const [savedRows] = hadAutoRelax
    ? await pool.execute('SELECT id, auto_relax FROM match_requests')
    : [[]];
  let droppedByTest = false;

  async function autoRelaxColumnExists() {
    const [rows] = await pool.execute(
      `SELECT COLUMN_NAME
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'match_requests'
         AND COLUMN_NAME = 'auto_relax'`
    );
    return rows.length > 0;
  }

  async function restoreSavedValues() {
    for (const row of savedRows) {
      await pool.execute(
        'UPDATE match_requests SET auto_relax = ? WHERE id = ?',
        [row.auto_relax, row.id]
      );
    }
  }

  try {
    if (hadAutoRelax) {
      await pool.execute('ALTER TABLE match_requests DROP COLUMN auto_relax');
      droppedByTest = true;
    }

    const repositoryRoot = path.resolve(__dirname, '..', '..');
    const migrationPath = path.join(repositoryRoot, 'infra', 'database', 'migrate-bookings.js');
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
      assert.equal(await autoRelaxColumnExists(), true);
    }

    await restoreSavedValues();
    const [finalRows] = await pool.execute(
      `SELECT COLUMN_DEFAULT, IS_NULLABLE, DATA_TYPE
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'match_requests'
         AND COLUMN_NAME = 'auto_relax'`
    );
    assert.deepEqual(finalRows[0], {
      COLUMN_DEFAULT: '0',
      IS_NULLABLE: 'NO',
      DATA_TYPE: 'tinyint'
    });
  } finally {
    if (!await autoRelaxColumnExists()) {
      await pool.execute(
        'ALTER TABLE match_requests ADD COLUMN auto_relax BOOLEAN NOT NULL DEFAULT FALSE'
      );
    }
    if (hadAutoRelax) await restoreSavedValues();
    if (droppedByTest) assert.equal(await autoRelaxColumnExists(), true);
    await closePool();
  }
});
