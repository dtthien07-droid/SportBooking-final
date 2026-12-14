'use strict';

(function exposeRegistrationDraft(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingRegistrationDraft = api.create(root.sessionStorage);
}(typeof window === 'undefined' ? null : window, () => {
  const STORAGE_KEY = 'sportbooking-registration-draft';

  function create(storage) {
    function eligible(control) {
      return control.name
        && control.name !== 'termsAccepted'
        && control.type !== 'password'
        && !['button', 'submit', 'reset', 'file', 'hidden'].includes(control.type);
    }

    function save(form) {
      const values = {};
      for (const control of form.querySelectorAll('input, select, textarea')) {
        if (!eligible(control)) continue;
        if (control.type === 'radio') {
          if (control.checked) values[control.name] = control.value;
        } else if (control.type === 'checkbox') {
          const checked = values[control.name] || [];
          if (control.checked) checked.push(control.value);
          values[control.name] = checked;
        } else {
          values[control.name] = control.value;
        }
      }
      storage.setItem(STORAGE_KEY, JSON.stringify(values));
    }

    function restore(form) {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const values = JSON.parse(raw);
      for (const control of form.querySelectorAll('input, select, textarea')) {
        if (!eligible(control) || !Object.prototype.hasOwnProperty.call(values, control.name)) continue;
        if (control.type === 'radio') {
          control.checked = values[control.name] === control.value;
        } else if (control.type === 'checkbox') {
          control.checked = values[control.name].includes(control.value);
        } else {
          control.value = values[control.name];
        }
      }
    }

    function init(form) {
      restore(form);
      form.addEventListener('input', () => save(form));
      form.addEventListener('change', () => save(form));
      return { clear: () => storage.removeItem(STORAGE_KEY) };
    }

    return { init, restore, save, clear: () => storage.removeItem(STORAGE_KEY) };
  }

  return { create, STORAGE_KEY };
}));
