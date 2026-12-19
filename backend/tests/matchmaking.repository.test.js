'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createMatchmakingRepository } = require('../src/matchmaking/matchmaking.repository');
const {
  OPTIONAL_MATCH_REQUEST_COLUMNS,
  REQUIRED_MATCH_REQUEST_COLUMNS
} = require('../src/matchmaking/match-request-schema');

function assertPlaceholderCount(statement) {
  assert.equal((statement.sql.match(/\?/g) || []).length, statement.parameters.length);
}

test('match request reads project defaults for optional columns missing from an older schema', async () => {
  const requiredColumns = [
    'id', 'booking_id', 'owner_user_id', 'status', 'search_mode',
    'gender_criterion', 'skill_criterion', 'format', 'message',
    'participant_kind', 'matched_user_id', 'match_code', 'contribution_amount',
    'relaxation_count', 'cycle_no', 'cycle_started_at', 'cycle_expires_at',
    'relax_decision_expires_at', 'matched_at', 'created_at', 'updated_at'
  ];
  const statements = [];
  const repository = createMatchmakingRepository({
    async execute(sql) {
      if (sql.includes('information_schema.COLUMNS')) {
        return [requiredColumns.map((COLUMN_NAME) => ({ COLUMN_NAME }))];
      }
      throw new Error('The schema check should be the only pool query.');
    }
  });
  const connection = {
    async execute(sql) {
      statements.push(sql);
      return [[{ id: '8' }]];
    }
  };

  const result = await repository.findMatchRequestByBookingId('70', connection);
  assert.equal(result.id, '8');
  assert.match(statements[0], /FALSE AS relaxed/);
  assert.match(statements[0], /FALSE AS auto_relax/);
  assert.match(statements[0], /mr\.cycle_expires_at AS cycle_ends_at/);
  assert.match(statements[0], /mr\.relax_decision_expires_at AS decision_ends_at/);
});

test('match request reads fail explicitly when the table or required columns are absent', async () => {
  const repository = createMatchmakingRepository({
    async execute() {
      return [[]];
    }
  });
  await assert.rejects(
    repository.findMatchRequestByBookingId('70'),
    (error) => error.code === 'MATCH_SCHEMA_NOT_READY'
      && error.missingColumns.includes('match_requests')
  );
});

test('active matchmaking listing excludes owners and only returns searching upcoming confirmed paid bookings', async () => {
  const statements = [];
  const connection = {
    async execute(sql, parameters) {
      statements.push({ sql, parameters });
      if (sql.includes('COUNT(DISTINCT mr.id)')) return [[{ total: 1 }]];
      return [[{
        id: '18',
        status: 'SEARCHING',
        is_owner: 1,
        contribution_amount: '150000',
        cycle_expires_at: '2026-12-11 17:00:00'
      }]];
    }
  };
  const repository = createMatchmakingRepository({
    async execute() {
      throw new Error('Listing must use the supplied transaction connection.');
    }
  });

  const result = await repository.getActiveRequests(connection, {
    userId: '4',
    courtId: null,
    serviceDate: null,
    slotId: null,
    sport: null,
    area: null,
    mode: null,
    skill: null,
    startTime: null,
    page: 1,
    pageSize: 6
  });

  assert.equal(result.total, 1);
  assert.equal(result.rows[0].is_owner, 1);
  assert.match(statements[0].sql, /mr\.status = 'SEARCHING'/);
  assert.doesNotMatch(statements[0].sql, /mr\.status = 'WAITING_RELAX'/);
  assert.match(statements[0].sql, /b\.status = 'CONFIRMED' AND p\.status = 'PAID'/);
  assert.match(statements[0].sql, /MIN\(TIMESTAMP\(first_ts\.service_date, first_ts\.starts_at\)\)/);
  assert.match(statements[0].sql, /mr\.owner_user_id\s*<>\s*\?/);
  assert.equal(statements[0].parameters[0], '4');
  assert.equal(statements[1].parameters[0], '4');
  assert.match(statements[1].sql, /LIMIT 6 OFFSET 0$/);
  assert.doesNotMatch(statements[1].sql, /LIMIT\s+\?/i);
  statements.forEach(assertPlaceholderCount);
});

