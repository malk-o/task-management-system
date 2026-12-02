'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { toCsv } = require('../../src/util/csv');

/** US16: the report can be exported as CSV, so the CSV writer must be correct and safe to open in a spreadsheet. */
describe('CSV writer (unit)', () => {
  it('US16_csv_writesTheHeaderRowThenOneRowPerRecord', () => {
    const csv = toCsv(['Task', 'Status'], [['Write plan', 'To Do'], ['Fix bug', 'Done']]);

    assert.equal(csv, 'Task,Status\r\nWrite plan,To Do\r\nFix bug,Done\r\n');
  });

  it('US16_csv_quotesCellsThatContainCommasQuotesOrNewlines', () => {
    const csv = toCsv(['Title'], [['Plan, then build'], ['Say "hi"'], ['two\nlines']]);

    assert.equal(csv, 'Title\r\n"Plan, then build"\r\n"Say ""hi"""\r\n"two\nlines"\r\n');
  });

  it('US16_csv_neutralisesSpreadsheetFormulas', () => {
    const csv = toCsv(['Title'], [['=SUM(A1:A9)'], ['+1'], ['-1+2'], ['@cmd']]);

    assert.equal(csv, "Title\r\n'=SUM(A1:A9)\r\n'+1\r\n'-1+2\r\n'@cmd\r\n");
  });

  it('US16_csv_keepsNumbersAsTheyAreAndEmptyCellsEmpty', () => {
    const csv = toCsv(['Id', 'Assignee'], [[7, null], [-3, undefined]]);

    assert.equal(csv, 'Id,Assignee\r\n7,\r\n-3,\r\n');
  });

  it('US16_csv_withNoRecords_writesOnlyTheHeader', () => {
    assert.equal(toCsv(['A', 'B'], []), 'A,B\r\n');
  });
});