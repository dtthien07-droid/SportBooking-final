'use strict';

(() => {
  const headerReady = window.SportBookingHeaderReady;
  const avatar = window.SportBookingAvatar;
  if (!headerReady || typeof headerReady.then !== 'function' || !avatar) {
    throw new Error('Không thể tải thông tin tài khoản hoặc ảnh đại diện.');
  }

  const avatarElements = {
    image: document.querySelector('[data-profile-summary-avatar]'),
    input: document.querySelector('[data-avatar-input]'),
    select: document.querySelector('[data-avatar-select]'),
    save: document.querySelector('[data-avatar-save]'),
    remove: document.querySelector('[data-avatar-delete]'),
    dropzone: document.querySelector('[data-avatar-dropzone]'),
    progress: document.querySelector('[data-avatar-progress]'),
    status: document.querySelector('[data-avatar-status]')
  };
  let currentUser = null;
  let selectedFile = null;
  let previewUrl = null;
  let avatarBusy = false;

  function renderProfileSummary(user) {
    if (!user) return;
    currentUser = user;
    const userFullName = typeof user.fullName === 'string' ? user.fullName.trim() : '';
    const fullName = userFullName || 'Chưa cập nhật';
    const phone = typeof user.phone === 'string' && user.phone.trim()
      ? user.phone.trim()
      : 'Chưa cập nhật';
    const email = typeof user.email === 'string' && user.email.trim()
      ? user.email.trim()
      : 'Chưa cập nhật';
    if (avatarElements.image) {
      avatar.renderAvatar(avatarElements.image, userFullName, user.avatarUrl);
    }
    const name = document.querySelector('[data-profile-summary-name]');
    const phoneText = document.querySelector('[data-profile-summary-phone]');
    const genderText = document.querySelector('[data-profile-summary-gender]');
    const skillLevelText = document.querySelector('[data-profile-summary-skill-level]');
    const emailText = document.querySelector('[data-profile-summary-email]');
    const role = document.querySelector('[data-profile-role]');

    if (name) name.textContent = fullName;
    if (phoneText) phoneText.textContent = phone;
    if (genderText) genderText.textContent = user.genderLabel || 'Chưa cập nhật';
    if (skillLevelText) skillLevelText.textContent = user.skillLevelLabel || 'Chưa cập nhật';
    if (emailText) emailText.textContent = email;
    if (role) role.textContent = user.role === 'ADMIN' ? 'Quản trị viên' : 'Người chơi';
    updateAvatarControls();
  }

  function showAvatarStatus(message, isError = false) {
    if (!avatarElements.status) return;
    avatarElements.status.textContent = message;
    avatarElements.status.dataset.state = isError ? 'error' : 'success';
  }

  function updateAvatarControls() {
    if (avatarElements.save) avatarElements.save.hidden = !selectedFile;
    if (avatarElements.remove) {
      avatarElements.remove.hidden = !currentUser?.avatarUrl && !selectedFile;
    }
    for (const control of [
      avatarElements.select,
      avatarElements.save,
      avatarElements.remove,
      avatarElements.input
    ]) {
      if (control) control.disabled = avatarBusy;
    }
    if (avatarElements.dropzone) {
      avatarElements.dropzone.setAttribute('aria-disabled', String(avatarBusy));
    }
  }

  function revokePreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }

  function showSelectedFile(file) {
    if (!file) return;
    avatar.validateImageFile(file).then(() => {
      selectedFile = file;
      revokePreview();
      previewUrl = URL.createObjectURL(file);
      if (avatarElements.image) {
        avatar.renderAvatar(avatarElements.image, currentUser?.fullName, previewUrl);
      }
      if (avatarElements.progress) {
        avatarElements.progress.value = 0;
        avatarElements.progress.hidden = true;
      }
      updateAvatarControls();
      showAvatarStatus('Ảnh đã sẵn sàng xem trước. Nhấn “Lưu ảnh” để cập nhật.');
    }).catch((error) => {
      showAvatarStatus(error.message || 'Ảnh không hợp lệ. Vui lòng chọn ảnh JPG, PNG hoặc WEBP.', true);
    });
  }

  function uploadAvatar(file) {
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('POST', '/api/v1/users/me/avatar');
      request.withCredentials = true;
      request.setRequestHeader('Content-Type', file.type);
      request.upload.addEventListener('progress', (event) => {
        if (!event.lengthComputable || !avatarElements.progress) return;
        avatarElements.progress.hidden = false;
        avatarElements.progress.value = Math.round((event.loaded / event.total) * 100);
        showAvatarStatus(`Đang tải ảnh lên: ${avatarElements.progress.value}%`);
      });
      request.addEventListener('load', () => {
        let result;
        try {
          result = JSON.parse(request.responseText);
        } catch {
          reject(new Error('Máy chủ trả về phản hồi không hợp lệ khi tải ảnh.'));
          return;
        }
        if (request.status < 200 || request.status >= 300 || !result.user) {
          reject(new Error(result.error?.message || 'Không thể cập nhật ảnh đại diện. Vui lòng thử lại.'));
          return;
        }
        resolve(result.user);
      });
      request.addEventListener('error', () => {
        reject(new Error('Không thể kết nối để tải ảnh lên. Vui lòng thử lại.'));
      });
      request.send(file);
    });
  }

  async function saveAvatar() {
    if (!selectedFile || avatarBusy) return;
    avatarBusy = true;
    updateAvatarControls();
    showAvatarStatus('Đang tải ảnh lên...');
    if (avatarElements.progress) {
      avatarElements.progress.hidden = false;
      avatarElements.progress.value = 0;
    }
    try {
      const user = await uploadAvatar(selectedFile);
      selectedFile = null;
      revokePreview();
      renderProfileSummary(user);
      window.SportBookingCurrentUser = user;
      window.dispatchEvent(new CustomEvent('sportbooking:profile-updated', { detail: user }));
      showAvatarStatus('Đã cập nhật ảnh đại diện.');
      if (avatarElements.progress) {
        avatarElements.progress.value = 100;
        avatarElements.progress.hidden = true;
      }
    } catch (error) {
      showAvatarStatus(error.message, true);
    } finally {
      avatarBusy = false;
      updateAvatarControls();
    }
  }

  async function deleteAvatar() {
    if (avatarBusy) return;
    if (!currentUser?.avatarUrl && selectedFile) {
      selectedFile = null;
      revokePreview();
      renderProfileSummary(currentUser);
      showAvatarStatus('Đã bỏ ảnh xem trước.');
      return;
    }
    if (!currentUser?.avatarUrl) return;

    avatarBusy = true;
    updateAvatarControls();
    showAvatarStatus('Đang xóa ảnh đại diện...');
    try {
      const response = await fetch('/api/v1/users/me/avatar', {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store'
      });
      const result = await response.json();
      if (!response.ok || !result.user) {
        throw new Error(result.error?.message || 'Không thể xóa ảnh đại diện. Vui lòng thử lại.');
      }
      selectedFile = null;
      revokePreview();
      renderProfileSummary(result.user);
      window.SportBookingCurrentUser = result.user;
      window.dispatchEvent(new CustomEvent('sportbooking:profile-updated', {
        detail: result.user
      }));
      showAvatarStatus('Đã xóa ảnh đại diện.');
    } catch (error) {
      showAvatarStatus(error.message || 'Không thể xóa ảnh đại diện. Vui lòng thử lại.', true);
    } finally {
      avatarBusy = false;
      updateAvatarControls();
    }
  }

  avatarElements.select?.addEventListener('click', () => avatarElements.input?.click());
  avatarElements.input?.addEventListener('change', () => {
    showSelectedFile(avatarElements.input.files?.[0]);
    avatarElements.input.value = '';
  });
  avatarElements.save?.addEventListener('click', saveAvatar);
  avatarElements.remove?.addEventListener('click', deleteAvatar);
  avatarElements.dropzone?.addEventListener('click', () => {
    if (!avatarBusy) avatarElements.input?.click();
  });
  avatarElements.dropzone?.addEventListener('keydown', (event) => {
    if (!avatarBusy && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      avatarElements.input?.click();
    }
  });
  avatarElements.dropzone?.addEventListener('dragover', (event) => {
    event.preventDefault();
    avatarElements.dropzone.classList.add('is-dragging');
  });
  avatarElements.dropzone?.addEventListener('dragleave', () => {
    avatarElements.dropzone.classList.remove('is-dragging');
  });
  avatarElements.dropzone?.addEventListener('drop', (event) => {
    event.preventDefault();
    avatarElements.dropzone.classList.remove('is-dragging');
    showSelectedFile(event.dataTransfer?.files?.[0]);
  });

  headerReady.then(renderProfileSummary).catch(() => {
    showAvatarStatus('Không thể tải hồ sơ để cập nhật ảnh đại diện.', true);
  });
  window.addEventListener('sportbooking:user-profile-refreshed', (event) => {
    if (!selectedFile) renderProfileSummary(event.detail);
  });
})();
