import type {
  CapturedRequest,
  ExecuteRequestResult,
  RuntimeMessage,
} from '../types/workbench';

const MAX_BUFFERED_REQUESTS = 200;
const requestBuffer: CapturedRequest[] = [];

function enableSidePanelOnActionClick(): void {
  if (!chrome.sidePanel?.setPanelBehavior) return;
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => {
      console.error('[API Workbench] Failed to set sidePanel behavior:', err);
    });
}

enableSidePanelOnActionClick();

chrome.runtime.onInstalled.addListener(() => {
  enableSidePanelOnActionClick();
});

async function resolveActiveTabId(): Promise<number | undefined> {
  try {
    const [focusedTab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    if (focusedTab?.id !== undefined) return focusedTab.id;
  } catch {
    // Fallback below
  }

  try {
    const [anyActive] = await chrome.tabs.query({ active: true });
    return anyActive?.id;
  } catch {
    return undefined;
  }
}

chrome.runtime.onMessage.addListener(
  (message: RuntimeMessage, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.type === 'API_WORKBENCH_CAPTURE' && message.payload) {
      requestBuffer.unshift(message.payload);
      if (requestBuffer.length > MAX_BUFFERED_REQUESTS) {
        requestBuffer.length = MAX_BUFFERED_REQUESTS;
      }
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'API_WORKBENCH_GET_BUFFER') {
      sendResponse({ requests: requestBuffer });
      return false;
    }

    if (message.type === 'API_WORKBENCH_CLEAR_BUFFER') {
      requestBuffer.length = 0;
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'API_WORKBENCH_RELOAD_TAB') {
      void (async () => {
        const tabId = await resolveActiveTabId();
        if (tabId === undefined) {
          sendResponse({ ok: false });
          return;
        }
        try {
          await chrome.tabs.reload(tabId);
          sendResponse({ ok: true });
        } catch {
          sendResponse({ ok: false });
        }
      })();
      return true;
    }

    if (message.type === 'API_WORKBENCH_EXECUTE_REQUEST') {
      void (async () => {
        const tabId = await resolveActiveTabId();
        if (tabId === undefined) {
          sendResponse({
            ok: false,
            error: 'No active tab available.',
          } satisfies ExecuteRequestResult);
          return;
        }

        try {
          chrome.tabs.sendMessage(
            tabId,
            message,
            (tabResponse?: ExecuteRequestResult) => {
              if (chrome.runtime.lastError) {
                sendResponse({
                  ok: false,
                  error:
                    'Active tab is unreachable (reload the page or open an http/https tab).',
                } satisfies ExecuteRequestResult);
                return;
              }
              sendResponse(
                tabResponse ?? {
                  ok: true,
                },
              );
            },
          );
        } catch {
          sendResponse({
            ok: false,
            error: 'Failed to communicate with active tab.',
          } satisfies ExecuteRequestResult);
        }
      })();
      return true;
    }

    return false;
  },
);
