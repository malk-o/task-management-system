import './searchSelect.css';
import { useId, useState } from 'react';

/**
 * Pure helper: the options whose label contains what was typed, anywhere in the name, ignoring case.
 * filterByName([{ value: 1, label: 'Sara Member' }], 'sar') -> [{ value: 1, label: 'Sara Member' }]
 */
export const filterByName = (options, query) => {
  const needle = query.trim().toLowerCase();
  return options.filter((option) => option.label.toLowerCase().includes(needle));
};

/**
 * A dropdown you can type in (TA fix 5). Typing part of a name filters the list; the value sent on is the
 * option's value (the id), never the text. Shows "No results" when nothing matches.
 *   <FormField label="Project">
 *     {(field) => <SearchSelect {...field} options={[{ value: 1, label: 'Demo' }]} value={id} onChange={setId} />}
 *   </FormField>
 * `field` is what FormField hands to its child (id, aria-invalid, aria-describedby).
 */
export default function SearchSelect({ options, value, onChange, placeholder = 'Type to search…', ...field }) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const selected = options.find((option) => option.value === value);
  const shown = filterByName(options, query);

  const close = () => { setOpen(false); setQuery(''); };
  const choose = (option) => { onChange(option.value); close(); };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, shown.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open && shown[active]) {
      event.preventDefault();
      choose(shown[active]);
    } else if (event.key === 'Escape') {
      close();
    }
  };

  return (
    <div className="search-select">
      <input
        {...field}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
        placeholder={placeholder}
        value={open ? query : (selected?.label ?? '')}
        onFocus={() => { setOpen(true); setActive(0); }}
        onBlur={close}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); }}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul className="search-select-list" id={listId} role="listbox">
          {shown.length === 0 ? (
            <li className="search-select-empty" role="presentation">No results</li>
          ) : shown.map((option, index) => (
            <li
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option.value === value}
              className={index === active ? 'is-active' : undefined}
              onMouseDown={(event) => { event.preventDefault(); choose(option); }}
              onMouseEnter={() => setActive(index)}
            >
              {option.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}