'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createReviewsRepository } = require('../src/reviews/reviews.repository');
const { createReviewsService } = require('../src/reviews/reviews.service');

function createRepository(overrides = {}) {
  return {
    async withTransaction(callback) {
      return callback({});
    },
    async findBookingForReview() {
      return { id: 42, user_id: 7, status: 'COMPLETED', court_ids: ['12'] };
    },
    async findReviewByBooking() {
      return null;
    },
    async updateReview() {
      return { kind: 'UPDATED', review: {
        id: 1, booking_id: 42, user_id: 7, court_id: 12,
        rating: 5, comment: 'Tốt', status: 'VISIBLE',
        created_at: '2026-12-09', updated_at: '2026-12-09'
      } };
    },
    async getOwnReview() {
      return { kind: 'NONE', bookingStatus: 'COMPLETED' };
    },
    async listReviewImagesByReviewIds() {
      return [];
    },
    async getSummary() {
      return { averageRating: 4.5, totalReviews: 2, ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 } };
    },
    async listPublic() {
      return { rows: [], total: 0 };
    },
    async listAdmin() {
      return { rows: [], total: 0 };
    },
    async hideReview() {
      return { kind: 'HIDDEN' };
    },
    ...overrides
  };
}

test('review body rejects missing, decimal, out-of-range and oversized values', async () => {
  const service = createReviewsService(createRepository());
  for (const body of [
    {},
    { rating: 1.5 },
    { rating: 0 },
    { rating: 6 },
    { rating: 5, comment: 'x'.repeat(1001) },
    { rating: 5, comment: 123 },
    { rating: 5, is_anonymous: 'true' }
  ]) {
    await assert.rejects(
      () => service.createReview({ id: 7 }, 42, body),
      (error) => error.status === 400
    );
  }
});

test('review reports unsupported payload fields explicitly', async () => {
  await assert.rejects(
    () => createReviewsService(createRepository()).createReview(
      { id: 7 },
      42,
      { rating: 4, isAnonymous: true }
    ),
    (error) => error.code === 'INVALID_REVIEW'
      && error.message.includes('rating, comment và is_anonymous')
      && error.details.fields.includes('isAnonymous')
  );
});

test('public review serialization never exposes an anonymous reviewer avatar', async () => {
  const service = createReviewsService(createRepository({
    async listPublic() {
      return {
        total: 2,
        rows: [
          {
            id: 1,
            rating: 5,
            comment: 'Ẩn danh',
            reviewer_name: 'Người chơi ẩn danh',
            is_anonymous: 1,
            reviewer_avatar_url: '/uploads/avatars/private-avatar.png'
          },
          {
            id: 2,
            rating: 4,
            comment: 'Công khai',
            reviewer_name: 'Người chơi',
            is_anonymous: 0,
            reviewer_avatar_url: '/uploads/avatars/avatar-public.png'
          }
        ]
      };
    }
  }));

  const result = await service.listPublic(12);
  assert.equal(result.reviews[0].is_anonymous, true);
  assert.equal(result.reviews[0].reviewer_avatar_url, null);
  assert.equal(result.reviews[1].is_anonymous, false);
  assert.equal(result.reviews[1].reviewer_avatar_url, '/uploads/avatars/avatar-public.png');
});

test('review image upload is limited to the owner and at most three images', async () => {
  const images = [];
  const uploads = [];
  const repository = createRepository({
    async findReviewForImages(_connection, reviewId) {
      return { id: reviewId, user_id: 7, status: 'VISIBLE' };
    },
    async countReviewImages() {
      return images.length;
    },
    async insertReviewImage(_connection, input) {
      const image = {
        id: images.length + 1,
        review_id: input.reviewId,
        url: input.url,
        image_order: input.imageOrder,
        created_at: '2026-12-14T00:00:00.000Z'
      };
      images.push(image);
      return image;
    }
  });
  const service = createReviewsService(repository, {
    imageStorage: {
      async upload(input) {
        uploads.push(input);
        return { url: `/uploads/reviews/review-${uploads.length}.png` };
      },
      async deleteByUrl() {
        return true;
      }
    }
  });

  await assert.rejects(
    service.addReviewImage({ id: 8 }, 12, {
      contentType: 'image/png',
      bytes: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    }),
    (error) => error.status === 403 && error.code === 'FORBIDDEN'
  );
  assert.equal(uploads.length, 0);

  for (let index = 0; index < 3; index += 1) {
    const image = await service.addReviewImage({ id: 7 }, 12, {
      contentType: 'image/png',
      bytes: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    });
    assert.equal(image.image_order, index + 1);
  }
  await assert.rejects(
    service.addReviewImage({ id: 7 }, 12, {
      contentType: 'image/png',
      bytes: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    }),
    (error) => error.status === 409 && error.code === 'REVIEW_IMAGE_LIMIT'
  );
  assert.equal(uploads.length, 3);
  assert.ok(uploads.every((input) => input.category === 'reviews'));
});

