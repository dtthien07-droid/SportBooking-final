'use strict';

(function exposeFacilityState(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SportBookingAdminFacilitiesState = api;
}(typeof window === 'undefined' ? null : window, () => {
  const SPORTS = Object.freeze(['FOOTBALL_MINI', 'BADMINTON', 'PICKLEBALL']);
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

  function normalizeFacilityForm(form, { requireHotline = false } = {}) {
    const amenities = form.amenities.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    if (amenities.length > 20 || amenities.some((value) => value.length > 100)) {
      throw new Error('Tiện ích tối đa 20 mục, mỗi mục không quá 100 ký tự.');
    }
    const hotline = typeof form.hotline === 'string' ? form.hotline.trim() : '';
    const hotlineDigits = hotline.replace(/\D/g, '').length;
    if ((form.hotline != null && typeof form.hotline !== 'string')
        || (requireHotline && !hotline)
        || (hotline && (!/^\+?[\d ()-]{8,20}$/.test(hotline)
          || hotlineDigits < 8 || hotlineDigits > 15))) {
      throw fieldError('hotline', 'Hotline là bắt buộc và phải có từ 8 đến 15 chữ số.');
    }
    const open = toMinutes(form.opening_time);
    const close = form.closing_time === '24:00' ? 1440 : toMinutes(form.closing_time);
    if (open === null) throw fieldError('opening_time', 'Giờ mở cửa phải là giờ tròn, phút bằng 00.');
    if (close === null) throw fieldError('closing_time', 'Giờ đóng cửa phải là giờ tròn, phút bằng 00 hoặc 24:00.');
    if (open >= close) throw fieldError('closing_time', 'Giờ mở cửa phải nhỏ hơn giờ đóng cửa.');
    const latitudeInput = form.latitude == null ? '' : String(form.latitude).trim();
    const longitudeInput = form.longitude == null ? '' : String(form.longitude).trim();
    let latitude = null;
    let longitude = null;
    if (latitudeInput || longitudeInput) {
      latitude = Number(latitudeInput);
      longitude = Number(longitudeInput);
      if (!latitudeInput || !longitudeInput || !Number.isFinite(latitude)
          || !Number.isFinite(longitude) || latitude < -90 || latitude > 90
          || longitude < -180 || longitude > 180) {
        throw fieldError('latitude', 'Tọa độ bản đồ không hợp lệ.');
      }
    }
    const values = {
      name: form.name.trim(),
      address: form.address.trim(),
      district: form.district.trim(),
      opening_time: form.opening_time,
      closing_time: form.closing_time,
      hotline,
      map_url: form.map_url.trim(),
      image_url: form.image_url.trim(),
      amenities,
      description: form.description.trim(),
      rules: form.rules.trim(),
      cancellation_policy: form.cancellation_policy.trim(),
      is_active: Boolean(form.is_active),
      latitude,
      longitude
    };
    if (values.name.length < 2 || values.name.length > 160
        || !values.address || !values.district) {
      throw new Error('Nhập tên cơ sở, địa chỉ và quận/huyện hợp lệ.');
    }
    for (const [field, value] of [['Bản đồ', values.map_url], ['Ảnh', values.image_url]]) {
      if (value && !value.startsWith('/assets/') && !/^https:\/\//i.test(value)) {
        throw new Error(`${field} chỉ nhận URL HTTPS hoặc đường dẫn /assets/.`);
      }
    }
    return values;
  }

  function normalizeCourtForm(form) {
    const normal = Number(form.price_normal);
    const peak = Number(form.price_peak);
    if (form.name.trim().length < 2 || form.name.trim().length > 120
        || !SPORTS.includes(form.sport_type)
        || !/^\d+$/.test(String(form.price_normal))
        || !/^\d+$/.test(String(form.price_peak))
        || !Number.isSafeInteger(normal) || normal < 0
        || !Number.isSafeInteger(peak) || peak < normal || peak > 999999999999) {
      throw new Error('Kiểm tra tên sân, môn thể thao và mức giá.');
    }
    return {
      name: form.name.trim(),
      sport_type: form.sport_type,
      price_normal: normal,
      price_peak: peak,
      description: form.description.trim(),
      is_active: Boolean(form.is_active)
    };
  }

  async function validateFacilityImageFile(file) {
    if (!file || !Number.isSafeInteger(file.size) || file.size < 1
        || file.size > MAX_IMAGE_BYTES) {
      throw new Error('Mỗi ảnh phải có dung lượng từ 1 byte đến 5 MB.');
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('Chỉ nhận ảnh JPG, PNG hoặc WEBP.');
    }
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const valid = file.type === 'image/jpeg'
      ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      : file.type === 'image/png'
        ? bytes.length >= 8
          && bytes.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10'
        : bytes.length >= 12
          && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'
          && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
    if (!valid) throw new Error('Nội dung tệp không khớp định dạng ảnh đã chọn.');
    return file;
  }

  function toMinutes(value) {
    if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):00$/.test(value)) return null;
    return Number(value.slice(0, 2)) * 60;
  }

  function fieldError(field, message) {
    const error = new Error(message);
    error.field = field;
    return error;
  }

  function formatHours(value) {
    return typeof value === 'string' ? value.slice(0, 5) : '';
  }

  function facilityIdFromToggleEvent(event) {
    const id = event?.currentTarget?.dataset?.facilityId;
    return typeof id === 'string' && /^[1-9]\d*$/.test(id) ? id : null;
  }

  function findFacilityForToggleEvent(event, facilities) {
    const id = facilityIdFromToggleEvent(event);
    if (!id || !Array.isArray(facilities)) return null;
    return facilities.find((facility) => String(facility.id) === id) || null;
  }

  function buildFacilityRowModel(facility) {
    return {
      id: String(facility.id),
      name: facility.name,
      address: facility.address || '',
      district: facility.district || '',
      hours: facility.opening_time && facility.closing_time
        ? `${formatHours(facility.opening_time)} - ${formatHours(facility.closing_time)}`
        : 'Chưa thiết lập',
      active_court_count: Number(facility.active_court_count),
      court_count: Number(facility.court_count),
      no_courts: Number(facility.court_count) === 0,
      active_booking_count: Number(facility.active_booking_count),
      is_active: Boolean(facility.is_active),
      status_text: facility.is_active ? 'Đang hoạt động' : 'Tạm khóa',
      toggle_label: `${facility.is_active ? 'Tạm khóa' : 'Mở lại'} ${facility.name}`
    };
  }

  function facilitySerialNumber(page, rowIndex, pageSize) {
    if (!Number.isSafeInteger(page) || page < 1
        || !Number.isSafeInteger(rowIndex) || rowIndex < 0
        || !Number.isSafeInteger(pageSize) || pageSize < 1) {
      throw new RangeError('Vị trí cơ sở trong trang không hợp lệ.');
    }
    const serialNumber = (page - 1) * pageSize + rowIndex + 1;
    if (!Number.isSafeInteger(serialNumber)) {
      throw new RangeError('Vị trí cơ sở trong trang không hợp lệ.');
    }
    return serialNumber;
  }

  function resolveFacilityCover(images, legacyImageUrl) {
    if (Array.isArray(images)) {
      const cover = images.find((image) => image?.is_cover === true
        && typeof (image.previewUrl || image.url) === 'string'
        && (image.previewUrl || image.url).trim());
      if (cover) return cover.previewUrl || cover.url;
    }
    return typeof legacyImageUrl === 'string' && legacyImageUrl.trim()
      ? legacyImageUrl
      : null;
  }

  function buildFacilityDeleteConfirmation(facility) {
    if (!facility || typeof facility.name !== 'string') {
      throw new TypeError('Cơ sở cần xóa không hợp lệ.');
    }
    return {
      title: `Xóa cơ sở ${facility.name}?`,
      description: 'Hành động này không thể hoàn tác.',
      keep_label: 'Giữ lại',
      confirm_label: 'Xóa cơ sở'
    };
  }

  function updateFacilitySummary(summary) {
    const keys = [
      'total_facilities',
      'active_facilities',
      'inactive_facilities',
      'avg_fill_rate_percent'
    ];
    if (!summary || keys.some((key) => !Number.isFinite(Number(summary[key])))) {
      throw new Error('Số liệu tổng hợp cơ sở không hợp lệ.');
    }
    const values = Object.fromEntries(keys.map((key) => [key, Number(summary[key])]));
    if (values.total_facilities !== values.active_facilities + values.inactive_facilities) {
      throw new Error('Tổng cơ sở phải bằng số cơ sở đang mở cộng cơ sở tạm khóa.');
    }
    return values;
  }

  return {
    buildFacilityDeleteConfirmation,
    buildFacilityRowModel,
    facilityIdFromToggleEvent,
    facilitySerialNumber,
    findFacilityForToggleEvent,
    fieldError,
    formatHours,
    normalizeCourtForm,
    normalizeFacilityForm,
    resolveFacilityCover,
    validateFacilityImageFile,
    updateFacilitySummary
  };
}));
