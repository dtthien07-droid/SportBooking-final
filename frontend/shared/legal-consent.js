'use strict';

(() => {
  function initLegalConsent(documentRef = document) {
    documentRef.querySelectorAll('[data-legal-consent]').forEach((root) => {
      const checkbox = root.querySelector('input[name="termsAccepted"]');
      const dialog = root.querySelector('[data-legal-dialog]');
      const frame = root.querySelector('[data-legal-frame]');
      const closeButton = root.querySelector('[data-legal-close]');
      const links = Array.from(root.querySelectorAll('[data-legal-open]'));

      if (!checkbox || !dialog || !frame || !closeButton || links.length !== 2
          || typeof dialog.showModal !== 'function') {
        throw new Error('Registration legal reader is missing required accessible controls.');
      }

      const openedDocuments = new Set();
      const readDocuments = new Set();
      let activeDocument = null;
      let activeLink = null;

      const updateConsent = () => {
        checkbox.disabled = links.some((link) => (
          !openedDocuments.has(link.dataset.legalOpen)
          || !readDocuments.has(link.dataset.legalOpen)
        ));
      };

      const recordReading = () => {
        if (!dialog.open || !activeDocument || !frame.contentWindow) return;
        const content = frame.contentDocument;
        if (!content) return;

        const rootElement = content.documentElement;
        const body = content.body;
        const scroller = content.scrollingElement || rootElement || body;
        const expectedHeading = activeDocument === 'terms'
          ? 'điều khoản sử dụng'
          : 'chính sách bảo mật';
        const heading = content.querySelector('h1');
        if (!content.title.toLocaleLowerCase('vi').includes(expectedHeading)
            || !heading
            || !heading.textContent.toLocaleLowerCase('vi').includes(expectedHeading)) {
          return;
        }
        const scrollTop = Math.max(
          scroller.scrollTop || 0,
          rootElement.scrollTop || 0,
          body.scrollTop || 0,
          frame.contentWindow.scrollY || 0
        );
        const viewportHeight = frame.contentWindow.innerHeight
          || rootElement.clientHeight
          || body.clientHeight
          || 0;
        const scrollHeight = Math.max(
          scroller.scrollHeight || 0,
          rootElement.scrollHeight || 0,
          body.scrollHeight || 0
        );

        if (scrollHeight > 0 && scrollTop + viewportHeight >= scrollHeight - 2) {
          readDocuments.add(activeDocument);
          updateConsent();
        }
      };

      links.forEach((link) => {
        if (!['terms', 'privacy'].includes(link.dataset.legalOpen) || !link.href) {
          throw new Error('Registration legal links must target both public documents.');
        }

        link.addEventListener('click', (event) => {
          event.preventDefault();
          activeDocument = link.dataset.legalOpen;
          activeLink = link;
          openedDocuments.add(activeDocument);
          frame.title = activeDocument === 'terms'
            ? 'Điều khoản sử dụng SportBooking'
            : 'Chính sách bảo mật SportBooking';
          const readerUrl = new URL(link.href, documentRef.location.href);
          readerUrl.searchParams.set('reader', '1');
          frame.src = readerUrl.toString();
          dialog.showModal();
          closeButton.focus();
        });
      });

      frame.addEventListener('load', () => {
        frame.contentWindow.addEventListener('scroll', recordReading, { passive: true });
        frame.contentDocument.addEventListener('scroll', recordReading, true);
        recordReading();
      });

      closeButton.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => {
        activeDocument = null;
        if (activeLink) activeLink.focus();
      });

      checkbox.disabled = true;
      updateConsent();
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { initLegalConsent };
  } else {
    window.SportBookingLegalConsent = { init: initLegalConsent };
  }
})();
