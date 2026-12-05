import './recurring.css';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import SearchSelect from '../components/SearchSelect.jsx';
import RecurrenceFields, {
  describeRule, emptyRepeat, hasErrors, repeatToRule, ruleToRepeat, todayIso, validateRepeatFields,
} from '../components/RecurrenceFields.jsx';
import { IconRepeat } from '../components/Icons.jsx';
import {
  Button, EmptyState, ErrorState, FormField, LoadingState, useConfirm, useToast,
} from '../components/ui';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const noErrors = { interval: '', days: '', dayOfMonth: '', endDate: '' };

/** One rule in the list: its status, and the buttons to pause or resume, edit and delete it. */
function RuleItem({ rule, title, busy, onPause, onResume, onSave, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [repeat, setRepeat] = useState(() => ruleToRepeat(rule));
  const [errors, setErrors] = useState(noErrors);

  const ended = rule.endDate !== null && rule.endDate < todayIso();
  const status = rule.paused ? 'paused' : (ended ? 'ended' : 'active');
  const statusLabel = { paused: 'Paused', ended: 'Ended', active: 'Active' }[status];

  const startEditing = () => {
    setRepeat(ruleToRepeat(rule));
    setErrors(noErrors);
    setEditing(true);
  };

  const save = async (event) => {
    event.preventDefault();
    const found = validateRepeatFields(repeat, { checkEndDate: repeat.endDate !== (rule.endDate ?? '') });
    setErrors(found);
    if (hasErrors(found)) return;
    if (await onSave(rule.id, repeatToRule(repeat))) setEditing(false);
  };

  return (
    <li className={`rule-item${rule.paused ? ' is-paused' : ''}`}>
      <div className="rule-head">
        <strong>{title}</strong>
        <span className={`rule-badge ${status}`}>{statusLabel}</span>
      </div>

      {editing ? (
        <form onSubmit={save} noValidate>
          <RecurrenceFields value={repeat} onChange={setRepeat} errors={errors} />
          <div className="rule-actions">
            <Button type="submit" loading={busy}>Save changes</Button>
            <Button variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <>
          <p className="rule-when">{describeRule(rule)}</p>
          <div className="rule-actions">
            {rule.paused ? (
              <Button variant="secondary" disabled={busy} aria-label={`Resume rule for ${title}`} onClick={() => onResume(rule.id)}>Resume</Button>
            ) : (
              <Button variant="secondary" disabled={busy} aria-label={`Pause rule for ${title}`} onClick={() => onPause(rule.id)}>Pause</Button>
            )}
            <Button variant="secondary" disabled={busy} aria-label={`Edit rule for ${title}`} onClick={startEditing}>Edit</Button>
            <Button variant="danger" disabled={busy} aria-label={`Delete rule for ${title}`} onClick={() => onDelete(rule)}>Delete</Button>
          </div>
        </>
      )}
    </li>
  );
}

// FR1 + US11 + US12 (Member A): create a recurring rule, and manage the existing ones: pause, resume, edit,
// delete, every N days or weeks, and create the tasks that are due now (including any missed while the
// server was down).
export default function RecurringRulesPage({ userId, onChange }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [tasks, setTasks] = useState([]);
  const [rules, setRules] = useState([]);
  const [state, setState] = useState('loading'); // loading | ready | error
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [templateTaskId, setTemplateTaskId] = useState('');
  const [repeat, setRepeat] = useState({ ...emptyRepeat, frequency: 'DAILY' });
  const [taskError, setTaskError] = useState('');
  const [errors, setErrors] = useState(noErrors);

  const load = useCallback(async () => {
    try {
      const [taskList, ruleList] = await Promise.all([
        api('/tasks', userId),
        api('/recurrence-rules', userId),
      ]);
      setTasks(taskList);
      setRules(ruleList);
      setState('ready');
    } catch (e) {
      setError(e.message);
      setState('error');
    }
  }, [userId]);

  useEffect(() => {
    setState('loading');
    load();
  }, [load]);

  const titleOf = (id) => tasks.find((t) => t.id === id)?.title ?? `Task #${id}`;
  const taskOptions = tasks.filter((t) => !t.ruleId).map((t) => ({ value: String(t.id), label: t.title }));

  /** Runs one change on the server, then reloads. Returns true when it worked. */
  async function act(request, successMessage) {
    setBusy(true);
    try {
      await request();
      if (successMessage) toast.success(successMessage);
      await load();
      return true;
    } catch (e) {
      toast.error(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const send = (path, method, body) =>
    api(`/recurrence-rules${path}`, userId, { method, body: body ? JSON.stringify(body) : undefined });

  async function create(event) {
    event.preventDefault();
    const found = validateRepeatFields(repeat);
    const missingTask = templateTaskId === '' ? 'Choose the task to repeat' : '';
    setTaskError(missingTask);
    setErrors(found);
    if (missingTask || hasErrors(found)) return;
    const created = await act(
      () => send('', 'POST', { templateTaskId: Number(templateTaskId), ...repeatToRule(repeat) }),
      'Recurring rule created',
    );
    if (created) {
      setTemplateTaskId('');
      setRepeat({ ...emptyRepeat, frequency: 'DAILY' });
    }
  }

  const pause = (id) => act(() => send(`/${id}/pause`, 'POST'), 'Rule paused');
  const resume = (id) => act(() => send(`/${id}/resume`, 'POST'), 'Rule resumed');
  const save = (id, body) => act(() => send(`/${id}`, 'PATCH', body), 'Rule updated');

  async function remove(rule) {
    const confirmed = await confirm({
      title: 'Delete this rule?',
      message: `"${titleOf(rule.templateTaskId)}" will stop repeating. Tasks it already created stay.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (confirmed) await act(() => send(`/${rule.id}`, 'DELETE'), 'Rule deleted');
  }

  async function runNow() {
    setBusy(true);
    try {
      const { created } = await send('/run-now', 'POST');
      toast.success(created === 0 ? 'No new tasks were due' : `${plural(created, 'task')} created`);
      if (created > 0 && onChange) onChange();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Recurring Tasks</h2>
      <p className="subtitle">Repeat a task automatically, so routine work is created without re-entering it.</p>

      {state === 'loading' && <LoadingState label="Loading recurring rules…" />}
      {state === 'error' && <ErrorState message={error} onRetry={() => { setState('loading'); load(); }} />}

      {state === 'ready' && (
        <>
          <form className="rule-card" onSubmit={create} noValidate>
            <h3>New recurring rule</h3>
            <FormField label="Task to repeat" error={taskError}>
              {(field) => (
                <SearchSelect
                  {...field}
                  options={taskOptions}
                  value={templateTaskId}
                  onChange={(value) => { setTemplateTaskId(value); setTaskError(''); }}
                  placeholder="Type to search tasks…"
                />
              )}
            </FormField>
            <RecurrenceFields value={repeat} onChange={setRepeat} errors={errors} />
            <Button type="submit" loading={busy}>Create rule</Button>
          </form>

          <div className="rule-toolbar">
            <h3>Existing rules</h3>
            <Button variant="secondary" loading={busy} onClick={runNow}>Create due tasks now</Button>
          </div>

          {rules.length === 0 ? (
            <EmptyState icon={<IconRepeat />} title="No recurring rules yet">
              Create a rule above and its tasks will appear on schedule.
            </EmptyState>
          ) : (
            <ul className="rule-list" aria-label="Recurring rules">
              {rules.map((rule) => (
                <RuleItem
                  key={rule.id}
                  rule={rule}
                  title={titleOf(rule.templateTaskId)}
                  busy={busy}
                  onPause={pause}
                  onResume={resume}
                  onSave={save}
                  onDelete={remove}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
