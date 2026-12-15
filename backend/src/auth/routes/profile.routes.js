'use strict';

const express = require('express');

function createProfileRouter({ profileService, requireAuth }) {
  const router = express.Router();

  router.get('/me', requireAuth, (request, response) => {
    response.json({ user: request.auth.user });
  });

  router.patch('/me', requireAuth, async (request, response) => {
    const user = await profileService.updateProfile(request.auth.user.id, request.body);
    response.json({ user });
  });

  router.post(
    '/me/avatar',
    requireAuth,
    express.raw({ type: () => true, limit: '5mb' }),
    async (request, response) => {
      const user = await profileService.uploadAvatar(request.auth.user.id, {
        contentType: request.get('content-type'),
        bytes: request.body
      });
      response.json({ user });
    }
  );

  router.delete('/me/avatar', requireAuth, async (request, response) => {
    const user = await profileService.deleteAvatar(request.auth.user.id);
    response.json({ user });
  });

  router.patch('/me/password', requireAuth, async (request, response) => {
    await profileService.changePassword(request.auth.user.id, request.body);
    response.status(204).end();
  });

  return router;
}

module.exports = createProfileRouter;
