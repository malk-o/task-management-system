'use strict';

const toRule = (row) => (row
  ? {
    id: row.id,
    templateTaskId: row.template_task_id,
    frequency: row.frequency,
    daysOfWeek: row.days_of_week ? JSON.parse(row.days_of_week) : null,
    dayOfMonth: row.day_of_month,
    endDate: row.end_date,
    createdAt: row.created_at,
    intervalCount: row.interval_count,
    startDate: row.start_date,
    paused: row.paused === 1,
    processedThrough: row.processed_through,
  }
  : null);

/** FR1 (Member A). All SQL for recurrence rules lives here. */
function createRecurrenceRuleRepository(db) {
  return {
    save(rule) {
      const result = db.prepare(
        `INSERT INTO recurrence_rules
           (template_task_id, frequency, days_of_week, day_of_month, end_date, created_at,
            interval_count, start_date, paused, processed_through)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        rule.templateTaskId,
        rule.frequency,
        rule.daysOfWeek ? JSON.stringify(rule.daysOfWeek) : null,
        rule.dayOfMonth ?? null,
        rule.endDate ?? null,
        rule.createdAt ?? new Date().toISOString(),
        rule.intervalCount ?? 1,
        rule.startDate ?? null,
        rule.paused ? 1 : 0,
        rule.processedThrough ?? null,
      );
      return this.findById(Number(result.lastInsertRowid));
    },
    /** Saves every editable field of an existing rule (the template task never changes). */
    update(rule) {
      db.prepare(
        `UPDATE recurrence_rules
            SET frequency = ?, days_of_week = ?, day_of_month = ?, end_date = ?,
                interval_count = ?, start_date = ?, paused = ?, processed_through = ?
          WHERE id = ?`,
      ).run(
        rule.frequency,
        rule.daysOfWeek ? JSON.stringify(rule.daysOfWeek) : null,
        rule.dayOfMonth ?? null,
        rule.endDate ?? null,
        rule.intervalCount ?? 1,
        rule.startDate ?? null,
        rule.paused ? 1 : 0,
        rule.processedThrough ?? null,
        rule.id,
      );
      return this.findById(rule.id);
    },
    delete(id) {
      db.prepare('DELETE FROM recurrence_rules WHERE id = ?').run(id);
    },
    findById(id) {
      return toRule(db.prepare('SELECT * FROM recurrence_rules WHERE id = ?').get(id));
    },
    findAll() {
      return db.prepare('SELECT * FROM recurrence_rules ORDER BY id').all().map(toRule);
    },
  };
}

module.exports = { createRecurrenceRuleRepository };
