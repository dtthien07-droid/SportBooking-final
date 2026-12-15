'use strict';

(function exposeSportBookingAvatar(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingAvatar = api;
}(typeof window === 'undefined' ? null : window, () => {
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const IMAGE_SIGNATURES = {
    'image/jpeg': (bytes) => (
      bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    ),
    'image/png': (bytes) => (
      bytes.length >= 8
        && Array.from(bytes.slice(0, 8)).join(',') === '137,80,78,71,13,10,26,10'
    ),
    'image/webp': (bytes) => (
      bytes.length >= 12
        && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'
        && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
    )
  };

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    return parts.slice(-2)
      .map((part) => Array.from(part)[0] || '')
      .join('')
      .toLocaleUpperCase('vi');
  }

  async function validateImageFile(file) {
    if (!file || !Number.isSafeInteger(file.size) || file.size < 1
        || file.size > MAX_IMAGE_BYTES) {
      throw new Error('Ảnh phải có dung lượng từ 1 byte đến 5 MB.');
    }
    const signatureMatches = IMAGE_SIGNATURES[file.type];
    if (!signatureMatches) {
      throw new Error('Chỉ nhận ảnh JPG, PNG hoặc WEBP.');
    }
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (!signatureMatches(bytes)) {
      throw new Error('Nội dung tệp không khớp định dạng ảnh đã chọn.');
    }
    return file;
  }

  function renderAvatar(target, name, avatarUrl) {
    if (!target || !target.ownerDocument) {
      throw new TypeError('An avatar container is required.');
    }
    target.classList.add('sb-avatar-container');
    const fallback = target.ownerDocument.createElement('span');
    fallback.className = 'sb-avatar-fallback';
    fallback.textContent = initials(name);
    target.replaceChildren(fallback);

    if (typeof avatarUrl !== 'string' || !avatarUrl.trim()) return target;
    const image = target.ownerDocument.createElement('img');
    image.className = 'sb-avatar-image';
    image.alt = '';
    image.setAttribute('aria-hidden', 'true');
    image.addEventListener('load', () => {
      fallback.hidden = true;
    });
    image.addEventListener('error', () => {
      image.remove();
      fallback.hidden = false;
    });
    fallback.hidden = true;
    image.src = avatarUrl;
    target.append(image);
    return target;
  }

  function createAvatar(name, avatarUrl, className = '') {
    const target = document.createElement('span');
    target.className = className;
    return renderAvatar(target, name, avatarUrl);
  }

  return { createAvatar, initials, renderAvatar, validateImageFile };
}));
