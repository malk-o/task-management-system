'use strict';

const { TaskStatus } = require('../domain/enums');

const iso = (value) => {
  if (value === undefined || value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
};

const toTask = (row) => (row
  ? {
    id: row.id,
    title: row.title,
    description: row.description,
    priority: row.priority,
    dueDate: row.due_date,
    status: row.status,
    projectId: row.project_id,
    assigneeId: row.assignee_id,
    dueSoonNotified: row.due_soon_notified === 1,
    createdAt: row.created_at,
    ruleId: row.rule_id,
    occurrenceDate: row.occurrence_date,
  }
  : null);

/**
 * Shared base repository. Member B owns it (FR2); Member A adds recurrence columns.
 * save() inserts when the task has no id and updates when it has one.
 */
function createTaskRepository(db) {
  function insert(task) {
    const createdAt = iso(task.createdAt) ?? new Date().toISOString();
    const result = db.prepare(
      `INSERT INTO tasks (title, description, priority, due_date, status, project_id,
                          assignee_id, due_soon_notified, created_at, rule_id, occurrence_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      task.title,
      task.description ?? null,
      task.priority ?? null,
      iso(task.dueDate),
      task.status ?? TaskStatus.TODO,
      task.projectId,
      task.assigneeId ?? null,
      task.dueSoonNotified ? 1 : 0,
      createdAt,
      task.ruleId ?? null,
      task.occurrenceDate ?? null,
    );
    return toTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(Number(result.lastInsertRowid)));
  }

  function update(task) {
    db.prepare(
      `UPDATE tasks SET title = ?, description = ?, priority = ?, due_date = ?, status = ?,
                        project_id = ?, assignee_id = ?, due_soon_notified = ?
       WHERE id = ?`,
    ).run(
      task.title,
      task.description ?? null,
      task.priority,
      iso(task.dueDate),
      task.status,
      task.projectId,
      task.assigneeId ?? null,
      task.dueSoonNotified ? 1 : 0,
      task.id,
    );
    return toTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(task.id));
  }

  return {
    save(task) {
      return task.id ? update(task) : insert(task);
    },
    findById(id) {
      return toTask(db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(id));
    },
    findAll() {
      return db.prepare('SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY id').all().map(toTask);
    },
    findByProjectId(projectId) {
      return db.prepare('SELECT * FROM tasks WHERE project_id = ? AND deleted_at IS NULL ORDER BY id').all(projectId).map(toTask);
    },
    /** US15 (Member C): every task of the projects the user belongs to. Feeds the task list and the board. */
    findByMemberUserId(userId) {
      return db.prepare(
        `SELECT t.* FROM tasks t
         JOIN project_members m ON m.project_id = t.project_id
         WHERE m.user_id = ? AND t.deleted_at IS NULL ORDER BY t.id`,
      ).all(userId).map(toTask);
    },
    /** US15 (Member C): tasks assigned to the user, only in projects the user is still a member of. Feeds the dashboard. */
    findAssignedTo(userId) {
      return db.prepare(
        `SELECT t.* FROM tasks t
         JOIN project_members m ON m.project_id = t.project_id AND m.user_id = ?
         WHERE t.assignee_id = ? AND t.deleted_at IS NULL ORDER BY t.id`,
      ).all(userId, userId).map(toTask);
    },
    /** US18 (Member D): a removed member's tasks in the project lose their assignee. */
    unassignUserInProject(projectId, userId) {
      db.prepare('UPDATE tasks SET assignee_id = NULL WHERE project_id = ? AND assignee_id = ?').run(projectId, userId);
    },
    /** US13: a deleted task is hidden, not removed, so the status log, comments and notifications stay valid. */
    softDelete(id) {
      db.prepare('UPDATE tasks SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), id);
    },
    /** Detaches a rule's generated tasks so the rule can be deleted while the tasks stay. */
    clearRuleId(ruleId) {
      db.prepare('UPDATE tasks SET rule_id = NULL, occurrence_date = NULL WHERE rule_id = ?').run(ruleId);
    },
    findByRuleAndOccurrenceDate(ruleId, occurrenceDate) {
      return toTask(db.prepare(
        'SELECT * FROM tasks WHERE rule_id = ? AND occurrence_date = ?',
      ).get(ruleId, occurrenceDate));
    },
    /**
     * FR5: tasks due between `from` and `to` (ISO strings), not yet notified,
     * with an assignee, and not in the excluded status (Done).
     */
    findDueSoonCandidates(excludedStatus, from, to) {
      return db.prepare(
        `SELECT * FROM tasks
         WHERE deleted_at IS NULL AND status <> ? AND due_soon_notified = 0 AND assignee_id IS NOT NULL
           AND due_date BETWEEN ? AND ?
         ORDER BY due_date`,
      ).all(excludedStatus, from, to).map(toTask);
    },
  };
}

module.exports = { createTaskRepository };