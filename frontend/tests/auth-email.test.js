'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const appPath = path.resolve(__dirname, '..', 'shared', 'app.js');

test('registration normalizes email before client validation and API submission', async () => {
  const fields = {
    fullName: { value: 'Test User' },
    email: { value: '  User@Example.Test  ' },
    phone: { value: '+84901234567' },
    password: { value: 'Strong-password-1' },
    confirmPassword: { value: 'Strong-password-1' },
    gender: { value: '' },
    favorite_sport: { value: 'soccer' },
    skill_level: { value: '' },
    termsAccepted: { value: 'on' }
  };
  const errors = [];
  const submitButton = {
    dataset: { idleLabel: 'Đăng ký', loadingLabel: 'Đang đăng ký' },
    disabled: false,
    textContent: '',
    setAttribute() {}
  };
  const form = {
    elements: {
      ...fields,
      namedItem(name) {
        return fields[name] || null;
      }
    },
    listeners: {},
    addEventListener(type, listener) {
      this.listeners[type] = listener;
    },
    querySelector(selector) {
      if (selector === '[data-submit]') return submitButton;
      const match = selector.match(/^\[data-field-error="([^"]+)"\]$/);
      return match ? errors.find((item) => item.name === match[1])?.node || null : null;
    },
    querySelectorAll(selector) {
      if (selector === '[data-field-error]') return errors.map((item) => item.node);
      return [];
    }
  };
  const notice = {
    hidden: true,
    dataset: {},
    setAttribute() {},
    removeAttribute() {}
  };
  const document = {
    body: { dataset: { page: 'register' } },
    referrer: '',
    querySelector(selector) {
      if (selector === '[data-form="register"]') return form;
      if (selector === '[data-notice]') return notice;
      if (selector === '[data-back]') return null;
      return null;
    }
  };
  const submitted = [];
  const window = {
    location: {
      assign() {}
    },
    SportBookingLegalConsent: { init() {} },
    SportBookingHeaderAuth: {
      async redirectIfAccountLocked() {
        return false;
      }
    }
  };
  class TestFormData {
    constructor() {}
    entries() {
      return Object.entries(fields).map(([name, field]) => [name, field.value]);
    }
  }

  vm.runInNewContext(fs.readFileSync(appPath, 'utf8'), {
    document,
    window,
    FormData: TestFormData,
    TextEncoder,
    URL,
    URLSearchParams,
    fetch: async (url, options) => {
      submitted.push({ url, options });
      return {
        status: 201,
        ok: true,
        async json() {
          return { user: { id: 1 } };
        }
      };
    }
  });

  await form.listeners.submit({ preventDefault() {} });

  assert.equal(submitted.length, 1);
  const payload = JSON.parse(submitted[0].options.body);
  assert.equal(payload.email, 'user@example.test');
  assert.equal(payload.gender, null);
  assert.equal(payload.skill_level, null);
  assert.equal(fields.email.value, 'user@example.test');
});

test('frontend email domain helper detects near misspellings and preserves valid domains', () => {
  const document = {
    body: { dataset: { page: 'test' } },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  const window = {};
  vm.runInNewContext(fs.readFileSync(appPath, 'utf8'), {
    document,
    window,
    FormData,
    TextEncoder,
    URL,
    URLSearchParams,
    fetch: async () => ({})
  });

  const suggest = window.SportBookingEmail.suggestEmailDomain;
  assert.equal(suggest('dtthien07@gail.com'), 'dtthien07@gmail.com');
  assert.equal(suggest('user@gmial.com'), 'user@gmail.com');
  assert.equal(suggest('user@gmai.com'), 'user@gmail.com');
  assert.equal(suggest('user@gnail.com'), 'user@gmail.com');
  assert.equal(suggest('user@gmail.co'), 'user@gmail.com');
  assert.equal(suggest('user@hotmal.com'), 'user@hotmail.com');
  assert.equal(suggest('user@gmail.com'), null);
  assert.equal(suggest('user@outlook.com'), null);
  assert.equal(suggest('user@student.tdtu.edu.vn'), null);
});

test('frontend email helper covers syntax and provider typo table', () => {
  const document = {
    body: { dataset: { page: 'test' } },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  const window = {};
  vm.runInNewContext(fs.readFileSync(appPath, 'utf8'), {
    document, window, FormData, TextEncoder, URL, URLSearchParams,
    fetch: async () => ({ ok: false })
  });
  const email = window.SportBookingEmail;
  for (const value of [
    'gl.com', 'gil.com', 'gail.com', 'gmil.com', 'gmai.com', 'gmial.com',
    'gnail.com', 'gmaill.com', 'gmail.co', 'gmail.con', 'gmail.cm',
    'gmail.comm', 'gmail.com.com', 'gmailcom', 'gmail,com', 'a@@gmail.com',
    'a b@gmail.com', 'a@gmail', 'a@.com', 'a@gmail..com'
  ]) {
    assert.equal(email.validateEmail(value), false, value);
  }
  for (const value of [
    'user@gmail.com',
    'user@outlook.com',
    'user@yahoo.com.vn',
    'user@hotmail.com',
    'ten.ho+tag@gmail.com',
    'user@student.tdtu.edu.vn'
  ]) {
    assert.equal(email.validateEmail(value), true, value);
  }
});

test('frontend soft domain helper suggests short provider lookalikes without blocking', () => {
  const document = {
    body: { dataset: { page: 'test' } },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  const window = {};
  vm.runInNewContext(fs.readFileSync(appPath, 'utf8'), {
    document, window, FormData, TextEncoder, URL, URLSearchParams,
    fetch: async () => ({ ok: false })
  });
  const email = window.SportBookingEmail;
  assert.equal(email.suggestSoftEmailDomain('user@lg.com'), 'user@gmail.com');
  assert.equal(email.suggestSoftEmailDomain('user@gm.com.vn'), 'user@gmail.com');
  assert.equal(email.suggestSoftEmailDomain('user@gmail.com'), null);
  assert.equal(email.suggestSoftEmailDomain('user@outlook.com'), null);
  assert.equal(email.suggestSoftEmailDomain('user@student.tdtu.edu.vn'), null);
});
