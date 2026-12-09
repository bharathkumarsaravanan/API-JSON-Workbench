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

export function formatDelayLabel(delayMs?: number): string {
  const ms = Math.max(0, Number(delayMs) || 0);
  if (ms === 0) return '';
  if (ms >= 1000 && ms % 500 === 0) {
    return `${ms / 1000}s`;
  }
  return `${ms}ms`;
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
  const method = req.method.toUpperCase();
  const parts: string[] = [`curl -X ${method}`];
  parts.push(`'${req.url.replace(/'/g, `'\\''`)}'`);

  for (const [key, value] of Object.entries(req.requestHeaders || {})) {
    const safeKey = key.replace(/'/g, `'\\''`);
    const safeVal = value.replace(/'/g, `'\\''`);
    parts.push(`-H '${safeKey}: ${safeVal}'`);
  }

  if (req.requestBody && method !== 'GET' && method !== 'HEAD') {
    const safeBody = req.requestBody.replace(/'/g, `'\\''`);
    parts.push(`--data-raw '${safeBody}'`);
  }

  return parts.join(' \\\n  ');
}

export function buildFetchCommand(req: CapturedRequest): string {
  const method = req.method.toUpperCase();
  const hasHeaders = Object.keys(req.requestHeaders || {}).length > 0;
  const hasBody = Boolean(
    req.requestBody && method !== 'GET' && method !== 'HEAD',
  );

  const lines: string[] = [`fetch(${JSON.stringify(req.url)}, {`];
  lines.push(`  method: ${JSON.stringify(method)},`);
  if (hasHeaders) {
    lines.push(
      `  headers: ${JSON.stringify(req.requestHeaders, null, 2).replace(/\n/g, '\n  ')},`,
    );
  }
  if (hasBody && req.requestBody) {
    const parsed = tryParseJson(req.requestBody);
    lines.push(
      parsed.ok
        ? `  body: JSON.stringify(${JSON.stringify(parsed.value, null, 2).replace(/\n/g, '\n  ')}),`
        : `  body: ${JSON.stringify(req.requestBody)},`,
    );
  }
  lines.push('});');
  return lines.join('\n');
}

const VALID_IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function appendJsonPath(
  parentPath: string,
  segment: string | number,
): string {
  if (typeof segment === 'number') {
    return `${parentPath}[${segment}]`;
  }
  if (VALID_IDENTIFIER_RE.test(segment)) {
    return parentPath ? `${parentPath}.${segment}` : segment;
  }
  return `${parentPath}[${JSON.stringify(segment)}]`;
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
