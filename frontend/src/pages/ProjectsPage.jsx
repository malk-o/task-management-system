import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { label } from '../components/StatusPanel.jsx';
import SearchSelect from '../components/SearchSelect.jsx';
import RecurrenceFields, {
  emptyRepeat, repeatToRule, todayIso, validateRepeat,
} from '../components/RecurrenceFields.jsx';
import {
  Button, EmptyState, ErrorState, FormField, LoadingState, useConfirm, useToast,
} from '../components/ui';
import './projects.css';

const PRIORITIES = [
  { value: '', label: 'No priority' },
  { value: 'LOW', label: 'Low' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
];
const STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
const SORTS = [
  { value: '', label: 'Default order' },
  { value: 'dueDate', label: 'Due date' },
  { value: 'priority', label: 'Priority' },
  { value: 'title', label: 'Title' },
];
const emptyFilters = {
  q: '', status: '', priority: '', assigneeId: '', sort: '', order: 'asc',
};

const priorityText = (value) => (value ? value.charAt(0) + value.slice(1).toLowerCase() : '–');
const dateText = (iso) => (iso ? iso.slice(0, 10) : '–');

// FR2 / NFR2 and US13 / US14 (Member B): projects, tasks, edit and delete, search, filter and sort.
// Creating a task takes three steps: (1) choose the project, (2) type the title and choose who does it,
// (3) press "Create task".
export default function ProjectsPage({ userId }) {
  const toast = useToast();
  const confirm = useConfirm();

  const [users, setUsers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tasksLoading, setTasksLoading] = useState(false);

  const [newProjectName, setNewProjectName] = useState('');
  const [projectNameError, setProjectNameError] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState('');

  const [memberToAdd, setMemberToAdd] = useState('');
  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [priority, setPriority] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [repeat, setRepeat] = useState(emptyRepeat);

  const [filters, setFilters] = useState(emptyFilters);
  const [editingId, setEditingId] = useState(null);
  const [edit, setEdit] = useState({});
  const [editError, setEditError] = useState('');

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.status) params.set('status', filters.status);
    if (filters.priority) params.set('priority', filters.priority);
    if (filters.assigneeId) params.set('assigneeId', filters.assigneeId);
    if (filters.sort) {
      params.set('sort', filters.sort);
      params.set('order', filters.order);
    }
    const text = params.toString();
    return text ? `?${text}` : '';
  }, [filters]);
  const filtersActive = query !== '';

  const loadDetails = useCallback(async (id) => {
    setProject(id ? await api(`/projects/${id}`, userId) : null);
  }, [userId]);

  const loadTasks = useCallback(async (id, queryText) => {
    if (!id) {
      setTasks([]);
      return;
    }
    setTasksLoading(true);
    try {
      setTasks(await api(`/projects/${id}/tasks${queryText}`, userId));
    } finally {
      setTasksLoading(false);
    }
  }, [userId]);

  const refreshProjects = useCallback(async () => {
    const [userList, projectList] = await Promise.all([api('/users'), api('/projects', userId)]);
    setUsers(userList);
    setProjects(projectList);
    return projectList;
  }, [userId]);

  // first load, and again when the signed-in user changes or the person presses "Try again"
  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const list = await refreshProjects();
      const first = list[0] ? String(list[0].id) : '';
      setProjectId(first);
      setFilters(emptyFilters);
      await loadDetails(first);
    } catch (e) {
      setLoadError(e.message);
    } finally {
      setLoading(false);
    }
  }, [refreshProjects, loadDetails]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // the task list follows the chosen project and the search, filter and sort controls
  useEffect(() => {
    if (!projectId) return;
    loadTasks(projectId, query).catch((e) => toast.error(e.message));
  }, [projectId, query, loadTasks, toast]);

  useEffect(() => {
    setAssigneeId('');
    setMemberToAdd('');
    setEditingId(null);
    setRenaming(false);
  }, [projectId, userId]);

  async function run(action, successMessage) {
    try {
      await action();
      if (successMessage) toast.success(successMessage);
      return true;
    } catch (e) {
      toast.error(e.message);
      return false;
    }
  }

  const send = (path, body, method = 'POST') =>
    api(path, userId, { method, body: JSON.stringify(body) });

  const createProject = (event) => {
    event.preventDefault();
    if (!newProjectName.trim()) {
      setProjectNameError('Enter a project name.');
      return undefined;
    }
    setProjectNameError('');
    return run(async () => {
      const created = await send('/projects', { name: newProjectName });
      setNewProjectName('');
      await refreshProjects();
      setFilters(emptyFilters);
      setProjectId(String(created.id));
      await loadDetails(created.id);
    }, 'Project created');
  };

  const chooseProject = (id) => {
    setProjectId(id);
    setFilters(emptyFilters);
    return run(() => loadDetails(id));
  };

  const startRename = () => {
    setRenameValue(project.name);
    setRenameError('');
    setRenaming(true);
  };

  const saveRename = (event) => {
    event.preventDefault();
    if (!renameValue.trim()) {
      setRenameError('Enter a project name.');
      return undefined;
    }
    return run(async () => {
      await send(`/projects/${projectId}`, { name: renameValue }, 'PATCH');
      setRenaming(false);
      await refreshProjects();
      await loadDetails(projectId);
    }, 'Project renamed');
  };

  const toggleArchive = async () => {
    if (!project.archived) {
      const ok = await confirm({
        title: 'Archive this project?',
        message: 'No new tasks can be created in an archived project. You can unarchive it at any time.',
        confirmLabel: 'Archive',
        danger: true,
      });
      if (!ok) return;
    }
    await run(async () => {
      await send(`/projects/${projectId}`, { archived: !project.archived }, 'PATCH');
      await loadDetails(projectId);
    }, project.archived ? 'Project unarchived' : 'Project archived');
  };

  const addMember = (event) => {
    event.preventDefault();
    if (!memberToAdd) return undefined;
    return run(async () => {
      await send(`/projects/${projectId}/members`, { userId: Number(memberToAdd) });
      setMemberToAdd('');
      await loadDetails(projectId);
    }, 'Member added');
  };

  const createTask = (event) => {
    event.preventDefault();
    if (!title.trim()) {
      setTitleError('Enter a title for the task.');
      return undefined;
    }
    setTitleError('');
    const repeatError = validateRepeat(repeat);
    if (repeatError) {
      toast.error(repeatError);
      return undefined;
    }
    return run(async () => {
      const created = await send('/tasks', {
        projectId: Number(projectId),
        title,
        assigneeId: assigneeId ? Number(assigneeId) : null,
        priority: priority || null,
        dueDate: dueDate ? new Date(`${dueDate}T12:00:00Z`).toISOString() : null,
      });
      // Optional "Repeat this task": one extra call after the task is saved, no extra step for the user.
      if (repeat.frequency) {
        await send('/recurrence-rules', { templateTaskId: created.id, ...repeatToRule(repeat) });
      }
      setTitle('');
      setAssigneeId('');
      setDueDate('');
      setPriority('');
      setRepeat(emptyRepeat);
      await loadTasks(projectId, query);
    }, repeat.frequency ? 'Task created and set to repeat' : 'Task created');
  };

  const assign = (taskId, newAssigneeId) =>
    run(async () => {
      await send(`/tasks/${taskId}/assignee`, { assigneeId: Number(newAssigneeId) }, 'PATCH');
      await loadTasks(projectId, query);
    }, 'Task assigned');

  const startEdit = (task) => {
    setEditingId(task.id);
    setEditError('');
    setEdit({
      title: task.title,
      priority: task.priority ?? '',
      dueDate: task.dueDate ? task.dueDate.slice(0, 10) : '',
      assigneeId: task.assigneeId ?? '',
      originalDueDate: task.dueDate ? task.dueDate.slice(0, 10) : '',
    });
  };

  const saveEdit = (event, task) => {
    event.preventDefault();
    if (!edit.title.trim()) {
      setEditError('A task needs a title.');
      return undefined;
    }
    const changes = {
      title: edit.title,
      priority: edit.priority || null,
      assigneeId: edit.assigneeId ? Number(edit.assigneeId) : null,
    };
    // only send the date when it was changed, so an already past due date can stay as it is
    if (edit.dueDate !== edit.originalDueDate) {
      changes.dueDate = edit.dueDate ? new Date(`${edit.dueDate}T12:00:00Z`).toISOString() : null;
    }
    return run(async () => {
      await send(`/tasks/${task.id}`, changes, 'PATCH');
      setEditingId(null);
      await loadTasks(projectId, query);
    }, 'Task updated');
  };

  const deleteTask = async (task) => {
    const ok = await confirm({
      title: `Delete "${task.title}"?`,
      message: 'The task disappears from the project. Its history is kept.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    await run(async () => {
      await api(`/tasks/${task.id}`, userId, { method: 'DELETE' });
      await loadTasks(projectId, query);
    }, 'Task deleted');
  };

  const setFilter = (key) => (event) => setFilters((f) => ({ ...f, [key]: event.target.value }));

  const isManager = project?.members.some((m) => m.userId === userId && m.role === 'MANAGER');
  const nameOf = (id) => project?.members.find((m) => m.userId === id)?.name ?? '';
  const candidates = users.filter((u) => !project?.members.some((m) => m.userId === u.id));

  if (loading) {
    return (
      <section>
        <h2>Projects &amp; Tasks</h2>
        <LoadingState label="Loading projects…" />
      </section>
    );
  }
  if (loadError) {
    return (
      <section>
        <h2>Projects &amp; Tasks</h2>
        <ErrorState message={`Projects could not be loaded. ${loadError}`} onRetry={loadAll} />
      </section>
    );
  }

  return (
    <section>
      <h2>Projects &amp; Tasks</h2>
      <p className="subtitle">Create a project, add your team, then create a task and assign it in three steps.</p>

      <form className="inline-form" onSubmit={createProject} noValidate>
        <FormField label="New project name" error={projectNameError}>
          {(field) => (
            <input
              {...field}
              placeholder="New project name"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
            />
          )}
        </FormField>
        <Button type="submit">Create project</Button>
      </form>

      {projects.length === 0 ? (
        <EmptyState title="You are not in any project yet">
          Create your first project above. You become its manager and can then add your team.
        </EmptyState>
      ) : (
        <>
          <form className="task-form" onSubmit={(e) => e.preventDefault()}>
            <label>
              <span className="step">Step 1</span> Choose the project
              <SearchSelect
                options={projects.map((p) => ({ value: String(p.id), label: p.name }))}
                value={projectId}
                onChange={chooseProject}
                placeholder="Type to search projects…"
              />
            </label>
          </form>

          {project && (
            <>
              <div className="project-head">
                {renaming ? (
                  <form className="inline-form" onSubmit={saveRename} noValidate>
                    <FormField label="Project name" error={renameError}>
                      {(field) => (
                        <input {...field} value={renameValue} onChange={(e) => setRenameValue(e.target.value)} />
                      )}
                    </FormField>
                    <Button type="submit">Save name</Button>
                    <Button variant="secondary" onClick={() => setRenaming(false)}>Cancel</Button>
                  </form>
                ) : (
                  <>
                    <h3>{project.name}</h3>
                    {project.archived && <span className="badge-archived">Archived</span>}
                    {isManager && (
                      <>
                        <Button variant="secondary" onClick={startRename}>Rename project</Button>
                        <Button variant="secondary" onClick={toggleArchive}>
                          {project.archived ? 'Unarchive project' : 'Archive project'}
                        </Button>
                      </>
                    )}
                  </>
                )}
              </div>

              <h3>Members</h3>
              <ul>
                {project.members.map((m) => (
                  <li key={m.userId}>{m.name} <span className="muted">({m.role === 'MANAGER' ? 'manager' : 'member'})</span></li>
                ))}
              </ul>
              {isManager && candidates.length > 0 && (
                <form className="inline-form" onSubmit={addMember}>
                  <SearchSelect
                    aria-label="User to add"
                    options={candidates.map((u) => ({ value: String(u.id), label: u.name }))}
                    value={memberToAdd}
                    onChange={setMemberToAdd}
                    placeholder="Add a member… (type to search)"
                  />
                  <Button type="submit" disabled={!memberToAdd}>Add member</Button>
                </form>
              )}

              {project.archived && (
                <p className="archived-note">
                  This project is archived. You can still edit or delete its tasks, but new tasks cannot be created.
                </p>
              )}

              {isManager && !project.archived && (
                <form className="task-form" onSubmit={createTask} noValidate>
                  <h3>Create a task</h3>
                  <FormField label="Step 2: Title and assignee" error={titleError}>
                    {(field) => (
                      <input
                        {...field}
                        placeholder="What needs to be done?"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    )}
                  </FormField>
                  <label>
                    Assign to
                    <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                      <option value="">Unassigned</option>
                      {project.members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
                    </select>
                  </label>
                  <label>
                    Priority (optional)
                    <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                      {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                    </select>
                  </label>
                  <label>
                    Due date (optional)
                    <input
                      type="date"
                      min={todayIso()}
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </label>
                  <RecurrenceFields optional value={repeat} onChange={setRepeat} />
                  <button type="submit"><span className="step">Step 3</span> Create task</button>
                </form>
              )}
              {!isManager && (
                <p className="muted">Only the project manager can create, edit, delete and assign tasks.</p>
              )}

              <h3>Tasks</h3>
              <div className="filter-bar" role="search">
                <input
                  type="search"
                  aria-label="Search tasks"
                  placeholder="Search tasks…"
                  value={filters.q}
                  onChange={setFilter('q')}
                />
                <select aria-label="Filter by status" value={filters.status} onChange={setFilter('status')}>
                  <option value="">All statuses</option>
                  {STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
                </select>
                <select aria-label="Filter by priority" value={filters.priority} onChange={setFilter('priority')}>
                  <option value="">All priorities</option>
                  {PRIORITIES.filter((p) => p.value).map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
                <select aria-label="Filter by assignee" value={filters.assigneeId} onChange={setFilter('assigneeId')}>
                  <option value="">Everyone</option>
                  {project.members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
                </select>
                <select aria-label="Sort by" value={filters.sort} onChange={setFilter('sort')}>
                  {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
                {filters.sort && (
                  <select aria-label="Sort order" value={filters.order} onChange={setFilter('order')}>
                    <option value="asc">Ascending</option>
                    <option value="desc">Descending</option>
                  </select>
                )}
                {filtersActive && (
                  <Button variant="ghost" onClick={() => setFilters(emptyFilters)}>Clear filters</Button>
                )}
              </div>

              {tasksLoading && tasks.length === 0 ? (
                <LoadingState label="Loading tasks…" />
              ) : tasks.length === 0 ? (
                filtersActive ? (
                  <EmptyState
                    title="No tasks match your filters"
                    action={<Button variant="secondary" onClick={() => setFilters(emptyFilters)}>Clear filters</Button>}
                  >
                    Try a different search or remove a filter.
                  </EmptyState>
                ) : (
                  <EmptyState title="No tasks in this project yet">
                    {isManager ? 'Create the first task with the form above.' : 'Tasks created by the manager will appear here.'}
                  </EmptyState>
                )
              ) : (
                <div className="table-scroll">
                  <table className="report-table">
                    <thead>
                      <tr>
                        <th>Task</th><th>Status</th><th>Priority</th><th>Due</th><th>Assigned to</th>
                        {isManager && <th>Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {tasks.map((t) => (editingId === t.id ? (
                        <tr key={t.id}>
                          <td className="edit-cell" colSpan={isManager ? 6 : 5}>
                            <form className="inline-form" onSubmit={(e) => saveEdit(e, t)} noValidate>
                              <FormField label={`Title of ${t.title}`} error={editError}>
                                {(field) => (
                                  <input
                                    {...field}
                                    value={edit.title}
                                    onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                                  />
                                )}
                              </FormField>
                              <label>
                                Edit priority
                                <select value={edit.priority} onChange={(e) => setEdit({ ...edit, priority: e.target.value })}>
                                  {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                                </select>
                              </label>
                              <label>
                                Edit due date
                                <input
                                  type="date"
                                  min={todayIso()}
                                  value={edit.dueDate}
                                  onChange={(e) => setEdit({ ...edit, dueDate: e.target.value })}
                                />
                              </label>
                              <label>
                                Edit assignee
                                <select value={edit.assigneeId} onChange={(e) => setEdit({ ...edit, assigneeId: e.target.value })}>
                                  <option value="">Unassigned</option>
                                  {project.members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
                                </select>
                              </label>
                              <Button type="submit">Save task</Button>
                              <Button variant="secondary" onClick={() => setEditingId(null)}>Cancel</Button>
                            </form>
                          </td>
                        </tr>
                      ) : (
                        <tr key={t.id}>
                          <td>{t.title}</td>
                          <td><span className={`status-pill status-${t.status}`}>{label(t.status)}</span></td>
                          <td>{priorityText(t.priority)}</td>
                          <td>{dateText(t.dueDate)}</td>
                          <td>
                            {isManager ? (
                              <select
                                aria-label={`Assignee of ${t.title}`}
                                value={t.assigneeId ?? ''}
                                onChange={(e) => assign(t.id, e.target.value)}
                              >
                                <option value="" disabled>Unassigned</option>
                                {project.members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
                              </select>
                            ) : (nameOf(t.assigneeId) || 'Unassigned')}
                          </td>
                          {isManager && (
                            <td>
                              <div className="row-actions">
                                <Button variant="secondary" aria-label={`Edit ${t.title}`} onClick={() => startEdit(t)}>Edit</Button>
                                <Button variant="danger" aria-label={`Delete ${t.title}`} onClick={() => deleteTask(t)}>Delete</Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      )))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}