test('admin summary returns zeroes when matchmaking tables are missing', async () => {
  const repository = createMatchmakingRepository({
    async execute(sql) {
      assert.match(sql, /information_schema\.COLUMNS/);
      return [[]];
    }
  });
  assert.deepEqual(await repository.getAdminSummary(), {
    searching: 0,
    waiting_relax: 0,
    matched: 0,
    expired: 0,
    cancelled: 0,
    new_requests: 0,
    overdue_unprocessed: 0
  });
});

test('admin summary uses the selected period and overdue request deadlines', async () => {
  const statements = [];
  const from = new Date('2026-12-01T00:00:00.000Z');
  const to = new Date('2026-12-08T00:00:00.000Z');
  const repository = createMatchmakingRepository({
    async execute(sql, parameters) {
      statements.push({ sql, parameters });
      if (sql.includes('information_schema.COLUMNS')) {
        return [[
          ...REQUIRED_MATCH_REQUEST_COLUMNS,
          ...Object.keys(OPTIONAL_MATCH_REQUEST_COLUMNS)
        ].map((COLUMN_NAME) => ({ COLUMN_NAME }))];
      }
      if (sql.includes('FROM match_requests') && sql.includes('SUM(status')) {
        return [[{
          searching: 2,
          waiting_relax: 1,
          matched: 3,
          expired: 4,
          cancelled: 5,
          new_requests: 6
        }]];
      }
      return [[{ total: 7 }]];
    }
  });

  assert.deepEqual(await repository.getAdminSummary({ from, to }), {
    searching: 2,
    waiting_relax: 1,
    matched: 3,
    expired: 4,
    cancelled: 5,
    new_requests: 6,
    overdue_unprocessed: 7
  });
  assert.match(statements[1].sql, /SUM\(status = 'MATCHED' AND updated_at >= \? AND updated_at < \?\)/);
  assert.match(statements[1].sql, /SUM\(created_at >= \? AND created_at < \?\)/);
  assert.match(statements[2].sql, /cycle_ends_at < UTC_TIMESTAMP\(3\) - INTERVAL 2 MINUTE/);
  assert.match(statements[2].sql, /decision_ends_at < UTC_TIMESTAMP\(3\) - INTERVAL 2 MINUTE/);
});

test('owned history queries filter by owner and paginate newest requests first', async () => {
  const statements = [];
  const connection = {
    async execute(sql, parameters) {
      statements.push({ sql, parameters });
      if (sql.includes('COUNT(DISTINCT mr.id)')) return [[{ total: 6 }]];
      return [[{ id: '18', status: 'WAITING_RELAX' }]];
    }
  };
  const repository = createMatchmakingRepository({
    async execute() {
      throw new Error('History must use the supplied transaction connection.');
    }
  });
  const result = await repository.getOwnedRequestHistory(connection, 'user-42', {
    page: 2,
    pageSize: 5,
    status: 'SEARCHING'
  });

  assert.equal(result.total, 6);
  assert.equal(result.rows[0].status, 'WAITING_RELAX');
  for (const statement of statements) {
    assert.match(statement.sql, /mr\.owner_user_id = \?/);
    assert.match(statement.sql, /mr\.status IN \('SEARCHING', 'WAITING_RELAX'\)/);
    assert.equal(statement.parameters[0], 'user-42');
  }
  assert.match(statements[1].sql, /ORDER BY mr\.created_at DESC, mr\.id DESC/);
  assert.match(statements[1].sql, /LIMIT 5 OFFSET 5$/);
  assert.deepEqual(statements[1].parameters, ['user-42']);
  statements.forEach(assertPlaceholderCount);
});

