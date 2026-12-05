'use strict';

/**
 * US18 (Member D): safe HTTP headers on every API response (written by hand, no extra library).
 *   nosniff          -> the browser never guesses a different content type
 *   frame DENY / CSP -> the API cannot be embedded in another site or run scripts
 *   no-referrer      -> addresses are not leaked to other sites
 *   no-store         -> private project data is not kept in shared caches
 */
const HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
});

function securityHeaders(req, res, next) {
  Object.entries(HEADERS).forEach(([name, value]) => res.setHeader(name, value));
  next();
}

module.exports = { securityHeaders, HEADERS };