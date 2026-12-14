'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { create, STORAGE_KEY } = require('../shared/registration-draft');

function makeForm(controls) {
  const listeners = new Map();
  return {
    querySelectorAll: () => controls,
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    dispatch(type) {
      listeners.get(type)();
    }
  };
}

test('registration draft restores profile fields but never stores passwords or consent', () => {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key)
  };
  const draft = create(storage);
  const fields = [
    { name: 'fullName', type: 'text', value: 'Người chơi', checked: false },
    { name: 'password', type: 'password', value: 'secret', checked: false },
    { name: 'termsAccepted', type: 'checkbox', value: 'on', checked: true },
    { name: 'gender', type: 'radio', value: 'MALE', checked: false },
    { name: 'gender', type: 'radio', value: 'FEMALE', checked: true }
  ];
  const form = makeForm(fields);
  const state = draft.init(form);
  form.dispatch('input');

  const saved = JSON.parse(data.get(STORAGE_KEY));
  assert.deepEqual(saved, { fullName: 'Người chơi', gender: 'FEMALE' });

  const restored = [
    { name: 'fullName', type: 'text', value: '', checked: false },
    { name: 'password', type: 'password', value: '', checked: false },
    { name: 'termsAccepted', type: 'checkbox', value: 'on', checked: false },
    { name: 'gender', type: 'radio', value: 'MALE', checked: false },
    { name: 'gender', type: 'radio', value: 'FEMALE', checked: false }
  ];
  draft.restore(makeForm(restored));
  assert.equal(restored[0].value, 'Người chơi');
  assert.equal(restored[1].value, '');
  assert.equal(restored[2].checked, false);
  assert.equal(restored[3].checked, false);
  assert.equal(restored[4].checked, true);

  state.clear();
  assert.equal(data.has(STORAGE_KEY), false);
});
