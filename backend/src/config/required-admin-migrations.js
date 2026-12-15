'use strict';

const REQUIRED_ADMIN_MIGRATIONS = [
  {
    table: 'facility_images',
    migration: '014',
    file: '014-create-facility-images.sql',
    script: 'migrate-facility-images.js'
  },
  {
    table: 'price_history',
    migration: '015',
    file: '015-create-price-history.sql',
    script: 'migrate-price-history.js'
  }
];

function getMigrationCommand(migration, databaseName) {
  if (['sportbooking_dev', 'sportbooking_test'].includes(databaseName)) {
    return `node infra/database/${migration.script} --database=${databaseName}`;
  }
  return `apply ${migration.file} with the approved production migration process before deploying`;
}

async function checkRequiredAdminMigrations(pool, {
  databaseName = '',
  logger = console
} = {}) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A MySQL-compatible pool is required.');
  }
  if (!logger || typeof logger.warn !== 'function') {
    throw new TypeError('A logger with a warn method is required.');
  }

  const [rows] = await pool.execute(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = DATABASE()
       AND table_name IN (?, ?)`,
    REQUIRED_ADMIN_MIGRATIONS.map(({ table }) => table)
  );
  const existingTables = new Set(rows.map((row) => String(row.table_name).toLowerCase()));
  const missing = REQUIRED_ADMIN_MIGRATIONS.filter(({ table }) => !existingTables.has(table));
  if (!missing.length) return { missing: [] };

  const commands = missing
    .map((migration) => getMigrationCommand(migration, databaseName))
    .join(' ; ');
  const versions = missing.map(({ migration }) => migration).join('/');
  const tables = missing.map(({ table }) => table).join(', ');
  logger.warn(
    `[Admin schema] Missing migrations ${versions}; tables: ${tables}. `
    + `Thiếu migration ${versions}; thiếu bảng: ${tables}. `
    + `Run/Chạy: ${commands}`
  );
  return { missing: missing.map(({ table }) => table) };
}

module.exports = { checkRequiredAdminMigrations };
