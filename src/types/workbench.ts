export type HttpTransport = 'fetch' | 'xhr' | 'simulated';

export interface CapturedRequest {
  id: string;
  url: string;
  method: string;
  status: number;
  statusText?: string;
  duration: number;
  requestHeaders: Record<string, string>;
  responseHeaders?: Record<string, string>;
  requestBody: string | null;
  responseBody: string | null;
  timestamp: number;
  transport?: HttpTransport;
  mocked?: boolean;
  isMockReplay?: boolean;
}

export interface MockOverride {
  id: string;
  urlPattern: string;
  method: string;
  status: number;
  headers?: Record<string, string>;
  body: string;
  enabled: boolean;
  updatedAt: number;
}

export interface GeneratedArtifacts {
  typescriptInterface: string;
  zodSchema: string;
  chaosMockJson: string;
}

export interface PinnedBaseline {
  key: string;
  url: string;
  method: string;
  status: number;
  responseBody: string | null;
  pinnedAt: number;
}

export const INTERCEPTOR_SOURCE = 'api-workbench-interceptor';
export const BRIDGE_SOURCE = 'api-workbench-bridge';

export type LicenseProvider = 'dodo' | 'lemonsqueezy' | 'custom';

export interface ProLicenseState {
  licenseKey: string;
  licenseKeyInstanceId?: string;
  productId?: string;
  provider: LicenseProvider | 'dev-test';
  endpoint: string;
  activatedAt: number;
  lastValidatedAt?: number;
}

export const STORAGE_KEYS = {
  MOCKS: 'api_workbench_mocks',
  PRO_LICENSE: 'api_workbench_pro_license',
  GEMINI_API_KEY: 'api_workbench_gemini_api_key',
  BASELINES: 'api_workbench_baselines',
  HIDE_ANALYTICS: 'api_workbench_hide_analytics',
} as const;

export type WebRoute = '/' | '/privacy' | '/terms' | '/refunds';

export function normalizeWebRoute(pathname: string): WebRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/privacy' || clean === '/terms' || clean === '/refunds') {
    return clean;
  }
  return '/';
}

export interface ApplyAndReplayPayload {
  mocks: MockOverride[];
  targetRequest?: {
    id?: string;
    url: string;
    method: string;
    requestHeaders?: Record<string, string>;
    requestBody?: string | null;
    transport?: HttpTransport;
  };
  replay: boolean;
  forceReplay?: boolean;
}

export interface ApplyAndReplayResponse {
  ok: boolean;
  replayed: boolean;
  nudged?: boolean;
  reason?: string;
}

export type RuntimeMessage =
  | { type: 'API_WORKBENCH_CAPTURE'; payload: CapturedRequest }
  | { type: 'API_WORKBENCH_GET_BUFFER' }
  | { type: 'API_WORKBENCH_CLEAR_BUFFER' }
  | { type: 'API_WORKBENCH_APPLY_AND_REPLAY'; payload: ApplyAndReplayPayload };
