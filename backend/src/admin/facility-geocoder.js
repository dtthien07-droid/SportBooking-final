'use strict';

const MAX_CACHE_ENTRIES = 500;

function createFacilityGeocoder({
  fetchImpl = globalThis.fetch,
  now = Date.now,
  wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  minimumIntervalMs = 1000
} = {}) {
  const cache = new Map();
  let nextRequest = Promise.resolve();
  let lastRequestAt = 0;

  return {
    async geocode(rawAddress) {
      const address = typeof rawAddress === 'string' ? rawAddress.trim() : '';
      if (address.length < 5 || address.length > 500) {
        const error = new Error('Nhập địa chỉ chi tiết từ 5 đến 500 ký tự.');
        error.status = 400;
        error.code = 'INVALID_INPUT';
        error.details = { field: 'address' };
        throw error;
      }
      const key = address.toLocaleLowerCase('vi');
      if (cache.has(key)) return cache.get(key);

      let release;
      const currentRequest = new Promise((resolve) => { release = resolve; });
      const previousRequest = nextRequest;
      nextRequest = currentRequest;
      await previousRequest;
      try {
        if (cache.has(key)) return cache.get(key);
        const elapsed = now() - lastRequestAt;
        if (lastRequestAt && elapsed < minimumIntervalMs) {
          await wait(minimumIntervalMs - elapsed);
        }
        lastRequestAt = now();
        let response;
        try {
          const url = new URL('https://nominatim.openstreetmap.org/search');
          url.searchParams.set('format', 'jsonv2');
          url.searchParams.set('limit', '1');
          url.searchParams.set('q', address);
          response = await fetchImpl(url, {
            headers: {
              Accept: 'application/json',
              'Accept-Language': 'vi',
              'User-Agent': 'SportBooking/1.0 (facility address geocoding)'
            }
          });
        } catch (cause) {
          const error = new Error('Không thể kết nối dịch vụ tìm tọa độ. Vui lòng thử lại.');
          error.status = 502;
          error.code = 'GEOCODING_UNAVAILABLE';
          error.expose = true;
          error.cause = cause;
          throw error;
        }
        if (!response.ok) {
          const error = new Error('Dịch vụ tìm tọa độ tạm thời không khả dụng.');
          error.status = 502;
          error.code = 'GEOCODING_UNAVAILABLE';
          error.expose = true;
          throw error;
        }
        const rows = await response.json();
        const first = Array.isArray(rows) ? rows[0] : null;
        const latitude = first ? Number(first.lat) : NaN;
        const longitude = first ? Number(first.lon) : NaN;
        const result = Number.isFinite(latitude) && Number.isFinite(longitude)
          && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180
          ? { found: true, latitude, longitude, display_name: String(first.display_name || '') }
          : { found: false, latitude: null, longitude: null, display_name: '' };
        cache.set(key, result);
        if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
        return result;
      } finally {
        release();
      }
    }
  };
}

module.exports = { createFacilityGeocoder };
