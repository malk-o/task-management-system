'use strict';

const express = require('express');
const { requireUserId } = require('../middleware/currentUser');
const { InvalidRequestError } = require('../errors/errors');

/**
 * FR1 (Member A). The controller only handles HTTP: the rules of what a valid recurrence rule
 * is live in RecurrenceService.
 */
function createRecurrenceRouter({
  recurrenceService, clock = { now: () => new Date() },
}) {
  const router = express.Router();
  router.use(requireUserId);

  const ruleId = (req) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new InvalidRequestError('The rule id must be a positive whole number');
    }
    return id;
  };

  router.get('/', (req, res) => {
    res.json(recurrenceService.listRules(req.userId));
  });

  router.post('/', (req, res) => {
    res.status(201).json(recurrenceService.createRule(req.userId, req.body));
  });

  // Creates today's occurrences (and any missed ones) now instead of waiting for the scheduler.
  router.post('/run-now', (req, res) => {
    const today = clock.now().toISOString().slice(0, 10);
    const created = recurrenceService.catchUpFor(req.userId, today);
    res.json({ date: today, created });
  });

  // US11: edit, pause, resume and delete a rule.
  router.patch('/:id', (req, res) => {
    res.json(recurrenceService.updateRule(req.userId, ruleId(req), req.body ?? {}));
  });

  router.post('/:id/pause', (req, res) => {
    res.json(recurrenceService.pauseRule(req.userId, ruleId(req)));
  });

  router.post('/:id/resume', (req, res) => {
    res.json(recurrenceService.resumeRule(req.userId, ruleId(req)));
  });

  router.delete('/:id', (req, res) => {
    recurrenceService.deleteRule(req.userId, ruleId(req));
    res.status(204).end();
  });

  return router;
}

module.exports = { createRecurrenceRouter };
