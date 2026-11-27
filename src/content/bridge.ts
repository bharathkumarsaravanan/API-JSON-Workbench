import {
  BRIDGE_SOURCE,
  INTERCEPTOR_SOURCE,
  STORAGE_KEYS,
  type ApplyAndReplayResponse,
  type MockOverride,
  type RuntimeMessage,
} from '../types/workbench';

declare global {
  interface Window {
    __API_WORKBENCH_BRIDGE_LOADED__?: boolean;
  }
}

function pushMocksToPage(mocks: MockOverride[]): void {
  window.postMessage(
    {
      source: BRIDGE_SOURCE,
      type: 'SYNC_MOCKS',
      mocks,
    },
    '*',
  );
}

function syncMocksFromStorage(): void {
  if (!chrome.storage?.local) return;
  try {
    chrome.storage.local.get([STORAGE_KEYS.MOCKS], (result) => {
      if (chrome.runtime.lastError) return;
      const mocks = Array.isArray(result[STORAGE_KEYS.MOCKS])
        ? (result[STORAGE_KEYS.MOCKS] as MockOverride[])
        : [];
      pushMocksToPage(mocks);
    });
  } catch {
    // Ignore invalidated extension context
  }
}

(function initBridge(): void {
  if (window.__API_WORKBENCH_BRIDGE_LOADED__) return;
  window.__API_WORKBENCH_BRIDGE_LOADED__ = true;

  let pendingApplyResolver: ((res: ApplyAndReplayResponse) => void) | null =
    null;

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') {
      return;
    }
    if (event.data.source !== INTERCEPTOR_SOURCE) return;

    if (event.data.type === 'CAPTURED_REQUEST' && event.data.payload) {
      try {
        chrome.runtime
          .sendMessage({
            type: 'API_WORKBENCH_CAPTURE',
            payload: event.data.payload,
          })
          .catch(() => {
            // Side panel or service worker may be inactive; ignore safely
          });
      } catch {
        // Extension context invalidated after reload
      }
      return;
    }

    if (event.data.type === 'APPLY_AND_REPLAY_RESULT' && pendingApplyResolver) {
      const resolve = pendingApplyResolver;
      pendingApplyResolver = null;
      resolve(
        (event.data.payload as ApplyAndReplayResponse) ?? {
          ok: true,
          replayed: false,
        },
      );
      return;
    }

    if (event.data.type === 'INTERCEPTOR_READY') {
      syncMocksFromStorage();
    }
  });

  if (chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener(
      (message: RuntimeMessage, _sender, sendResponse) => {
        if (
          !message ||
          typeof message !== 'object' ||
          message.type !== 'API_WORKBENCH_APPLY_AND_REPLAY'
        ) {
          return false;
        }

        const timeoutId = window.setTimeout(() => {
          if (pendingApplyResolver) {
            const resolve = pendingApplyResolver;
            pendingApplyResolver = null;
            resolve({ ok: true, replayed: false, reason: 'interceptor_timeout' });
          }
        }, 300);

        pendingApplyResolver = (result) => {
          window.clearTimeout(timeoutId);
          sendResponse(result);
        };

        try {
          window.postMessage(
            {
              source: BRIDGE_SOURCE,
              type: 'API_WORKBENCH_APPLY_AND_REPLAY',
              payload: message.payload,
            },
            '*',
          );
        } catch {
          window.clearTimeout(timeoutId);
          pendingApplyResolver = null;
          sendResponse({ ok: false, replayed: false, reason: 'post_failed' });
        }

        return true;
      },
    );
  }

  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      const mockChange = changes[STORAGE_KEYS.MOCKS];
      if (!mockChange) return;
      const nextMocks = Array.isArray(mockChange.newValue)
        ? (mockChange.newValue as MockOverride[])
        : [];
      pushMocksToPage(nextMocks);
    });
  }

  syncMocksFromStorage();
})();
