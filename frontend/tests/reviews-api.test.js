'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const reviewsApi = require('../reviews/reviews-api');

async function captureRequest(run) {
  const originalFetch = global.fetch;
  let request;
  global.fetch = async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      async json() {
        return { review: { id: '1' } };
      }
    };
  };
  try {
    await run();
    return {
      ...request,
      body: JSON.parse(request.options.body)
    };
  } finally {
    global.fetch = originalFetch;
  }
}

test('create sends numeric rating, blank optional comment, and boolean anonymity', async () => {
  for (const isAnonymous of [false, true]) {
    const request = await captureRequest(() => (
      reviewsApi.create('42', 4, '', isAnonymous)
    ));
    assert.equal(request.options.method, 'POST');
    assert.deepEqual(request.body, {
      rating: 4,
      comment: '',
      is_anonymous: isAnonymous
    });
  }
});

test('update sends comment and anonymity with the agreed API field names', async () => {
  const request = await captureRequest(() => (
    reviewsApi.update('42', 4, 'Good court', true)
  ));
  assert.equal(request.options.method, 'PUT');
  assert.deepEqual(request.body, {
    rating: 4,
    comment: 'Good court',
    is_anonymous: true
  });
});

test('admin review list sends facility, court, rating, and pagination filters', async () => {
  const originalFetch = global.fetch;
  let requestedUrl;
  global.fetch = async (url) => {
    requestedUrl = String(url);
    return {
      ok: true,
      async json() {
        return { reviews: [], pagination: { page: 2, limit: 10, total: 0, totalPages: 0 } };
      }
    };
  };
  try {
    await reviewsApi.listAdmin({
      facility_id: '3',
      court_id: '4',
      rating: '5',
      status: 'VISIBLE',
      page: 2,
      limit: 10
    });
  } finally {
    global.fetch = originalFetch;
  }
  const query = new URL(requestedUrl, 'http://localhost').searchParams;
  assert.equal(query.get('facility_id'), '3');
  assert.equal(query.get('court_id'), '4');
  assert.equal(query.get('rating'), '5');
  assert.equal(query.get('status'), 'VISIBLE');
  assert.equal(query.get('page'), '2');
  assert.equal(query.get('limit'), '10');
});
