'use strict';

const { InvalidRequestError } = require('../errors/errors');

/**
 * US18 (Member D): limits on the text a client may send, so nobody can store huge strings.
 * One place for every route: a project or profile name, a task title, and any other text field.
 * The services still check their own rules (for example a comment is at most 2000 characters).
 */
const TEXT_LIMITS = Object.freeze({
  name: 100,
  title: 200,
  default: 5000,
});

/** The whole JSON body may be at most this big (larger bodies get 413). */
const MAX_JSON_BODY = '50kb';

function checkTextLimits(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return;
  Object.entries(body)
    .filter(([, value]) => typeof value === 'string')
    .forEach(([field, value]) => {
      const max = TEXT_LIMITS[field] ?? TEXT_LIMITS.default;
      if (value.length > max) {
        throw new InvalidRequestError(`${field} can be at most ${max} characters`);
      }
    });
}

/** Express middleware form of checkTextLimits. */
function limitTextFields(req, res, next) {
  try {
    checkTextLimits(req.body);
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = { TEXT_LIMITS, MAX_JSON_BODY, checkTextLimits, limitTextFields };