import type { LicenseProvider, ProLicenseState } from '../types/workbench';

export const DEFAULT_LICENSE_ENDPOINTS: Record<LicenseProvider, string> = {
  dodo: 'https://live.dodopayments.com/licenses/activate',
  lemonsqueezy: 'https://api.lemonsqueezy.com/v1/licenses/activate',
  custom: '',
};

export const DEV_TEST_LICENSE_KEY = 'PRO-DEV-TEST';

export interface LicenseActivationResult {
  state: ProLicenseState;
  message: string;
}

export function getDefaultLicenseConfig(): {
  provider: LicenseProvider;
  endpoint: string;
} {
  const envProvider = (import.meta.env.VITE_LICENSE_PROVIDER || '').toLowerCase();
  const provider: LicenseProvider =
    envProvider === 'lemonsqueezy'
      ? 'lemonsqueezy'
      : envProvider === 'custom'
        ? 'custom'
        : 'dodo';

  const endpoint =
    import.meta.env.VITE_LICENSE_ENDPOINT?.trim() ||
    DEFAULT_LICENSE_ENDPOINTS[provider];

  return { provider, endpoint };
}

export async function activateProLicense(params: {
  licenseKey: string;
  provider: LicenseProvider;
  endpoint: string;
}): Promise<LicenseActivationResult> {
  const trimmedKey = params.licenseKey.trim();
  if (!trimmedKey) {
    throw new Error('Please enter a license key.');
  }

  if (trimmedKey === DEV_TEST_LICENSE_KEY) {
    return {
      state: {
        licenseKey: DEV_TEST_LICENSE_KEY,
        provider: 'dev-test',
        endpoint: 'local://dev-test',
        activatedAt: Date.now(),
      },
      message: 'Activated with local development test key.',
    };
  }

  const targetEndpoint =
    params.endpoint.trim() || DEFAULT_LICENSE_ENDPOINTS[params.provider];
  if (!targetEndpoint) {
    throw new Error('Please provide a valid license activation endpoint URL.');
  }

  const payload =
    params.provider === 'lemonsqueezy'
      ? {
          license_key: trimmedKey,
          instance_name: 'API Workbench Chrome Extension',
        }
      : {
          license_key: trimmedKey,
          name: 'API Workbench Chrome Extension',
        };

  let response: Response;
  try {
    response = await fetch(targetEndpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `License activation request failed: ${err.message}`
        : 'Network error reaching license activation endpoint.',
      { cause: err },
    );
  }

  let data: Record<string, unknown>;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }

  if (!response.ok) {
    const errMsg =
      (typeof data.error === 'string' && data.error) ||
      (typeof data.message === 'string' && data.message) ||
      `License validation failed (HTTP ${response.status}).`;
    throw new Error(errMsg);
  }

  const nestedLicense =
    data.license_key && typeof data.license_key === 'object'
      ? (data.license_key as Record<string, unknown>)
      : null;

  const isActivated =
    data.activated === true ||
    data.valid === true ||
    data.status === 'active' ||
    nestedLicense?.status === 'active' ||
    typeof data.id === 'string';

  if (!isActivated) {
    const errMsg =
      (typeof data.error === 'string' && data.error) ||
      (typeof data.message === 'string' && data.message) ||
      'License key is inactive or invalid.';
    throw new Error(errMsg);
  }

  return {
    state: {
      licenseKey: trimmedKey,
      provider: params.provider,
      endpoint: targetEndpoint,
      activatedAt: Date.now(),
    },
    message: `License activated via ${params.provider === 'lemonsqueezy' ? 'Lemon Squeezy' : params.provider === 'dodo' ? 'Dodo Payments' : 'custom endpoint'}.`,
  };
}
