import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { label } from '../components/StatusPanel.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/ui';

// US15 (Member C): home dashboard. My open tasks, what is overdue, what is due in the next 3 days.
function TaskList({ tasks, empty }) {
  if (tasks.length === 0) return <p className="muted">{empty}</p>;
  return (
    <ul className="dash-list">
      {tasks.map((t) => (
        <li key={t.id}>
          <Link to={`/tasks?task=${t.id}`}>{t.title}</Link>
          <span className="muted">
            {t.projectName} · {label(t.status)} · {t.dueDate ? `due ${new Date(t.dueDate).toLocaleDateString('en-GB')}` : 'no due date'}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function DashboardPage({ userId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [state, setState] = useState('loading');

  const load = useCallback(() => {
    setState('loading');
    api('/dashboard', userId)
      .then((d) => { setData(d); setState('ready'); })
      .catch((e) => { setError(e.message); setState('error'); });
  }, [userId]);

  useEffect(load, [load]);

  return (
    <section>
      <h2>Dashboard</h2>
      <p className="subtitle">Your work at a glance.</p>

      {state === 'loading' && <LoadingState label="Loading your dashboard…" />}
      {state === 'error' && <ErrorState message={error} onRetry={load} />}

      {state === 'ready' && data.counts.open === 0 && data.counts.done === 0 && (
        <EmptyState title="No tasks assigned to you">When someone assigns you a task, it will show up here.</EmptyState>
      )}

      {state === 'ready' && (data.counts.open > 0 || data.counts.done > 0) && (
        <>
          <div className="dash-counts">
            <div className="dash-count"><span className="report-number">{data.counts.open}</span><span className="muted">Open tasks</span></div>
            <div className="dash-count is-late"><span className="report-number">{data.counts.overdue}</span><span className="muted">Overdue</span></div>
            <div className="dash-count"><span className="report-number">{data.counts.dueSoon}</span><span className="muted">Due soon</span></div>
            <div className="dash-count"><span className="report-number">{data.counts.done}</span><span className="muted">Done</span></div>
          </div>

          <h3>Overdue</h3>
          <TaskList tasks={data.overdue} empty="Nothing is overdue." />

          <h3>Due in the next {data.dueSoonHours / 24} days</h3>
          <TaskList tasks={data.dueSoon} empty="Nothing is due soon." />

          <h3>My tasks</h3>
          <TaskList tasks={data.myTasks} empty="You have no open tasks." />
          <h3>Done</h3>
          <TaskList tasks={data.done} empty="No finished tasks yet." />
        </>
      )}
    </section>
  );
}