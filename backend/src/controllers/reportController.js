'use strict';

const express = require('express');
const { requireUserId } = require('../middleware/currentUser');
const { InvalidRequestError } = require('../errors/errors');

/**
 * FR3 / US6 and US16 (Member C):
 *   GET /api/reports/:projectId?from=YYYY-MM-DD&to=YYYY-MM-DD    the report, optionally for a date range
 *   GET /api/reports/:projectId/export.csv?from=...&to=...       the same tasks as a CSV file
 * Managers only (checked in ReportService). The controller only handles HTTP.
 */
function createReportRouter({ reportService }) {
  const router = express.Router();
  router.use(requireUserId);

  const projectIdOf = (req) => {
    const projectId = Number(req.params.projectId);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      throw new InvalidRequestError('Project id must be a number');
    }
    return projectId;
  };

  // ?from=a&from=b arrives as an array: reject it instead of guessing which one was meant
  const rangeOf = (req) => {
    const read = (name) => {
      const value = req.query[name];
      if (value !== undefined && typeof value !== 'string') {
        throw new InvalidRequestError(`Send ${name} only once`);
      }
      return value;
    };
    return { from: read('from'), to: read('to') };
  };

  router.get('/:projectId', (req, res) => {
    res.json(reportService.getProjectReport(projectIdOf(req), req.userId, rangeOf(req)));
  });

  router.get('/:projectId/export.csv', (req, res) => {
    const { filename, csv } = reportService.exportProjectReportCsv(projectIdOf(req), req.userId, rangeOf(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(`\uFEFF${csv}`); // the byte-order mark makes Excel read names in any language correctly
  });

  return router;
}

module.exports = { createReportRouter };