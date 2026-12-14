'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const termsPage = read('frontend/dieu-khoan.html');
const privacyPage = read('frontend/chinh-sach-bao-mat.html');
const termsMockup = read('docs/02-design/mockups/dieu-khoan-su-dung.html');
const privacyMockup = read('docs/02-design/mockups/chinh-sach-bao-mat.html');
const footer = read('frontend/shared/footer.js');
const registrationPages = [
  read('frontend/dang-ky.html'),
  read('frontend/auth/register.html')
];

test('public legal pages preserve mockup copy and presentation', () => {
  for (const [page, mockup] of [[termsPage, termsMockup], [privacyPage, privacyMockup]]) {
    assert.match(page, /<html lang="vi">/);
    assert.match(page, /bg-surface/);
    assert.match(page, /rounded-3xl/);
    assert.match(page, /Be_Vietnam_Pro/);
    assert.doesNotMatch(page, /requireAuth|require-auth|data-page="login"/i);
    for (const heading of mockup.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)) {
      const text = heading[1].replace(/<[^>]+>/g, '').trim();
      assert.ok(page.includes(text), `Legal page is missing mockup heading: ${text}`);
    }
  }

  for (const text of [
    'Khóa giữ chỗ (Slot-locking)',
    'Hoàn 100%',
    'Hoàn 50%',
    'Không hoàn cọc',
    '1900 8899'
  ]) {
    assert.ok(termsPage.includes(text), `Terms page is missing mockup copy: ${text}`);
  }
  for (const text of [
    'Nghị định 13/2023/NĐ-CP',
    'Dữ liệu kỹ thuật',
    'Cổng thanh toán & Ngân hàng đối tác',
    'Thời hạn lưu trữ',
    '256-bit',
    'privacy@sportbooking.vn'
  ]) {
    assert.ok(privacyPage.includes(text), `Privacy page is missing mockup copy: ${text}`);
  }
});

test('privacy page adds only the required successful-match contact disclosure', () => {
  assert.match(privacyPage, /MATCHED[\s\S]*A\/B[\s\S]*SĐT[\s\S]*email/i);
});

test('shared footer links to both public legal pages', () => {
  assert.match(footer, /href="\/dieu-khoan\.html">Điều khoản sử dụng<\/a>/);
  assert.match(footer, /href="\/chinh-sach-bao-mat\.html">Chính sách bảo mật<\/a>/);
  assert.doesNotMatch(footer, /Hỗ trợ khách hàng|Sắp có/);
  assert.match(footer, /Điều khoản sử dụng<\/a>\s*<span>•<\/span>\s*<a[^>]*>Chính sách bảo mật<\/a>/);
});

test('legal pages use public shared header, back links and shared footer', () => {
  for (const page of [termsPage, privacyPage]) {
    assert.match(page, /data-shared-header data-public-header/);
    assert.match(page, /data-legal-back href="\/dang-nhap\.html"/);
    assert.match(page, /data-shared-footer/);
    assert.match(page, /shared\/legal-pages\.js/);
    assert.doesNotMatch(page, /Khách vãng lai|headerUsername|>K<\/div>|>logout<\/span>/);
    assert.match(page, /data-legal-reader="true"[^]*data-shared-header/);
    assert.match(page, /data-legal-reader="true"[^]*data-shared-footer/);
  }
});

test('shared header permits a public guest state and keeps real authenticated identity', () => {
  const header = read('frontend/shared/header.js');
  assert.match(header, /if \(isPublicHeader\)[\s\S]*render\(null\)/);
  assert.match(header, /user\?\.role === 'ADMIN'/);
  assert.match(header, /user\.fullName \|\| user\.email/);
  assert.match(header, /'Người chơi'/);
});

test('registration pages use one consent checkbox and a shared-source accessible reader', () => {
  for (const page of registrationPages) {
    assert.equal((page.match(/name="termsAccepted"/g) || []).length, 1);
    for (const field of ['gender', 'favorite_sport', 'skill_level']) {
      assert.match(page, new RegExp(`name="${field}"`));
    }
    assert.doesNotMatch(page, /class="sb-legal-document"|Bản đầy đủ/);
    assert.match(page, /data-legal-open="terms"/);
    assert.match(page, /data-legal-open="privacy"/);
    assert.match(page, /<dialog\b[^>]*data-legal-dialog/);
    assert.match(page, /<iframe\b[^>]*data-legal-frame/);
    assert.match(page, /name="termsAccepted"[^>]*disabled/);
    assert.match(page, /đã mở và cuộn đến cuối cả hai văn bản/i);
  }
});

test('registration email is normalized before client validation and submission', () => {
  const app = read('frontend/shared/app.js');
  assert.match(app, /value\.trim\(\)\.toLowerCase\(\)/);
  assert.match(app, /values\.email\s*=\s*normalizeEmail\(values\.email\)/);
});
