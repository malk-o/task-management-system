/**
 * <Button>Save</Button>   <Button variant="danger">Delete</Button>   <Button loading>Saving</Button>
 * variants: primary (default), secondary, danger, ghost. `loading` disables the button and shows a spinner.
 */
export default function Button({
  variant = 'primary', loading = false, disabled = false, type = 'button', className = '', children, ...rest
}) {
  return (
    <button
      type={type}
      className={`btn btn-${variant} ${className}`.trim()}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <span className="spinner spinner-sm" aria-hidden="true" />}
      {children}
    </button>
  );
}
