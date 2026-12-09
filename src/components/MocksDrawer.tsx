import { Pencil, Plus, RotateCw, Trash2, X } from 'lucide-react';
import type { MockOverride } from '../types/workbench';
import { formatDelayLabel } from '../utils/formatters';

interface MocksDrawerProps {
  open: boolean;
  mocks: MockOverride[];
  onClose: () => void;
  onToggleMock: (id: string) => void;
  onEditMock: (mock: MockOverride) => void;
  onNewMock: () => void;
  onDeleteMock: (id: string) => void;
  onPauseAll: () => void;
  onClearAll: () => void;
  onReloadPage: () => void;
}

function MockStatusTag({
  status,
  networkError,
}: {
  status: number;
  networkError?: boolean;
}) {
  const isErr = Boolean(networkError) || status === 0 || status >= 400;
  const isOk = !isErr && status >= 200 && status < 300;
  const label = networkError || status === 0 ? 'NET ERR' : String(status);

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
        isOk
          ? 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#22c55e]'
          : isErr
            ? 'border-[#ef4444]/40 bg-[#ef4444]/10 text-[#ef4444]'
            : 'border-[#27272a] bg-zinc-900 text-zinc-300'
      }`}
    >
      {label}
    </span>
  );
}

export function MocksDrawer({
  open,
  mocks,
  onClose,
  onToggleMock,
  onEditMock,
  onNewMock,
  onDeleteMock,
  onPauseAll,
  onClearAll,
  onReloadPage,
}: MocksDrawerProps) {
  if (!open) return null;

  const activeCount = mocks.filter((m) => m.enabled).length;
  const allPaused = mocks.length > 0 && activeCount === 0;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mocks-drawer-title"
    >
      <div className="flex h-full w-full max-w-lg flex-col border-l border-[#27272a] bg-[#09090b] text-[#fafafa]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#27272a] p-4">
          <div>
            <h2
              id="mocks-drawer-title"
              className="text-sm font-semibold tracking-tight"
            >
              Mocks ({activeCount} active)
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Toggle, edit, or pause saved fetch &amp; XHR overrides.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Mocks Drawer"
            className="rounded border border-transparent p-1.5 text-zinc-400 hover:border-[#27272a] hover:text-[#fafafa]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Actions Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#27272a] bg-zinc-950/60 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onNewMock}
              className="inline-flex items-center gap-1 rounded border border-[#fafafa] bg-[#fafafa] px-2.5 py-1 text-[11px] font-medium text-[#09090b] hover:bg-zinc-200"
            >
              <Plus className="h-3 w-3" />
              <span>New Mock</span>
            </button>

            <button
              type="button"
              disabled={mocks.length === 0}
              onClick={onPauseAll}
              className="rounded border border-[#27272a] bg-[#09090b] px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa] disabled:opacity-40"
            >
              {allPaused ? 'Resume All' : 'Pause All'}
            </button>

            <button
              type="button"
              disabled={mocks.length === 0}
              onClick={onClearAll}
              className="rounded border border-[#27272a] bg-[#09090b] px-2.5 py-1 text-[11px] text-zinc-400 hover:bg-zinc-900 hover:text-[#fafafa] disabled:opacity-40"
            >
              Clear All
            </button>
          </div>

          <button
            type="button"
            onClick={onReloadPage}
            className="inline-flex items-center gap-1 rounded border border-[#27272a] bg-[#09090b] px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]"
          >
            <RotateCw className="h-3 w-3" />
            <span>Reload Page to Apply</span>
          </button>
        </div>

        {/* Mock List */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {mocks.length === 0 ? (
            <div className="rounded-md border border-[#27272a] bg-zinc-950 p-8 text-center">
              <p className="text-xs font-medium text-zinc-300">
                No mock overrides saved
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Open any request&apos;s Types &amp; Mock tab or click{' '}
                <span className="text-zinc-300">New Mock</span> to create an
                override.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {mocks.map((mock) => {
                const delayLabel = formatDelayLabel(mock.delayMs);
                return (
                  <li
                    key={mock.id}
                    className="rounded-md border border-[#27272a] bg-zinc-950 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-[#27272a] bg-[#09090b] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#fafafa]">
                            {mock.method}
                          </span>
                          <MockStatusTag
                            status={mock.status}
                            networkError={mock.networkError}
                          />
                          {delayLabel && (
                            <span className="rounded border border-[#27272a] bg-[#09090b] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                              +{delayLabel}
                            </span>
                          )}
                        </div>
                        <p className="break-all font-mono text-[11px] text-zinc-300">
                          {mock.urlPattern}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={mock.enabled}
                          onClick={() => onToggleMock(mock.id)}
                          className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors ${
                            mock.enabled
                              ? 'border-[#22c55e]/60 bg-[#22c55e]/20 justify-end'
                              : 'border-[#27272a] bg-[#09090b] justify-start'
                          }`}
                          title={mock.enabled ? 'Pause mock' : 'Enable mock'}
                        >
                          <span
                            className={`h-4 w-4 rounded-full transition-colors ${
                              mock.enabled ? 'bg-[#22c55e]' : 'bg-zinc-600'
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => onEditMock(mock)}
                          aria-label="Edit mock"
                          className="rounded border border-[#27272a] bg-[#09090b] p-1.5 text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteMock(mock.id)}
                          aria-label="Delete mock"
                          className="rounded border border-[#27272a] bg-[#09090b] p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-[#ef4444]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
