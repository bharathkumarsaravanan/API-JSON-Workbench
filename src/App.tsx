import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  FileCode2,
  Filter,
  GitCompare,
  KeyRound,
  Layers,
  Lock,
  Pin,
  PinOff,
  Search,
  Send,
  Sparkles,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import { JsonTreeViewer } from './components/JsonTreeViewer';
import { MockOverrideModal } from './components/MockOverrideModal';
import { MocksDrawer } from './components/MocksDrawer';
import { ProModal } from './components/ProModal';
import {
  RequestTesterModal,
  type RequestTesterDraft,
} from './components/RequestTesterModal';
import { StandaloneLayout } from './components/StandaloneLayout';
import {
  normalizeWebRoute,
  type CapturedRequest,
  type ExecuteRequestPayload,
  type ExecuteRequestResult,
  type MockOverride,
  type PinnedBaseline,
  type ProLicenseState,
  type RuntimeMessage,
  type WebRoute,
} from './types/workbench';
import {
  buildBaselineKey,
  buildCurlCommand,
  buildFetchCommand,
  computeStructuralDiff,
  formatDelayLabel,
  formatJsonString,
  isAnalyticsUrl,
  matchMockOverride,
  splitUrl,
  tryParseJson,
} from './utils/formatters';
import {
  generateTypesAndChaosMock,
  type GeminiGenerationResult,
} from './utils/gemini';
import {
  DEV_TEST_LICENSE_KEY,
  IS_DEV_BUILD,
  validateStoredProLicense,
} from './utils/license';
import {
  loadBaselines,
  loadGeminiApiKey,
  loadHideAnalytics,
  loadMocks,
  loadProLicense,
  saveBaselines,
  saveGeminiApiKey,
  saveHideAnalytics,
  saveMocks,
  saveProLicense,
} from './utils/storage';

