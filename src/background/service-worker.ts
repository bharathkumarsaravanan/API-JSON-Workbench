import type {
  ApplyAndReplayResponse,
  CapturedRequest,
  RuntimeMessage,
} from '../types/workbench';

const MAX_BUFFERED_REQUESTS = 200;
const requestBuffer: CapturedRequest[] = [];
const requestTabMap = new Map<string, number>();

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

async function resolveTargetTabId(requestId?: string): Promise<number | undefined> {
  if (requestId && requestTabMap.has(requestId)) {
    const mappedTabId = requestTabMap.get(requestId);
    if (mappedTabId !== undefined) {
      try {
        await chrome.tabs.get(mappedTabId);
        return mappedTabId;
      } catch {
        requestTabMap.delete(requestId);
      }
    }
  }

  try {
    const [focusedTab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    if (focusedTab?.id !== undefined) return focusedTab.id;
  } catch {
    // Fallback to any active tab
  }

  try {
    const [anyActive] = await chrome.tabs.query({ active: true });
    return anyActive?.id;
  } catch {
    return undefined;
  }
}

chrome.runtime.onMessage.addListener(
  (message: RuntimeMessage, sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.type === 'API_WORKBENCH_CAPTURE' && message.payload) {
      requestBuffer.unshift(message.payload);
      if (sender.tab?.id !== undefined) {
        requestTabMap.set(message.payload.id, sender.tab.id);
      }
      if (requestBuffer.length > MAX_BUFFERED_REQUESTS) {
        const removed = requestBuffer.splice(MAX_BUFFERED_REQUESTS);
        for (const item of removed) {
          requestTabMap.delete(item.id);
        }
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
      requestTabMap.clear();
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === 'API_WORKBENCH_APPLY_AND_REPLAY') {
      void (async () => {
        const tabId = await resolveTargetTabId(
          message.payload.targetRequest?.id,
        );
        if (tabId === undefined) {
          sendResponse({
            ok: true,
            replayed: false,
            reason: 'no_active_tab',
          } satisfies ApplyAndReplayResponse);
          return;
        }

        try {
          chrome.tabs.sendMessage(
            tabId,
            message,
            (tabResponse?: ApplyAndReplayResponse) => {
              if (chrome.runtime.lastError) {
                sendResponse({
                  ok: true,
                  replayed: false,
                  reason: 'tab_unreachable',
                } satisfies ApplyAndReplayResponse);
                return;
              }
              sendResponse(
                tabResponse ?? {
                  ok: true,
                  replayed: false,
                },
              );
            },
          );
        } catch {
          sendResponse({
            ok: true,
            replayed: false,
            reason: 'tab_send_failed',
          } satisfies ApplyAndReplayResponse);
        }
      })();
      return true;
    }

    return false;
  },
);
