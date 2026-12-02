'use strict';

/**
 * US16 (Member C): a small CSV writer for the report export.
 * - Cells with a comma, a quote or a line break are wrapped in quotes (quotes are doubled), as RFC 4180 says.
 * - A text cell that starts with = + - @ would be run as a formula by Excel, so it gets a leading apostrophe.
 *   Task titles are typed by users, so this keeps an exported file from running anything on the manager's computer.
 * - Numbers are written as they are, empty cells stay empty, and lines end with CRLF.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  let text = String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(headers, rows) {
  return [headers, ...rows].map((row) => `${row.map(cell).join(',')}\r\n`).join('');
}

module.exports = { toCsv };