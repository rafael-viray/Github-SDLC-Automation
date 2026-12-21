interface StatusMessageProps {
  kind: 'loading' | 'empty' | 'error';
  title: string;
  message?: string;
  onRetry?: () => void;
}

/** Loading, empty and error states shared by all dashboard views. */
export default function StatusMessage({ kind, title, message, onRetry }: StatusMessageProps) {
  return (
    <div
      className={`status status--${kind}`}
      role={kind === 'error' ? 'alert' : 'status'}
      aria-live={kind === 'error' ? 'assertive' : 'polite'}
    >
      {kind === 'loading' && <span className="spinner" aria-hidden="true" />}
      <h2 className="status__title">{title}</h2>
      {message && <p className="status__message">{message}</p>}
      {onRetry && (
        <button type="button" className="button" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
