/** <LoadingState label="Loading tasks…" /> while a page waits for its data. */
export default function LoadingState({ label = 'Loading…' }) {
  return (
    <div className="loading-state" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
