'use strict';

const express = require('express');
const { extractBearerToken } = require('./authMiddleware');
const { PayloadTooLargeError } = require('./authErrors');
const { InvalidRequestError } = require('../errors/errors');

/**
 * POST /api/auth/register   create an account and sign in
 * POST /api/auth/login      sign in
 * POST /api/auth/logout     sign out (ends the session)
 * GET  /api/auth/me         who am I, and my role in each project
 * PATCH /api/auth/profile          change my name
 * POST /api/auth/change-password   change my password (ends my other sessions)
 * POST /api/auth/sign-out-others   sign out of all other devices
 * PUT/GET/DELETE /api/auth/avatar  my profile picture (PNG, JPEG or WebP, up to 1 MB)
 * The controller only handles HTTP; the rules live in authService.
 */
function createAuthRouter({ authService, requireAuthenticated, demoPassword }) {
  const router = express.Router();

  router.post('/register', (req, res) => {
    res.status(201).json(authService.register(req.body || {}));
  });

  router.post('/login', (req, res) => {
    res.json(authService.login(req.body || {}));
  });

  router.post('/logout', requireAuthenticated, (req, res) => {
    authService.logout(extractBearerToken(req));
    res.status(204).end();
  });

  router.get('/me', requireAuthenticated, (req, res) => {
    res.json(authService.me(req.userId));
  });

  router.patch('/profile', requireAuthenticated, (req, res) => {
    res.json(authService.updateProfile(req.userId, req.body || {}));
  });

  router.post('/change-password', requireAuthenticated, (req, res) => {
    res.json(authService.changePassword(req.userId, req.body || {}, extractBearerToken(req)));
  });

  router.post('/sign-out-others', requireAuthenticated, (req, res) => {
    res.json(authService.signOutOtherSessions(req.userId, extractBearerToken(req)));
  });

  // The picture is sent as the raw file (Content-Type image/png, image/jpeg or image/webp).
  const rawImage = express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '1mb' });
  const imageParser = (req, res, next) => rawImage(req, res, (error) => {
    if (error && error.type === 'entity.too.large') {
      return next(new PayloadTooLargeError('The picture must be 1 MB or smaller'));
    }
    return next(error);
  });

  router.put('/avatar', requireAuthenticated, imageParser, (req, res) => {
    if (!Buffer.isBuffer(req.body)) {
      throw new InvalidRequestError('Send a PNG, JPEG or WebP picture');
    }
    res.json(authService.setAvatar(req.userId, req.body));
  });

  router.get('/avatar', requireAuthenticated, (req, res) => {
    const avatar = authService.getAvatar(req.userId);
    if (!avatar) return res.status(404).json({ message: 'No profile picture' });
    res.set('Content-Type', avatar.contentType);
    res.set('Cache-Control', 'private, no-cache');
    return res.send(avatar.data);
  });

  router.delete('/avatar', requireAuthenticated, (req, res) => {
    authService.removeAvatar(req.userId);
    res.status(204).end();
  });

  // Beta only: lists the seeded demo accounts so the login page can offer quick-fill buttons.
  // It is empty (404) unless the server was started with demo data.
  router.get('/demo-accounts', (req, res) => {
    const accounts = authService.getDemoAccounts();
    if (accounts.length === 0) return res.status(404).json({ message: 'No demo accounts' });
    return res.json({ password: demoPassword, accounts });
  });

  return router;
}

module.exports = { createAuthRouter };
