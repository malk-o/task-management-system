import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import StatusPanel, { label } from '../components/StatusPanel.jsx';
import CommentsSection from '../components/CommentsSection.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import { EmptyState, ErrorState, FormField, LoadingState } from '../components/ui';

// Members C and D. Member C: the status panel (FR3, NFR3) and the loading, empty and error states.
// Member D: the comments (FR4, NFR4). The board and the dashboard link here with /tasks?task=<id>.
export default function TaskDetailsPage({ userId }) {
  const [params] = useSearchParams();
  const wanted = Number(params.get('task')) || null;

  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedId, setSelectedId] = useState(wanted);
  const [error, setError] = useState('');
  const [state, setState] = useState('loading');

  const load = useCallback(() => {
    setState('loading');
    Promise.all([api('/tasks', userId), api('/users', userId)])
      .then(([taskList, userList]) => {
        setTasks(taskList);
        setUsers(userList);
        setSelectedId((current) => {
          const keep = taskList.some((t) => t.id === current) ? current : null;
          return keep ?? taskList[0]?.id ?? null;
        });
        setState('ready');
      })
      .catch((e) => { setError(e.message); setState('error'); });
  }, [userId]);

  useEffect(load, [load]);

  useEffect(() => { if (wanted) setSelectedId(wanted); }, [wanted]);

  const task = tasks.find((t) => t.id === selectedId);

  const replaceTask = (updated) =>
    setTasks((list) => list.map((t) => (t.id === updated.id ? updated : t)));

  return (
    <section>
      <h2>Task Details</h2>
      <p className="subtitle">Pick a task, move it through the workflow and see its history.</p>

      {state === 'loading' && <LoadingState label="Loading tasks…" />}
      {state === 'error' && <ErrorState message={error} onRetry={load} />}
      {state === 'ready' && tasks.length === 0 && (
        <EmptyState title="No tasks yet">Tasks of your projects will show up here once they are created.</EmptyState>
      )}

      {state === 'ready' && tasks.length > 0 && (
        <div className="task-picker">
          <FormField label="Task">
            {(field) => (
              <SearchSelect
                {...field}
                options={tasks.map((t) => ({ value: t.id, label: `#${t.id} ${t.title} (${label(t.status)})` }))}
                value={selectedId}
                onChange={setSelectedId}
                placeholder="Type to search tasks…"
              />
            )}
          </FormField>
        </div>
      )}

      {state === 'ready' && task && (
        <StatusPanel task={task} userId={userId} users={users} onChanged={replaceTask} />
      )}

      {state === 'ready' && task && <CommentsSection taskId={task.id} userId={userId} />}
    </section>
  );
}