test('review accepts no comment and normalizes blank or null comments to null', async () => {
  const stored = [];
  const repository = createRepository({
    async getOwnReview() {
      const review = stored[1];
      return {
        kind: 'FOUND',
        bookingStatus: 'COMPLETED',
        review: {
          id: 2,
          booking_id: 42,
          user_id: 7,
          court_id: 12,
          ...review,
          status: 'VISIBLE'
        }
      };
    },
    async withTransaction(callback) {
      return callback({
        async execute(sql, params) {
          if (sql.includes('INSERT INTO reviews')) {
            stored.push({ rating: params[3], comment: params[4], is_anonymous: params[5] });
            return [{ insertId: stored.length }];
          }
          return [[{
            id: stored.length,
            booking_id: 42,
            user_id: 7,
            court_id: 12,
            rating: 4,
            comment: stored[stored.length - 1].comment,
            is_anonymous: stored[stored.length - 1].is_anonymous,
            status: 'VISIBLE'
          }]];
        }
      });
    }
  });
  const service = createReviewsService(repository);

  const publicReview = await service.createReview({ id: 7 }, 42, { rating: 4 });
  assert.equal(publicReview.comment, null);
  assert.equal(publicReview.is_anonymous, false);

  const anonymousReview = await service.createReview({ id: 7 }, 42, {
    rating: 4,
    comment: '',
    is_anonymous: true
  });
  assert.equal(anonymousReview.comment, null);
  assert.equal(anonymousReview.is_anonymous, true);

  const anonymousWithComment = await service.createReview({ id: 7 }, 42, {
    rating: 4,
    comment: 'Sân tốt',
    is_anonymous: true
  });
  assert.equal(anonymousWithComment.comment, 'Sân tốt');
  assert.equal(anonymousWithComment.is_anonymous, true);

  const refreshedReview = await service.getOwnReview({ id: 7 }, 42);
  assert.equal(refreshedReview.review.comment, null);
  assert.equal(refreshedReview.review.is_anonymous, true);

  assert.deepEqual(stored, [
    { rating: 4, comment: null, is_anonymous: 0 },
    { rating: 4, comment: null, is_anonymous: 1 },
    { rating: 4, comment: 'Sân tốt', is_anonymous: 1 }
  ]);
});

test('review update accepts blank comments and persists a visibility change', async () => {
  let updateInput;
  const service = createReviewsService(createRepository({
    async updateReview(input) {
      updateInput = input;
      return {
        kind: 'UPDATED',
        review: {
          id: 1,
          booking_id: 42,
          user_id: 7,
          court_id: 12,
          rating: input.rating,
          comment: input.comment,
          is_anonymous: input.is_anonymous,
          status: 'VISIBLE'
        }
      };
    }
  }));
  const updated = await service.updateReview({ id: 7 }, 42, {
    rating: 4,
    comment: '',
    is_anonymous: false
  });

  assert.equal(updateInput.comment, null);
  assert.equal(updateInput.is_anonymous, false);
  assert.equal(updated.comment, null);
  assert.equal(updated.is_anonymous, false);
});

test('review rejects owner, completion and duplicate conditions', async () => {
  const wrongOwner = createRepository({
    async findBookingForReview() {
      return { id: 42, user_id: 8, status: 'COMPLETED', court_ids: ['12'] };
    }
  });
  await assert.rejects(
    () => createReviewsService(wrongOwner).createReview({ id: 7 }, 42, { rating: 5 }),
    (error) => error.status === 403
  );

  const notCompleted = createRepository({
    async findBookingForReview() {
      return { id: 42, user_id: 7, status: 'CONFIRMED', court_ids: ['12'] };
    }
  });
  await assert.rejects(
    () => createReviewsService(notCompleted).createReview({ id: 7 }, 42, { rating: 5 }),
    (error) => error.status === 409 && error.code === 'BOOKING_NOT_COMPLETED'
  );

  const duplicate = createRepository({
    async findReviewByBooking() {
      return { id: 99 };
    }
  });
  await assert.rejects(
    () => createReviewsService(duplicate).createReview({ id: 7 }, 42, { rating: 5 }),
    (error) => error.status === 409 && error.code === 'REVIEW_ALREADY_EXISTS'
  );
});

