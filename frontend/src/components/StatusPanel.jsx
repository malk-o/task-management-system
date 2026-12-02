import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { timeAgo } from '../time.js';
import { Button, LoadingState, useConfirm, useToast } from './ui';

// FR3 / NFR3 (Member C): status buttons that show only the allowed next statuses, plus the audit log.
export const STATUS_LABELS = {
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done',
};

export const label = (status) => STATUS_LABELS[status] || status;

export default function StatusPanel({ task, userId, users, onChanged }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [log, setLog] = useState([]);
  const [logLoading, setLogLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadLog = () =>
    api(`/tasks/${task.id}/status-log`, userId)
      .then(setLog)
      .catch((e) => setError(e.message))
      .finally(() => setLogLoading(false));

  useEffect(() => {
    setError('');
    setLogLoading(true);
    loadLog();
  }, [task.id, task.status, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = async (status) => {
    if (status === 'DONE') {
      const ok = await confirm({
        title: 'Mark this task as Done?',
        message: 'A Done task is locked and cannot be changed again.',
        confirmLabel: 'Mark as Done',
      });
      if (!ok) return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await api(`/tasks/${task.id}/status`, userId, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onChanged(updated);
      toast.success(`Status changed to ${label(status)}.`);
    } catch (e) {
      setError(e.message);
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const nameOf = (id) => users.find((u) => u.id === id)?.name ?? `User ${id}`;

  return (
    <div className="status-panel">
      <p>
        Current status: <span className={`status-pill status-${task.status}`}>{label(task.status)}</span>
      </p>

      {task.allowedTransitions.length === 0 ? (
        <p className="muted">This task is Done; no further changes are allowed.</p>
      ) : (
        <div className="status-actions">
          <span className="muted">Move to:</span>
          {task.allowedTransitions.map((status) => (
            <Button key={status} variant="secondary" loading={busy} onClick={() => move(status)}>
              {label(status)}
            </Button>
          ))}
        </div>
      )}
      {error && <p className="error">{error}</p>}

      <h4>Status history</h4>
      {logLoading ? (
        <LoadingState label="Loading history…" />
      ) : log.length === 0 ? (
        <p className="muted">No status changes yet.</p>
      ) : (
        <ul className="status-log">
          {log.map((entry) => (
            <li key={entry.id}>
              {label(entry.oldStatus)} → {label(entry.newStatus)} by {nameOf(entry.changedBy)}{' '}
              <span className="muted" title={entry.changedAt}>{timeAgo(entry.changedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}