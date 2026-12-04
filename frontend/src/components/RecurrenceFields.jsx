import { FormField } from './ui';

export const WEEKDAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 7, label: 'Sun' },
];

/** Today as YYYY-MM-DD in the browser's calendar, for the `min` of date inputs. */
export const todayIso = () => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
};

export const emptyRepeat = { frequency: '', daysOfWeek: [], dayOfMonth: 1, endDate: '' };

/** Returns an error message for the repeat choice, or '' when it is fine. */
export function validateRepeat(repeat) {
  if (!repeat.frequency) return '';
  if (repeat.frequency === 'WEEKLY' && repeat.daysOfWeek.length === 0) {
    return 'Choose at least one day of the week';
  }
  if (repeat.frequency === 'MONTHLY') {
    const day = Number(repeat.dayOfMonth);
    if (!Number.isInteger(day) || day < 1 || day > 31) return 'Day of the month must be between 1 and 31';
  }
  if (repeat.endDate && repeat.endDate < todayIso()) return 'The end date cannot be in the past';
  return '';
}

/** The request body for POST /api/recurrence-rules (the template task id is added by the caller). */
export const repeatToRule = (repeat) => ({
  frequency: repeat.frequency,
  daysOfWeek: repeat.frequency === 'WEEKLY' ? repeat.daysOfWeek : null,
  dayOfMonth: repeat.frequency === 'MONTHLY' ? Number(repeat.dayOfMonth) : null,
  endDate: repeat.endDate || null,
});

/**
 * FR1 (Member A): the "Repeat this task" choice, shared by the Create task form (optional) and the
 * Recurring page. `value` is { frequency, daysOfWeek, dayOfMonth, endDate }; frequency '' means no repeat.
 */
export default function RecurrenceFields({ value, onChange, optional = false, error = '' }) {
  const set = (changes) => onChange({ ...value, ...changes });
  const toggleDay = (day) => set({
    daysOfWeek: value.daysOfWeek.includes(day)
      ? value.daysOfWeek.filter((d) => d !== day)
      : [...value.daysOfWeek, day].sort(),
  });

  return (
    <>
      <FormField label={optional ? 'Repeat this task (optional)' : 'Repeats'}>
        {(field) => (
          <select {...field} value={value.frequency} onChange={(e) => set({ frequency: e.target.value })}>
            {optional && <option value="">Does not repeat</option>}
            <option value="DAILY">Daily</option>
            <option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option>
          </select>
        )}
      </FormField>

      {value.frequency === 'WEEKLY' && (
        <fieldset className="repeat-days">
          <legend>On these days</legend>
          {WEEKDAYS.map((day) => (
            <label key={day.value}>
              <input
                type="checkbox"
                checked={value.daysOfWeek.includes(day.value)}
                onChange={() => toggleDay(day.value)}
              />
              {day.label}
            </label>
          ))}
        </fieldset>
      )}

      {value.frequency === 'MONTHLY' && (
        <FormField label="Day of the month">
          {(field) => (
            <input
              {...field}
              type="number"
              min="1"
              max="31"
              value={value.dayOfMonth}
              onChange={(e) => set({ dayOfMonth: e.target.value })}
            />
          )}
        </FormField>
      )}

      {value.frequency && (
        <FormField label="Ends on (optional)" error={error}>
          {(field) => (
            <input
              {...field}
              type="date"
              min={todayIso()}
              value={value.endDate}
              onChange={(e) => set({ endDate: e.target.value })}
            />
          )}
        </FormField>
      )}
    </>
  );
}
