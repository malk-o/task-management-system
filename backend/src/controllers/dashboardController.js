'use strict';

const express = require('express');
const { requireUserId } = require('../middleware/currentUser');

/** US15 (Member C): GET /api/dashboard, the home dashboard of the signed-in user. HTTP only. */
function createDashboardRouter({ dashboardService }) {
  const router = express.Router();
  router.use(requireUserId);

  router.get('/', (req, res) => {
    res.json(dashboardService.getDashboard(req.userId));
  });

  return router;
}

module.exports = { createDashboardRouter };