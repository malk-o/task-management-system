import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { initials, timeAgo } from '../time.js';
import { commentError, MAX_COMMENT_LENGTH } from '../util/mentions.js';
import MentionTextarea from './MentionTextarea.jsx';
import { Button, EmptyState, ErrorState, FormField, LoadingState, useConfirm, useToast } from './ui';

// FR4 and US17 (Member D): the comments of one task, oldest first, with @mentions of project members.
// The author can edit or delete their own comment; typing @ suggests project members.
// The backend decides who may do what (NFR4); a non-member gets a 403 and sees the message instead.

// Shows the @names that really mentioned someone (returned by the backend) as highlighted text.
function CommentText({ text, mentions }) {
  const handles = mentions.map((m) => m.name.split(' ')[0].toLowerCase());
  const parts = text.split(/((?<!\w)@[A-Za-z][A-Za-z0-9_]*)/g);
  return (
    <p className="comment-text">
      {parts.map((part, i) =>
        part.startsWith('@') && handles.includes(part.slice(1).toLowerCase())
          ? <span key={i} className="mention">{part}</span>
          : part,
      )}
    </p>
  );
}

const counter = (text) => `${text.trim().length} / ${MAX_COMMENT_LENGTH}`;

function Comment({ comment, isMine, people, onSaved, onDelete }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (event) => {
    event.preventDefault();
    const problem = commentError(draft);
    if (problem) { setError(problem); return; }
    setSaving(true);
    try {
      const updated = await api(`/comments/${comment.id}`, null, {
        method: 'PATCH', body: JSON.stringify({ body: draft }),
      });
      onSaved(updated);
      setEditing(false);
      toast.success('Comment updated.');
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="comment">
      <span className="avatar comment-avatar" aria-hidden="true">{initials(comment.authorName)}</span>
      <div className="comment-body">
        <p className="comment-meta">
          <strong>{comment.authorName}</strong>{' '}
          <span className="muted" title={new Date(comment.createdAt).toLocaleString()}>{timeAgo(comment.createdAt)}</span>
          {comment.updatedAt && <span className="muted" title={new Date(comment.updatedAt).toLocaleString()}> (edited)</span>}
        </p>

        {editing ? (
          <form className="comment-edit" onSubmit={save} noValidate>
            <FormField label="Edit comment" error={error} hint={counter(draft)}>
              {(field) => (
                <MentionTextarea
                  {...field}
                  value={draft}
                  people={people}
                  onChange={(text) => { setDraft(text); setError(text.trim().length > MAX_COMMENT_LENGTH ? commentError(text) : ''); }}
                />
              )}
            </FormField>
            <div className="comment-actions">
              <Button type="submit" loading={saving}>Save</Button>
              <Button variant="secondary" onClick={() => { setEditing(false); setDraft(comment.body); setError(''); }}>Cancel</Button>
            </div>
          </form>
        ) : (
          <>
            <CommentText text={comment.body} mentions={comment.mentions || []} />
            {isMine && (
              <div className="comment-actions">
                <Button variant="ghost" onClick={() => setEditing(true)}>Edit</Button>
                <Button variant="ghost" onClick={() => onDelete(comment)}>Delete</Button>
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
}

export default function CommentsSection({ taskId, userId }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [comments, setComments] = useState([]);
  const [people, setPeople] = useState([]);
  const [state, setState] = useState('loading');
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [postError, setPostError] = useState('');
  const [posting, setPosting] = useState(false);

  const load = useCallback(() => {
    setState('loading');
    setLoadError('');
    setPostError('');
    Promise.all([
      api(`/comments?taskId=${taskId}`, userId),
      api(`/comments/mentionable?taskId=${taskId}`, userId),
    ])
      .then(([list, mentionable]) => {
        setComments(list);
        setPeople(mentionable);
        setState('ready');
      })
      .catch((e) => {
        setLoadError(e.message);
        setState('error');
      });
  }, [taskId, userId]);

  useEffect(load, [load]);

  const changeText = (value) => {
    setText(value);
    // show "too long" while typing; "empty" only after a try to post
    setPostError(value.trim().length > MAX_COMMENT_LENGTH ? commentError(value) : '');
  };

  const post = async (event) => {
    event.preventDefault();
    const problem = commentError(text);
    if (problem) { setPostError(problem); return; }
    setPosting(true);
    try {
      const comment = await api('/comments', userId, { method: 'POST', body: JSON.stringify({ taskId, body: text }) });
      setComments((list) => [...list, comment]); // newest at the bottom
      setText('');
      setPostError('');
    } catch (e) {
      setPostError(e.message);
    } finally {
      setPosting(false);
    }
  };

  const remove = async (comment) => {
    const ok = await confirm({
      title: 'Delete this comment?',
      message: 'It will be removed for everyone on this task. This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/comments/${comment.id}`, userId, { method: 'DELETE' });
      setComments((list) => list.filter((c) => c.id !== comment.id));
      toast.success('Comment deleted.');
    } catch (e) {
      toast.error(e.message);
    }
  };

  const replace = (updated) => setComments((list) => list.map((c) => (c.id === updated.id ? updated : c)));
  const tooLong = text.trim().length > MAX_COMMENT_LENGTH;

  return (
    <div className="comments-panel">
      <h3>Comments</h3>

      {state === 'loading' && <LoadingState label="Loading comments…" />}
      {state === 'error' && <ErrorState message={loadError} onRetry={load} />}

      {state === 'ready' && (
        <>
          {comments.length === 0 ? (
            <EmptyState title="No comments yet">Ask a question or share an update below. Type @ to mention someone.</EmptyState>
          ) : (
            <ul className="comment-list" aria-label="Comments">
              {comments.map((c) => (
                <Comment
                  key={c.id}
                  comment={c}
                  isMine={c.authorId === userId}
                  people={people}
                  onSaved={replace}
                  onDelete={remove}
                />
              ))}
            </ul>
          )}

          <form className="comment-form" onSubmit={post} noValidate>
            <FormField label="Add a comment" error={postError} hint={counter(text)}>
              {(field) => (
                <MentionTextarea
                  {...field}
                  value={text}
                  people={people}
                  onChange={changeText}
                  placeholder="Type @ to mention a project member, e.g. @Sara"
                />
              )}
            </FormField>
            <Button type="submit" loading={posting} disabled={tooLong}>Post comment</Button>
          </form>
        </>
      )}
    </div>
  );
}