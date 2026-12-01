import Button from './Button.jsx';

/** <ErrorState message={error} onRetry={load} /> when a page could not load its data. */
export default function ErrorState({ message, onRetry = null }) {
  return (
    <div className="error-state" role="alert">
      <p>{message || 'Something went wrong.'}</p>
      {onRetry && <Button variant="secondary" onClick={onRetry}>Try again</Button>}
    </div>
  );
}
