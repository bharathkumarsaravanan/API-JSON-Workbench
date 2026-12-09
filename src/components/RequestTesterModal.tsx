import { useState, type FormEvent } from 'react';
import { Plus, Send, Trash2, X } from 'lucide-react';
import type {
  ExecuteRequestPayload,
  ExecuteRequestResult,
} from '../types/workbench';
import { formatJsonString } from '../utils/formatters';

export interface RequestTesterDraft {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | null;
}

interface HeaderRow {
  id: number;
  key: string;
  value: string;
}

interface RequestTesterModalProps {
  open: boolean;
  initialDraft: RequestTesterDraft | null;
  onClose: () => void;
  onSend: (payload: ExecuteRequestPayload) => Promise<ExecuteRequestResult>;
}

const TESTER_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

function toHeaderRows(headers?: Record<string, string>): HeaderRow[] {
  const entries = Object.entries(headers || {});
  if (entries.length === 0) {
    return [{ id: 1, key: 'accept', value: 'application/json' }];
  }
  return entries.map(([key, value], idx) => ({
    id: idx + 1,
    key,
    value,
  }));
}

export function RequestTesterModal({
  open,
  initialDraft,
  onClose,
  onSend,
}: RequestTesterModalProps) {
  const [method, setMethod] = useState(
    (initialDraft?.method || 'GET').toUpperCase(),
  );
  const [url, setUrl] = useState(initialDraft?.url || '');
  const [headerRows, setHeaderRows] = useState<HeaderRow[]>(() =>
    toHeaderRows(initialDraft?.headers),
  );
  const [bodyText, setBodyText] = useState(() =>
    initialDraft?.body ? formatJsonString(initialDraft.body) : '',
  );
  const [activeSubTab, setActiveSubTab] = useState<'headers' | 'body'>(
    initialDraft?.body ? 'body' : 'headers',
  );
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  if (!open) return null;

  function handleAddHeader() {
    setHeaderRows((prev) => [
      ...prev,
      { id: Date.now() + prev.length, key: '', value: '' },
    ]);
  }

  function handleUpdateHeader(
    id: number,
    field: 'key' | 'value',
    value: string,
  ) {
    setHeaderRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
  }

  function handleRemoveHeader(id: number) {
    setHeaderRows((prev) => prev.filter((row) => row.id !== id));
  }

  function handleFormatBody() {
    if (!bodyText.trim()) return;
    setBodyText(formatJsonString(bodyText));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setFeedback({ ok: false, message: 'Enter a request URL first.' });
      return;
    }

    const headers: Record<string, string> = {};
    for (const row of headerRows) {
      const k = row.key.trim();
      if (k) {
        headers[k] = row.value;
      }
    }

    setSending(true);
    setFeedback(null);
    try {
      const result = await onSend({
        url: trimmedUrl,
        method,
        headers,
        body:
          method !== 'GET' && bodyText.trim() !== '' ? bodyText : null,
      });
      if (result.ok) {
        setFeedback({
          ok: true,
          message: 'Request sent — response captured in Live Feed.',
        });
      } else {
        setFeedback({
          ok: false,
          message: result.error || 'Request failed.',
        });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-tester-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-md border border-[#27272a] bg-[#09090b] text-[#fafafa]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#27272a] p-4">
          <div>
            <h2
              id="request-tester-title"
              className="text-sm font-semibold tracking-tight"
            >
              Request Tester
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Send a custom request through the active tab &amp; mock
              interceptor.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Request Tester"
            className="rounded border border-transparent p-1.5 text-zinc-400 hover:border-[#27272a] hover:text-[#fafafa]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
        >
          {/* Method + URL */}
          <div className="flex items-center gap-2">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              aria-label="HTTP Method"
              className="rounded border border-[#27272a] bg-zinc-950 px-2.5 py-2 font-mono text-xs font-semibold text-[#fafafa] focus:border-zinc-500 focus:outline-none"
            >
              {TESTER_METHODS.map((m) => (
                <option key={m} value={m} className="bg-[#09090b]">
                  {m}
                </option>
              ))}
            </select>

            <input
              type="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setFeedback(null);
              }}
              placeholder="https://api.example.com/v1/users"
              aria-label="Request URL"
              className="min-w-0 flex-1 rounded border border-[#27272a] bg-zinc-950 px-3 py-2 font-mono text-xs text-[#fafafa] placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          {/* Sub-tabs: Headers / Body */}
          <div className="flex items-center justify-between border-b border-[#27272a]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSubTab('headers')}
                className={`border-b-2 px-2 py-2 text-xs font-medium ${
                  activeSubTab === 'headers'
                    ? 'border-[#fafafa] text-[#fafafa]'
                    : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Headers ({headerRows.filter((r) => r.key.trim()).length})
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('body')}
                className={`border-b-2 px-2 py-2 text-xs font-medium ${
                  activeSubTab === 'body'
                    ? 'border-[#fafafa] text-[#fafafa]'
                    : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Body
              </button>
            </div>

            {activeSubTab === 'headers' ? (
              <button
                type="button"
                onClick={handleAddHeader}
                className="inline-flex items-center gap-1 rounded border border-[#27272a] bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]"
              >
                <Plus className="h-3 w-3" />
                <span>Add Header</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFormatBody}
                className="rounded border border-[#27272a] bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]"
              >
                Format JSON
              </button>
            )}
          </div>

          {activeSubTab === 'headers' ? (
            <div className="space-y-2">
              {headerRows.length === 0 ? (
                <p className="rounded border border-[#27272a] bg-zinc-950 p-3 text-center text-xs text-zinc-500">
                  No custom headers configured.
                </p>
              ) : (
                headerRows.map((row) => (
                  <div key={row.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={row.key}
                      onChange={(e) =>
                        handleUpdateHeader(row.id, 'key', e.target.value)
                      }
                      placeholder="Header name"
                      className="w-40 rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px] text-[#fafafa] placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={row.value}
                      onChange={(e) =>
                        handleUpdateHeader(row.id, 'value', e.target.value)
                      }
                      placeholder="Value"
                      className="min-w-0 flex-1 rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px] text-[#fafafa] placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveHeader(row.id)}
                      aria-label="Remove header"
                      className="rounded border border-[#27272a] bg-zinc-950 p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-[#fafafa]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {method === 'GET' && (
                <p className="text-[11px] text-zinc-500">
                  GET requests omit the request body when sent.
                </p>
              )}
              <textarea
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                rows={7}
                spellCheck={false}
                disabled={method === 'GET'}
                placeholder='{"key": "value"}'
                className="w-full rounded border border-[#27272a] bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-[#fafafa] placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none disabled:opacity-50"
              />
            </div>
          )}

          {feedback && (
            <div
              className={`rounded border px-3 py-2 text-xs ${
                feedback.ok
                  ? 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#22c55e]'
                  : 'border-[#ef4444]/40 bg-[#ef4444]/10 text-[#ef4444]'
              }`}
            >
              {feedback.message}
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-[#27272a] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#27272a] bg-transparent px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={sending || !url.trim()}
              className="inline-flex items-center gap-1.5 rounded border border-[#fafafa] bg-[#fafafa] px-3.5 py-1.5 text-xs font-medium text-[#09090b] hover:bg-zinc-200 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{sending ? 'Sending...' : 'Send Request'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