test('review update rejects hidden and owner mismatches', async () => {
  await assert.rejects(
    () => createReviewsService(createRepository({
      async updateReview() {
        return { kind: 'HIDDEN' };
      }
    })).updateReview({ id: 7 }, 42, { rating: 4 }),
    (error) => error.status === 409 && error.code === 'REVIEW_HIDDEN'
  );
  await assert.rejects(
    () => createReviewsService(createRepository({
      async updateReview() {
        return { kind: 'FORBIDDEN' };
      }
    })).updateReview({ id: 7 }, 42, { rating: 4 }),
    (error) => error.status === 403
  );
});

test('public summary only uses repository public aggregate and admin hide uses audit', async () => {
  const service = createReviewsService(createRepository(), { writeAudit() {} });
  assert.deepEqual(await service.getSummary(12), {
    averageRating: 4.5,
    totalReviews: 2,
    ratingDistribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 }
  });
  assert.deepEqual(await service.hideReview(5, 99), { id: '5', status: 'HIDDEN' });
});

test('admin review listing filters by facility and masks anonymous display names', async () => {
  let filters;
  const service = createReviewsService(createRepository({
    async listAdmin(input) {
      filters = input;
      return {
        total: 1,
        rows: [{
          id: 8,
          booking_id: 12,
          user_id: 7,
          court_id: 4,
          facility_name: 'Cơ sở A',
          court_name: 'Sân 1',
          reviewer_name: 'Tên tài khoản',
          is_anonymous: 1,
          rating: 5,
          comment: 'Sân tốt',
          status: 'VISIBLE',
          created_at: '2026-12-10'
        }]
      };
    }
  }));
  const result = await service.listAdmin({
    facility_id: '3',
    court_id: '4',
    rating: '5',
    status: 'VISIBLE',
    page: '2',
    limit: '10'
  });

  assert.deepEqual(filters, {
    facilityId: 3,
    courtId: 4,
    rating: 5,
    status: 'VISIBLE',
    page: 2,
    limit: 10
  });
  assert.equal(result.reviews[0].reviewer_name, 'Người chơi ẩn danh');
  assert.equal(result.reviews[0].is_anonymous, true);
  assert.equal(Object.hasOwn(result.reviews[0], 'email'), false);
  assert.equal(Object.hasOwn(result.reviews[0], 'phone'), false);
  await assert.rejects(
    () => service.listAdmin({ facility_id: '0' }),
    (error) => error.status === 400 && error.code === 'INVALID_ID'
  );
});

test('admin review repository applies facility filtering to count and page queries', async () => {
  const queries = [];
  const repository = createReviewsRepository({
    async execute(sql, values) {
      queries.push({ sql, values });
      if (sql.includes('COUNT(*)')) return [[{ total: 1 }]];
      return [[{
        id: 8,
        booking_id: 12,
        user_id: 7,
        court_id: 4,
        rating: 5,
        comment: 'Sân tốt',
        is_anonymous: 1,
        status: 'VISIBLE',
        created_at: '2026-12-10',
        updated_at: '2026-12-10',
        reviewer_name: 'Người chơi ẩn danh',
        court_name: 'Sân 1',
        facility_name: 'Cơ sở A'
      }]];
    }
  });

  const result = await repository.listAdmin({
    facilityId: 3,
    courtId: 4,
    rating: 5,
    status: 'VISIBLE',
    page: 2,
    limit: 10
  });

  assert.equal(result.total, 1);
  assert.equal(queries.length, 2);
  for (const query of queries) {
    assert.match(query.sql, /c\.facility_id = \?/);
    assert.deepEqual(query.values, [3, 4, 5, 'VISIBLE']);
    assert.doesNotMatch(query.sql, /\b(email|phone|mobile)\b/i);
  }
});
