export default function Toast({ toast }) {
  return (
    <div className="toast-region" role="status" aria-live="polite" aria-atomic="true">
      {toast && (
        <div
          key={toast.id}
          className={`toast toast--${toast.tone || 'info'}${toast.leaving ? ' is-leaving' : ''}`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
