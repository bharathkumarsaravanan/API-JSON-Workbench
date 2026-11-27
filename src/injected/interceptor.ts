import {
  BRIDGE_SOURCE,
  INTERCEPTOR_SOURCE,
  type ApplyAndReplayPayload,
  type ApplyAndReplayResponse,
  type CapturedRequest,
  type MockOverride,
} from '../types/workbench';

declare global {
  interface Window {
    __API_WORKBENCH_INTERCEPTOR_LOADED__?: boolean;
  }
}

interface XhrMeta {
  method: string;
  url: string;
  requestHeaders: Record<string, string>;
  requestBody: string | null;
  startTime: number;
}

interface ReplayableEntry {
  id: string;
  key: string;
  url: string;
  method: string;
  headers: Record<string, string>;
  body: BodyInit | Document | XMLHttpRequestBodyInit | null;
  credentials?: RequestCredentials;
  mode?: RequestMode;
  type: 'fetch' | 'xhr';
}

const MAX_BODY_CHARS = 512_000;
const MAX_REPLAY_HISTORY = 50;

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function resolveUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl, window.location.href).href;
  } catch {
    return rawUrl;
  }
}

function truncateText(text: string): string {
  if (text.length <= MAX_BODY_CHARS) return text;
  return `${text.slice(0, MAX_BODY_CHARS)}\n...[truncated ${text.length - MAX_BODY_CHARS} chars]`;
}

function headersToRecord(headers?: HeadersInit): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers) return result;

  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      result[key] = value;
    });
    return result;
  }

  if (Array.isArray(headers)) {
    for (const [key, value] of headers) {
      result[key] = value;
    }
    return result;
  }

  for (const [key, value] of Object.entries(headers)) {
    if (value !== undefined) {
      result[key] = String(value);
    }
  }
  return result;
}

const BINARY_PLACEHOLDER = '[Compressed / Binary Payload]';

function hasGzipOrCompressedHeader(headers: Record<string, string>): boolean {
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'content-encoding') {
      const lower = value.toLowerCase();
      if (
        lower.includes('gzip') ||
        lower.includes('deflate') ||
        lower.includes('br') ||
        lower.includes('zstd')
      ) {
        return true;
      }
    }
  }
  return false;
}

function isBinaryOrNonUtf8String(text: string): boolean {
  if (!text) return false;
  // Gzip magic bytes when coerced to string
  if (text.length >= 2 && text.charCodeAt(0) === 0x1f && text.charCodeAt(1) === 0x8b) {
    return true;
  }
  // UTF-8 replacement character or unpaired surrogates or non-printable C0 control chars
  if (text.includes('\uFFFD')) return true;
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) return true;
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/.test(text)) {
    return true;
  }
  return false;
}

function decodeBinaryView(view: Uint8Array): string {
  if (view.byteLength === 0) return '';
  // Check gzip (1f 8b) or zlib (78 9c / 78 01 / 78 da) magic bytes
  if (
    (view.byteLength >= 2 && view[0] === 0x1f && view[1] === 0x8b) ||
    (view.byteLength >= 2 &&
      view[0] === 0x78 &&
      (view[1] === 0x9c || view[1] === 0x01 || view[1] === 0xda))
  ) {
    return BINARY_PLACEHOLDER;
  }
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(view);
    if (isBinaryOrNonUtf8String(decoded)) {
      return BINARY_PLACEHOLDER;
    }
    return truncateText(decoded);
  } catch {
    return BINARY_PLACEHOLDER;
  }
}

function serializeSyncBody(
  body: unknown,
  headers?: Record<string, string>,
): string | null {
  if (body === null || body === undefined) return null;
  if (headers && hasGzipOrCompressedHeader(headers)) {
    return BINARY_PLACEHOLDER;
  }
  if (typeof body === 'string') {
    return isBinaryOrNonUtf8String(body)
      ? BINARY_PLACEHOLDER
      : truncateText(body);
  }
  if (body instanceof URLSearchParams) return truncateText(body.toString());
  if (body instanceof FormData) {
    const entries: Record<string, string> = {};
    body.forEach((value, key) => {
      entries[key] = typeof value === 'string' ? value : `[File: ${value.name}]`;
    });
    return truncateText(JSON.stringify(entries));
  }
  if (body instanceof Blob) {
    const type = (body.type || '').toLowerCase();
    if (
      !type ||
      type.includes('gzip') ||
      type.includes('octet-stream') ||
      type.includes('binary') ||
      (!type.startsWith('text/') && !type.includes('json') && !type.includes('xml') && !type.includes('form'))
    ) {
      return BINARY_PLACEHOLDER;
    }
    return `[Blob: ${body.size} bytes, ${body.type}]`;
  }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    const view =
      body instanceof ArrayBuffer
        ? new Uint8Array(body)
        : new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    return decodeBinaryView(view);
  }
  const str = String(body);
  return isBinaryOrNonUtf8String(str) ? BINARY_PLACEHOLDER : truncateText(str);
}

