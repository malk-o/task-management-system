import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import { label } from '../components/StatusPanel.jsx';
import { Button, EmptyState, ErrorState, FormField, LoadingState, useConfirm, useToast } from '../components/ui';

// US15 (Member C): Kanban board. One column per status. A card can only move to the statuses the
// backend lists in task.allowedTransitions (the State pattern), so an invalid move is never offered.
const COLUMNS = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];

const isLate = (task) => task.status !== 'DONE' && task.dueDate && new Date(task.dueDate) < new Date();

export default function BoardPage({ userId }) {
  const { user } = useAuth();
  const memberships = user?.memberships || [];
  const toast = useToast();
  const confirm = useConfirm();

  const [projectId, setProjectId] = useState(memberships[0]?.projectId ?? null);
  const [tasks, setTasks] = useState([]);
  const [state, setState] = useState('loading'); // loading | ready | error
  const [error, setError] = useState('');
  const [movingId, setMovingId] = useState(null);

  const load = useCallback(() => {
    if (projectId === null) return;
    setState('loading');
    api(`/tasks?projectId=${projectId}`, userId)
      .then((list) => { setTasks(list); setState('ready'); })
      .catch((e) => { setError(e.message); setState('error'); });
  }, [projectId, userId]);

  useEffect(load, [load]);

  const move = async (task, status) => {
    if (status === 'DONE') {
      const ok = await confirm({
        title: 'Mark this task as Done?',
        message: `"${task.title}" will be locked. A Done task cannot be changed again.`,
        confirmLabel: 'Mark as Done',
      });
      if (!ok) return;
    }
    setMovingId(task.id);
    try {
      const updated = await api(`/tasks/${task.id}/status`, userId, { method: 'PATCH', body: JSON.stringify({ status }) });
      setTasks((list) => list.map((t) => (t.id === updated.id ? updated : t)));
      toast.success(`Moved to ${label(status)}.`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setMovingId(null);
    }
  };

  if (memberships.length === 0) {
    return (
      <section>
        <h2>Task Board</h2>
        <EmptyState title="You are not in a project yet">Ask a project manager to add you. Your tasks will show up here.</EmptyState>
      </section>
    );
  }

  return (
    <section>
      <h2>Task Board</h2>
      <p className="subtitle">Move cards through the workflow. Only valid next steps are offered.</p>

      {state !== 'error' && (
        <div className="page-head">
          <FormField label="Project">
            {(field) => (
              <SearchSelect
                {...field}
                options={memberships.map((m) => ({ value: m.projectId, label: m.projectName }))}
                value={projectId}
                onChange={setProjectId}
              />
            )}
          </FormField>
        </div>
      )}

      {state === 'loading' && <LoadingState label="Loading the board…" />}
      {state === 'error' && <ErrorState message={error} onRetry={load} />}
      {state === 'ready' && tasks.length === 0 && (
        <EmptyState title="No tasks in this project yet">Create a task on the Projects &amp; Tasks page and it will appear in To Do.</EmptyState>
      )}

      {state === 'ready' && tasks.length > 0 && (
        <div className="board">
          {COLUMNS.map((status) => {
            const cards = tasks.filter((t) => t.status === status);
            return (
              <div key={status} className="board-column" role="group" aria-label={label(status)}>
                <h3>{label(status)} <span className="board-count">{cards.length}</span></h3>
                {cards.length === 0 ? <p className="board-empty">Nothing here.</p> : (
                  <ul className="board-cards">
                    {cards.map((task) => (
                      <li key={task.id} className="board-card">
                        <Link className="card-title" to={`/tasks?task=${task.id}`}>{task.title}</Link>
                        <p className="card-meta">
                          {task.dueDate ? `Due ${new Date(task.dueDate).toLocaleDateString('en-GB')}` : 'No due date'}
                          {isLate(task) && <> · <span className="late">Overdue</span></>}
                        </p>
                        {task.allowedTransitions.length > 0 && (
                          <div className="card-moves">
                            {task.allowedTransitions.map((next) => (
                              <Button key={next} variant="secondary" loading={movingId === task.id} onClick={() => move(task, next)}>
                                {`Move to ${label(next)}`}
                              </Button>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}