test('joined history queries are scoped to the joining user and do not select contact fields', async () => {
  const statements = [];
  const connection = {
    async execute(sql, parameters) {
      statements.push({ sql, parameters });
      if (sql.includes('COUNT(DISTINCT mr.id)')) return [[{ total: 1 }]];
      return [[{ id: '19', partner_name: 'Player A' }]];
    }
  };
  const repository = createMatchmakingRepository({
    async execute() {
      throw new Error('History must use the supplied transaction connection.');
    }
  });
  const result = await repository.getMyMatchHistory(connection, 'user-77', {
    page: 1,
    pageSize: 10,
    status: 'MATCHED'
  });

  assert.equal(result.rows[0].partner_name, 'Player A');
  for (const statement of statements) {
    assert.match(statement.sql, /joined_event\.actor_user_id = \?/);
    assert.match(statement.sql, /joined_event\.event_type = 'JOIN_REQUESTED'/);
  }
  assert.doesNotMatch(statements[1].sql, /email|phone/i);
  assert.match(statements[1].sql, /LIMIT 10 OFFSET 0$/);
  assert.deepEqual(statements[1].parameters, ['user-77', 'MATCHED']);
  statements.forEach(assertPlaceholderCount);
});

test('all matchmaking LIMIT and OFFSET values are safely normalized and embedded', async () => {
  const statements = [];
  const execute = async (sql, parameters = []) => {
    const statement = { sql, parameters };
    statements.push(statement);
    return sql.includes('COUNT(') ? [[{ total: 0 }]] : [[]];
  };
  const connection = { execute };
  const repository = createMatchmakingRepository({ execute });

  await repository.getMyMatchHistory(connection, 'user-1', {
    page: 2,
    pageSize: '20',
    status: null
  });
  await repository.getOwnedRequestHistory(connection, 'user-1', {
    page: 2.5,
    pageSize: 2.5,
    status: null
  });
  await repository.getActiveRequests(connection, {
    userId: 'user-1',
    courtId: null,
    serviceDate: null,
    slotId: null,
    sport: null,
    area: null,
    mode: null,
    skill: null,
    startTime: null,
    page: 1,
    pageSize: -5
  });
  await repository.getDueRequestIds(connection, Number.NaN);
  await repository.getDueRequestIdsForUser(connection, 'user-1', 'owner_user_id', undefined);
  await repository.getDueRequestIdsForCourtDate(connection, 'court-1', '2026-12-20', '9999');
  await repository.listAdminEvents({
    eventType: null,
    bookingId: null,
    requestId: null,
    page: undefined,
    pageSize: undefined
  });

  const limitStatements = statements.filter((statement) => /LIMIT\s+\d+/.test(statement.sql));
  assert.equal(limitStatements.length, 7);
  assert.match(limitStatements[0].sql, /LIMIT 20 OFFSET 20$/);
  assert.deepEqual(limitStatements[0].parameters, ['user-1']);
  assert.match(limitStatements[1].sql, /LIMIT 2 OFFSET 3$/);
  assert.deepEqual(limitStatements[1].parameters, ['user-1']);
  assert.match(limitStatements[2].sql, /LIMIT 1 OFFSET 0$/);
  assert.match(limitStatements[3].sql, /LIMIT 100$/);
  assert.deepEqual(limitStatements[3].parameters, []);
  assert.match(limitStatements[4].sql, /LIMIT 100$/);
  assert.deepEqual(limitStatements[4].parameters, ['user-1']);
  assert.match(limitStatements[5].sql, /LIMIT 500$/);
  assert.deepEqual(limitStatements[5].parameters, ['court-1', '2026-12-20']);
  assert.match(limitStatements[6].sql, /LIMIT 20 OFFSET 0$/);
  assert.deepEqual(limitStatements[6].parameters, []);
  assert.ok(limitStatements.every(({ sql }) => !/LIMIT\s+\?/i.test(sql)));
  statements.forEach(assertPlaceholderCount);
});
