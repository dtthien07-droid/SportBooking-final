'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { checkRequiredAdminMigrations } = require('../src/config/required-admin-migrations.js');

function createSchemaPool(tables) {
  return {
    async execute(sql, parameters) {
      assert.match(sql, /information_schema\.tables/);
      assert.deepEqual(parameters, ['facility_images', 'price_history']);
      return [tables.map((table_name) => ({ table_name }))];
    }
  };
}

test('required admin migrations are quiet when both tables exist', async () => {
  const warnings = [];
  const result = await checkRequiredAdminMigrations(
    createSchemaPool(['facility_images', 'price_history']),
    { databaseName: 'sportbooking_dev', logger: { warn: (message) => warnings.push(message) } }
  );
  assert.deepEqual(result, { missing: [] });
  assert.deepEqual(warnings, []);
});

test('missing dev tables log the exact migration commands in English and Vietnamese', async () => {
  const warnings = [];
  const result = await checkRequiredAdminMigrations(createSchemaPool([]), {
    databaseName: 'sportbooking_dev',
    logger: { warn: (message) => warnings.push(message) }
  });
  assert.deepEqual(result, { missing: ['facility_images', 'price_history'] });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Missing migrations 014\/015/);
  assert.match(warnings[0], /Thiếu migration 014\/015/);
  assert.match(warnings[0], /migrate-facility-images\.js --database=sportbooking_dev/);
  assert.match(warnings[0], /migrate-price-history\.js --database=sportbooking_dev/);
});

test('missing production tables point to the approved SQL migration process', async () => {
  const warnings = [];
  await checkRequiredAdminMigrations(createSchemaPool(['facility_images']), {
    databaseName: 'sportbooking',
    logger: { warn: (message) => warnings.push(message) }
  });
  assert.match(warnings[0], /015-create-price-history\.sql/);
  assert.match(warnings[0], /approved production migration process before deploying/);
  assert.doesNotMatch(warnings[0], /migrate-price-history\.js --database=sportbooking/);
});
