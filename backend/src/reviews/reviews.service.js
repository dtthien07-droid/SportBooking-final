'use strict';

function createReviewError(status, code, message, details = {}) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.details = details;
  return error;
}

function normalizePositiveId(value) {
  if (!/^\d+$/.test(String(value))) {
    throw createReviewError(400, 'INVALID_ID', 'ID không hợp lệ.');
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw createReviewError(400, 'INVALID_ID', 'ID không hợp lệ.');
  }
  return id;
}

function normalizePage(rawPage) {
  const page = rawPage === undefined ? 1 : Number(rawPage);
  if (!Number.isSafeInteger(page) || page <= 0) {
    throw createReviewError(400, 'INVALID_PAGE', 'Page phải là số nguyên dương.');
  }
  return page;
}

function normalizeLimit(rawLimit) {
  const limit = rawLimit === undefined ? 10 : Number(rawLimit);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
    throw createReviewError(400, 'INVALID_LIMIT', 'Limit phải là số nguyên từ 1 đến 50.');
  }
  return limit;
}

function validateReviewBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createReviewError(400, 'INVALID_REVIEW', 'Nội dung đánh giá phải là một đối tượng JSON.');
  }
  const unexpectedFields = Object.keys(body)
    .filter((key) => !['rating', 'comment', 'is_anonymous'].includes(key));
  if (unexpectedFields.length > 0) {
    throw createReviewError(
      400,
      'INVALID_REVIEW',
      'Đánh giá chỉ chấp nhận các trường rating, comment và is_anonymous.',
      { fields: unexpectedFields }
    );
  }
  if (typeof body.rating !== 'number' || !Number.isInteger(body.rating)
      || body.rating < 1 || body.rating > 5) {
    throw createReviewError(
      400,
      'INVALID_RATING',
      'Rating là số nguyên bắt buộc từ 1 đến 5.'
    );
  }
  if (body.comment !== undefined && body.comment !== null && typeof body.comment !== 'string') {
    throw createReviewError(400, 'INVALID_COMMENT', 'Nhận xét phải là chuỗi ký tự.');
  }
  const comment = typeof body.comment === 'string' ? body.comment.trim() : null;
  if (comment !== null && comment.length > 1000) {
    throw createReviewError(400, 'INVALID_COMMENT', 'Nhận xét tối đa 1.000 ký tự.');
  }
  if (body.is_anonymous !== undefined && typeof body.is_anonymous !== 'boolean') {
    throw createReviewError(400, 'INVALID_ANONYMOUS', 'is_anonymous phải là boolean.');
  }
  return {
    rating: body.rating,
    comment: comment === '' ? null : comment,
    is_anonymous: body.is_anonymous === true
  };
}

