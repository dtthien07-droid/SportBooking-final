'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { initLegalConsent } = require('../shared/legal-consent');

function makeElement(dataset = {}) {
  const listeners = new Map();
  return {
    dataset,
    disabled: false,
    open: false,
    href: '',
    src: '',
    scrollTop: 0,
    listeners,
    addEventListener(type, listener) {
      listeners.set(type, [...(listeners.get(type) || []), listener]);
    },
    dispatch(type, event = {}) {
      for (const listener of listeners.get(type) || []) listener(event);
    },
    click() {
      this.dispatch('click', { preventDefault() {} });
    },
    focus() {
      this.focused = true;
    },
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
      this.dispatch('close');
    }
  };
}

function makeConsentHarness() {
  const checkbox = makeElement();
  checkbox.disabled = true;
  const dialog = makeElement();
  const frame = makeElement();
  const frameScrollListeners = new Map();
  const contentDocument = {
    title: '',
    headingText: '',
    documentElement: { scrollTop: 0, scrollHeight: 1000, clientHeight: 400 },
    body: { scrollTop: 0, scrollHeight: 1000, clientHeight: 400 },
    querySelector(selector) {
      return selector === 'h1' ? { textContent: this.headingText } : null;
    },
    addEventListener() {}
  };
  frame.contentWindow = {
    addEventListener(type, listener) {
      frameScrollListeners.set(type, [...(frameScrollListeners.get(type) || []), listener]);
    },
    dispatch(type) {
      for (const listener of frameScrollListeners.get(type) || []) listener();
    },
    document: contentDocument
  };
  frame.contentDocument = contentDocument;
  let frameSource = '';
  Object.defineProperty(frame, 'src', {
    get() {
      return frameSource;
    },
    set(value) {
      frameSource = value;
      const title = value.includes('dieu-khoan')
        ? 'SportBooking - Điều khoản sử dụng'
        : 'SportBooking - Chính sách bảo mật & Bảo vệ dữ liệu cá nhân';
      contentDocument.title = title;
      contentDocument.headingText = title;
    }
  });
  const closeButton = makeElement();
  const termsLink = makeElement({ legalOpen: 'terms' });
  termsLink.href = '/dieu-khoan.html';
  const privacyLink = makeElement({ legalOpen: 'privacy' });
  privacyLink.href = '/chinh-sach-bao-mat.html';
  const wrapper = {
    querySelector(selector) {
      return {
        'input[name="termsAccepted"]': checkbox,
        '[data-legal-dialog]': dialog,
        '[data-legal-frame]': frame,
        '[data-legal-close]': closeButton
      }[selector] || null;
    },
    querySelectorAll(selector) {
      return selector === '[data-legal-open]' ? [termsLink, privacyLink] : [];
    }
  };
  const document = {
    location: { href: 'https://sportbooking.test/dang-ky.html' },
    querySelectorAll(selector) {
      return selector === '[data-legal-consent]' ? [wrapper] : [];
    }
  };

  initLegalConsent(document);
  return {
    checkbox,
    dialog,
    frame,
    frameScrollListeners,
    closeButton,
    termsLink,
    privacyLink,
    scrollToBottom() {
      frame.contentWindow.document.documentElement.scrollTop = 600;
      frame.contentWindow.dispatch('scroll');
    }
  };
}

test('consent stays locked until both full documents have been opened and scrolled to the end', () => {
  const harness = makeConsentHarness();

  harness.termsLink.click();
  assert.equal(harness.dialog.open, true);
  assert.equal(new URL(harness.frame.src).pathname, '/dieu-khoan.html');
  assert.equal(new URL(harness.frame.src).searchParams.get('reader'), '1');
  harness.frame.dispatch('load');
  harness.scrollToBottom();
  assert.equal(harness.checkbox.disabled, true);
  harness.closeButton.click();

  harness.privacyLink.click();
  assert.equal(new URL(harness.frame.src).pathname, '/chinh-sach-bao-mat.html');
  assert.equal(new URL(harness.frame.src).searchParams.get('reader'), '1');
  harness.frame.dispatch('load');
  harness.scrollToBottom();
  assert.equal(harness.checkbox.disabled, false);
});

test('closing the legal reader does not alter registration form values', () => {
  const harness = makeConsentHarness();
  const formValues = { email: '  User@Example.Test ', fullName: 'Tên đang nhập' };

  harness.termsLink.click();
  harness.closeButton.click();

  assert.equal(harness.dialog.open, false);
  assert.deepEqual(formValues, {
    email: '  User@Example.Test ',
    fullName: 'Tên đang nhập'
  });
});

test('a blank or failed iframe document cannot unlock consent', () => {
  const harness = makeConsentHarness();
  harness.termsLink.click();
  harness.frame.contentDocument.documentElement.scrollHeight = 0;
  harness.frame.contentDocument.body.scrollHeight = 0;
  harness.frame.dispatch('load');

  assert.equal(harness.checkbox.disabled, true);
});
