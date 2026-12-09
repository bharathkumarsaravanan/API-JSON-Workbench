import {
  BRIDGE_SOURCE,
  INTERCEPTOR_SOURCE,
  type CapturedRequest,
  type ExecuteRequestPayload,
  type ExecuteRequestResult,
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

const MAX_BODY_CHARS = 512_000;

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
  if (text.length >= 2 && text.charCodeAt(0) === 0x1f && text.charCodeAt(1) === 0x8b) {
    return true;
  }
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

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

(function initInterceptor(): void {
  if (window.__API_WORKBENCH_INTERCEPTOR_LOADED__) return;
  window.__API_WORKBENCH_INTERCEPTOR_LOADED__ = true;

  let activeMocks: MockOverride[] = [];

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

  function postExecuteResult(result: ExecuteRequestResult): void {
    try {
      window.postMessage(
        {
          source: INTERCEPTOR_SOURCE,
          type: 'EXECUTE_REQUEST_RESULT',
          payload: result,
        },
        '*',
      );
    } catch {
      // Ignore postMessage errors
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

    if (event.data.type === 'EXECUTE_REQUEST') {
      const payload = event.data.payload as ExecuteRequestPayload | undefined;
      if (!payload || !payload.url) {
        postExecuteResult({ ok: false, error: 'Missing request URL.' });
        return;
      }

      const method = (payload.method || 'GET').toUpperCase();
      const headers = new Headers();
      for (const [k, v] of Object.entries(payload.headers || {})) {
        try {
          headers.set(k, v);
        } catch {
          // Ignore forbidden browser headers
        }
      }

      const init: RequestInit = {
        method,
        headers,
      };
      if (
        method !== 'GET' &&
        method !== 'HEAD' &&
        payload.body !== null &&
        payload.body !== ''
      ) {
        init.body = payload.body;
      }

      window
        .fetch(payload.url, init)
        .then(() => {
          postExecuteResult({ ok: true });
        })
        .catch((err: unknown) => {
          postExecuteResult({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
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

    let url = '';
    let method = 'GET';
    let requestHeaders: Record<string, string> = {};
    let syncRequestBody: string | null = null;
    let asyncRequestBodyPromise: Promise<string | null> | null = null;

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

      requestHeaders = {
        ...(isRequestObj ? headersToRecord(input.headers) : {}),
        ...headersToRecord(init?.headers),
      };

      if (init?.body !== undefined) {
        syncRequestBody = serializeSyncBody(init.body, requestHeaders);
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
      const delayMs = Math.max(0, Number(matchedMock.delayMs) || 0);
      const isNetworkFault =
        Boolean(matchedMock.networkError) || matchedMock.status === 0;
      const resolveReqBody =
        asyncRequestBodyPromise ?? Promise.resolve(syncRequestBody);

      const respond = async (): Promise<Response> => {
        if (delayMs > 0) {
          await waitMs(delayMs);
        }

        const resolvedReqBody = await resolveReqBody;
        const duration = Math.max(1, Math.round(performance.now() - startTime));

        if (isNetworkFault) {
          postCaptured({
            id,
            url,
            method,
            status: 0,
            statusText: 'Network Error',
            duration,
            requestHeaders,
            requestBody: resolvedReqBody,
            responseBody: 'TypeError: Failed to fetch (Mocked Network Error)',
            timestamp,
            transport: 'fetch',
            mocked: true,
          });
          throw new TypeError('Failed to fetch');
        }

        const responseHeaders: Record<string, string> = {
          'content-type': 'application/json',
          ...(matchedMock.headers ?? {}),
        };
        const mockResponse = new Response(matchedMock.body, {
          status: matchedMock.status || 200,
          statusText: 'Mocked',
          headers: responseHeaders,
        });

        postCaptured({
          id,
          url,
          method,
          status: mockResponse.status,
          statusText: 'Mocked',
          duration,
          requestHeaders,
          responseHeaders,
          requestBody: resolvedReqBody,
          responseBody: truncateText(matchedMock.body),
          timestamp,
          transport: 'fetch',
          mocked: true,
        });

        return mockResponse;
      };

      return respond();
    }

    // Call originalFetch synchronously and return its native Promise untouched
    // so host-page rejections/aborts never include interceptor.js in their stack.
    const fetchPromise = originalFetch(input, init);
    const resolveReqBody =
      asyncRequestBodyPromise ?? Promise.resolve(syncRequestBody);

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

    meta.startTime = performance.now();
    meta.requestBody = serializeSyncBody(body, meta.requestHeaders);
    const timestamp = Date.now();
    const id = generateId();

    const matchedMock = findMatchingMock(meta.method, meta.url);
    if (matchedMock) {
      const delayMs = Math.max(0, Number(matchedMock.delayMs) || 0);
      const isNetworkFault =
        Boolean(matchedMock.networkError) || matchedMock.status === 0;

      const scheduleDelivery = (fn: () => void) => {
        if (delayMs > 0) {
          window.setTimeout(fn, delayMs);
        } else {
          queueMicrotask(fn);
        }
      };

      if (isNetworkFault) {
        Object.defineProperties(this, {
          readyState: { configurable: true, get: () => 4 },
          status: { configurable: true, get: () => 0 },
          statusText: { configurable: true, get: () => '' },
          responseText: { configurable: true, get: () => '' },
          response: { configurable: true, get: () => null },
          getAllResponseHeaders: { configurable: true, value: () => '' },
          getResponseHeader: { configurable: true, value: () => null },
        });

        scheduleDelivery(() => {
          postCaptured({
            id,
            url: meta.url,
            method: meta.method,
            status: 0,
            statusText: 'Network Error',
            duration: Math.max(1, Math.round(performance.now() - meta.startTime)),
            requestHeaders: meta.requestHeaders,
            requestBody: meta.requestBody,
            responseBody: 'Mocked Network Error',
            timestamp,
            transport: 'xhr',
            mocked: true,
          });
          this.dispatchEvent(new Event('readystatechange'));
          this.dispatchEvent(new ProgressEvent('error'));
          this.dispatchEvent(new ProgressEvent('loadend'));
        });
        return;
      }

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

      scheduleDelivery(() => {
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
        });

        this.dispatchEvent(new Event('readystatechange'));
        this.dispatchEvent(new ProgressEvent('load'));
        this.dispatchEvent(new ProgressEvent('loadend'));
      });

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
