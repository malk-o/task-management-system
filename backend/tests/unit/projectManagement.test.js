'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { createProjectService } = require('../../src/services/projectService');
const { NotFoundError, InvalidRequestError } = require('../../src/errors/errors');

describe('US13 Rename and archive a project (unit)', () => {
  let service;
  let updates;
  let state;

  beforeEach(() => {
    updates = [];
    state = { denyManager: false };
    const projects = new Map([[1, { id: 1, name: 'Demo', timeZone: 'Africa/Cairo', archived: false }]]);
    service = createProjectService({
      projectRepository: {
        findById: (id) => projects.get(id) ?? null,
        update: (p) => { updates.push(p); projects.set(p.id, p); return p; },
        save: (p) => p,
      },
      projectMemberRepository: { save: () => {}, existsByProjectIdAndUserId: () => false, findByProjectId: () => [] },
      userRepository: { findById: () => ({ id: 1, name: 'U' }) },
      accessControlService: {
        requireManager: () => { if (state.denyManager) throw new Error('forbidden'); },
        requireMember: () => {},
      },
      runInTransaction: (work) => work(),
    });
  });

  it('US13_renameProject_trimsTheNameAndSavesIt', () => {
    const p = service.renameProject(1, 1, '  Website redesign  ');
    assert.equal(p.name, 'Website redesign');
    assert.equal(updates.length, 1);
  });

  it('US13_renameProject_emptyName_isRejected', () => {
    assert.throws(() => service.renameProject(1, 1, '   '), InvalidRequestError);
    assert.equal(updates.length, 0);
  });

  it('US13_renameProject_byANonManager_isForbidden', () => {
    state.denyManager = true;
    assert.throws(() => service.renameProject(1, 2, 'X'), /forbidden/);
    assert.equal(updates.length, 0);
  });

  it('US13_renameProject_unknownProject_isNotFound', () => {
    assert.throws(() => service.renameProject(42, 1, 'X'), NotFoundError);
  });

  it('US13_archiveProject_marksItArchived', () => {
    assert.equal(service.setArchived(1, 1, true).archived, true);
  });

  it('US13_unarchiveProject_marksItActiveAgain', () => {
    service.setArchived(1, 1, true);
    assert.equal(service.setArchived(1, 1, false).archived, false);
  });

  it('US13_archiveProject_byANonManager_isForbidden', () => {
    state.denyManager = true;
    assert.throws(() => service.setArchived(1, 2, true), /forbidden/);
    assert.equal(updates.length, 0);
  });

  it('US13_archiveProject_withANonBooleanValue_isRejected', () => {
    assert.throws(() => service.setArchived(1, 1, 'yes'), InvalidRequestError);
  });

  it('US13_archiveProject_unknownProject_isNotFound', () => {
    assert.throws(() => service.setArchived(42, 1, true), NotFoundError);
  });
});