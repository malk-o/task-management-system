'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer, testData } = require('../helpers/testContainer');

/** US15: the queries behind the board and the dashboard, on a real in-memory database. */
describe('Task queries for the board and dashboard (integration)', () => {
  let c;
  let sara;
  let omar;
  let outsider;
  let demo;
  let other;

  beforeEach(() => {
    c = buildTestContainer();
    const data = testData(c);
    sara = data.user('Sara');
    omar = data.user('Omar');
    outsider = data.user('Nour');
    demo = data.project('Demo');
    other = data.project('Other');
    data.member(demo, sara, 'MEMBER');
    data.member(demo, omar, 'MEMBER');
    data.member(other, omar, 'MEMBER');
    data.task({ project: demo, assignee: sara, title: 'Sara in demo' });
    data.task({ project: demo, assignee: omar, title: 'Omar in demo' });
    data.task({ project: other, assignee: omar, title: 'Omar in other' });
    data.task({ project: other, assignee: outsider, title: 'Assigned to a non-member' });
  });

  it('US15_findByMemberUserId_returnsTheTasksOfEveryProjectTheUserBelongsTo', () => {
    const titles = (id) => c.taskRepository.findByMemberUserId(id).map((t) => t.title);

    assert.deepEqual(titles(sara.id), ['Sara in demo', 'Omar in demo']);
    assert.deepEqual(titles(omar.id), ['Sara in demo', 'Omar in demo', 'Omar in other', 'Assigned to a non-member']);
  });

  it('US15_findByMemberUserId_forAUserInNoProject_returnsNothing', () => {
    assert.deepEqual(c.taskRepository.findByMemberUserId(outsider.id), []);
  });

  it('US15_findAssignedTo_returnsOnlyTheUsersOwnTasks', () => {
    const titles = (id) => c.taskRepository.findAssignedTo(id).map((t) => t.title);

    assert.deepEqual(titles(sara.id), ['Sara in demo']);
    assert.deepEqual(titles(omar.id), ['Omar in demo', 'Omar in other']);
  });

  it('US15_findAssignedTo_skipsProjectsTheUserIsNotAMemberOf', () => {
    assert.deepEqual(c.taskRepository.findAssignedTo(outsider.id), []);
  });
});