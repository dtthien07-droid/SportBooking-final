'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const createBookingRepository = require('../src/bookings/bookings.repository');

test('lockBooking returns the persisted match preference for payment confirmation', async () => {
  const matchPreference = JSON.stringify({
    mode: 'CRITERIA',
    gender: 'MALE',
    skill: 'INTERMEDIATE',
    format: 'SINGLES'
  });
  let executedQuery = '';
  const repository = createBookingRepository({
    async execute() {
      throw new Error('lockBooking must use the transaction connection.');
    }
  });
  const connection = {
    async execute(query, values) {
      executedQuery = query;
      assert.deepEqual(values, ['42']);
      const selectedPreference = /\bmatch_preference\b/.test(query)
        ? matchPreference
        : undefined;
      return [[{ id: '42', match_preference: selectedPreference }]];
    }
  };

  const booking = await repository.lockBooking(connection, '42');

  assert.match(executedQuery, /\bmatch_preference\b/);
  assert.equal(booking.match_preference, matchPreference);
});
