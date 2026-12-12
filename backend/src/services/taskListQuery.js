'use strict';

const { TaskStatus } = require('../domain/enums');
const { InvalidRequestError } = require('../errors/errors');

const PRIORITY_RANK = { HIGH: 0, MEDIUM: 1, LOW: 2 };
const SORTS = ['dueDate', 'priority', 'title'];
const ORDERS = ['asc', 'desc'];

const read = (query, key) => {
  const value = query[key];
  if (Array.isArray(value)) throw new InvalidRequestError(`${key} can only be given once`);
  return value === undefined || value === '' ? undefined : value;
};

const oneOf = (value, allowed, key) => {
  if (value !== undefined && !allowed.includes(value)) {
    throw new InvalidRequestError(`${key} must be one of: ${allowed.join(', ')}`);
  }
  return value;
};

// Unknown values sort last, whatever the direction.
const keyOf = {
  dueDate: (t) => t.dueDate ?? null,
  priority: (t) => (t.priority in PRIORITY_RANK ? PRIORITY_RANK[t.priority] : null),
  title: (t) => (t.title ?? '').toLowerCase(),
};

function applyTaskListQuery(tasks, query = {}) {
  const q = read(query, 'q')?.toString().trim().toLowerCase();
  const status = oneOf(read(query, 'status'), Object.values(TaskStatus), 'status');
  const priority = oneOf(read(query, 'priority'), Object.keys(PRIORITY_RANK), 'priority');
  const sort = oneOf(read(query, 'sort'), SORTS, 'sort');
  const order = oneOf(read(query, 'order'), ORDERS, 'order') ?? 'asc';
  const rawAssignee = read(query, 'assigneeId');
  const assigneeId = rawAssignee === undefined ? undefined : Number(rawAssignee);
  if (assigneeId !== undefined && !Number.isInteger(assigneeId)) {
    throw new InvalidRequestError('assigneeId must be a number');
  }

  const filters = [
    q && ((t) => `${t.title ?? ''} ${t.description ?? ''}`.toLowerCase().includes(q)),
    status && ((t) => t.status === status),
    priority && ((t) => t.priority === priority),
    assigneeId !== undefined && ((t) => t.assigneeId === assigneeId),
  ].filter(Boolean);

  const filtered = tasks.filter((t) => filters.every((keep) => keep(t)));
  if (!sort) return filtered;

  const dir = order === 'desc' ? -1 : 1;
  return [...filtered].sort((a, b) => {
    const x = keyOf[sort](a);
    const y = keyOf[sort](b);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return dir * (typeof x === 'string' ? x.localeCompare(y) : x - y);
  });
}

module.exports = { applyTaskListQuery };