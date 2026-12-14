'use strict';

const REQUIRED_MATCH_REQUEST_COLUMNS = Object.freeze([
  'id',
  'booking_id',
  'owner_user_id',
  'status',
  'search_mode',
  'gender_criterion',
  'skill_criterion',
  'format',
  'message',
  'participant_kind',
  'matched_user_id',
  'match_code',
  'contribution_amount',
  'relaxation_count',
  'cycle_no',
  'cycle_started_at',
  'cycle_expires_at',
  'relax_decision_expires_at',
  'matched_at',
  'created_at',
  'updated_at'
]);

const OPTIONAL_MATCH_REQUEST_COLUMNS = Object.freeze({
  relaxed: 'FALSE',
  auto_relax: 'FALSE',
  cycle_ends_at: 'cycle_expires_at',
  decision_ends_at: 'relax_decision_expires_at'
});

const MODULE_11_COLUMNS = new Set([
  ...REQUIRED_MATCH_REQUEST_COLUMNS,
  ...Object.keys(OPTIONAL_MATCH_REQUEST_COLUMNS)
]);

function missingMatchRequestColumnFromError(error) {
  if (error?.code !== 'ER_BAD_FIELD_ERROR') return null;
  const match = /Unknown column ['"`](?:[A-Za-z_][A-Za-z0-9_]*\.)?([A-Za-z_][A-Za-z0-9_]*)['"`]/i
    .exec(String(error.sqlMessage || error.message));
  return match && MODULE_11_COLUMNS.has(match[1]) ? match[1] : null;
}

function createSchemaNotReadyError(schema, missingColumns = schema.missingColumns) {
  const error = new Error('Matchmaking database schema is not ready.');
  error.code = 'MATCH_SCHEMA_NOT_READY';
  error.missingColumns = schema.tableExists
    ? [...missingColumns]
    : ['match_requests', ...missingColumns];
  return error;
}

function createMatchRequestSchema(pool) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A MySQL-compatible pool is required.');
  }

  let schemaPromise = null;

  async function getStatus() {
    if (!schemaPromise) {
      schemaPromise = (async () => {
        const [rows] = await pool.execute(
          `SELECT COLUMN_NAME
           FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'match_requests'`
        );
        const columns = new Set(rows.map((row) => String(row.COLUMN_NAME || row.column_name)));
        const tableExists = columns.size > 0;
        const missingRequiredColumns = REQUIRED_MATCH_REQUEST_COLUMNS
          .filter((column) => !columns.has(column));
        const missingOptionalColumns = Object.keys(OPTIONAL_MATCH_REQUEST_COLUMNS)
          .filter((column) => !columns.has(column));
        return {
          tableExists,
          columns,
          missingRequiredColumns,
          missingOptionalColumns,
          missingColumns: [...missingRequiredColumns, ...missingOptionalColumns]
        };
      })().catch((error) => {
        schemaPromise = null;
        throw error;
      });
    }
    return schemaPromise;
  }

  async function assertReadable() {
    const schema = await getStatus();
    if (!schema.tableExists || schema.missingRequiredColumns.length > 0) {
      throw createSchemaNotReadyError(
        schema,
        schema.tableExists ? schema.missingRequiredColumns : schema.missingColumns
      );
    }
    return schema;
  }

  async function projection(alias = 'mr') {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(alias)) {
      throw new TypeError('Invalid match request SQL alias.');
    }
    const schema = await assertReadable();
    const required = REQUIRED_MATCH_REQUEST_COLUMNS.map((column) => `${alias}.${column}`);
    const optional = Object.entries(OPTIONAL_MATCH_REQUEST_COLUMNS).map(([column, fallback]) => (
      schema.columns.has(column)
        ? `${alias}.${column}`
        : `${fallback === 'FALSE' ? fallback : `${alias}.${fallback}`} AS ${column}`
    ));
    return [...required, ...optional].join(', ');
  }

  async function columnExpression(column, alias = 'mr') {
    if (!Object.hasOwn(OPTIONAL_MATCH_REQUEST_COLUMNS, column)
        || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(alias)) {
      throw new TypeError('Invalid optional match request column.');
    }
    const schema = await assertReadable();
    if (schema.columns.has(column)) return `${alias}.${column}`;
    const fallback = OPTIONAL_MATCH_REQUEST_COLUMNS[column];
    return fallback === 'FALSE' ? fallback : `${alias}.${fallback}`;
  }

  return {
    assertReadable,
    columnExpression,
    createSchemaNotReadyError,
    getStatus,
    missingColumnFromError: missingMatchRequestColumnFromError,
    projection
  };
}

module.exports = {
  createMatchRequestSchema,
  missingMatchRequestColumnFromError,
  REQUIRED_MATCH_REQUEST_COLUMNS,
  OPTIONAL_MATCH_REQUEST_COLUMNS
};
