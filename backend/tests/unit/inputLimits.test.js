'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { checkTextLimits, TEXT_LIMITS } = require('../../src/security/inputLimits');
const { InvalidRequestError } = require('../../src/errors/errors');

/**
 * US18 (Member D): input limits. Boundary value analysis on the limits of the text fields:
 * at the limit is accepted, one character more is rejected.
 */
describe('US18 Input limits (unit, boundary values)', () => {
  const cases = [
    ['name', TEXT_LIMITS.name],
    ['title', TEXT_LIMITS.title],
    ['description', TEXT_LIMITS.default],
  ];

  cases.forEach(([field, max]) => {
    it(`US18_${field}_atTheLimitOf${max}_isAccepted`, () => {
      assert.doesNotThrow(() => checkTextLimits({ [field]: 'a'.repeat(max) }));
    });

    it(`US18_${field}_oneOverTheLimit_isRejected`, () => {
      assert.throws(() => checkTextLimits({ [field]: 'a'.repeat(max + 1) }), {
        name: InvalidRequestError.name, message: new RegExp(`${field} can be at most ${max}`),
      });
    });
  });

  it('US18_numbersArraysAndMissingBodies_areIgnored', () => {
    assert.doesNotThrow(() => checkTextLimits({ projectId: 1, daysOfWeek: [1, 2] }));
    assert.doesNotThrow(() => checkTextLimits(undefined));
    assert.doesNotThrow(() => checkTextLimits('plain text body'));
  });
});