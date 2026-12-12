import { useEffect, useRef, useState } from 'react';
import type { EndpointInput, EndpointView } from '../types';
const defaults: EndpointInput = {
  name: '',
  url: '',
  method: 'GET',
  expectedStatus: 200,
  intervalSeconds: 30,
  timeoutMs: 5000,
  degradedAfterMs: 1000,
  enabled: true,
};
export function EndpointForm({
  endpoint,
  onClose,
  onSave,
}: {
  endpoint: EndpointView | null;
  onClose: () => void;
  onSave: (input: EndpointInput) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<EndpointInput>(
    endpoint
      ? {
          name: endpoint.name,
          url: endpoint.url,
          method: endpoint.method,
          expectedStatus: endpoint.expectedStatus,
          intervalSeconds: endpoint.intervalSeconds,
          timeoutMs: endpoint.timeoutMs,
          degradedAfterMs: endpoint.degradedAfterMs,
          enabled: endpoint.enabled,
        }
      : defaults,
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => previous?.focus();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="endpoint-dialog"
      aria-labelledby="form-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          setError('');
          void onSave(form).catch((error) => {
            setError(error instanceof Error ? error.message : 'Could not save endpoint.');
            setBusy(false);
          });
        }}
      >
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">MONITOR CONFIGURATION</p>
            <h2 id="form-title">{endpoint ? 'Edit endpoint' : 'Add an endpoint'}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close endpoint form"
            disabled={busy}
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <label>
          Endpoint name
          <input
            autoFocus
            required
            maxLength={100}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="e.g. Catalog API"
          />
        </label>
        <label>
          Endpoint URL
          <input
            type="url"
            required
            maxLength={2048}
            value={form.url}
            onChange={(event) => setForm({ ...form, url: event.target.value })}
            placeholder="https://api.example.com/health"
          />
        </label>
        <div className="form-grid">
          <label>
            HTTP method
            <select
              value={form.method}
              onChange={(event) =>
                setForm({ ...form, method: event.target.value as EndpointInput['method'] })
              }
            >
              {['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].map((method) => (
                <option key={method}>{method}</option>
              ))}
            </select>
          </label>
          <label>
            Expected HTTP status
            <input
              type="number"
              required
              min={200}
              max={599}
              step={1}
              value={form.expectedStatus}
              onChange={(event) => setForm({ ...form, expectedStatus: Number(event.target.value) })}
            />
          </label>
          <label>
            Interval (seconds)
            <input
              type="number"
              required
              min={5}
              max={86400}
              step={1}
              value={form.intervalSeconds}
              onChange={(event) =>
                setForm({ ...form, intervalSeconds: Number(event.target.value) })
              }
            />
          </label>
          <label>
            Timeout (ms)
            <input
              type="number"
              required
              min={100}
              max={30000}
              step={1}
              value={form.timeoutMs}
              onChange={(event) => setForm({ ...form, timeoutMs: Number(event.target.value) })}
            />
          </label>
          <label>
            Degraded above (ms)
            <input
              type="number"
              required
              min={1}
              max={30000}
              step={1}
              value={form.degradedAfterMs}
              onChange={(event) =>
                setForm({ ...form, degradedAfterMs: Number(event.target.value) })
              }
            />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
            />
            Enable automatic checks
          </label>
        </div>
        <p className="form-help">
          The selected HTTP method is sent on every check. Redirects are reported rather than
          followed.
        </p>
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-footer">
          <button type="button" className="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Saving…' : endpoint ? 'Save changes' : 'Create monitor'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
