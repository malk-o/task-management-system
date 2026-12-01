import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';

const ConfirmContext = createContext(null);

/**
 * Ask before something that cannot be undone. Returns a promise: true if the user confirms.
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title: 'Delete task?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return;
 * Built on the native <dialog>: focus stays inside, and Esc cancels.
 */
export function ConfirmProvider({ children }) {
  const [options, setOptions] = useState(null);
  const resolver = useRef(null);
  const dialogRef = useRef(null);
  const titleId = useId();

  const confirm = useCallback((request) => new Promise((resolve) => {
    resolver.current = resolve;
    setOptions(request);
  }), []);

  const close = useCallback((answer) => {
    if (resolver.current) resolver.current(answer);
    resolver.current = null;
    setOptions(null);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (options && dialog && !dialog.open) dialog.showModal();
  }, [options]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options && (
        <dialog
          ref={dialogRef}
          className="confirm-dialog"
          aria-labelledby={titleId}
          onCancel={(event) => { event.preventDefault(); close(false); }}
          onClick={(event) => { if (event.target === event.currentTarget) close(false); }}
        >
          <div className="confirm-body">
            <h2 id={titleId}>{options.title}</h2>
            {options.message && <p>{options.message}</p>}
          </div>
          <div className="confirm-actions">
            <button type="button" className="btn btn-secondary" autoFocus={options.danger} onClick={() => close(false)}>
              {options.cancelLabel || 'Cancel'}
            </button>
            <button type="button" className={`btn ${options.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)}>
              {options.confirmLabel || 'Confirm'}
            </button>
          </div>
        </dialog>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const context = useContext(ConfirmContext);
  if (!context) throw new Error('useConfirm must be used inside <ConfirmProvider>');
  return context;
}
