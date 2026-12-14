'use strict';

const express = require('express');

function createFacilitiesRouter({ facilitiesService, requireAuth }) {
  const router = express.Router();

  router.get('/facilities', requireAuth, async (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json(await facilitiesService.listFacilities(request.query));
  });

  router.get('/facilities/:id', requireAuth, async (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json(await facilitiesService.getFacility(request.params.id));
  });

  router.get('/courts/:id/time-slots', requireAuth, async (request, response) => {
    response.set('Cache-Control', 'no-store');
    response.json(await facilitiesService.getCourtTimeSlots(
      request.params.id,
      request.query.date,
      request.auth.user.id
    ));
  });

  return router;
}

module.exports = createFacilitiesRouter;
