import type { CapturedRequest, MockOverride } from '../types/workbench';

export const ANALYTICS_DOMAINS = [
  'posthog.com',
  'google-analytics.com',
  'sentry.io',
  'segment.io',
] as const;

export function isAnalyticsUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return ANALYTICS_DOMAINS.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
    );
  } catch {
    const lower = url.toLowerCase();
    return ANALYTICS_DOMAINS.some((domain) => lower.includes(domain));
  }
}

export function tryParseJson(raw: string | null | undefined): {
  ok: boolean;
  value: unknown;
} {
  if (!raw) return { ok: false, value: null };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, value: raw };
  }
}

export function formatJsonString(raw: string | null | undefined): string {
  if (raw === null || raw === undefined || raw === '') return '';
  const parsed = tryParseJson(raw);
  if (parsed.ok) {
    return JSON.stringify(parsed.value, null, 2);
  }
  return raw;
}

export function buildBaselineKey(method: string, url: string): string {
  try {
    const parsed = new URL(url);
    return `${method.toUpperCase()} ${parsed.origin}${parsed.pathname}`;
  } catch {
    return `${method.toUpperCase()} ${url}`;
  }
}

export function splitUrl(url: string): { path: string; host: string } {
  try {
    const parsed = new URL(url);
    return {
      path: `${parsed.pathname}${parsed.search}`,
      host: parsed.host,
    };
  } catch {
    return { path: url, host: '' };
  }
}

export function buildCurlCommand(req: CapturedRequest): string {
  const parts: string[] = [`curl -X ${req.method.toUpperCase()}`];
  parts.push(`'${req.url.replace(/'/g, `'\\''`)}'`);

  for (const [key, value] of Object.entries(req.requestHeaders || {})) {
    const safeKey = key.replace(/'/g, `'\\''`);
    const safeVal = value.replace(/'/g, `'\\''`);
    parts.push(`-H '${safeKey}: ${safeVal}'`);
  }

  if (req.requestBody && req.method.toUpperCase() !== 'GET') {
    const safeBody = req.requestBody.replace(/'/g, `'\\''`);
    parts.push(`--data-raw '${safeBody}'`);
  }

  return parts.join(' \\\n  ');
}

export type DiffKind = 'added' | 'removed' | 'type_changed' | 'value_changed';

export interface DiffEntry {
  path: string;
  kind: DiffKind;
  beforeType?: string;
  afterType?: string;
  beforeValue?: string;
  afterValue?: string;
}

function getJsonType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function summarizeValue(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'string') {
    return value.length > 80 ? `"${value.slice(0, 77)}..."` : JSON.stringify(value);
  }
  if (typeof value === 'object') {
    const serialized = JSON.stringify(value);
    return serialized.length > 80 ? `${serialized.slice(0, 77)}...` : serialized;
  }
  return String(value);
}

export function computeStructuralDiff(
  baselineVal: unknown,
  currentVal: unknown,
  path: string = '$',
): DiffEntry[] {
  const entries: DiffEntry[] = [];
  const beforeType = getJsonType(baselineVal);
  const afterType = getJsonType(currentVal);

  if (beforeType !== afterType) {
    entries.push({
      path,
      kind: 'type_changed',
      beforeType,
      afterType,
      beforeValue: summarizeValue(baselineVal),
      afterValue: summarizeValue(currentVal),
    });
    return entries;
  }

  if (beforeType === 'object' && baselineVal !== null && currentVal !== null) {
    const beforeObj = baselineVal as Record<string, unknown>;
    const currentObj = currentVal as Record<string, unknown>;
    const allKeys = Array.from(
      new Set([...Object.keys(beforeObj), ...Object.keys(currentObj)]),
    );

    for (const key of allKeys) {
      const childPath = `${path}.${key}`;
      const inBefore = Object.prototype.hasOwnProperty.call(beforeObj, key);
      const inCurrent = Object.prototype.hasOwnProperty.call(currentObj, key);

      if (!inBefore && inCurrent) {
        entries.push({
          path: childPath,
          kind: 'added',
          afterType: getJsonType(currentObj[key]),
          afterValue: summarizeValue(currentObj[key]),
        });
      } else if (inBefore && !inCurrent) {
        entries.push({
          path: childPath,
          kind: 'removed',
          beforeType: getJsonType(beforeObj[key]),
          beforeValue: summarizeValue(beforeObj[key]),
        });
      } else {
        entries.push(
          ...computeStructuralDiff(beforeObj[key], currentObj[key], childPath),
        );
      }
    }
    return entries;
  }

  if (beforeType === 'array') {
    const beforeArr = baselineVal as unknown[];
    const currentArr = currentVal as unknown[];
    const maxLen = Math.max(beforeArr.length, currentArr.length);

    for (let i = 0; i < maxLen; i += 1) {
      const childPath = `${path}[${i}]`;
      if (i >= beforeArr.length) {
        entries.push({
          path: childPath,
          kind: 'added',
          afterType: getJsonType(currentArr[i]),
          afterValue: summarizeValue(currentArr[i]),
        });
      } else if (i >= currentArr.length) {
        entries.push({
          path: childPath,
          kind: 'removed',
          beforeType: getJsonType(beforeArr[i]),
          beforeValue: summarizeValue(beforeArr[i]),
        });
      } else {
        entries.push(
          ...computeStructuralDiff(beforeArr[i], currentArr[i], childPath),
        );
      }
    }
    return entries;
  }

  if (baselineVal !== currentVal) {
    entries.push({
      path,
      kind: 'value_changed',
      beforeType,
      afterType,
      beforeValue: summarizeValue(baselineVal),
      afterValue: summarizeValue(currentVal),
    });
  }

  return entries;
}

