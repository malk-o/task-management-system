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

export const emptyRepeat = {
  frequency: '', intervalCount: '1', daysOfWeek: [], dayOfMonth: 1, endDate: '',
};

/** Form values -> what the fields show, for editing an existing rule. */
export const ruleToRepeat = (rule) => ({
  frequency: rule.frequency,
  intervalCount: String(rule.intervalCount ?? 1),
  daysOfWeek: rule.daysOfWeek ?? [],
  dayOfMonth: rule.dayOfMonth ?? 1,
  endDate: rule.endDate ?? '',
});

/**
 * One message per field, '' when the field is fine. Messages are shown next to the field they are about.
 * `checkEndDate` is false when editing, so an old rule whose end date has passed can still be saved.
 */
export function validateRepeatFields(repeat, { checkEndDate = true } = {}) {
  const errors = { interval: '', days: '', dayOfMonth: '', endDate: '' };
  if (!repeat.frequency) return errors;
  if (repeat.frequency !== 'MONTHLY') {
    const interval = Number(repeat.intervalCount);
    if (repeat.intervalCount === '' || !Number.isInteger(interval) || interval < 1) {
      errors.interval = 'Enter a whole number of 1 or more';
    }
  }
  if (repeat.frequency === 'WEEKLY' && repeat.daysOfWeek.length === 0) {
    errors.days = 'Choose at least one day of the week';
  }
  if (repeat.frequency === 'MONTHLY') {
    const day = Number(repeat.dayOfMonth);
    if (!Number.isInteger(day) || day < 1 || day > 31) errors.dayOfMonth = 'Day of the month must be between 1 and 31';
  }
  if (checkEndDate && repeat.endDate && repeat.endDate < todayIso()) {
    errors.endDate = 'The end date cannot be in the past';
  }
  return errors;
}

export const hasErrors = (errors) => Object.values(errors).some(Boolean);

/** The first message, for forms that show one line (the Create task form). '' when everything is fine. */
export const validateRepeat = (repeat) => Object.values(validateRepeatFields(repeat)).find(Boolean) ?? '';

/** The request body for POST or PATCH /api/recurrence-rules (the template task id is added by the caller). */
export const repeatToRule = (repeat) => ({
  frequency: repeat.frequency,
  intervalCount: repeat.frequency === 'MONTHLY' ? 1 : Number(repeat.intervalCount),
  daysOfWeek: repeat.frequency === 'WEEKLY' ? repeat.daysOfWeek : null,
  dayOfMonth: repeat.frequency === 'MONTHLY' ? Number(repeat.dayOfMonth) : null,
  endDate: repeat.endDate || null,
});

const plural = (n, word) => (n === 1 ? word : `${word}s`);

/** 'Every 2 weeks on Mon, Wed', 'Every day', 'Every month on day 15', with the end date if there is one. */
export function describeRule(rule) {
  const every = rule.intervalCount ?? 1;
  let text;
  if (rule.frequency === 'WEEKLY') {
    const names = (rule.daysOfWeek ?? []).map((d) => WEEKDAYS.find((day) => day.value === d)?.label).join(', ');
    text = `${every === 1 ? 'Every week' : `Every ${every} weeks`} on ${names}`;
  } else if (rule.frequency === 'MONTHLY') {
    text = `Every month on day ${rule.dayOfMonth}`;
  } else {
    text = every === 1 ? 'Every day' : `Every ${every} ${plural(every, 'day')}`;
  }
  return rule.endDate ? `${text}, until ${rule.endDate}` : text;
}

/**
 * FR1 (Member A): the "Repeat" choice, shared by the Create task form (optional), the new-rule form and the
 * edit form on the Recurring page. `value` is { frequency, intervalCount, daysOfWeek, dayOfMonth, endDate };
 * frequency '' means no repeat. `errors` is the result of validateRepeatFields.
 */
export default function RecurrenceFields({
  value, onChange, optional = false, errors = {}, hideEndDate = false,
}) {
  const set = (changes) => onChange({ ...value, ...changes });
  const toggleDay = (day) => set({
    daysOfWeek: value.daysOfWeek.includes(day)
      ? value.daysOfWeek.filter((d) => d !== day)
      : [...value.daysOfWeek, day].sort(),
  });
  const unit = value.frequency === 'WEEKLY' ? 'week' : 'day';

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

      {(value.frequency === 'DAILY' || value.frequency === 'WEEKLY') && !optional && (
        <FormField
          label="Repeat every"
          error={errors.interval}
          hint={`Number of ${unit}s between repeats. 1 means every ${unit}.`}
        >
          {(field) => (
            <input
              {...field}
              type="number"
              min="1"
              step="1"
              value={value.intervalCount}
              onChange={(e) => set({ intervalCount: e.target.value })}
            />
          )}
        </FormField>
      )}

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
          {errors.days && <small className="form-error" role="alert">{errors.days}</small>}
        </fieldset>
      )}

      {value.frequency === 'MONTHLY' && (
        <FormField label="Day of the month" error={errors.dayOfMonth}>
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

      {value.frequency && !hideEndDate && (
        <FormField label="Ends on (optional)" error={errors.endDate}>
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
