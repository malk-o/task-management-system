import { useCallback, useEffect, useState } from 'react';
import { api, getToken } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { label } from '../components/StatusPanel.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import { formatTyping, isoToTyped, parseTypedDate } from '../util/dateInput.js';
import { Button, EmptyState, ErrorState, FormField, LoadingState, useToast } from '../components/ui';

// FR3 / US6 and US16 (Member C): completion rate, overdue tasks, workload per member, filtered by due-date
// range, with CSV export. Managers only, so the project list only offers projects the user manages.
// The project is chosen by name in a searchable list; its id is what is sent to the backend (TA fixes 1 and 5).
const query = ({ from, to }) => {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const text = params.toString();
  return text ? `?${text}` : '';
};

const SUBTITLE = 'Project health at a glance. Only managers can open a report.';

export default function ReportsPage({ userId }) {
  const { user } = useAuth();
  const managed = (user?.memberships || []).filter((m) => m.role === 'MANAGER');
  const toast = useToast();

  const [projectId, setProjectId] = useState(managed[0]?.projectId ?? null);
  const [draft, setDraft] = useState({ from: '', to: '' });
  const [range, setRange] = useState({ from: '', to: '' });
  const [rangeErrors, setRangeErrors] = useState({ from: '', to: '' });
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [state, setState] = useState('loading'); // loading | ready | error
  const [exporting, setExporting] = useState(false);

  const load = useCallback(() => {
    if (projectId === null) return;
    setState('loading');
    api(`/reports/${projectId}${query(range)}`, userId)
      .then((r) => { setReport(r); setState('ready'); })
      .catch((e) => { setError(e.message); setState('error'); });
  }, [projectId, range, userId]);

  useEffect(load, [load]);

  // The boxes hold what was typed (DD/MM/YYYY). Only a real date, or an empty box, becomes part of the range.
  const apply = (e) => {
    e.preventDefault();
    const from = parseTypedDate(draft.from);
    const to = parseTypedDate(draft.to);
    const errors = {
      from: from.error ?? '',
      to: to.error ?? (from.iso && to.iso && from.iso > to.iso ? 'The start date must not be after the end date.' : ''),
    };
    setRangeErrors(errors);
    if (!errors.from && !errors.to) setRange({ from: from.iso, to: to.iso });
  };

  const clear = () => {
    setRangeErrors({ from: '', to: '' });
    setDraft({ from: '', to: '' });
    setRange({ from: '', to: '' });
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const token = getToken();
      const response = await fetch(`/api/reports/${projectId}/export.csv${query(range)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || response.statusText);
      }
      const disposition = response.headers.get('Content-Disposition') || '';
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] || 'report.csv';
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${filename}.`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setExporting(false);
    }
  };

  if (managed.length === 0) {
    return (
      <section>
        <h2>Reports</h2>
        <p className="subtitle">{SUBTITLE}</p>
        <EmptyState title="Reports are for project managers">You are not a manager of any project, so there is no report to show.</EmptyState>
      </section>
    );
  }

  const filtered = Boolean(range.from || range.to);

  return (
    <section>
      <h2>Reports</h2>
      <p className="subtitle">{SUBTITLE}</p>

      {state !== 'error' && (
        <>
          <div className="page-head">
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

          <form className="report-range" onSubmit={apply} noValidate>
            <FormField label="Due from" error={rangeErrors.from} hint="DD/MM/YYYY">
              {(field) => (
                <input
                  {...field}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="DD/MM/YYYY"
                  maxLength={10}
                  value={draft.from}
                  onChange={(e) => setDraft({ ...draft, from: formatTyping(e.target.value) })}
                />
              )}
            </FormField>
            <FormField label="Due to" error={rangeErrors.to} hint="DD/MM/YYYY">
              {(field) => (
                <input
                  {...field}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="DD/MM/YYYY"
                  maxLength={10}
                  value={draft.to}
                  onChange={(e) => setDraft({ ...draft, to: formatTyping(e.target.value) })}
                />
              )}
            </FormField>
            <Button type="submit">Apply filter</Button>
            {filtered && <Button variant="ghost" onClick={clear}>Clear</Button>}
            <Button variant="secondary" loading={exporting} disabled={state !== 'ready'} onClick={exportCsv}>Export CSV</Button>
          </form>
        </>
      )}

      {state === 'loading' && <LoadingState label="Loading the report…" />}
      {state === 'error' && <ErrorState message={error} onRetry={load} />}

      {state === 'ready' && report.totalTasks === 0 && (
        <EmptyState title={filtered ? 'No tasks are due in this period' : 'This project has no tasks yet'}>
          {filtered ? 'Try a wider date range, or clear the filter.' : 'The report fills in as tasks are created.'}
        </EmptyState>
      )}

      {state === 'ready' && report.totalTasks > 0 && (
        <>
          {filtered && (
            <p className="muted report-range-label">
              Tasks due {range.from ? `from ${isoToTyped(range.from)}` : ''} {range.to ? `to ${isoToTyped(range.to)}` : ''}
            </p>
          )}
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
            <div className="table-scroll">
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
            </div>
          )}

          <h3>Workload per member (open tasks)</h3>
          {report.workloadPerMember.length === 0 ? (
            <p className="muted">No open tasks are assigned.</p>
          ) : (
            <div className="table-scroll">
              <table className="report-table">
                <thead><tr><th>Member</th><th>Open tasks</th></tr></thead>
                <tbody>
                  {report.workloadPerMember.map((m) => (
                    <tr key={m.userId}><td>{m.name}</td><td>{m.openTasks}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}