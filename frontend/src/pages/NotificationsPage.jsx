import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { timeAgo } from '../time.js';
import { IconArrowRight, IconAt, IconBell, IconCheck, IconClock, IconUserPlus } from '../components/Icons.jsx';
import { Button, EmptyState, ErrorState, LoadingState, useConfirm, useToast } from '../components/ui';

// How each notification type looks and is described in the settings.
const TYPES = {
  TASK_ASSIGNED: { label: 'Assigned to you', about: 'When a task is assigned to you', Icon: IconUserPlus, tone: 'blue' },
  STATUS_CHANGED: { label: 'Status changed', about: 'When the status of one of your tasks changes', Icon: IconArrowRight, tone: 'amber' },
  MENTION: { label: 'Mention', about: 'When someone mentions you in a comment', Icon: IconAt, tone: 'violet' },
  DUE_SOON: { label: 'Due soon', about: 'When one of your tasks is due within 24 hours', Icon: IconClock, tone: 'red' },
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function TrashIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />
    </svg>
  );
}

function FeedRow({ notification, onMarkRead, onDelete }) {
  const { label, Icon, tone } = TYPES[notification.type] || TYPES.TASK_ASSIGNED;
  return (
    <li className={`feed-row${notification.read ? '' : ' unread'}`}>
      <span className={`type-tile tone-${tone}`}><Icon size={18} /></span>
      <div className="feed-body">
        <p className="feed-message">{notification.message}</p>
        <p className="feed-meta">
          <span className={`feed-type tone-${tone}`}>{label}</span>
          <span title={new Date(notification.createdAt).toLocaleString()}>{timeAgo(notification.createdAt)}</span>
        </p>
      </div>
      <div className="feed-actions">
        {!notification.read && (
          <button type="button" className="link-button" onClick={() => onMarkRead(notification.id)}>
            <IconCheck size={16} /> Mark as read
          </button>
        )}
        <button type="button" className="icon-button" aria-label="Delete notification" title="Delete" onClick={() => onDelete(notification.id)}>
          <TrashIcon />
        </button>
      </div>
    </li>
  );
}

// FR5 + US9 (Member E): my notifications, with mark as read, mark all, delete, clear read and muting by type.
export default function NotificationsPage({ userId, onChange }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [prefs, setPrefs] = useState(null); // { types: [...], muted: [...] }

  const load = useCallback(async () => {
    try {
      const list = await api('/notifications', userId);
      setItems(list);
      onChange(list.filter((n) => !n.read).length);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoaded(true);
    }
  }, [userId, onChange]);

  useEffect(() => {
    setLoaded(false);
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);

  async function run(action, successMessage) {
    try {
      const result = await action();
      await load();
      if (successMessage) toast.success(successMessage(result));
    } catch (e) {
      toast.error(e.message);
    }
  }

  const markRead = (id) => run(() => api(`/notifications/${id}/read`, userId, { method: 'PATCH' }));
  const deleteOne = (id) => run(() => api(`/notifications/${id}`, userId, { method: 'DELETE' }), () => 'Notification deleted.');
  const markAll = () => run(
    () => api('/notifications/read-all', userId, { method: 'POST' }),
    ({ updated }) => `Marked ${plural(updated, 'notification')} as read.`,
  );

  async function clearRead() {
    const ok = await confirm({
      title: 'Delete read notifications?',
      message: 'All notifications you have already read will be removed. This cannot be undone.',
      confirmLabel: 'Delete read notifications',
      danger: true,
    });
    if (!ok) return;
    await run(
      () => api('/notifications/clear-read', userId, { method: 'POST' }),
      ({ deleted }) => `Deleted ${plural(deleted, 'read notification')}.`,
    );
  }

  async function toggleSettings() {
    const opening = !showSettings;
    setShowSettings(opening);
    if (opening && !prefs) {
      try {
        setPrefs(await api('/notifications/preferences', userId));
      } catch (e) {
        toast.error(e.message);
        setShowSettings(false);
      }
    }
  }

  async function toggleType(type, receive) {
    const before = prefs;
    const muted = receive ? prefs.muted.filter((t) => t !== type) : [...prefs.muted, type];
    setPrefs({ ...prefs, muted }); // show the change immediately, undo it if saving fails
    try {
      setPrefs(await api('/notifications/preferences', userId, { method: 'PUT', body: JSON.stringify({ muted }) }));
      toast.success('Notification settings saved.');
    } catch (e) {
      setPrefs(before);
      toast.error(e.message);
    }
  }

  const unread = items.filter((n) => !n.read);
  const earlier = items.filter((n) => n.read);

  let body;
  if (!loaded) {
    body = <LoadingState label="Loading notifications\u2026" />;
  } else if (error && items.length === 0) {
    body = <ErrorState message={`Could not load your notifications. ${error}`} onRetry={load} />;
  } else if (items.length === 0) {
    body = (
      <EmptyState icon={<IconBell size={28} />} title="No notifications yet">
        New assignments, status changes, mentions and due dates will show up here.
      </EmptyState>
    );
  } else {
    body = (
      <>
        {error && <p className="error" role="alert">Could not refresh. {error}</p>}
        {unread.length > 0 && (
          <>
            <h3 className="feed-heading">New</h3>
            <ul className="feed">
              {unread.map((n) => <FeedRow key={n.id} notification={n} onMarkRead={markRead} onDelete={deleteOne} />)}
            </ul>
          </>
        )}
        {earlier.length > 0 && (
          <>
            <h3 className="feed-heading">Earlier</h3>
            <ul className="feed">
              {earlier.map((n) => <FeedRow key={n.id} notification={n} onMarkRead={markRead} onDelete={deleteOne} />)}
            </ul>
          </>
        )}
      </>
    );
  }

  return (
    <section>
      <h2>Notifications</h2>
      <p className="subtitle">{loaded && unread.length > 0 ? `${unread.length} unread` : 'Nothing unread'}</p>

      <div className="toolbar">
        <Button variant="secondary" onClick={markAll} disabled={unread.length === 0}>Mark all as read</Button>
        <Button variant="secondary" onClick={clearRead} disabled={earlier.length === 0}>Delete read</Button>
        <Button variant="ghost" aria-expanded={showSettings} onClick={toggleSettings}>Notification settings</Button>
      </div>

      {showSettings && prefs && (
        <div className="settings-panel">
          <h3>Choose what you are notified about</h3>
          <p>Switched-off types stop creating new notifications. Existing ones stay in your list.</p>
          <ul className="settings-list">
            {prefs.types.map((type) => {
              const info = TYPES[type];
              const id = `pref-${type}`;
              return (
                <li key={type}>
                  <label htmlFor={id}>
                    <input id={id} type="checkbox" checked={!prefs.muted.includes(type)} onChange={(e) => toggleType(type, e.target.checked)} />
                    <span>{info.label}</span>
                  </label>
                  <small>{info.about}</small>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {body}
    </section>
  );
}
