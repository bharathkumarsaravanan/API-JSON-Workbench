import type { CapturedRequest, RuntimeMessage } from '../types/workbench';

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

    return false;
  },
);
