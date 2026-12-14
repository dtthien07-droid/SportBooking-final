'use strict';

(function exposeLegalPages(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) api.init(root.document, root, root.fetch.bind(root));
}(typeof window === 'undefined' ? null : window, () => {
  function homeForUser(user) {
    if (user?.role === 'ADMIN') return '/quan-tri-tong-quan.html';
    return user ? '/trangchu-user.html' : '/dang-nhap.html';
  }

  function init(documentRef, windowRef, fetchImpl) {
    if (documentRef.documentElement.dataset.legalReader === 'true') return;
    const back = documentRef.querySelector('[data-legal-back]');
    if (!back) return;
    let fallbackReady = false;
    let fallbackPending = false;

    back.addEventListener('click', (event) => {
      if (windowRef.history.length > 1 && documentRef.referrer) {
        try {
          if (new URL(documentRef.referrer).origin === windowRef.location.origin) {
            event.preventDefault();
            windowRef.history.back();
            return;
          }
        } catch {
          // Use the role-aware fallback for an invalid referrer.
        }
      }
      if (fallbackReady || fallbackPending) {
        if (fallbackPending) event.preventDefault();
        return;
      }
      event.preventDefault();
      fallbackPending = true;
      fallbackPromise.then(() => {
        windowRef.location.assign(back.href);
      });
    });

    const fallbackPromise = Promise.resolve()
      .then(() => fetchImpl('/api/v1/auth/me', {
        credentials: 'same-origin',
        cache: 'no-store'
      }))
      .then(async (response) => {
        if (response.status === 401) {
          back.href = homeForUser(null);
          fallbackReady = true;
          return;
        }
        if (!response.ok) throw new Error('Không thể tải thông tin tài khoản.');
        const result = await response.json();
        back.href = homeForUser(result?.user || null);
        fallbackReady = true;
      })
      .catch((error) => {
        console.error('Không thể xác định trang chủ cho nút quay lại.', error);
        back.href = homeForUser(null);
        fallbackReady = true;
      });
  }

  return { homeForUser, init };
}));
