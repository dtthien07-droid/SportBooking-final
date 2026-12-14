'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { homeForUser, init } = require('../shared/legal-pages');

function makeBackHarness({ referrer = '', historyLength = 1 } = {}) {
  const listeners = new Map();
  const back = {
    href: '/dang-nhap.html',
    addEventListener(type, listener) {
      listeners.set(type, listener);
    }
  };
  let backCount = 0;
  const document = {
    documentElement: { dataset: {} },
    referrer,
    querySelector: () => back
  };
  const window = {
    location: {
      origin: 'https://sportbooking.test',
      assigned: '',
      assign(value) { this.assigned = value; }
    },
    history: {
      length: historyLength,
      back() {
        backCount += 1;
      }
    }
  };
  return {
    back,
    click() {
      let prevented = false;
      listeners.get('click')({ preventDefault() { prevented = true; } });
      return prevented;
    },
    get backCount() { return backCount; },
    document,
    window
  };
}

test('legal back fallback follows guest, user and admin home routes', () => {
  assert.equal(homeForUser(null), '/dang-nhap.html');
  assert.equal(homeForUser({ role: 'USER' }), '/trangchu-user.html');
  assert.equal(homeForUser({ role: 'ADMIN' }), '/quan-tri-tong-quan.html');
});

test('legal back follows same-origin history, including legal-page transitions', async () => {
  const harness = makeBackHarness({
    referrer: 'https://sportbooking.test/chinh-sach-bao-mat.html',
    historyLength: 3
  });
  init(harness.document, harness.window, async () => ({ status: 401, ok: false }));
  assert.equal(harness.click(), true);
  assert.equal(harness.backCount, 1);
});

test('legal back falls back to the signed-in home for direct and external entries', async () => {
  for (const referrer of ['', 'https://other.example/']) {
    const harness = makeBackHarness({ referrer, historyLength: 5 });
    init(harness.document, harness.window, async () => ({
      status: 200,
      ok: true,
      json: async () => ({ user: { role: 'USER' } })
    }));
    await new Promise(setImmediate);
    assert.equal(harness.back.href, '/trangchu-user.html');
    assert.equal(harness.click(), false);
    assert.equal(harness.backCount, 0);
  }
});

test('direct-entry back waits for the role-aware fallback to load', async () => {
  let resolveResponse;
  const harness = makeBackHarness();
  init(harness.document, harness.window, () => new Promise((resolve) => {
    resolveResponse = resolve;
  }));
  assert.equal(harness.click(), true);
  await Promise.resolve();
  resolveResponse({
    status: 200,
    ok: true,
    json: async () => ({ user: { role: 'USER' } })
  });
  await new Promise(setImmediate);
  assert.equal(harness.window.location.assigned, '/trangchu-user.html');
});
