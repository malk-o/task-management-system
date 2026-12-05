import { useId, useRef, useState } from 'react';
import { filterMentionable, insertMention, mentionQueryAt } from '../util/mentions.js';

/**
 * US17 (Member D): a textarea that suggests project members after "@".
 * Arrow keys move through the list, Enter or Tab picks, Esc closes; a click picks too.
 * `people` comes from GET /api/comments/mentionable: [{ id, name, handle }].
 * `field` is what FormField hands to its child (id, aria-invalid, aria-describedby).
 */
export default function MentionTextarea({ value, onChange, people, rows = 3, placeholder, ...field }) {
  const listId = useId();
  const ref = useRef(null);
  const [mention, setMention] = useState(null); // { start, query } while typing a mention
  const [active, setActive] = useState(0);

  const shown = mention ? filterMentionable(people, mention.query).slice(0, 6) : [];
  const open = shown.length > 0;

  const update = (text, caret) => {
    onChange(text);
    setMention(mentionQueryAt(text, caret));
    setActive(0);
  };

  const choose = (person) => {
    const caret = ref.current.selectionStart;
    const next = insertMention(value, mention.start, caret, person.handle);
    onChange(next.text);
    setMention(null);
    requestAnimationFrame(() => {
      ref.current.focus();
      ref.current.setSelectionRange(next.caret, next.caret);
    });
  };

  const onKeyDown = (event) => {
    if (!open) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, shown.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      choose(shown[active]);
    } else if (event.key === 'Escape') {
      setMention(null);
    }
  };

  return (
    <div className="mention-box">
      <textarea
        {...field}
        ref={ref}
        rows={rows}
        value={value}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onChange={(event) => update(event.target.value, event.target.selectionStart)}
        onKeyDown={onKeyDown}
        onBlur={() => setMention(null)}
      />
      {open && (
        <ul className="mention-list" id={listId} role="listbox" aria-label="Mention suggestions">
          {shown.map((person, index) => (
            <li
              key={person.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={index === active ? 'is-active' : undefined}
              onMouseDown={(event) => { event.preventDefault(); choose(person); }}
              onMouseEnter={() => setActive(index)}
            >
              <strong>{person.name}</strong> <span className="muted">@{person.handle}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}