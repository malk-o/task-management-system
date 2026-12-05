'use strict';

const express = require('express');
const { requireUserId } = require('../middleware/currentUser');
const { InvalidRequestError } = require('../errors/errors');

/**
 * US18 (Member D, with Member B): role management, mounted at /api/projects.
 *   PATCH  /api/projects/:id/members/:userId { role }  -> change the member's role (managers only)
 *   DELETE /api/projects/:id/members/:userId           -> remove the member (managers only)
 * The controller only handles HTTP: the rules live in MemberRoleService and the Access Control Service.
 */
function createMemberRoleRouter({ memberRoleService }) {
  const router = express.Router();
  router.use(requireUserId);

  const idOf = (value, name) => {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) {
      throw new InvalidRequestError(`${name} must be a number`);
    }
    return id;
  };

  router.patch('/:id/members/:userId', (req, res) => {
    const role = req.body && req.body.role;
    res.json(memberRoleService.changeRole(
      idOf(req.params.id, 'Project id'), req.userId, idOf(req.params.userId, 'User id'), role,
    ));
  });

  router.delete('/:id/members/:userId', (req, res) => {
    memberRoleService.removeMember(idOf(req.params.id, 'Project id'), req.userId, idOf(req.params.userId, 'User id'));
    res.status(204).end();
  });

  return router;
}

module.exports = { createMemberRoleRouter };