type InspectorTab = 'payload' | 'types' | 'diff';
const METHOD_OPTIONS = ['ALL', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

function StatusBadge({ status }: { status: number }) {
  const label = status === 0 ? 'ERR' : String(status);
  let colorClass = 'border-[#27272a] bg-zinc-900 text-zinc-300';
  if (status >= 200 && status < 300) {
    colorClass = 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#22c55e]';
  } else if (status === 0 || status >= 400) {
    colorClass = 'border-[#ef4444]/40 bg-[#ef4444]/10 text-[#ef4444]';
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none ${colorClass}`}
    >
      {label}
    </span>
  );
}

function highlightMatches(text: string, query: string): ReactNode {
  if (!query.trim()) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let idx = lowerText.indexOf(lowerQuery, cursor);
  let matchKey = 0;

  while (idx !== -1) {
    if (idx > cursor) {
      parts.push(text.slice(cursor, idx));
    }
    parts.push(
      <mark
        key={matchKey++}
        className="rounded-xs bg-[#fafafa] px-0.5 text-[#09090b]"
      >
        {text.slice(idx, idx + query.length)}
      </mark>,
    );
    cursor = idx + query.length;
    idx = lowerText.indexOf(lowerQuery, cursor);
  }

  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return parts;
}

function countOccurrences(text: string, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q || !text) return 0;
  const hay = text.toLowerCase();
  let count = 0;
  let pos = hay.indexOf(q);
  while (pos !== -1) {
    count += 1;
    pos = hay.indexOf(q, pos + q.length);
  }
  return count;
}

function ProFeatureGate({
  featureName,
  onOpenProModal,
}: {
  featureName: string;
  onOpenProModal: () => void;
}) {
  return (
    <div className="rounded-md border border-[#27272a] bg-zinc-950 p-6 text-center">
      <Lock className="mx-auto mb-3 h-5 w-5 text-zinc-400" />
      <p className="text-xs font-semibold text-[#fafafa]">
        {featureName} requires Pro
      </p>
      <p className="mx-auto mt-1.5 max-w-xs text-[11px] leading-relaxed text-zinc-400">
        Activate a Dodo Payments or Lemon Squeezy license key to unlock{' '}
        <span className="text-zinc-200">Types &amp; Mock</span>,{' '}
        <span className="text-zinc-200">Diff</span>,{' '}
        <span className="text-zinc-200">Inject Mock Override</span>, and JSON
        path / code copy helpers.
      </p>
      <div className="mt-4 flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={onOpenProModal}
          className="inline-flex items-center gap-1.5 rounded border border-[#fafafa] bg-[#fafafa] px-3.5 py-1.5 text-xs font-medium text-[#09090b] hover:bg-zinc-200"
        >
          <KeyRound className="h-3.5 w-3.5" />
          <span>Activate Pro License</span>
        </button>
        {IS_DEV_BUILD && (
          <span className="font-mono text-[10px] text-zinc-500">
            Local test key: {DEV_TEST_LICENSE_KEY}
          </span>
        )}
      </div>
    </div>
  );
}

function App() {
  const isStandaloneWeb =
    typeof window !== 'undefined' && !window.chrome?.sidePanel;
  const [webRoute, setWebRoute] = useState<WebRoute>(() =>
    typeof window !== 'undefined'
      ? normalizeWebRoute(window.location.pathname)
      : '/',
  );

  const [requests, setRequests] = useState<CapturedRequest[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>('payload');

  // Top bar filters & modals
  const [urlFilter, setUrlFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [hideAnalytics, setHideAnalytics] = useState<boolean>(true);
  const [proLicense, setProLicense] = useState<ProLicenseState | null>(null);
  const [proModalOpen, setProModalOpen] = useState(false);

  // Request Tester & Mocks Drawer / Override Modal state
  const [testerOpen, setTesterOpen] = useState(false);
  const [testerDraft, setTesterDraft] = useState<RequestTesterDraft | null>(
    null,
  );
  const [mocksDrawerOpen, setMocksDrawerOpen] = useState(false);
  const [editingMock, setEditingMock] = useState<MockOverride | null>(null);

  // Copy As dropdown state
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const copyMenuRef = useRef<HTMLDivElement | null>(null);

  const isPro =
    IS_DEV_BUILD ||
    Boolean(
      proLicense?.licenseKey &&
        (proLicense.provider === 'dodo' ||
          proLicense.provider === 'lemonsqueezy'),
    );

  // Payload & Response tab state
  const [payloadSearch, setPayloadSearch] = useState('');
  const [copiedAction, setCopiedAction] = useState<string | null>(null);

  // Storage-backed baselines & mocks
  const [baselines, setBaselines] = useState<Record<string, PinnedBaseline>>({});
  const [mocks, setMocks] = useState<MockOverride[]>([]);

  // Types & Mock tab state
  const envGeminiKey = import.meta.env.VITE_GEMINI_API_KEY || '';
  const [userGeminiKey, setUserGeminiKey] = useState('');
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [artifactsByReqId, setArtifactsByReqId] = useState<
    Record<string, GeminiGenerationResult>
  >({});

  // Diff tab override baseline key
  const [manualBaselineKey, setManualBaselineKey] = useState<string>('');

  // Load persisted state and connect to Chrome runtime
  useEffect(() => {
    void loadMocks().then(setMocks);
    void loadProLicense().then((loaded) => {
      setProLicense(loaded);
      if (loaded) {
        void validateStoredProLicense(loaded).then((check) => {
          if (!check.valid) {
            setProLicense(null);
            void saveProLicense(null);
          } else if (
            loaded.provider === 'dodo' ||
            loaded.provider === 'lemonsqueezy'
          ) {
            const refreshed: ProLicenseState = {
              ...loaded,
              lastValidatedAt: Date.now(),
            };
            setProLicense(refreshed);
            void saveProLicense(refreshed);
          }
        });
      }
    });
    void loadGeminiApiKey().then(setUserGeminiKey);
    void loadBaselines().then(setBaselines);
    void loadHideAnalytics().then(setHideAnalytics);

    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      try {
        chrome.runtime.sendMessage(
          { type: 'API_WORKBENCH_GET_BUFFER' } satisfies RuntimeMessage,
          (response?: { requests?: CapturedRequest[] }) => {
            if (chrome.runtime.lastError) return;
            if (
              Array.isArray(response?.requests) &&
              response.requests.length > 0
            ) {
              setRequests(response.requests);
              setSelectedId((prev) => prev ?? response.requests![0].id);
            }
          },
        );
      } catch {
        // Running outside Chrome extension runtime
      }

      const listener = (message: RuntimeMessage) => {
        if (
          message &&
          message.type === 'API_WORKBENCH_CAPTURE' &&
          message.payload
        ) {
          setRequests((prev) => {
            const exists = prev.some((r) => r.id === message.payload.id);
            if (exists) return prev;
            return [message.payload, ...prev].slice(0, 250);
          });
          setSelectedId((prev) => prev ?? message.payload.id);
        }
      };

      chrome.runtime.onMessage.addListener(listener);
      return () => {
        chrome.runtime.onMessage.removeListener(listener);
      };
    }

    return undefined;
  }, []);

  // Close Copy As dropdown when clicking outside
  useEffect(() => {
    if (!copyMenuOpen) return undefined;
    const handleDocClick = (e: MouseEvent) => {
      if (
        copyMenuRef.current &&
        !copyMenuRef.current.contains(e.target as Node)
      ) {
        setCopyMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => {
      document.removeEventListener('mousedown', handleDocClick);
    };
  }, [copyMenuOpen]);

  const analyticsCount = useMemo(
    () => requests.filter((req) => isAnalyticsUrl(req.url)).length,
    [requests],
  );

  const filteredRequests = useMemo(() => {
    const query = urlFilter.trim().toLowerCase();
    return requests.filter((req) => {
      if (hideAnalytics && isAnalyticsUrl(req.url)) {
        return false;
      }
      if (methodFilter !== 'ALL' && req.method.toUpperCase() !== methodFilter) {
        return false;
      }
      if (query && !req.url.toLowerCase().includes(query)) {
        return false;
      }
      return true;
    });
  }, [requests, hideAnalytics, urlFilter, methodFilter]);

  const selectedRequest = useMemo(
    () => requests.find((r) => r.id === selectedId) ?? null,
    [requests, selectedId],
  );

  const selectedEndpointKey = useMemo(() => {
    if (!selectedRequest) return '';
    return buildBaselineKey(selectedRequest.method, selectedRequest.url);
  }, [selectedRequest]);

  const parsedResponse = useMemo(
    () => tryParseJson(selectedRequest?.responseBody),
    [selectedRequest],
  );

  const formattedResponse = useMemo(
    () => formatJsonString(selectedRequest?.responseBody),
    [selectedRequest],
  );

  const formattedRequest = useMemo(
    () => formatJsonString(selectedRequest?.requestBody),
    [selectedRequest],
  );

  const payloadMatchCount = useMemo(() => {
    if (!payloadSearch.trim() || !selectedRequest) return 0;
    const headersText = JSON.stringify({
      requestHeaders: selectedRequest.requestHeaders,
      responseHeaders: selectedRequest.responseHeaders ?? {},
    });
    return (
      countOccurrences(formattedResponse, payloadSearch) +
      countOccurrences(formattedRequest, payloadSearch) +
      countOccurrences(headersText, payloadSearch)
    );
  }, [payloadSearch, selectedRequest, formattedResponse, formattedRequest]);

  const markCopied = useCallback((tag: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedAction(tag);
    window.setTimeout(() => {
      setCopiedAction((current) => (current === tag ? null : current));
    }, 1500);
  }, []);

  const handleToggleHideAnalytics = useCallback(async () => {
    const next = !hideAnalytics;
    setHideAnalytics(next);
    await saveHideAnalytics(next);
  }, [hideAnalytics]);

  const handleClear = useCallback(() => {
    setRequests([]);
    setSelectedId(null);
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      try {
        chrome.runtime.sendMessage(
          { type: 'API_WORKBENCH_CLEAR_BUFFER' } satisfies RuntimeMessage,
          () => {
            void chrome.runtime.lastError;
          },
        );
      } catch {
        // Ignore outside Chrome
      }
    }
  }, []);

  const handleOpenTester = useCallback((draft: RequestTesterDraft | null) => {
    setTesterDraft(draft);
    setTesterOpen(true);
  }, []);

  const handleExecuteTesterRequest = useCallback(
    async (payload: ExecuteRequestPayload): Promise<ExecuteRequestResult> => {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        return new Promise<ExecuteRequestResult>((resolve) => {
          try {
            chrome.runtime.sendMessage(
              {
                type: 'API_WORKBENCH_EXECUTE_REQUEST',
                payload,
              } satisfies RuntimeMessage,
              (res?: ExecuteRequestResult) => {
                if (chrome.runtime.lastError) {
                  resolve({
                    ok: false,
                    error: chrome.runtime.lastError.message,
                  });
                  return;
                }
                resolve(res ?? { ok: true });
              },
            );
          } catch (err) {
            resolve({
              ok: false,
              error: err instanceof Error ? err.message : 'Execution failed.',
            });
          }
        });
      }

      // Standalone webpage fallback: check active mocks or issue real fetch
      const startTime = performance.now();
      const timestamp = Date.now();
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `tester-${timestamp}`;

      const matchedMock = isPro
        ? matchMockOverride(mocks, payload.method, payload.url)
        : undefined;

      if (matchedMock) {
        const delayMs = Math.max(0, Number(matchedMock.delayMs) || 0);
        if (delayMs > 0) {
          await new Promise((r) => window.setTimeout(r, delayMs));
        }

        const isFault =
          Boolean(matchedMock.networkError) || matchedMock.status === 0;
        const capture: CapturedRequest = {
          id,
          url: payload.url,
          method: payload.method,
          status: isFault ? 0 : matchedMock.status,
          statusText: isFault ? 'Network Error' : 'Mocked',
          duration: Math.max(1, Math.round(performance.now() - startTime)),
          requestHeaders: payload.headers,
          responseHeaders: isFault ? {} : { 'content-type': 'application/json' },
          requestBody: payload.body,
          responseBody: isFault
            ? 'TypeError: Failed to fetch (Mocked Network Error)'
            : matchedMock.body,
          timestamp,
          transport: 'tester',
          mocked: true,
        };
        setRequests((prev) => [capture, ...prev].slice(0, 250));
        setSelectedId(capture.id);
        return isFault
          ? { ok: false, error: 'Simulated Network Error (Mocked)' }
          : { ok: true };
      }

      try {
        const res = await fetch(payload.url, {
          method: payload.method,
          headers: payload.headers,
          ...(payload.method !== 'GET' && payload.body
            ? { body: payload.body }
            : {}),
        });
        const responseBody = await res.text();
        const responseHeaders: Record<string, string> = {};
        res.headers.forEach((v, k) => {
          responseHeaders[k] = v;
        });

        const capture: CapturedRequest = {
          id,
          url: payload.url,
          method: payload.method,
          status: res.status,
          statusText: res.statusText,
          duration: Math.round(performance.now() - startTime),
          requestHeaders: payload.headers,
          responseHeaders,
          requestBody: payload.body,
          responseBody,
          timestamp,
          transport: 'tester',
          mocked: false,
        };
        setRequests((prev) => [capture, ...prev].slice(0, 250));
        setSelectedId(capture.id);
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Network request failed.';
        const capture: CapturedRequest = {
          id,
          url: payload.url,
          method: payload.method,
          status: 0,
          statusText: 'Network Error',
          duration: Math.round(performance.now() - startTime),
          requestHeaders: payload.headers,
          requestBody: payload.body,
          responseBody: message,
          timestamp,
          transport: 'tester',
          mocked: false,
        };
        setRequests((prev) => [capture, ...prev].slice(0, 250));
        setSelectedId(capture.id);
        return { ok: false, error: message };
      }
    },
    [isPro, mocks],
  );

  const handleSaveProLicense = useCallback(
    async (state: ProLicenseState | null) => {
      await saveProLicense(state);
      setProLicense(state);
    },
    [],
  );

  const handlePinBaseline = useCallback(
    async (req: CapturedRequest) => {
      const key = buildBaselineKey(req.method, req.url);
      const next: Record<string, PinnedBaseline> = {
        ...baselines,
        [key]: {
          key,
          url: req.url,
          method: req.method,
          status: req.status,
          responseBody: req.responseBody,
          pinnedAt: Date.now(),
        },
      };
      setBaselines(next);
      await saveBaselines(next);
    },
    [baselines],
  );

  const handleUnpinBaseline = useCallback(
    async (key: string) => {
      const next = { ...baselines };
      delete next[key];
      setBaselines(next);
      await saveBaselines(next);
      if (manualBaselineKey === key) {
        setManualBaselineKey('');
      }
    },
    [baselines, manualBaselineKey],
  );

  const effectiveGeminiKey = userGeminiKey.trim() || envGeminiKey.trim();

  const currentArtifacts = selectedRequest
    ? artifactsByReqId[selectedRequest.id]
    : undefined;

  const currentMock = useMemo(() => {
    if (!selectedRequest) return undefined;
    return mocks.find(
      (m) =>
        m.urlPattern === selectedRequest.url &&
        m.method.toUpperCase() === selectedRequest.method.toUpperCase(),
    );
  }, [mocks, selectedRequest]);

  const handleGeminiKeyChange = useCallback(async (value: string) => {
    setUserGeminiKey(value);
    await saveGeminiApiKey(value);
  }, []);

  const handleGenerateTypes = useCallback(async () => {
    if (!selectedRequest) return;
    if (!isPro) {
      setProModalOpen(true);
      return;
    }
    setGenerating(true);
    setGenError(null);
    try {
      const result = await generateTypesAndChaosMock(
        effectiveGeminiKey,
        selectedRequest,
      );
      setArtifactsByReqId((prev) => ({
        ...prev,
        [selectedRequest.id]: result,
      }));
    } catch (err) {
      setGenError(
        err instanceof Error ? err.message : 'Failed to generate artifacts.',
      );
    } finally {
      setGenerating(false);
    }
  }, [selectedRequest, isPro, effectiveGeminiKey]);

  const handleSaveMockRule = useCallback(
    async (savedMock: MockOverride) => {
      if (!isPro) {
        setProModalOpen(true);
        return;
      }
      const exists = mocks.some((m) => m.id === savedMock.id);
      const nextMocks = exists
        ? mocks.map((m) => (m.id === savedMock.id ? savedMock : m))
        : [...mocks, savedMock];
      setMocks(nextMocks);
      await saveMocks(nextMocks);
    },
    [isPro, mocks],
  );

  const handleOpenMockEditorForSelected = useCallback(() => {
    if (!selectedRequest) return;
    if (!isPro) {
      setProModalOpen(true);
      return;
    }
    if (currentMock) {
      setEditingMock(currentMock);
      return;
    }
    setEditingMock({
      id: `mock-${Date.now()}`,
      urlPattern: selectedRequest.url,
      method: selectedRequest.method.toUpperCase(),
      status: selectedRequest.status || 200,
      delayMs: 0,
      networkError: false,
      headers: { 'content-type': 'application/json' },
      body:
        currentArtifacts?.chaosMockJson || formattedResponse || '{}',
      enabled: true,
      updatedAt: Date.now(),
    });
  }, [
    selectedRequest,
    isPro,
    currentMock,
    currentArtifacts,
    formattedResponse,
  ]);

  const handleToggleMockById = useCallback(
    async (id: string) => {
      const nextMocks = mocks.map((m) =>
        m.id === id ? { ...m, enabled: !m.enabled, updatedAt: Date.now() } : m,
      );
      setMocks(nextMocks);
      await saveMocks(nextMocks);
    },
    [mocks],
  );

  const handleDeleteMockById = useCallback(
    async (id: string) => {
      const nextMocks = mocks.filter((m) => m.id !== id);
      setMocks(nextMocks);
      await saveMocks(nextMocks);
    },
    [mocks],
  );

  const handlePauseAllMocks = useCallback(async () => {
    const hasActive = mocks.some((m) => m.enabled);
    const nextMocks = mocks.map((m) => ({
      ...m,
      enabled: !hasActive,
      updatedAt: Date.now(),
    }));
    setMocks(nextMocks);
    await saveMocks(nextMocks);
  }, [mocks]);

  const handleClearAllMocks = useCallback(async () => {
    setMocks([]);
    await saveMocks([]);
  }, []);

  const handleReloadActivePage = useCallback(() => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      try {
        chrome.runtime.sendMessage(
          { type: 'API_WORKBENCH_RELOAD_TAB' } satisfies RuntimeMessage,
          () => {
            void chrome.runtime.lastError;
          },
        );
      } catch {
        // Ignore outside Chrome
      }
    }
  }, []);

  const activeBaselineKey = useMemo(() => {
    if (manualBaselineKey && baselines[manualBaselineKey]) {
      return manualBaselineKey;
    }
    if (selectedEndpointKey && baselines[selectedEndpointKey]) {
      return selectedEndpointKey;
    }
    return '';
  }, [manualBaselineKey, baselines, selectedEndpointKey]);

  const activeBaseline = activeBaselineKey
    ? baselines[activeBaselineKey]
    : undefined;

  const diffAnalysis = useMemo(() => {
    if (!selectedRequest || !activeBaseline) return null;
    const baseParsed = tryParseJson(activeBaseline.responseBody);
    const currParsed = tryParseJson(selectedRequest.responseBody);

    if (!baseParsed.ok || !currParsed.ok) {
      return {
        isJson: false as const,
        sameText: activeBaseline.responseBody === selectedRequest.responseBody,
        entries: [],
      };
    }

    const entries = computeStructuralDiff(baseParsed.value, currParsed.value);
    return {
      isJson: true as const,
      sameText: entries.length === 0,
      entries,
    };
  }, [selectedRequest, activeBaseline]);

  useEffect(() => {
    if (!isStandaloneWeb) return undefined;
    const onPopState = () => {
      setWebRoute(normalizeWebRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [isStandaloneWeb]);

  const handleNavigateWebRoute = useCallback((target: WebRoute) => {
    if (window.location.pathname !== target) {
      window.history.pushState({}, '', target);
    }
    setWebRoute(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const enabledMockCount = mocks.filter((m) => m.enabled).length;

  const workbenchView = (
    <div
      className={`flex w-full flex-col bg-[#09090b] text-[#fafafa] ${
        isStandaloneWeb ? 'h-full' : 'h-screen'
      }`}
    >
      {/* Top Bar */}
      <header className="shrink-0 border-b border-[#27272a] bg-[#09090b] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Activity className="h-4 w-4 shrink-0 text-[#fafafa]" />
            <span className="truncate text-xs font-semibold tracking-tight">
              API Workbench
            </span>
            {IS_DEV_BUILD && (
              <span className="rounded border border-[#27272a] bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                [DEV BUILD]
              </span>
            )}
          </div>

          <div className="flex flex-wrap shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleToggleHideAnalytics}
              aria-pressed={hideAnalytics}
              title="Filter out posthog.com, google-analytics.com, sentry.io, and segment.io"
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                hideAnalytics
                  ? 'border-[#fafafa] bg-[#fafafa] text-[#09090b]'
                  : 'border-[#27272a] bg-zinc-950 text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]'
              }`}
            >
              <Filter className="h-3 w-3" />
              <span>
                Hide Analytics
                {analyticsCount > 0 ? ` (${analyticsCount})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenTester(null)}
              className="inline-flex items-center gap-1.5 rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-[#fafafa] hover:bg-zinc-900"
            >
              <Send className="h-3 w-3" />
              <span>Request Tester</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!isPro) {
                  setProModalOpen(true);
                  return;
                }
                setMocksDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-900"
            >
              <Layers className="h-3 w-3" />
              <span>Mocks ({enabledMockCount})</span>
            </button>

            <button
              type="button"
              onClick={handleClear}
              title="Clear captured feed"
              className="inline-flex items-center gap-1 rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>

            <button
              type="button"
              onClick={() => setProModalOpen(true)}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium ${
                isPro
                  ? 'border-[#fafafa] bg-[#fafafa] text-[#09090b]'
                  : 'border-[#27272a] bg-zinc-950 text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]'
              }`}
            >
              <KeyRound className="h-3 w-3" />
              <span>{isPro ? 'Pro' : 'Pro Key'}</span>
            </button>
          </div>
        </div>

        {/* Filter Row */}
        <div className="mt-2.5 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={urlFilter}
              onChange={(e) => setUrlFilter(e.target.value)}
              placeholder="Filter by URL..."
              aria-label="Filter by URL"
              className="w-full rounded border border-[#27272a] bg-zinc-950 py-1.5 pl-8 pr-3 font-mono text-xs text-[#fafafa] placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            aria-label="Filter by HTTP method"
            className="rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-[#fafafa] focus:border-zinc-500 focus:outline-none"
          >
            {METHOD_OPTIONS.map((m) => (
              <option key={m} value={m} className="bg-[#09090b]">
                {m}
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Live Feed List */}
        <aside
          className={`flex min-h-0 flex-col border-[#27272a] ${
            selectedRequest
              ? 'h-52 shrink-0 border-b md:h-auto md:w-80 md:border-b-0 md:border-r lg:w-96'
              : 'flex-1'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#27272a] bg-zinc-950/60 px-4 py-2 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            <span>Live Feed ({filteredRequests.length})</span>
            <span>Fetch / XHR</span>
          </div>

          {filteredRequests.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <Terminal className="mb-3 h-6 w-6 text-zinc-600" />
              <p className="text-xs font-medium text-zinc-300">
                No network requests captured
              </p>
              <p className="mt-1.5 max-w-[260px] text-[11px] leading-relaxed text-zinc-500">
                Trigger fetch/XHR traffic on the active tab or open{' '}
                <button
                  type="button"
                  onClick={() => handleOpenTester(null)}
                  className="text-zinc-300 underline underline-offset-2 hover:text-[#fafafa]"
                >
                  Request Tester
                </button>{' '}
                to send a request.
              </p>
            </div>
          ) : (
            <ul className="flex-1 divide-y divide-[#27272a] overflow-y-auto">
              {filteredRequests.map((req) => {
                const isSelected = req.id === selectedId;
                const { path, host } = splitUrl(req.url);
                const baselineKey = buildBaselineKey(req.method, req.url);
                const hasBaseline = Boolean(baselines[baselineKey]);

                return (
                  <li
                    key={req.id}
                    className={`group flex items-stretch transition-colors ${
                      isSelected
                        ? 'bg-zinc-900'
                        : 'bg-[#09090b] hover:bg-zinc-950'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(req.id)}
                      className="flex min-w-0 flex-1 flex-col gap-1 px-4 py-2.5 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="w-12 shrink-0 font-mono text-[10px] font-semibold text-zinc-300">
                            {req.method}
                          </span>
                          <StatusBadge status={req.status} />
                          {req.mocked && (
                            <span className="rounded border border-[#27272a] bg-zinc-900 px-1 py-0.5 font-mono text-[9px] text-zinc-200">
                              [Mocked]
                            </span>
                          )}
                          {hasBaseline && (
                            <Pin className="h-3 w-3 shrink-0 text-zinc-400" />
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                          {req.duration}ms
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[11px] text-[#fafafa]">
                          {path}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-zinc-600">
                          {req.transport || 'fetch'}
                        </span>
                      </div>

                      {host && (
                        <span className="truncate font-mono text-[10px] text-zinc-500">
                          {host}
                        </span>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center pr-2.5">
                      <button
                        type="button"
                        title="Edit & Resend in Request Tester"
                        aria-label="Edit and Resend request"
                        onClick={() =>
                          handleOpenTester({
                            method: req.method,
                            url: req.url,
                            headers: req.requestHeaders || {},
                            body: req.requestBody,
                          })
                        }
                        className="rounded border border-transparent p-1.5 text-zinc-500 opacity-75 transition-opacity hover:border-[#27272a] hover:bg-[#09090b] hover:text-[#fafafa] group-hover:opacity-100"
                      >
                        <Send className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Detail Inspector */}
        {selectedRequest && (
          <main className="flex min-h-0 flex-1 flex-col bg-[#09090b]">
            {/* Inspector Header + Tabs */}
            <div className="shrink-0 border-b border-[#27272a] px-4 pt-3">
              <div className="flex items-center gap-2 pb-2.5">
                <span className="rounded border border-[#27272a] bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                  {selectedRequest.method}
                </span>
                <StatusBadge status={selectedRequest.status} />
                {selectedRequest.mocked && (
                  <span className="shrink-0 rounded border border-[#27272a] bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200">
                    [Mocked]
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-zinc-300">
                  {selectedRequest.url}
                </span>

                {/* Copy As Dropdown (Pro) */}
                <div ref={copyMenuRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isPro) {
                        setProModalOpen(true);
                        return;
                      }
                      setCopyMenuOpen((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-900"
                  >
                    {!isPro && <Lock className="h-3 w-3 text-zinc-400" />}
                    {copiedAction === 'curl' || copiedAction === 'fetch' ? (
                      <>
                        <Check className="h-3 w-3 text-[#22c55e]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <span>Copy As</span>
                        <ChevronDown className="h-3 w-3 text-zinc-400" />
                      </>
                    )}
                  </button>

                  {copyMenuOpen && isPro && (
                    <div className="absolute right-0 z-30 mt-1 w-40 rounded-md border border-[#27272a] bg-[#09090b] py-1 shadow-lg">
                      <button
                        type="button"
                        onClick={() => {
                          markCopied('curl', buildCurlCommand(selectedRequest));
                          setCopyMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-900"
                      >
                        <Terminal className="h-3.5 w-3.5 text-zinc-400" />
                        <span>Copy as cURL</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          markCopied(
                            'fetch',
                            buildFetchCommand(selectedRequest),
                          );
                          setCopyMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-900"
                      >
                        <FileCode2 className="h-3.5 w-3.5 text-zinc-400" />
                        <span>Copy as Fetch</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('payload')}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-medium ${
                    activeTab === 'payload'
                      ? 'border-[#fafafa] text-[#fafafa]'
                      : 'border-transparent text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>Payload &amp; Response</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('types')}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-medium ${
                    activeTab === 'types'
                      ? 'border-[#fafafa] text-[#fafafa]'
                      : 'border-transparent text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {isPro ? (
                    <Sparkles className="h-3.5 w-3.5" />
                  ) : (
                    <Lock className="h-3 w-3" />
                  )}
                  <span>Types &amp; Mock</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('diff')}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-medium ${
                    activeTab === 'diff'
                      ? 'border-[#fafafa] text-[#fafafa]'
                      : 'border-transparent text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {isPro ? (
                    <GitCompare className="h-3.5 w-3.5" />
                  ) : (
                    <Lock className="h-3 w-3" />
                  )}
                  <span>Diff</span>
                </button>
              </div>
            </div>

            {/* Tab Content */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {activeTab === 'payload' && (
                <div className="space-y-4">
                  {/* Search & Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[160px] flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="text"
                        value={payloadSearch}
                        onChange={(e) => setPayloadSearch(e.target.value)}
                        placeholder="Search JSON or headers..."
                        className="w-full rounded border border-[#27272a] bg-zinc-950 py-1.5 pl-7 pr-2.5 font-mono text-[11px] text-[#fafafa] placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                      />
                    </div>
                    {payloadSearch.trim() && (
                      <span className="font-mono text-[10px] text-zinc-400">
                        {payloadMatchCount} match
                        {payloadMatchCount === 1 ? '' : 'es'}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        markCopied(
                          'json',
                          formattedResponse || selectedRequest.responseBody || '',
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-zinc-900"
                    >
                      {copiedAction === 'json' ? (
                        <Check className="h-3 w-3 text-[#22c55e]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedAction === 'json' ? 'Copied' : 'Copy JSON'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePinBaseline(selectedRequest)}
                      className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-[11px] ${
                        baselines[selectedEndpointKey]?.responseBody ===
                        selectedRequest.responseBody
                          ? 'border-[#fafafa] bg-[#fafafa] font-medium text-[#09090b]'
                          : 'border-[#27272a] bg-zinc-950 text-zinc-200 hover:bg-zinc-900'
                      }`}
                    >
                      <Pin className="h-3 w-3" />
                      <span>
                        {baselines[selectedEndpointKey]?.responseBody ===
                        selectedRequest.responseBody
                          ? 'Pinned'
                          : 'Pin Baseline'}
                      </span>
                    </button>
                  </div>

                  {/* Response Body */}
                  <section className="rounded-md border border-[#27272a] bg-zinc-950">
                    <div className="flex items-center justify-between border-b border-[#27272a] px-3 py-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Response Body{' '}
                        {parsedResponse.ok && isPro && (
                          <span className="ml-1 font-normal normal-case text-zinc-500">
                            (click any key to copy path)
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        {selectedRequest.duration}ms •{' '}
                        {new Date(selectedRequest.timestamp).toLocaleTimeString()}
                      </span>
                    </div>

                    {parsedResponse.ok ? (
                      <JsonTreeViewer
                        value={parsedResponse.value}
                        searchQuery={payloadSearch}
                        isPro={isPro}
                        onRequirePro={() => setProModalOpen(true)}
                      />
                    ) : (
                      <pre className="max-h-72 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-[#fafafa]">
                        {formattedResponse
                          ? highlightMatches(formattedResponse, payloadSearch)
                          : '(empty response body)'}
                      </pre>
                    )}
                  </section>

                  {/* Request Payload */}
                  {selectedRequest.requestBody && (
                    <section className="rounded-md border border-[#27272a] bg-zinc-950">
                      <div className="border-b border-[#27272a] px-3 py-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                          Request Payload
                        </span>
                      </div>
                      <pre className="max-h-48 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-[#fafafa]">
                        {highlightMatches(formattedRequest, payloadSearch)}
                      </pre>
                    </section>
                  )}

                  {/* Headers */}
                  <section className="rounded-md border border-[#27272a] bg-zinc-950">
                    <div className="border-b border-[#27272a] px-3 py-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Headers
                      </span>
                    </div>
                    <div className="divide-y divide-[#27272a] font-mono text-[11px]">
                      {Object.entries(selectedRequest.requestHeaders || {}).map(
                        ([k, v]) => (
                          <div
                            key={`req-${k}`}
                            className="grid grid-cols-[130px_1fr] gap-3 px-3 py-1.5"
                          >
                            <span className="truncate text-zinc-400">
                              req:{highlightMatches(k, payloadSearch)}
                            </span>
                            <span className="break-all text-zinc-200">
                              {highlightMatches(v, payloadSearch)}
                            </span>
                          </div>
                        ),
                      )}
                      {Object.entries(selectedRequest.responseHeaders || {}).map(
                        ([k, v]) => (
                          <div
                            key={`res-${k}`}
                            className="grid grid-cols-[130px_1fr] gap-3 px-3 py-1.5"
                          >
                            <span className="truncate text-zinc-500">
                              res:{highlightMatches(k, payloadSearch)}
                            </span>
                            <span className="break-all text-zinc-300">
                              {highlightMatches(v, payloadSearch)}
                            </span>
                          </div>
                        ),
                      )}
                      {Object.keys(selectedRequest.requestHeaders || {})
                        .length === 0 &&
                        Object.keys(selectedRequest.responseHeaders || {})
                          .length === 0 && (
                          <div className="px-3 py-2.5 text-zinc-500">
                            No headers recorded.
                          </div>
                        )}
                    </div>
                  </section>
                </div>
              )}

              {activeTab === 'types' &&
                (!isPro ? (
                  <ProFeatureGate
                    featureName="Types, Chaos Mocks & Mock Override Injection"
                    onOpenProModal={() => setProModalOpen(true)}
                  />
                ) : (
                  <div className="space-y-4">
                    {/* Gemini Key & Generate Bar */}
                    <div className="rounded-md border border-[#27272a] bg-zinc-950 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="gemini-key-input"
                          className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400"
                        >
                          Gemini API Key
                        </label>
                        {currentArtifacts ? (
                          <span className="rounded border border-[#27272a] bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                            Generated in {currentArtifacts.durationMs}ms
                          </span>
                        ) : (
                          !userGeminiKey.trim() &&
                          envGeminiKey && (
                            <span className="rounded border border-[#27272a] bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                              Using VITE_GEMINI_API_KEY
                            </span>
                          )
                        )}
                      </div>

                      <div className="mt-2 flex items-center gap-2">
                        <div className="relative flex-1">
                          <input
                            id="gemini-key-input"
                            type={showGeminiKey ? 'text' : 'password'}
                            value={userGeminiKey}
                            onChange={(e) =>
                              handleGeminiKeyChange(e.target.value)
                            }
                            placeholder={
                              envGeminiKey
                                ? 'Using env key (override optional)'
                                : 'AIza...'
                            }
                            className="w-full rounded border border-[#27272a] bg-[#09090b] py-1.5 pl-2.5 pr-8 font-mono text-xs text-[#fafafa] placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowGeminiKey((v) => !v)}
                            aria-label={
                              showGeminiKey ? 'Hide API key' : 'Show API key'
                            }
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-[#fafafa]"
                          >
                            {showGeminiKey ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={handleGenerateTypes}
                          disabled={generating}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded border border-[#fafafa] bg-[#fafafa] px-3 py-1.5 text-xs font-medium text-[#09090b] hover:bg-zinc-200 disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>
                            {generating
                              ? 'Generating...'
                              : 'Generate with Gemini'}
                          </span>
                        </button>
                      </div>

                      {genError && (
                        <p className="mt-3 rounded border border-[#ef4444]/40 bg-[#ef4444]/10 px-3 py-2 font-mono text-xs text-[#ef4444]">
                          {genError}
                        </p>
                      )}
                    </div>

                    {/* Mock Override Launcher */}
                    <section className="rounded-md border border-[#27272a] bg-zinc-950 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <Zap className="h-3.5 w-3.5 text-[#fafafa]" />
                            <span className="text-xs font-semibold">
                              Mock Override &amp; Chaos Faults
                            </span>
                            {currentMock && (
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                                  currentMock.enabled
                                    ? 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#22c55e]'
                                    : 'border-[#27272a] bg-[#09090b] text-zinc-400'
                                }`}
                              >
                                {currentMock.enabled ? 'ACTIVE' : 'PAUSED'}
                              </span>
                            )}
                          </div>
                          <p className="truncate font-mono text-[11px] text-zinc-400">
                            {currentMock
                              ? `${currentMock.method} • ${
                                  currentMock.networkError
                                    ? 'Network Error'
                                    : `HTTP ${currentMock.status}`
                                }${
                                  formatDelayLabel(currentMock.delayMs)
                                    ? ` • +${formatDelayLabel(currentMock.delayMs)}`
                                    : ''
                                }`
                              : 'Configure custom response JSON, latency delay, or fault preset.'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleOpenMockEditorForSelected}
                            className="inline-flex items-center gap-1.5 rounded border border-[#fafafa] bg-[#fafafa] px-3 py-1.5 text-xs font-medium text-[#09090b] hover:bg-zinc-200"
                          >
                            <Zap className="h-3.5 w-3.5" />
                            <span>
                              {currentMock
                                ? 'Edit Mock Override'
                                : 'Inject Mock Override'}
                            </span>
                          </button>

                          {currentMock && (
                            <button
                              type="button"
                              onClick={() => handleToggleMockById(currentMock.id)}
                              className="rounded border border-[#27272a] bg-[#09090b] px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900 hover:text-[#fafafa]"
                            >
                              {currentMock.enabled ? 'Pause' : 'Enable'}
                            </button>
                          )}
                        </div>
                      </div>
                    </section>

                    {/* Generated TypeScript, Zod & Chaos Mock */}
                    {currentArtifacts && (
                      <>
                        <section className="rounded-md border border-[#27272a] bg-zinc-950">
                          <div className="flex items-center justify-between border-b border-[#27272a] px-3 py-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                              TypeScript Interfaces
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                markCopied(
                                  'ts',
                                  currentArtifacts.typescriptInterface,
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-[#fafafa]"
                            >
                              {copiedAction === 'ts' ? (
                                <Check className="h-3 w-3 text-[#22c55e]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>
                                {copiedAction === 'ts' ? 'Copied' : 'Copy TS'}
                              </span>
                            </button>
                          </div>
                          <pre className="max-h-60 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-[#fafafa]">
                            {currentArtifacts.typescriptInterface}
                          </pre>
                        </section>

                        <section className="rounded-md border border-[#27272a] bg-zinc-950">
                          <div className="flex items-center justify-between border-b border-[#27272a] px-3 py-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                              Zod Schema
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                markCopied('zod', currentArtifacts.zodSchema)
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-[#fafafa]"
                            >
                              {copiedAction === 'zod' ? (
                                <Check className="h-3 w-3 text-[#22c55e]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>
                                {copiedAction === 'zod' ? 'Copied' : 'Copy Zod'}
                              </span>
                            </button>
                          </div>
                          <pre className="max-h-60 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-[#fafafa]">
                            {currentArtifacts.zodSchema}
                          </pre>
                        </section>

                        <section className="rounded-md border border-[#27272a] bg-zinc-950">
                          <div className="flex items-center justify-between border-b border-[#27272a] px-3 py-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                              Generated Chaos Mock JSON
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                markCopied(
                                  'chaos',
                                  currentArtifacts.chaosMockJson,
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-[#fafafa]"
                            >
                              {copiedAction === 'chaos' ? (
                                <Check className="h-3 w-3 text-[#22c55e]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>
                                {copiedAction === 'chaos' ? 'Copied' : 'Copy'}
                              </span>
                            </button>
                          </div>
                          <pre className="max-h-60 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-[#fafafa]">
                            {currentArtifacts.chaosMockJson}
                          </pre>
                        </section>
                      </>
                    )}
                  </div>
                ))}

              {activeTab === 'diff' &&
                (!isPro ? (
                  <ProFeatureGate
                    featureName="Structural Baseline Diff"
                    onOpenProModal={() => setProModalOpen(true)}
                  />
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#27272a] bg-zinc-950 p-3">
                      <div className="min-w-0 flex-1">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                          Pinned Baseline
                        </span>
                        {Object.keys(baselines).length > 0 ? (
                          <select
                            value={activeBaselineKey}
                            onChange={(e) =>
                              setManualBaselineKey(e.target.value)
                            }
                            className="mt-1.5 w-full rounded border border-[#27272a] bg-[#09090b] px-2.5 py-1.5 font-mono text-[11px] text-[#fafafa] focus:border-zinc-500 focus:outline-none"
                          >
                            {!activeBaselineKey && (
                              <option value="">
                                Select a pinned baseline...
                              </option>
                            )}
                            {Object.values(baselines).map((b) => (
                              <option key={b.key} value={b.key}>
                                {b.key}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <p className="mt-1 text-xs text-zinc-400">
                            No baseline pinned yet.
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handlePinBaseline(selectedRequest)}
                          className="inline-flex items-center gap-1 rounded border border-[#27272a] bg-[#09090b] px-2.5 py-1.5 text-[11px] text-[#fafafa] hover:bg-zinc-900"
                        >
                          <Pin className="h-3 w-3" />
                          <span>Pin Current</span>
                        </button>

                        {activeBaseline && (
                          <button
                            type="button"
                            onClick={() =>
                              handleUnpinBaseline(activeBaseline.key)
                            }
                            className="inline-flex items-center gap-1 rounded border border-[#27272a] bg-[#09090b] px-2.5 py-1.5 text-[11px] text-zinc-400 hover:bg-zinc-900 hover:text-[#fafafa]"
                          >
                            <PinOff className="h-3 w-3" />
                            <span>Unpin</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {!activeBaseline ? (
                      <div className="rounded-md border border-[#27272a] bg-zinc-950 p-8 text-center">
                        <GitCompare className="mx-auto mb-2.5 h-5 w-5 text-zinc-600" />
                        <p className="text-xs font-medium text-zinc-300">
                          No baseline pinned for this endpoint
                        </p>
                        <p className="mt-1 text-[11px] text-zinc-500">
                          Click{' '}
                          <span className="text-zinc-300">Pin Baseline</span> on
                          a reference response, then select a subsequent capture
                          to inspect structural drift.
                        </p>
                      </div>
                    ) : !diffAnalysis ? null : !diffAnalysis.isJson ? (
                      <div className="rounded-md border border-[#27272a] bg-zinc-950 p-4 font-mono text-[11px]">
                        {diffAnalysis.sameText ? (
                          <p className="text-zinc-300">
                            Non-JSON responses match identically.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            <div className="rounded border border-[#ef4444]/40 bg-[#ef4444]/10 p-2.5 text-[#ef4444]">
                              - {activeBaseline.responseBody || '(empty)'}
                            </div>
                            <div className="rounded border border-[#22c55e]/40 bg-[#22c55e]/10 p-2.5 text-[#22c55e]">
                              + {selectedRequest.responseBody || '(empty)'}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : diffAnalysis.entries.length === 0 ? (
                      <div className="rounded-md border border-[#27272a] bg-zinc-950 p-6 text-center text-xs text-zinc-400">
                        Zero structural or value differences against pinned
                        baseline.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex items-center gap-3 font-mono text-[11px]">
                          <span className="text-[#22c55e]">
                            +
                            {
                              diffAnalysis.entries.filter(
                                (e) => e.kind === 'added',
                              ).length
                            }{' '}
                            added
                          </span>
                          <span className="text-[#ef4444]">
                            -
                            {
                              diffAnalysis.entries.filter(
                                (e) => e.kind === 'removed',
                              ).length
                            }{' '}
                            removed
                          </span>
                          <span className="text-[#ef4444]">
                            !
                            {
                              diffAnalysis.entries.filter(
                                (e) => e.kind === 'type_changed',
                              ).length
                            }{' '}
                            type drift
                          </span>
                          <span className="text-zinc-400">
                            ~
                            {
                              diffAnalysis.entries.filter(
                                (e) => e.kind === 'value_changed',
                              ).length
                            }{' '}
                            value changed
                          </span>
                        </div>

                        <ul className="space-y-2">
                          {diffAnalysis.entries.map((entry, index) => (
                            <li
                              key={`${entry.path}-${index}`}
                              className="rounded-md border border-[#27272a] bg-zinc-950 p-3 font-mono text-[11px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="break-all font-semibold text-[#fafafa]">
                                  {entry.path}
                                </span>
                                {entry.kind === 'added' && (
                                  <span className="shrink-0 rounded border border-[#22c55e]/40 bg-[#22c55e]/10 px-1.5 py-0.5 text-[10px] text-[#22c55e]">
                                    + ADDED ({entry.afterType})
                                  </span>
                                )}
                                {entry.kind === 'removed' && (
                                  <span className="shrink-0 rounded border border-[#ef4444]/40 bg-[#ef4444]/10 px-1.5 py-0.5 text-[10px] text-[#ef4444]">
                                    - REMOVED ({entry.beforeType})
                                  </span>
                                )}
                                {entry.kind === 'type_changed' && (
                                  <span className="shrink-0 rounded border border-[#ef4444]/40 bg-[#ef4444]/10 px-1.5 py-0.5 text-[10px] text-[#ef4444]">
                                    TYPE: {entry.beforeType} -&gt;{' '}
                                    {entry.afterType}
                                  </span>
                                )}
                                {entry.kind === 'value_changed' && (
                                  <span className="shrink-0 rounded border border-[#27272a] bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                    CHANGED
                                  </span>
                                )}
                              </div>

                              <div className="mt-2 space-y-1">
                                {(entry.kind === 'removed' ||
                                  entry.kind === 'type_changed' ||
                                  entry.kind === 'value_changed') && (
                                  <div className="break-all rounded border border-[#ef4444]/30 bg-[#ef4444]/10 px-2.5 py-1 text-[#ef4444]">
                                    - {entry.beforeValue}
                                  </div>
                                )}
                                {(entry.kind === 'added' ||
                                  entry.kind === 'type_changed' ||
                                  entry.kind === 'value_changed') && (
                                  <div className="break-all rounded border border-[#22c55e]/30 bg-[#22c55e]/10 px-2.5 py-1 text-[#22c55e]">
                                    + {entry.afterValue}
                                  </div>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </main>
        )}
      </div>
    </div>
  );

  return (
    <>
      {isStandaloneWeb ? (
        <StandaloneLayout
          route={webRoute}
          isPro={isPro}
          onNavigate={handleNavigateWebRoute}
          onOpenProModal={() => setProModalOpen(true)}
          workbench={workbenchView}
        />
      ) : (
        workbenchView
      )}

      {proModalOpen && (
        <ProModal
          open={proModalOpen}
          currentLicense={proLicense}
          onClose={() => setProModalOpen(false)}
          onSave={handleSaveProLicense}
        />
      )}

      {testerOpen && (
        <RequestTesterModal
          open={testerOpen}
          initialDraft={testerDraft}
          onClose={() => setTesterOpen(false)}
          onSend={handleExecuteTesterRequest}
        />
      )}

      {mocksDrawerOpen && (
        <MocksDrawer
          open={mocksDrawerOpen}
          mocks={mocks}
          onClose={() => setMocksDrawerOpen(false)}
          onToggleMock={handleToggleMockById}
          onEditMock={(mock) => setEditingMock(mock)}
          onNewMock={() =>
            setEditingMock({
              id: `mock-${Date.now()}`,
              urlPattern: selectedRequest?.url || 'https://api.example.com/*',
              method: selectedRequest?.method.toUpperCase() || 'GET',
              status: 200,
              delayMs: 0,
              networkError: false,
              headers: { 'content-type': 'application/json' },
              body: '{}',
              enabled: true,
              updatedAt: Date.now(),
            })
          }
          onDeleteMock={handleDeleteMockById}
          onPauseAll={handlePauseAllMocks}
          onClearAll={handleClearAllMocks}
          onReloadPage={handleReloadActivePage}
        />
      )}

      {editingMock && (
        <MockOverrideModal
          open={Boolean(editingMock)}
          initialMock={editingMock}
          onClose={() => setEditingMock(null)}
          onSave={handleSaveMockRule}
        />
      )}
    </>
  );
}

export default App;
