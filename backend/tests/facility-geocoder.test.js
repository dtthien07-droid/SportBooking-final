'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createFacilityGeocoder } = require('../src/admin/facility-geocoder');

test('geocoder validates addresses, returns a coordinate, and caches repeated lookups', async () => {
  let calls = 0;
  const geocoder = createFacilityGeocoder({
    minimumIntervalMs: 0,
    fetchImpl: async (url, options) => {
      calls += 1;
      assert.match(String(url), /format=jsonv2/);
      assert.equal(options.headers['Accept-Language'], 'vi');
      return {
        ok: true,
        json: async () => [{ lat: '10.762622', lon: '106.660172', display_name: 'TP. Hồ Chí Minh' }]
      };
    }
  });
  await assert.rejects(geocoder.geocode('abc'), { code: 'INVALID_INPUT', status: 400 });
  const result = await geocoder.geocode('Đường Lê Lợi, Quận 1');
  const cached = await geocoder.geocode('đường lê lợi, quận 1');
  assert.deepEqual(result, {
    found: true,
    latitude: 10.762622,
    longitude: 106.660172,
    display_name: 'TP. Hồ Chí Minh'
  });
  assert.deepEqual(cached, result);
  assert.equal(calls, 1);
});

test('geocoder reports no result without inventing coordinates', async () => {
  const geocoder = createFacilityGeocoder({
    minimumIntervalMs: 0,
    fetchImpl: async () => ({ ok: true, json: async () => [] })
  });
  assert.deepEqual(await geocoder.geocode('Địa chỉ không tồn tại'), {
    found: false,
    latitude: null,
    longitude: null,
    display_name: ''
  });
});

test('geocoder serializes misses to respect its request interval', async () => {
  let clock = 1000;
  let calls = 0;
  const waits = [];
  const geocoder = createFacilityGeocoder({
    now: () => clock,
    minimumIntervalMs: 1000,
    wait: async (duration) => {
      waits.push(duration);
      clock += duration;
    },
    fetchImpl: async () => {
      calls += 1;
      return { ok: true, json: async () => [] };
    }
  });
  await Promise.all([
    geocoder.geocode('Địa chỉ thứ nhất'),
    geocoder.geocode('Địa chỉ thứ hai')
  ]);
  assert.equal(calls, 2);
  assert.deepEqual(waits, [1000]);
});