interface SimulatedTemplate {
  method: string;
  url: string;
  status: number;
  statusText: string;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  requestBody: string | null;
  buildResponse: (tick: number) => string;
}

const SIMULATED_TEMPLATES: SimulatedTemplate[] = [
  {
    method: 'GET',
    url: 'https://api.acme.dev/v2/users/usr_8492?include=roles',
    status: 200,
    statusText: 'OK',
    requestHeaders: {
      accept: 'application/json',
      authorization: 'Bearer sk_live_demo_991a',
    },
    responseHeaders: {
      'content-type': 'application/json',
      'x-request-id': 'req_01J9X4K2',
    },
    requestBody: null,
    buildResponse: (tick: number) =>
      JSON.stringify({
        id: 'usr_8492',
        email: 'ada@acme.dev',
        role: tick % 2 === 0 ? 'admin' : 'owner',
        active: true,
        limits: {
          requestsPerMin: tick % 2 === 0 ? 1200 : 'unlimited',
          seats: 12,
        },
        tags: tick % 2 === 0 ? ['enterprise', 'beta'] : ['enterprise', 'beta', 'sso'],
        ...(tick % 2 === 1 ? { mfaEnabled: true } : {}),
      }),
  },
  {
    method: 'POST',
    url: 'https://api.acme.dev/v2/checkout/sessions',
    status: 201,
    statusText: 'Created',
    requestHeaders: {
      'content-type': 'application/json',
      'x-idempotency-key': 'idem_7721c',
    },
    responseHeaders: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    },
    requestBody: JSON.stringify({
      planId: 'pro_monthly',
      quantity: 3,
      currency: 'USD',
      coupon: 'LAUNCH20',
    }),
    buildResponse: (tick: number) =>
      JSON.stringify({
        sessionId: `cs_live_${100 + tick}`,
        status: 'open',
        amountTotal: 8700,
        currency: 'USD',
        expiresAt: '2026-11-25T10:00:00Z',
        lineItems: [
          { sku: 'pro_monthly', qty: 3, unitAmount: 2900 },
        ],
      }),
  },
  {
    method: 'DELETE',
    url: 'https://api.acme.dev/v2/webhooks/wh_302',
    status: 429,
    statusText: 'Too Many Requests',
    requestHeaders: {
      accept: 'application/json',
    },
    responseHeaders: {
      'content-type': 'application/json',
      'retry-after': '15',
    },
    requestBody: null,
    buildResponse: () =>
      JSON.stringify({
        error: {
          code: 'rate_limit_exceeded',
          message: 'Too many requests in sliding 60s window.',
          retryAfterSeconds: 15,
        },
      }),
  },
  {
    method: 'PATCH',
    url: 'https://api.acme.dev/v2/projects/prj_09/settings',
    status: 500,
    statusText: 'Internal Server Error',
    requestHeaders: {
      'content-type': 'application/json',
    },
    responseHeaders: {
      'content-type': 'application/json',
    },
    requestBody: JSON.stringify({
      retentionDays: 90,
      strictMode: true,
    }),
    buildResponse: () =>
      JSON.stringify({
        error: {
          code: 'upstream_timeout',
          message: 'Database replica failed to acknowledge write quorum.',
          traceId: 'tr_991827af',
        },
      }),
  },
];

export function matchMockOverride(
  mocks: MockOverride[],
  method: string,
  url: string,
): MockOverride | undefined {
  const upperMethod = method.toUpperCase();
  return mocks.find((mock) => {
    if (!mock.enabled) return false;
    const mockMethod = (mock.method || '*').toUpperCase();
    if (mockMethod !== '*' && mockMethod !== upperMethod) return false;
    const pattern = mock.urlPattern.trim();
    if (!pattern) return false;
    if (pattern === url) return true;
    if (pattern.includes('*')) {
      const escaped = pattern
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*');
      return new RegExp(`^${escaped}$`, 'i').test(url);
    }
    return url.includes(pattern);
  });
}

export function createSimulatedRequest(
  tick: number,
  activeMocks: MockOverride[],
): CapturedRequest {
  const tpl = SIMULATED_TEMPLATES[tick % SIMULATED_TEMPLATES.length];
  const matchedMock = matchMockOverride(activeMocks, tpl.method, tpl.url);

  return {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sim-${Date.now()}-${tick}`,
    url: tpl.url,
    method: tpl.method,
    status: matchedMock ? matchedMock.status : tpl.status,
    statusText: matchedMock ? 'Mocked' : tpl.statusText,
    duration: matchedMock ? 2 : 42 + ((tick * 37) % 185),
    requestHeaders: tpl.requestHeaders,
    responseHeaders: matchedMock
      ? { 'content-type': 'application/json', ...(matchedMock.headers ?? {}) }
      : tpl.responseHeaders,
    requestBody: tpl.requestBody,
    responseBody: matchedMock ? matchedMock.body : tpl.buildResponse(tick),
    timestamp: Date.now(),
    transport: 'simulated',
    mocked: Boolean(matchedMock),
  };
}
