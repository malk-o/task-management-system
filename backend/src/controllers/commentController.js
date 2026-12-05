'use strict';

const express = require('express');
const { requireUserId } = require('../middleware/currentUser');
const { InvalidRequestError } = require('../errors/errors');

/**
 * FR4 and US17 (Member D): comment endpoints, mounted at /api/comments.
 *   GET    /api/comments?taskId=10              -> the task's comments, oldest first
 *   GET    /api/comments/mentionable?taskId=10  -> who can be suggested after "@" (US17)
 *   POST   /api/comments { taskId, body }       -> add a comment (with @mentions)
 *   PATCH  /api/comments/:id { body }           -> edit your own comment (US17)
 *   DELETE /api/comments/:id                    -> delete your own comment (US17)
 * The controller only handles HTTP: the rules and the NFR4 checks live in CommentService.
 */
function createCommentRouter({ commentService }) {
  const router = express.Router();
  router.use(requireUserId);

  const toId = (value, name) => {
    const id = Number(value);
    if (value === undefined || value === null || value === '' || !Number.isInteger(id) || id <= 0) {
      throw new InvalidRequestError(`${name} must be a number`);
    }
    return id;
  };

  router.get('/', (req, res) => {
    res.json(commentService.listComments(toId(req.query.taskId, 'taskId'), req.userId));
  });

  router.get('/mentionable', (req, res) => {
    res.json(commentService.listMentionable(toId(req.query.taskId, 'taskId'), req.userId));
  });

  router.post('/', (req, res) => {
    const { taskId, body } = req.body || {};
    res.status(201).json(commentService.addComment(toId(taskId, 'taskId'), req.userId, body));
  });

  router.patch('/:id', (req, res) => {
    const { body } = req.body || {};
    res.json(commentService.editComment(toId(req.params.id, 'Comment id'), req.userId, body));
  });

  router.delete('/:id', (req, res) => {
    commentService.deleteComment(toId(req.params.id, 'Comment id'), req.userId);
    res.status(204).end();
  });

  return router;
}

module.exports = { createCommentRouter };