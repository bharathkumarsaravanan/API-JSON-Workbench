import { useState, type FormEvent } from 'react';
import { Check, KeyRound, ShieldCheck, X } from 'lucide-react';
import type { LicenseProvider, ProLicenseState } from '../types/workbench';
import {
  activateProLicense,
  DEFAULT_LICENSE_ENDPOINTS,
  DEV_TEST_LICENSE_KEY,
  getDefaultLicenseConfig,
} from '../utils/license';

interface ProModalProps {
  open: boolean;
  currentLicense: ProLicenseState | null;
  onClose: () => void;
  onSave: (state: ProLicenseState | null) => Promise<void>;
}

const PROVIDER_LABELS: Record<LicenseProvider, string> = {
  dodo: 'Dodo Payments',
  lemonsqueezy: 'Lemon Squeezy',
  custom: 'Custom Endpoint',
};

export function ProModal({
  open,
  currentLicense,
  onClose,
  onSave,
}: ProModalProps) {
  const defaults = getDefaultLicenseConfig();
  const initialProvider: LicenseProvider =
    currentLicense?.provider && currentLicense.provider !== 'dev-test'
      ? currentLicense.provider
      : defaults.provider;
  const initialEndpoint =
    currentLicense?.endpoint &&
    currentLicense.endpoint !== 'local://dev-test'
      ? currentLicense.endpoint
      : defaults.endpoint;

  const [provider, setProvider] = useState<LicenseProvider>(initialProvider);
  const [endpoint, setEndpoint] = useState(initialEndpoint);
  const [draftKey, setDraftKey] = useState(currentLicense?.licenseKey ?? '');
  const [activating, setActivating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!open) return null;

  function handleProviderChange(nextProvider: LicenseProvider) {
    setProvider(nextProvider);
    setError(null);
    if (nextProvider !== 'custom') {
      setEndpoint(DEFAULT_LICENSE_ENDPOINTS[nextProvider]);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setActivating(true);
    setError(null);
    setStatusMessage(null);
    try {
      const result = await activateProLicense({
        licenseKey: draftKey,
        provider,
        endpoint,
      });
      await onSave(result.state);
      setStatusMessage(result.message);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'License activation failed.',
      );
    } finally {
      setActivating(false);
    }
  }

  async function handleDeactivate() {
    setActivating(true);
    setError(null);
    try {
      setDraftKey('');
      await onSave(null);
      onClose();
    } finally {
      setActivating(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-modal-title"
    >
      <div className="w-full max-w-md rounded-md border border-[#27272a] bg-[#09090b] p-4 text-[#fafafa]">
        <div className="flex items-center justify-between border-b border-[#27272a] pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#fafafa]" />
            <h2
              id="pro-modal-title"
              className="text-sm font-semibold tracking-tight"
            >
              API Workbench Pro License
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded border border-transparent p-1 text-zinc-400 hover:border-[#27272a] hover:text-[#fafafa]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          {currentLicense ? (
            <div className="flex items-center justify-between rounded border border-[#27272a] bg-zinc-950 px-2.5 py-2 text-xs">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#fafafa]" />
                <div>
                  <div className="font-medium text-[#fafafa]">
                    Pro Active ({currentLicense.provider})
                  </div>
                  <div className="font-mono text-[10px] text-zinc-400">
                    Unlocks Types &amp; Mock, Diff, and Inject Mock Override
                  </div>
                </div>
              </div>
              <Check className="h-4 w-4 text-[#fafafa]" />
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-zinc-400">
              Activate a license via Dodo Payments or Lemon Squeezy to unlock{' '}
              <span className="text-[#fafafa]">Types &amp; Mock</span>,{' '}
              <span className="text-[#fafafa]">Diff</span>, and{' '}
              <span className="text-[#fafafa]">Inject Mock Override</span>.
            </p>
          )}

          <div>
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Validation Provider
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['dodo', 'lemonsqueezy', 'custom'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleProviderChange(p)}
                  className={`rounded border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                    provider === p
                      ? 'border-[#fafafa] bg-[#fafafa] text-[#09090b]'
                      : 'border-[#27272a] bg-zinc-950 text-zinc-300 hover:bg-zinc-900'
                  }`}
                >
                  {PROVIDER_LABELS[p]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="license-endpoint-input"
              className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-zinc-400"
            >
              Activation Endpoint URL
            </label>
            <input
              id="license-endpoint-input"
              type="url"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="https://live.dodopayments.com/licenses/activate"
              className="w-full rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 font-mono text-[11px] text-[#fafafa] placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="pro-license-input"
                className="text-[11px] font-medium uppercase tracking-wider text-zinc-400"
              >
                License Key
              </label>
              <button
                type="button"
                onClick={() => {
                  setDraftKey(DEV_TEST_LICENSE_KEY);
                  setError(null);
                }}
                className="font-mono text-[10px] text-zinc-400 underline decoration-zinc-700 underline-offset-2 hover:text-[#fafafa]"
              >
                Use {DEV_TEST_LICENSE_KEY}
              </button>
            </div>
            <input
              id="pro-license-input"
              type="text"
              value={draftKey}
              onChange={(e) => {
                setDraftKey(e.target.value);
                setError(null);
              }}
              placeholder={`Enter license key or ${DEV_TEST_LICENSE_KEY}`}
              className="w-full rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-[#fafafa] placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded border border-[#27272a] bg-zinc-950 px-2.5 py-2 font-mono text-[11px] text-zinc-300">
              {error}
            </div>
          )}

          {statusMessage && (
            <div className="rounded border border-[#27272a] bg-zinc-950 px-2.5 py-2 font-mono text-[11px] text-[#fafafa]">
              {statusMessage}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {currentLicense ? (
              <button
                type="button"
                onClick={handleDeactivate}
                disabled={activating}
                className="rounded border border-[#27272a] bg-transparent px-2.5 py-1.5 text-xs text-zinc-400 hover:bg-zinc-900 hover:text-[#fafafa] disabled:opacity-50"
              >
                Deactivate
              </button>
            ) : (
              <span className="text-[11px] text-zinc-500">
                Test key: <code className="text-zinc-300">{DEV_TEST_LICENSE_KEY}</code>
              </span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-[#27272a] bg-transparent px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={activating || !draftKey.trim()}
                className="rounded border border-[#fafafa] bg-[#fafafa] px-3 py-1.5 text-xs font-medium text-[#09090b] hover:bg-zinc-200 disabled:opacity-40"
              >
                {activating ? 'Validating...' : 'Activate'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
