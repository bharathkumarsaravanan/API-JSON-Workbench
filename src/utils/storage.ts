import {
  STORAGE_KEYS,
  type MockOverride,
  type PinnedBaseline,
  type ProLicenseState,
} from '../types/workbench';
import { IS_DEV_BUILD } from './license';

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

export async function getStorageValue<T>(key: string, fallback: T): Promise<T> {
  if (hasChromeStorage()) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([key], (result) => {
          if (chrome.runtime.lastError) {
            resolve(fallback);
            return;
          }
          const value = result[key];
          resolve(value !== undefined ? (value as T) : fallback);
        });
      } catch {
        resolve(fallback);
      }
    });
  }

  try {
    const raw = window.localStorage.getItem(key);
    return raw !== null ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function setStorageValue<T>(key: string, value: T): Promise<void> {
  if (hasChromeStorage()) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set({ [key]: value }, () => {
          resolve();
        });
      } catch {
        resolve();
      }
    });
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore localStorage quota errors
  }
}

export async function removeStorageValue(key: string): Promise<void> {
  if (hasChromeStorage()) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.remove([key], () => {
          resolve();
        });
      } catch {
        resolve();
      }
    });
  }

  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore localStorage errors
  }
}

export function loadMocks(): Promise<MockOverride[]> {
  return getStorageValue<MockOverride[]>(STORAGE_KEYS.MOCKS, []);
}

export function saveMocks(mocks: MockOverride[]): Promise<void> {
  return setStorageValue(STORAGE_KEYS.MOCKS, mocks);
}

export async function loadProLicense(): Promise<ProLicenseState | null> {
  const raw = await getStorageValue<ProLicenseState | string | null>(
    STORAGE_KEYS.PRO_LICENSE,
    null,
  );
  if (!raw) return null;
  if (typeof raw === 'string') {
    if (!IS_DEV_BUILD) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    return {
      licenseKey: trimmed,
      provider: 'dev-test',
      endpoint: '',
      activatedAt: Date.now(),
    };
  }
  if (typeof raw === 'object' && typeof raw.licenseKey === 'string' && raw.licenseKey.trim()) {
    if (
      !IS_DEV_BUILD &&
      (raw.provider === 'dev-test' || raw.provider === 'custom')
    ) {
      return null;
    }
    return raw;
  }
  return null;
}

export function saveProLicense(state: ProLicenseState | null): Promise<void> {
  if (!state || !state.licenseKey.trim()) {
    return removeStorageValue(STORAGE_KEYS.PRO_LICENSE);
  }
  return setStorageValue(STORAGE_KEYS.PRO_LICENSE, state);
}

export function loadHideAnalytics(): Promise<boolean> {
  return getStorageValue<boolean>(STORAGE_KEYS.HIDE_ANALYTICS, true);
}

export function saveHideAnalytics(hide: boolean): Promise<void> {
  return setStorageValue(STORAGE_KEYS.HIDE_ANALYTICS, hide);
}

export function loadGeminiApiKey(): Promise<string> {
  return getStorageValue<string>(STORAGE_KEYS.GEMINI_API_KEY, '');
}

export function saveGeminiApiKey(key: string): Promise<void> {
  if (!key.trim()) {
    return removeStorageValue(STORAGE_KEYS.GEMINI_API_KEY);
  }
  return setStorageValue(STORAGE_KEYS.GEMINI_API_KEY, key.trim());
}

export function loadBaselines(): Promise<Record<string, PinnedBaseline>> {
  return getStorageValue<Record<string, PinnedBaseline>>(STORAGE_KEYS.BASELINES, {});
}

export function saveBaselines(
  baselines: Record<string, PinnedBaseline>,
): Promise<void> {
  return setStorageValue(STORAGE_KEYS.BASELINES, baselines);
}
