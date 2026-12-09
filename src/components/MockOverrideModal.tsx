import { useState, type FormEvent } from 'react';
import { X, Zap } from 'lucide-react';
import type { MockOverride } from '../types/workbench';
import { formatJsonString } from '../utils/formatters';

interface MockOverrideModalProps {
  open: boolean;
  initialMock: MockOverride;
  onClose: () => void;
  onSave: (mock: MockOverride) => Promise<void>;
}

const MOCK_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', '*'] as const;

const DELAY_PRESETS = [
  { label: '0ms', value: 0 },
  { label: '500ms', value: 500 },
  { label: '1.5s', value: 1500 },
  { label: '3s', value: 3000 },
  { label: '5s', value: 5000 },
] as const;

const STATUS_PRESETS = [
  { label: '200 OK', status: 200, networkError: false },
  { label: '401 Unauthorized', status: 401, networkError: false },
  { label: '403 Forbidden', status: 403, networkError: false },
  { label: '429 Rate Limit', status: 429, networkError: false },
  { label: '500 Server Error', status: 500, networkError: false },
  { label: 'Network Error', status: 0, networkError: true },
] as const;

export function MockOverrideModal({
  open,
  initialMock,
  onClose,
  onSave,
}: MockOverrideModalProps) {
  const [method, setMethod] = useState(initialMock.method || 'GET');
  const [urlPattern, setUrlPattern] = useState(initialMock.urlPattern || '');
  const [status, setStatus] = useState(initialMock.status ?? 200);
  const [delayMs, setDelayMs] = useState(initialMock.delayMs ?? 0);
  const [networkError, setNetworkError] = useState(
    Boolean(initialMock.networkError) || initialMock.status === 0,
  );
  const [body, setBody] = useState(initialMock.body || '{}');
  const [enabled, setEnabled] = useState(initialMock.enabled);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!urlPattern.trim()) return;
    setSaving(true);
    try {
      await onSave({
        ...initialMock,
        method: method.toUpperCase(),
        urlPattern: urlPattern.trim(),
        status: networkError ? 0 : status || 200,
        delayMs: Math.max(0, Number(delayMs) || 0),
        networkError,
        body,
        enabled,
        updatedAt: Date.now(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mock-override-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-md border border-[#27272a] bg-[#09090b] text-[#fafafa]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#27272a] p-4">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#fafafa]" />
            <h2
              id="mock-override-title"
              className="text-sm font-semibold tracking-tight"
            >
              Inject Mock Override
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Mock Override Modal"
            className="rounded border border-transparent p-1.5 text-zinc-400 hover:border-[#27272a] hover:text-[#fafafa]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4"
        >
          {/* Method & URL Pattern */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Match Target
              </span>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                <span>Active</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => setEnabled((v) => !v)}
                  className={`inline-flex h-5 w-10 items-center rounded-full border p-0.5 transition-colors ${
                    enabled
                      ? 'justify-end border-[#22c55e]/60 bg-[#22c55e]/20'
                      : 'justify-start border-[#27272a] bg-zinc-950'
                  }`}
                >
                  <span
                    className={`h-3.5 w-3.5 rounded-full ${
                      enabled ? 'bg-[#22c55e]' : 'bg-zinc-600'
                    }`}
                  />
                </button>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                aria-label="Mock HTTP Method"
                className="rounded border border-[#27272a] bg-zinc-950 px-2.5 py-2 font-mono text-xs font-semibold text-[#fafafa] focus:border-zinc-500 focus:outline-none"
              >
                {MOCK_METHODS.map((m) => (
                  <option key={m} value={m} className="bg-[#09090b]">
                    {m}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={urlPattern}
                onChange={(e) => setUrlPattern(e.target.value)}
                placeholder="https://api.example.com/v1/users or */users*"
                aria-label="Mock URL Pattern"
                className="min-w-0 flex-1 rounded border border-[#27272a] bg-zinc-950 px-3 py-2 font-mono text-xs text-[#fafafa] placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Response Delay & Faults */}
          <div className="space-y-3 rounded-md border border-[#27272a] bg-zinc-950 p-4">
            <h3 className="text-xs font-semibold tracking-tight text-[#fafafa]">
              Response Delay &amp; Faults
            </h3>

            {/* Delay (ms) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="mock-delay-input"
                  className="text-[11px] font-medium text-zinc-400"
                >
                  Delay (ms)
                </label>
                <input
                  id="mock-delay-input"
                  type="number"
                  min={0}
                  max={60000}
                  step={50}
                  value={delayMs}
                  onChange={(e) =>
                    setDelayMs(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-24 rounded border border-[#27272a] bg-[#09090b] px-2.5 py-1 font-mono text-xs text-[#fafafa] focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {DELAY_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setDelayMs(preset.value)}
                    className={`rounded border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      delayMs === preset.value
                        ? 'border-[#fafafa] bg-[#fafafa] text-[#09090b]'
                        : 'border-[#27272a] bg-[#09090b] text-zinc-300 hover:bg-zinc-900'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Status Presets */}
            <div className="space-y-2 border-t border-[#27272a] pt-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-medium text-zinc-400">
                  Quick Status Presets
                </span>
                {!networkError && (
                  <input
                    type="number"
                    min={100}
                    max={599}
                    value={status}
                    onChange={(e) =>
                      setStatus(Number(e.target.value) || 200)
                    }
                    aria-label="Custom HTTP Status Code"
                    className="w-20 rounded border border-[#27272a] bg-[#09090b] px-2 py-1 font-mono text-xs text-[#fafafa] focus:border-zinc-500 focus:outline-none"
                  />
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {STATUS_PRESETS.map((preset) => {
                  const isActive = preset.networkError
                    ? networkError
                    : !networkError && status === preset.status;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setNetworkError(preset.networkError);
                        setStatus(preset.status);
                      }}
                      className={`rounded border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                        isActive
                          ? 'border-[#fafafa] bg-[#fafafa] text-[#09090b]'
                          : 'border-[#27272a] bg-[#09090b] text-zinc-300 hover:bg-zinc-900'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Mock Response Body */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                Mock Response JSON
              </span>
              {!networkError && (
                <button
                  type="button"
                  onClick={() => setBody(formatJsonString(body))}
                  className="rounded border border-[#27272a] bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]"
                >
                  Format JSON
                </button>
              )}
            </div>

            {networkError ? (
              <div className="rounded border border-[#ef4444]/40 bg-[#ef4444]/10 p-3 font-mono text-xs text-[#ef4444]">
                Simulates offline drop / connection failure by rejecting fetch
                and dispatching XHR error.
              </div>
            ) : (
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={7}
                spellCheck={false}
                className="w-full rounded border border-[#27272a] bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-[#fafafa] focus:border-zinc-500 focus:outline-none"
              />
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-[#27272a] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#27272a] bg-transparent px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !urlPattern.trim()}
              className="rounded border border-[#fafafa] bg-[#fafafa] px-3.5 py-1.5 text-xs font-medium text-[#09090b] hover:bg-zinc-200 disabled:opacity-40"
            >
              {saving ? 'Saving...' : 'Save Mock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
