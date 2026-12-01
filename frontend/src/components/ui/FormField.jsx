import { useId } from 'react';

/**
 * A label, an input and a validation message that screen readers announce.
 *   <FormField label="Name" error={errors.name} hint="2 to 80 characters">
 *     {(field) => <input {...field} value={name} onChange={(e) => setName(e.target.value)} />}
 *   </FormField>
 * `field` carries id, aria-invalid and aria-describedby. Works with input, select and textarea.
 */
export default function FormField({ label, error, hint, children }) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`form-field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': error ? 'true' : undefined, 'aria-describedby': describedBy })}
      {hint && <small id={hintId} className="form-hint">{hint}</small>}
      {error && <small id={errorId} className="form-error" role="alert">{error}</small>}
    </div>
  );
}
