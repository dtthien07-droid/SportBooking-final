'use strict';

const express = require('express');

function createReviewsRouter({ reviewsService, requireAuth, requireAdmin }) {
  const router = express.Router();

  router.get('/courts/:id/reviews/summary', async (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json(await reviewsService.getSummary(request.params.id));
  });

  router.get('/courts/:id/reviews', async (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json(await reviewsService.listPublic(request.params.id, request.query));
  });

  router.get('/bookings/:id/reviews', requireAuth, async (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json(await reviewsService.getOwnReview(request.auth.user, request.params.id));
  });

  router.post('/bookings/:id/reviews', requireAuth, async (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.status(201).json(await reviewsService.createReview(
      request.auth.user,
      request.params.id,
      request.body
    ));
  });

  router.put('/bookings/:id/reviews', requireAuth, async (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json(await reviewsService.updateReview(
      request.auth.user,
      request.params.id,
      request.body
    ));
  });

  router.get('/admin/reviews', requireAuth, requireAdmin, async (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json(await reviewsService.listAdmin(request.query));
  });

  router.patch('/admin/reviews/:id/hide', requireAuth, requireAdmin, async (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json(await reviewsService.hideReview(request.params.id, request.auth.user.id));
  });

  return router;
}

module.exports = { createReviewsRouter };
