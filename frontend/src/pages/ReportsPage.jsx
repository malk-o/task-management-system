import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import { label } from '../components/StatusPanel.jsx';
import { EmptyState, FormField } from '../components/ui';

// FR3 / US6 (Member C): completion rate, overdue tasks and workload per member. Managers only.
// The project is chosen by name in a searchable list; its id is what is sent to the backend (TA fixes 1 and 5).
export default function ReportsPage({ userId }) {
  const { user } = useAuth();
  const managed = (user?.memberships || []).filter((m) => m.role === 'MANAGER');
  const [projectId, setProjectId] = useState(managed[0]?.projectId ?? null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (projectId === null) return;
    setError('');
    setReport(null);
    api(`/reports/${projectId}`, userId)
      .then(setReport)
      .catch((e) => setError(e.message));
  }, [projectId, userId]);

  if (managed.length === 0) {
    return (
      <section>
        <h2>Reports</h2>
        <EmptyState title="Reports are for project managers">You are not a manager of any project, so there is no report to show.</EmptyState>
      </section>
    );
  }

  return (
    <section>
      <h2>Reports</h2>
      <p className="subtitle">Project health at a glance. Only managers can open a report.</p>

      <div className="task-picker">
        <FormField label="Project">
          {(field) => (
            <SearchSelect
              {...field}
              options={managed.map((m) => ({ value: m.projectId, label: m.projectName }))}
              value={projectId}
              onChange={setProjectId}
            />
          )}
        </FormField>
      </div>

      {error && <p className="error">{error}</p>}

      {report && (
        <>
          <div className="report-cards">
            <div className="report-card">
              <div className="report-number">{report.completionRate}%</div>
              <div className="muted">Completion rate ({report.doneTasks} of {report.totalTasks} tasks done)</div>
            </div>
            <div className="report-card">
              <div className="report-number">{report.overdueTasks.length}</div>
              <div className="muted">Overdue tasks</div>
            </div>
          </div>

          <h3>Overdue tasks</h3>
          {report.overdueTasks.length === 0 ? (
            <p className="muted">Nothing is overdue.</p>
          ) : (
            <table className="report-table">
              <thead><tr><th>Task</th><th>Status</th><th>Was due</th></tr></thead>
              <tbody>
                {report.overdueTasks.map((t) => (
                  <tr key={t.id}>
                    <td>{t.title}</td>
                    <td>{label(t.status)}</td>
                    <td>{new Date(t.dueDate).toLocaleDateString('en-GB')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h3>Workload per member (open tasks)</h3>
          {report.workloadPerMember.length === 0 ? (
            <p className="muted">No open tasks are assigned.</p>
          ) : (
            <table className="report-table">
              <thead><tr><th>Member</th><th>Open tasks</th></tr></thead>
              <tbody>
                {report.workloadPerMember.map((m) => (
                  <tr key={m.userId}><td>{m.name}</td><td>{m.openTasks}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}