function createReviewsService(repository, { writeAudit, imageStorage } = {}) {
  if (!repository) throw new TypeError('Cần repository đánh giá.');

  async function createReview(user, rawBookingId, body) {
    const bookingId = normalizePositiveId(rawBookingId);
    const input = validateReviewBody(body);
    return repository.withTransaction(async (connection) => {
      const booking = await repository.findBookingForReview(connection, bookingId);
      if (!booking) {
        throw createReviewError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt sân.');
      }
      if (String(booking.user_id) !== String(user.id)) {
        throw createReviewError(403, 'FORBIDDEN', 'Bạn không phải chủ sở hữu đơn đặt sân.');
      }
      if (booking.status !== 'COMPLETED') {
        throw createReviewError(
          409,
          'BOOKING_NOT_COMPLETED',
          'Đặt sân đang được cập nhật trạng thái hoàn thành. Vui lòng thử lại sau.'
        );
      }
      if (booking.court_ids.length !== 1) {
        throw createReviewError(409, 'INVALID_BOOKING_COURT', 'Không xác định được sân duy nhất của đơn.');
      }
      if (await repository.findReviewByBooking(connection, bookingId)) {
        throw createReviewError(409, 'REVIEW_ALREADY_EXISTS', 'Đơn đặt sân đã có đánh giá.');
      }
      return createReviewRecord(connection, {
        bookingId,
        userId: user.id,
        courtId: booking.court_ids[0],
        ...input
      });
    });
  }

  async function createReviewRecord(connection, input) {
    try {
      const [result] = await connection.execute(
        `INSERT INTO reviews
           (booking_id, user_id, court_id, rating, comment, is_anonymous, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'VISIBLE', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [input.bookingId, input.userId, input.courtId, input.rating, input.comment,
          input.is_anonymous ? 1 : 0]
      );
      const [rows] = await connection.execute(
        `SELECT id, booking_id, user_id, court_id, rating, comment, is_anonymous, status, created_at, updated_at
         FROM reviews
         WHERE id = ?`,
        [result.insertId]
      );
      return serializeReview(rows[0]);
    } catch (error) {
      if (error?.code === 'ER_DUP_ENTRY') {
        throw createReviewError(409, 'REVIEW_ALREADY_EXISTS', 'Đơn đặt sân đã có đánh giá.');
      }
      throw error;
    }
  }

  async function getOwnReview(user, rawBookingId) {
    const bookingId = normalizePositiveId(rawBookingId);
    const result = await repository.getOwnReview({ bookingId, userId: user.id });
    if (result.kind === 'NOT_FOUND') {
      throw createReviewError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt sân.');
    }
    if (result.kind === 'NONE') {
      return { review: null, booking_status: result.bookingStatus };
    }
    return {
      review: serializeReview(
        result.review,
        await repository.listReviewImagesByReviewIds([result.review.id])
      ),
      booking_status: result.bookingStatus
    };
  }

  async function updateReview(user, rawBookingId, body) {
    const bookingId = normalizePositiveId(rawBookingId);
    const input = validateReviewBody(body);
    const result = await repository.updateReview({
      bookingId,
      userId: user.id,
      ...input
    });
    if (result.kind === 'NOT_FOUND') {
      throw createReviewError(404, 'REVIEW_NOT_FOUND', 'Không tìm thấy đánh giá.');
    }
    if (result.kind === 'FORBIDDEN') {
      throw createReviewError(403, 'FORBIDDEN', 'Bạn không phải chủ sở hữu đánh giá.');
    }
    if (result.kind === 'HIDDEN') {
      throw createReviewError(409, 'REVIEW_HIDDEN', 'Đánh giá đã bị ẩn không thể chỉnh sửa.');
    }
    if (result.kind === 'NOT_COMPLETED') {
      throw createReviewError(409, 'BOOKING_NOT_COMPLETED', 'Đơn đặt sân không còn ở trạng thái hoàn thành.');
    }
    return serializeReview(
      result.review,
      await repository.listReviewImagesByReviewIds([result.review.id])
    );
  }

  async function addReviewImage(user, rawReviewId, { contentType, bytes } = {}) {
    if (!imageStorage || typeof imageStorage.upload !== 'function'
        || typeof imageStorage.deleteByUrl !== 'function') {
      throw new TypeError('Cơ chế lưu trữ ảnh đánh giá chưa được cấu hình.');
    }
    const reviewId = normalizePositiveId(rawReviewId);
    let uploadedImage = null;
    try {
      const image = await repository.withTransaction(async (connection) => {
        const review = await repository.findReviewForImages(connection, reviewId);
        if (!review) {
          throw createReviewError(404, 'REVIEW_NOT_FOUND', 'Không tìm thấy đánh giá.');
        }
        if (String(review.user_id) !== String(user.id)) {
          throw createReviewError(403, 'FORBIDDEN', 'Bạn không phải chủ sở hữu đánh giá.');
        }
        if (review.status !== 'VISIBLE') {
          throw createReviewError(409, 'REVIEW_HIDDEN', 'Đánh giá đã bị ẩn không thể chỉnh sửa.');
        }
        const imageCount = await repository.countReviewImages(connection, reviewId);
        if (imageCount >= 3) {
          throw createReviewError(409, 'REVIEW_IMAGE_LIMIT', 'Mỗi đánh giá chỉ được có tối đa 3 ảnh.');
        }
        uploadedImage = await imageStorage.upload({
          contentType,
          bytes,
          category: 'reviews'
        });
        return repository.insertReviewImage(connection, {
          reviewId,
          url: uploadedImage.url,
          imageOrder: imageCount + 1
        });
      });
      return serializeReviewImage(image);
    } catch (error) {
      if (uploadedImage?.url) {
        try {
          await imageStorage.deleteByUrl(uploadedImage.url);
        } catch (cleanupError) {
          throw new AggregateError(
            [error, cleanupError],
            'Không thể lưu ảnh đánh giá hoặc dọn ảnh tải lên chưa được liên kết.'
          );
        }
      }
      throw error;
    }
  }

  async function deleteReviewImage(user, rawReviewId, rawImageId) {
    if (!imageStorage || typeof imageStorage.deleteByUrl !== 'function') {
      throw new TypeError('Cơ chế lưu trữ ảnh đánh giá chưa được cấu hình.');
    }
    const reviewId = normalizePositiveId(rawReviewId);
    const imageId = normalizePositiveId(rawImageId);
    const image = await repository.withTransaction(async (connection) => {
      const row = await repository.findReviewImageForUpdate(connection, reviewId, imageId);
      if (!row) {
        throw createReviewError(404, 'REVIEW_IMAGE_NOT_FOUND', 'Không tìm thấy ảnh đánh giá.');
      }
      if (String(row.user_id) !== String(user.id)) {
        throw createReviewError(403, 'FORBIDDEN', 'Bạn không phải chủ sở hữu đánh giá.');
      }
      if (row.review_status !== 'VISIBLE') {
        throw createReviewError(409, 'REVIEW_HIDDEN', 'Đánh giá đã bị ẩn không thể chỉnh sửa.');
      }
      await repository.deleteReviewImage(connection, reviewId, imageId);
      return row;
    });
    await imageStorage.deleteByUrl(image.url);
    return { id: String(imageId), deleted: true };
  }

  async function getSummary(rawCourtId) {
    const courtId = normalizePositiveId(rawCourtId);
    return repository.getSummary(courtId);
  }

  async function listPublic(rawCourtId, rawQuery = {}) {
    const courtId = normalizePositiveId(rawCourtId);
    const page = normalizePage(rawQuery.page);
    const limit = normalizeLimit(rawQuery.limit);
    const result = await repository.listPublic(courtId, page, limit);
    const images = await repository.listReviewImagesByReviewIds(
      result.rows.map((row) => row.id)
    );
    const imagesByReview = groupReviewImages(images);
    return {
      reviews: result.rows.map((row) => serializePublicReview(
        row,
        imagesByReview.get(String(row.id)) || []
      )),
      pagination: {
        page,
        limit,
        total: result.total,
        totalPages: Math.ceil(result.total / limit)
      }
    };
  }

  async function listAdmin(rawQuery = {}) {
    const page = normalizePage(rawQuery.page);
    const limit = normalizeLimit(rawQuery.limit);
    const facilityId = rawQuery.facility_id
      ? normalizePositiveId(rawQuery.facility_id)
      : null;
    const courtId = rawQuery.court_id ? normalizePositiveId(rawQuery.court_id) : null;
    let rating = null;
    if (rawQuery.rating !== undefined) {
      rating = Number(rawQuery.rating);
      if (!Number.isSafeInteger(rating) || rating < 1 || rating > 5) {
        throw createReviewError(400, 'INVALID_RATING', 'Rating lọc phải là số nguyên từ 1 đến 5.');
      }
    }
    let status = null;
    if (rawQuery.status !== undefined) {
      if (!['VISIBLE', 'HIDDEN'].includes(rawQuery.status)) {
        throw createReviewError(400, 'INVALID_STATUS', 'Trạng thái phải là VISIBLE hoặc HIDDEN.');
      }
      status = rawQuery.status;
    }
    const result = await repository.listAdmin({
      facilityId,
      courtId,
      rating,
      status,
      page,
      limit
    });
    const images = await repository.listReviewImagesByReviewIds(
      result.rows.map((row) => row.id)
    );
    const imagesByReview = groupReviewImages(images);
    return {
      reviews: result.rows.map((row) => serializeAdminReview(
        row,
        imagesByReview.get(String(row.id)) || []
      )),
      pagination: {
        page,
        limit,
        total: result.total,
        totalPages: Math.ceil(result.total / limit)
      }
    };
  }

  async function hideReview(rawReviewId, adminUserId) {
    if (typeof writeAudit !== 'function') {
      throw new TypeError('Cơ chế audit review chưa được cấu hình.');
    }
    const reviewId = normalizePositiveId(rawReviewId);
    const result = await repository.hideReview(reviewId, adminUserId, writeAudit);
    if (result.kind === 'NOT_FOUND') {
      throw createReviewError(404, 'REVIEW_NOT_FOUND', 'Không tìm thấy đánh giá.');
    }
    if (result.kind === 'ALREADY_HIDDEN') {
      throw createReviewError(409, 'REVIEW_ALREADY_HIDDEN', 'Đánh giá đã ở trạng thái ẩn.');
    }
    return { id: String(reviewId), status: 'HIDDEN' };
  }

  return {
    createReview,
    getOwnReview,
    updateReview,
    addReviewImage,
    deleteReviewImage,
    getSummary,
    listPublic,
    listAdmin,
    hideReview
  };
}

function groupReviewImages(rows) {
  const grouped = new Map();
  for (const row of rows) {
    const reviewId = String(row.review_id);
    const images = grouped.get(reviewId) || [];
    images.push(serializeReviewImage(row));
    grouped.set(reviewId, images);
  }
  return grouped;
}

function serializeReviewImage(row) {
  return {
    id: String(row.id),
    review_id: String(row.review_id),
    url: row.url,
    image_order: Number(row.image_order),
    created_at: row.created_at
  };
}

function serializeReview(row, imageRows = []) {
  return {
    id: String(row.id),
    booking_id: String(row.booking_id),
    court_id: String(row.court_id),
    rating: Number(row.rating),
    comment: row.comment,
    is_anonymous: Number(row.is_anonymous) === 1,
    status: row.status,
    images: groupReviewImages(imageRows).get(String(row.id)) || [],
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function serializePublicReview(row, imageRows = []) {
  const isAnonymous = Number(row.is_anonymous) === 1;
  return {
    id: String(row.id),
    rating: Number(row.rating),
    comment: row.comment,
    reviewer_name: row.reviewer_name,
    is_anonymous: isAnonymous,
    reviewer_avatar_url: isAnonymous ? null : row.reviewer_avatar_url || null,
    images: imageRows,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function serializeAdminReview(row, imageRows = []) {
  return {
    id: String(row.id),
    booking_id: String(row.booking_id),
    user_id: String(row.user_id),
    court_id: String(row.court_id),
    court_name: row.court_name,
    facility_name: row.facility_name,
    is_anonymous: Number(row.is_anonymous) === 1,
    reviewer_name: Number(row.is_anonymous) === 1
      ? 'Người chơi ẩn danh'
      : row.reviewer_name,
    rating: Number(row.rating),
    comment: row.comment,
    images: imageRows,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

module.exports = { createReviewsService, createReviewError };