function parseRawHeaders(raw: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!raw) return headers;
  for (const line of raw.trim().split(/[\r\n]+/)) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const key = line.slice(0, idx).trim().toLowerCase();
      const value = line.slice(idx + 1).trim();
      headers[key] = value;
    }
  }
  return headers;
}

function postCaptured(payload: CapturedRequest): void {
  try {
    window.postMessage(
      {
        source: INTERCEPTOR_SOURCE,
        type: 'CAPTURED_REQUEST',
        payload,
      },
      '*',
    );
  } catch {
    // Ignore postMessage serialization failures on exotic pages
  }
}

(function initInterceptor(): void {
  if (window.__API_WORKBENCH_INTERCEPTOR_LOADED__) return;
  window.__API_WORKBENCH_INTERCEPTOR_LOADED__ = true;

  let activeMocks: MockOverride[] = [];
  const replayHistory: ReplayableEntry[] = [];
  const replayById = new Map<string, ReplayableEntry>();
  const replayByKey = new Map<string, ReplayableEntry>();
  const replayRequestSet = new WeakSet<Request>();
  const replayXhrSet = new WeakSet<XMLHttpRequest>();

  function recordReplayable(entry: ReplayableEntry): void {
    replayHistory.unshift(entry);
    replayById.set(entry.id, entry);
    replayByKey.set(entry.key, entry);
    if (replayHistory.length > MAX_REPLAY_HISTORY) {
      const dropped = replayHistory.splice(MAX_REPLAY_HISTORY);
      for (const old of dropped) {
        replayById.delete(old.id);
        if (replayByKey.get(old.key)?.id === old.id) {
          replayByKey.delete(old.key);
        }
      }
    }
  }

  function findReplayable(
    target?: ApplyAndReplayPayload['targetRequest'],
  ): ReplayableEntry | null {
    if (!target) return null;
    if (target.id && replayById.has(target.id)) {
      return replayById.get(target.id) ?? null;
    }
    const method = (target.method || 'GET').toUpperCase();
    const key = `${method}:${target.url}`;
    if (replayByKey.has(key)) {
      return replayByKey.get(key) ?? null;
    }
    if (target.url && /^https?:\/\//i.test(target.url)) {
      return {
        id: target.id || generateId(),
        key,
        url: target.url,
        method,
        headers: target.requestHeaders ?? {},
        body: target.requestBody ?? null,
        type: target.transport === 'xhr' ? 'xhr' : 'fetch',
      };
    }
    return null;
  }

  function findMatchingMock(method: string, url: string): MockOverride | undefined {
    const upperMethod = method.toUpperCase();
    return activeMocks.find((mock) => {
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

  function executeSafeReplay(
    entry: ReplayableEntry,
    forceReplay?: boolean,
  ): boolean {
    const method = (entry.method || 'GET').toUpperCase();
    const isSafeMethod = method === 'GET' || method === 'HEAD';
    if (!isSafeMethod && !forceReplay) {
      return false;
    }

    // Never fire an internal replay unless a mock rule matches synchronously
    const matchedMock = findMatchingMock(method, entry.url);
    if (!matchedMock) {
      return false;
    }

    if (entry.type === 'xhr') {
      try {
        const xhr = new XMLHttpRequest();
        replayXhrSet.add(xhr);
        xhr.open(method, entry.url, true);
        for (const [k, v] of Object.entries(entry.headers)) {
          try {
            xhr.setRequestHeader(k, v);
          } catch {
            // Ignore forbidden headers
          }
        }
        xhr.send(
          !isSafeMethod && entry.body !== null
            ? (entry.body as XMLHttpRequestBodyInit)
            : null,
        );
        return true;
      } catch {
        return false;
      }
    }

    try {
      const headers = new Headers();
      for (const [k, v] of Object.entries(entry.headers)) {
        try {
          headers.set(k, v);
        } catch {
          // Ignore forbidden headers
        }
      }
      const fetchInit: RequestInit = {
        method,
        headers,
        ...(entry.credentials ? { credentials: entry.credentials } : {}),
        ...(entry.mode && entry.mode !== 'navigate' ? { mode: entry.mode } : {}),
        ...(!isSafeMethod && entry.body !== null
          ? { body: entry.body as BodyInit }
          : {}),
      };
      const replayReq = new Request(entry.url, fetchInit);
      replayRequestSet.add(replayReq);
      void window.fetch(replayReq).catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  function postApplyResult(result: ApplyAndReplayResponse): void {
    try {
      window.postMessage(
        {
          source: INTERCEPTOR_SOURCE,
          type: 'APPLY_AND_REPLAY_RESULT',
          payload: result,
        },
        '*',
      );
    } catch {
      // Ignore postMessage failures
    }
  }

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') {
      return;
    }
    if (event.data.source !== BRIDGE_SOURCE) return;

    if (event.data.type === 'SYNC_MOCKS') {
      activeMocks = Array.isArray(event.data.mocks) ? event.data.mocks : [];
      return;
    }

    if (event.data.type === 'API_WORKBENCH_APPLY_AND_REPLAY') {
      const payload = event.data.payload as ApplyAndReplayPayload | undefined;
      if (!payload) {
        postApplyResult({ ok: false, replayed: false, reason: 'missing_payload' });
        return;
      }

      if (Array.isArray(payload.mocks)) {
        activeMocks = payload.mocks;
      }

      let replayed = false;
      let nudged = false;

      if (payload.replay) {
        try {
          window.dispatchEvent(new Event('focus'));
          document.dispatchEvent(new Event('visibilitychange'));
          nudged = true;
        } catch {
          nudged = false;
        }

        const entry = findReplayable(payload.targetRequest);
        if (entry) {
          replayed = executeSafeReplay(entry, payload.forceReplay);
        }
      }

      postApplyResult({
        ok: true,
        replayed,
        nudged,
      });
    }
  });

  // Wrap window.fetch
  const originalFetch = window.fetch.bind(window);
  window.fetch = function patchedFetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const startTime = performance.now();
    const timestamp = Date.now();
    const id = generateId();
    const isMockReplay = input instanceof Request && replayRequestSet.has(input);

    let url = '';
    let method = 'GET';
    let requestHeaders: Record<string, string> = {};
    let syncRequestBody: string | null = null;
    let asyncRequestBodyPromise: Promise<string | null> | null = null;
    let replayBody: BodyInit | null = null;
    let credentials: RequestCredentials | undefined;
    let mode: RequestMode | undefined;

    try {
      const isRequestObj = input instanceof Request;
      const rawUrl = isRequestObj
        ? input.url
        : input instanceof URL
          ? input.href
          : String(input);
      url = resolveUrl(rawUrl);
      method = (
        init?.method ?? (isRequestObj ? input.method : 'GET')
      ).toUpperCase();
      credentials = init?.credentials ?? (isRequestObj ? input.credentials : undefined);
      mode = init?.mode ?? (isRequestObj ? input.mode : undefined);

      requestHeaders = {
        ...(isRequestObj ? headersToRecord(input.headers) : {}),
        ...headersToRecord(init?.headers),
      };

      if (init?.body !== undefined) {
        syncRequestBody = serializeSyncBody(init.body, requestHeaders);
        replayBody = init.body;
      } else if (isRequestObj && input.body !== null && !input.bodyUsed) {
        if (hasGzipOrCompressedHeader(requestHeaders)) {
          syncRequestBody = BINARY_PLACEHOLDER;
        } else {
          try {
            const reqClone = input.clone();
            asyncRequestBodyPromise = reqClone
              .arrayBuffer()
              .then((buf) => decodeBinaryView(new Uint8Array(buf)))
              .catch(() => BINARY_PLACEHOLDER);
          } catch {
            syncRequestBody = BINARY_PLACEHOLDER;
          }
        }
      }

      if (!isMockReplay && url) {
        recordReplayable({
          id,
          key: `${method}:${url}`,
          url,
          method,
          headers: requestHeaders,
          body: replayBody,
          credentials,
          mode,
          type: 'fetch',
        });
      }
    } catch {
      // Never let metadata extraction interfere with host page fetch
    }

    let matchedMock: MockOverride | undefined;
    try {
      matchedMock = url ? findMatchingMock(method, url) : undefined;
    } catch {
      matchedMock = undefined;
    }

    if (matchedMock) {
      const responseHeaders: Record<string, string> = {
        'content-type': 'application/json',
        ...(matchedMock.headers ?? {}),
      };
      const mockResponse = new Response(matchedMock.body, {
        status: matchedMock.status || 200,
        statusText: 'Mocked',
        headers: responseHeaders,
      });

      const resolveReqBody = asyncRequestBodyPromise ?? Promise.resolve(syncRequestBody);
      void resolveReqBody.then((resolvedReqBody) => {
        postCaptured({
          id,
          url,
          method,
          status: mockResponse.status,
          statusText: 'Mocked',
          duration: Math.max(1, Math.round(performance.now() - startTime)),
          requestHeaders,
          responseHeaders,
          requestBody: resolvedReqBody,
          responseBody: truncateText(matchedMock.body),
          timestamp,
          transport: 'fetch',
          mocked: true,
          ...(isMockReplay ? { isMockReplay: true } : {}),
        });
      });

      return Promise.resolve(mockResponse);
    }

    if (isMockReplay) {
      return Promise.reject(
        new Error('[API Workbench] Mock replay aborted: no matching active mock.'),
      );
    }

    // Call originalFetch synchronously and return its native Promise untouched
    // so host-page rejections/aborts never include interceptor.js in their stack.
    const fetchPromise = originalFetch(input, init);
    const resolveReqBody = asyncRequestBodyPromise ?? Promise.resolve(syncRequestBody);

    void fetchPromise.then(
      (response) => {
        const duration = Math.round(performance.now() - startTime);
        let responseHeaders: Record<string, string> = {};
        try {
          responseHeaders = headersToRecord(response.headers);
        } catch {
          responseHeaders = {};
        }

        const contentType = (responseHeaders['content-type'] || '').toLowerCase();
        if (response.type === 'opaque' || response.body === null) {
          void resolveReqBody.then((resolvedReqBody) => {
            postCaptured({
              id,
              url,
              method,
              status: response.status,
              statusText: response.statusText,
              duration,
              requestHeaders,
              responseHeaders,
              requestBody: resolvedReqBody,
              responseBody: null,
              timestamp,
              transport: 'fetch',
              mocked: false,
            });
          });
          return;
        }

        if (contentType.includes('text/event-stream')) {
          void resolveReqBody.then((resolvedReqBody) => {
            postCaptured({
              id,
              url,
              method,
              status: response.status,
              statusText: response.statusText,
              duration,
              requestHeaders,
              responseHeaders,
              requestBody: resolvedReqBody,
              responseBody: '[Streaming EventSource Payload]',
              timestamp,
              transport: 'fetch',
              mocked: false,
            });
          });
          return;
        }

        try {
          const cloned = response.clone();
          void Promise.all([
            resolveReqBody,
            cloned.text().catch(() => null),
          ]).then(([resolvedReqBody, text]) => {
            postCaptured({
              id,
              url,
              method,
              status: response.status,
              statusText: response.statusText,
              duration,
              requestHeaders,
              responseHeaders,
              requestBody: resolvedReqBody,
              responseBody: text !== null ? truncateText(text) : null,
              timestamp,
              transport: 'fetch',
              mocked: false,
            });
          });
        } catch {
          void resolveReqBody.then((resolvedReqBody) => {
            postCaptured({
              id,
              url,
              method,
              status: response.status,
              statusText: response.statusText,
              duration,
              requestHeaders,
              responseHeaders,
              requestBody: resolvedReqBody,
              responseBody: null,
              timestamp,
              transport: 'fetch',
              mocked: false,
            });
          });
        }
      },
      (error: unknown) => {
        const duration = Math.round(performance.now() - startTime);
        void resolveReqBody.then((resolvedReqBody) => {
          postCaptured({
            id,
            url,
            method,
            status: 0,
            statusText: 'Network Error',
            duration,
            requestHeaders,
            requestBody: resolvedReqBody,
            responseBody: error instanceof Error ? error.message : String(error),
            timestamp,
            transport: 'fetch',
            mocked: false,
          });
        });
      },
    );

    return fetchPromise;
  };

  // Wrap XMLHttpRequest
  const xhrMetaMap = new WeakMap<XMLHttpRequest, XhrMeta>();
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
  const originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function patchedOpen(
    method: string,
    url: string | URL,
    async: boolean = true,
    username?: string | null,
    password?: string | null,
  ): void {
    xhrMetaMap.set(this, {
      method: (method || 'GET').toUpperCase(),
      url: resolveUrl(String(url)),
      requestHeaders: {},
      requestBody: null,
      startTime: 0,
    });
    return originalOpen.call(
      this,
      method,
      url as string,
      async,
      username ?? null,
      password ?? null,
    );
  };

  XMLHttpRequest.prototype.setRequestHeader = function patchedSetRequestHeader(
    name: string,
    value: string,
  ): void {
    const meta = xhrMetaMap.get(this);
    if (meta) {
      meta.requestHeaders[name] = value;
    }
    return originalSetRequestHeader.call(this, name, value);
  };

  XMLHttpRequest.prototype.send = function patchedSend(
    body?: Document | XMLHttpRequestBodyInit | null,
  ): void {
    const meta = xhrMetaMap.get(this);
    if (!meta) {
      return originalSend.call(this, body);
    }

    const isMockReplay = replayXhrSet.has(this);
    meta.startTime = performance.now();
    meta.requestBody = serializeSyncBody(body, meta.requestHeaders);
    const timestamp = Date.now();
    const id = generateId();

    if (!isMockReplay) {
      recordReplayable({
        id,
        key: `${meta.method}:${meta.url}`,
        url: meta.url,
        method: meta.method,
        headers: { ...meta.requestHeaders },
        body: body ?? null,
        type: 'xhr',
      });
    }

    const matchedMock = findMatchingMock(meta.method, meta.url);
    if (matchedMock) {
      const mockStatus = matchedMock.status || 200;
      const responseHeaders: Record<string, string> = {
        'content-type': 'application/json',
        ...(matchedMock.headers ?? {}),
      };
      const rawHeadersText = Object.entries(responseHeaders)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\r\n');

      let parsedResponse: unknown = matchedMock.body;
      if (this.responseType === 'json') {
        try {
          parsedResponse = JSON.parse(matchedMock.body);
        } catch {
          parsedResponse = matchedMock.body;
        }
      }

      Object.defineProperties(this, {
        readyState: { configurable: true, get: () => 4 },
        status: { configurable: true, get: () => mockStatus },
        statusText: { configurable: true, get: () => 'Mocked' },
        responseText: { configurable: true, get: () => matchedMock.body },
        response: { configurable: true, get: () => parsedResponse },
        getAllResponseHeaders: {
          configurable: true,
          value: () => rawHeadersText,
        },
        getResponseHeader: {
          configurable: true,
          value: (headerName: string) =>
            responseHeaders[headerName.toLowerCase()] ?? null,
        },
      });

      queueMicrotask(() => {
        postCaptured({
          id,
          url: meta.url,
          method: meta.method,
          status: mockStatus,
          statusText: 'Mocked',
          duration: Math.max(1, Math.round(performance.now() - meta.startTime)),
          requestHeaders: meta.requestHeaders,
          responseHeaders,
          requestBody: meta.requestBody,
          responseBody: truncateText(matchedMock.body),
          timestamp,
          transport: 'xhr',
          mocked: true,
          ...(isMockReplay ? { isMockReplay: true } : {}),
        });

        this.dispatchEvent(new Event('readystatechange'));
        this.dispatchEvent(new ProgressEvent('load'));
        this.dispatchEvent(new ProgressEvent('loadend'));
      });

      return;
    }

    if (isMockReplay) {
      return;
    }

    this.addEventListener(
      'loadend',
      () => {
        const duration = Math.round(performance.now() - meta.startTime);
        let responseBody: string | null;
        try {
          if (this.responseType === '' || this.responseType === 'text') {
            responseBody = this.responseText ? truncateText(this.responseText) : null;
          } else if (this.responseType === 'json') {
            responseBody =
              this.response !== undefined && this.response !== null
                ? truncateText(JSON.stringify(this.response))
                : null;
          } else {
            responseBody = `[${this.responseType} response]`;
          }
        } catch {
          responseBody = null;
        }

        let responseHeaders: Record<string, string>;
        try {
          responseHeaders = parseRawHeaders(this.getAllResponseHeaders());
        } catch {
          responseHeaders = {};
        }

        postCaptured({
          id,
          url: meta.url,
          method: meta.method,
          status: this.status,
          statusText: this.statusText,
          duration,
          requestHeaders: meta.requestHeaders,
          responseHeaders,
          requestBody: meta.requestBody,
          responseBody,
          timestamp,
          transport: 'xhr',
          mocked: false,
        });
      },
      { once: true },
    );

    return originalSend.call(this, body);
  };

  // Signal bridge to send initial mock overrides
  window.postMessage(
    {
      source: INTERCEPTOR_SOURCE,
      type: 'INTERCEPTOR_READY',
    },
    '*',
  );
})();
