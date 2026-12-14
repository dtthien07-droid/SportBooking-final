'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const createFacilitiesRepository = require('../src/facilities/facilities.repository');
const { createFacilitiesService } = require('../src/facilities/facilities.service');
const createFacilitiesRouter = require('../src/facilities/facilities.routes');
const {
  OPTIONAL_MATCH_REQUEST_COLUMNS,
  REQUIRED_MATCH_REQUEST_COLUMNS
} = require('../src/matchmaking/match-request-schema');

test('time-slots stays 200 without match_requests table', async () => {
  const statements = [];
  const pool = {
    async execute(sql) {
      statements.push(sql);
      if (sql.includes('information_schema.COLUMNS')) return [[]];
      return [[{
        court_id: '5',
        court_is_active: 1,
        facility_is_active: 1,
        opening_time: '06:00:00',
        closing_time: '22:00:00',
        id: '50',
        service_date: '2026-12-20',
        starts_at: '18:00:00',
        ends_at: '19:00:00',
        price: '120000',
        status: 'AVAILABLE',
        lock_expires_at: null,
        lock_expired: 0,
        is_selectable: 1
      }]];
    }
  };
  const repository = createFacilitiesRepository(pool);
  const service = createFacilitiesService(repository);
  const app = express();
  app.use('/api/v1', createFacilitiesRouter({
    facilitiesService: service,
    requireAuth(request, response, next) {
      request.auth = { user: { id: '7' } };
      next();
    }
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/courts/5/time-slots?date=2026-12-20`
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.time_slots.length, 1);
    assert.equal(body.time_slots[0].match_request, undefined);
    assert.equal(statements.length, 2);
    assert.doesNotMatch(statements[1], /match_requests/);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('time-slots falls back when match_requests lacks cycle_ends_at', async () => {
  const statements = [];
  const pool = {
    async execute(sql) {
      statements.push(sql);
      if (sql.includes('information_schema.COLUMNS')) {
        return [[
          ...REQUIRED_MATCH_REQUEST_COLUMNS,
          ...Object.keys(OPTIONAL_MATCH_REQUEST_COLUMNS)
        ].filter((column) => column !== 'cycle_ends_at')
          .map((COLUMN_NAME) => ({ COLUMN_NAME }))];
      }
      return [[{
        court_id: '5',
        court_is_active: 1,
        facility_is_active: 1,
        opening_time: '06:00:00',
        closing_time: '22:00:00',
        id: '50',
        service_date: '2026-12-20',
        starts_at: '18:00:00',
        ends_at: '19:00:00',
        price: '120000',
        status: 'BOOKED',
        lock_expires_at: null,
        lock_expired: 0,
        is_selectable: 0,
        match_request_id: '77',
        search_mode: 'CRITERIA',
        skill_criterion: 'BEGINNER',
        format: 'SINGLES',
        contribution_amount: '60000',
        cycle_ends_at: '2026-12-20 18:00:00',
        is_owner: 0
      }]];
    }
  };
  const repository = createFacilitiesRepository(pool);
  const service = createFacilitiesService(repository);
  const app = express();
  app.use('/api/v1', createFacilitiesRouter({
    facilitiesService: service,
    requireAuth(request, response, next) {
      request.auth = { user: { id: '7' } };
      next();
    }
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/v1/courts/5/time-slots?date=2026-12-20`
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.time_slots[0].match_request.id, '77');
    assert.equal(body.time_slots[0].match_request.cycle_ends_at, '2026-12-20 18:00:00');
    assert.equal(statements.length, 2);
    assert.doesNotMatch(statements[1], /COALESCE\(mr\.cycle_ends_at/);
    assert.match(statements[1], /mr\.cycle_expires_at AS cycle_ends_at/);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
