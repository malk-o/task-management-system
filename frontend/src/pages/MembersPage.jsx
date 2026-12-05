import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import SearchSelect from '../components/SearchSelect.jsx';
import {
  Button, EmptyState, ErrorState, FormField, LoadingState, useConfirm, useToast,
} from '../components/ui';

// US18 (Member D, with Member B): the managers of a project change roles and remove members here.
// Members see the same list read-only. Every rule is enforced again by the backend (Access Control Service),
// so this page only hides buttons; it is never the thing that keeps people out.
const ROLE_LABELS = { MANAGER: 'Manager', MEMBER: 'Member' };

function MemberRow({ member, isMe, canManage, busy, onRole, onRemove }) {
  const name = `${member.name}${isMe ? ' (you)' : ''}`;
  return (
    <tr>
      <td>{name}</td>
      <td>
        {canManage ? (
          <select
            aria-label={`Role of ${member.name}`}
            value={member.role}
            disabled={busy}
            onChange={(event) => onRole(member, event.target.value)}
          >
            <option value="MANAGER">Manager</option>
            <option value="MEMBER">Member</option>
          </select>
        ) : (
          <span className={`role-badge role-${member.role.toLowerCase()}`}>{ROLE_LABELS[member.role]}</span>
        )}
      </td>
      {canManage && (
        <td>
          <Button variant="danger" disabled={busy} onClick={() => onRemove(member)} aria-label={`Remove ${member.name}`}>
            Remove
          </Button>
        </td>
      )}
    </tr>
  );
}

export default function MembersPage({ userId }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [projects, setProjects] = useState([]);
  const [listState, setListState] = useState('loading');
  const [listError, setListError] = useState('');
  const [projectId, setProjectId] = useState(null);
  const [details, setDetails] = useState(null);
  const [detailState, setDetailState] = useState('idle');
  const [detailError, setDetailError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadProjects = useCallback(() => {
    setListState('loading');
    api('/projects', userId)
      .then((list) => { setProjects(list); setListState('ready'); })
      .catch((e) => { setListError(e.message); setListState('error'); });
  }, [userId]);

  const loadDetails = useCallback((id, { quiet = false } = {}) => {
    if (!id) return;
    if (!quiet) setDetailState('loading');
    api(`/projects/${id}`, userId)
      .then((project) => { setDetails(project); setDetailState('ready'); })
      .catch((e) => { setDetailError(e.message); setDetailState('error'); });
  }, [userId]);

  useEffect(loadProjects, [loadProjects]);
  useEffect(() => loadDetails(projectId), [projectId, loadDetails]);

  const me = details?.members.find((m) => m.userId === userId);
  const canManage = me?.role === 'MANAGER';

  const changeRole = async (member, role) => {
    setBusy(true);
    try {
      await api(`/projects/${projectId}/members/${member.userId}`, userId, {
        method: 'PATCH', body: JSON.stringify({ role }),
      });
      toast.success(`${member.name} is now a ${ROLE_LABELS[role].toLowerCase()}.`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
      loadDetails(projectId, { quiet: true }); // shows the real roles, also after a refused change
    }
  };

  const remove = async (member) => {
    const ok = await confirm({
      title: `Remove ${member.name} from the project?`,
      message: 'They lose access to the project, and their tasks in it become unassigned.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/projects/${projectId}/members/${member.userId}`, userId, { method: 'DELETE' });
      toast.success(`${member.name} was removed from the project.`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
      loadDetails(projectId, { quiet: true });
    }
  };

  return (
    <section>
      <h2>Members &amp; Roles</h2>
      <p className="subtitle">See who is in a project. Managers can change roles and remove members.</p>

      {listState === 'loading' && <LoadingState label="Loading projects…" />}
      {listState === 'error' && <ErrorState message={listError} onRetry={loadProjects} />}
      {listState === 'ready' && projects.length === 0 && (
        <EmptyState title="You are not in any project yet">
          When a manager adds you to a project, its members will show up here.
        </EmptyState>
      )}

      {listState === 'ready' && projects.length > 0 && (
        <div className="task-picker">
          <FormField label="Project">
            {(field) => (
              <SearchSelect
                {...field}
                options={projects.map((p) => ({ value: p.id, label: p.name }))}
                value={projectId}
                onChange={setProjectId}
                placeholder="Type to search projects…"
              />
            )}
          </FormField>
        </div>
      )}

      {listState === 'ready' && projects.length > 0 && !projectId && (
        <p className="muted">Choose a project to see its members.</p>
      )}
      {detailState === 'loading' && <LoadingState label="Loading members…" />}
      {detailState === 'error' && <ErrorState message={detailError} onRetry={() => loadDetails(projectId)} />}

      {detailState === 'ready' && details && (
        <div className="members-panel">
          {!canManage && <p className="notice" role="note">Only managers can change roles.</p>}
          <div className="table-scroll">
            <table className="report-table members-table">
              <caption className="visually-hidden">Members of {details.name}</caption>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Role</th>
                  {canManage && <th scope="col"><span className="visually-hidden">Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {details.members.map((member) => (
                  <MemberRow
                    key={member.userId}
                    member={member}
                    isMe={member.userId === userId}
                    canManage={canManage}
                    busy={busy}
                    onRole={changeRole}
                    onRemove={remove}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}