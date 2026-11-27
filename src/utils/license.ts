import type { LicenseProvider, ProLicenseState } from '../types/workbench';

export const DODO_PRODUCT_ID = 'pdt_0NshrfKzp5oTjkmAhEATz';
export const DODO_CHECKOUT_URL =
  'https://checkout.dodopayments.com/buy/pdt_0NshrfKzp5oTjkmAhEATz?quantity=1';

export const DODO_ACTIVATE_URL = 'https://live.dodopayments.com/licenses/activate';
export const DODO_VALIDATE_URL = 'https://live.dodopayments.com/licenses/validate';
export const DODO_DEACTIVATE_URL =
  'https://live.dodopayments.com/licenses/deactivate';

export const LEMONSQUEEZY_ACTIVATE_URL =
  'https://api.lemonsqueezy.com/v1/licenses/activate';
export const LEMONSQUEEZY_VALIDATE_URL =
  'https://api.lemonsqueezy.com/v1/licenses/validate';
export const LEMONSQUEEZY_CHECKOUT_URL = '';

export const DEFAULT_LICENSE_ENDPOINTS: Record<LicenseProvider, string> = {
  dodo: DODO_ACTIVATE_URL,
  lemonsqueezy: LEMONSQUEEZY_ACTIVATE_URL,
  custom: '',
};

export const IS_DEV_BUILD =
  import.meta.env.MODE === 'devbuild' || import.meta.env.DEV;

export const DEV_TEST_LICENSE_KEY = IS_DEV_BUILD ? 'PRO-DEV-TEST' : '';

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
      : IS_DEV_BUILD && envProvider === 'custom'
        ? 'custom'
        : 'dodo';

  const endpoint =
    IS_DEV_BUILD && import.meta.env.VITE_LICENSE_ENDPOINT?.trim()
      ? import.meta.env.VITE_LICENSE_ENDPOINT.trim()
      : DEFAULT_LICENSE_ENDPOINTS[provider];

  return { provider, endpoint };
}

function formatLicenseHttpError(
  status: number,
  data: Record<string, unknown>,
): string {
  if (status === 404) {
    return 'Invalid license key (404). Please verify the key and try again.';
  }
  if (status === 403) {
    return 'License key is revoked or disabled (403).';
  }
  if (status === 422) {
    return '3-device activation limit reached (422). Deactivate an existing device to activate here.';
  }
  return (
    (typeof data.error === 'string' && data.error) ||
    (typeof data.message === 'string' && data.message) ||
    `License request failed (HTTP ${status}).`
  );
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

  if (IS_DEV_BUILD && trimmedKey === DEV_TEST_LICENSE_KEY) {
    return {
      state: {
        licenseKey: DEV_TEST_LICENSE_KEY,
        productId: DODO_PRODUCT_ID,
        provider: 'dev-test',
        endpoint: 'local://dev-test',
        activatedAt: Date.now(),
        lastValidatedAt: Date.now(),
      },
      message: 'Activated in development mode.',
    };
  }

  if (!IS_DEV_BUILD && params.provider === 'custom') {
    throw new Error('Custom license endpoints are disabled in production.');
  }

  const targetEndpoint =
    params.provider === 'dodo'
      ? DODO_ACTIVATE_URL
      : params.provider === 'lemonsqueezy'
        ? LEMONSQUEEZY_ACTIVATE_URL
        : params.endpoint.trim();

  if (!targetEndpoint) {
    throw new Error('Please provide a valid license activation endpoint URL.');
  }

  const payload =
    params.provider === 'lemonsqueezy'
      ? {
          license_key: trimmedKey,
          instance_name: 'Chrome Extension',
        }
      : {
          license_key: trimmedKey,
          name: 'Chrome Extension',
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
    throw new Error(formatLicenseHttpError(response.status, data));
  }

  if (params.provider === 'dodo') {
    const product =
      data.product && typeof data.product === 'object'
        ? (data.product as Record<string, unknown>)
        : null;
    if (product?.product_id !== DODO_PRODUCT_ID) {
      throw new Error(
        'License key does not belong to API & JSON Workbench Pro.',
      );
    }

    const instanceId =
      (typeof data.license_key_instance_id === 'string' &&
        data.license_key_instance_id) ||
      (typeof data.id === 'string' && data.id) ||
      undefined;

    return {
      state: {
        licenseKey: trimmedKey,
        licenseKeyInstanceId: instanceId,
        productId: DODO_PRODUCT_ID,
        provider: 'dodo',
        endpoint: DODO_ACTIVATE_URL,
        activatedAt: Date.now(),
        lastValidatedAt: Date.now(),
      },
      message: 'Pro license activated via Dodo Payments.',
    };
  }

  const nestedLicense =
    data.license_key && typeof data.license_key === 'object'
      ? (data.license_key as Record<string, unknown>)
      : null;

  const isActivated =
    params.provider === 'lemonsqueezy'
      ? data.activated === true && nestedLicense?.status === 'active'
      : data.activated === true ||
        data.valid === true ||
        data.status === 'active' ||
        nestedLicense?.status === 'active';

  if (!isActivated) {
    const errMsg =
      (typeof data.error === 'string' && data.error) ||
      (typeof data.message === 'string' && data.message) ||
      'License key is inactive or invalid.';
    throw new Error(errMsg);
  }

  const instanceObj =
    data.instance && typeof data.instance === 'object'
      ? (data.instance as Record<string, unknown>)
      : null;

  return {
    state: {
      licenseKey: trimmedKey,
      licenseKeyInstanceId:
        typeof instanceObj?.id === 'string' ? instanceObj.id : undefined,
      provider: params.provider,
      endpoint: targetEndpoint,
      activatedAt: Date.now(),
      lastValidatedAt: Date.now(),
    },
    message:
      params.provider === 'lemonsqueezy'
        ? 'License activated via Lemon Squeezy.'
        : 'License activated.',
  };
}

export async function validateStoredProLicense(
  state: ProLicenseState,
): Promise<{ valid: boolean; reason?: string }> {
  if (!state.licenseKey) {
    return { valid: false, reason: 'Missing license key.' };
  }

  if (state.provider === 'dev-test') {
    if (IS_DEV_BUILD && state.licenseKey === DEV_TEST_LICENSE_KEY) {
      return { valid: true };
    }
    return { valid: false, reason: 'Development test license is disabled.' };
  }

  if (!IS_DEV_BUILD && state.provider === 'custom') {
    return { valid: false, reason: 'Custom license endpoint is disabled.' };
  }

  if (state.provider === 'lemonsqueezy') {
    try {
      const response = await fetch(LEMONSQUEEZY_VALIDATE_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          license_key: state.licenseKey,
          ...(state.licenseKeyInstanceId
            ? { instance_id: state.licenseKeyInstanceId }
            : {}),
        }),
      });
      if (response.status === 404 || response.status === 403 || response.status === 400) {
        return { valid: false, reason: 'License key is invalid or revoked.' };
      }
      if (!response.ok) return { valid: true };
      const data = (await response.json()) as Record<string, unknown>;
      const nested =
        data.license_key && typeof data.license_key === 'object'
          ? (data.license_key as Record<string, unknown>)
          : null;
      if (data.valid === false || (nested && nested.status !== 'active')) {
        return { valid: false, reason: 'License key is no longer active.' };
      }
      return { valid: true };
    } catch {
      return { valid: true };
    }
  }

  if (state.provider !== 'dodo') {
    return { valid: IS_DEV_BUILD };
  }

  const body: Record<string, string> = {
    license_key: state.licenseKey,
  };
  if (state.licenseKeyInstanceId) {
    body.license_key_instance_id = state.licenseKeyInstanceId;
  }

  try {
    const response = await fetch(DODO_VALIDATE_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    let data: Record<string, unknown>;
    try {
      data = (await response.json()) as Record<string, unknown>;
    } catch {
      data = {};
    }

    if (response.status === 404 || response.status === 403) {
      return {
        valid: false,
        reason: formatLicenseHttpError(response.status, data),
      };
    }

    if (!response.ok) {
      return { valid: true };
    }

    if (data.valid === false) {
      return { valid: false, reason: 'License key is no longer valid.' };
    }

    const product =
      data.product && typeof data.product === 'object'
        ? (data.product as Record<string, unknown>)
        : null;
    if (product && product.product_id !== DODO_PRODUCT_ID) {
      return {
        valid: false,
        reason: 'License product ID mismatch.',
      };
    }

    return { valid: true };
  } catch {
    return { valid: true };
  }
}

export async function deactivateStoredProLicense(
  state: ProLicenseState,
): Promise<void> {
  if (
    state.provider !== 'dodo' ||
    !state.licenseKey ||
    !state.licenseKeyInstanceId
  ) {
    return;
  }

  try {
    await fetch(DODO_DEACTIVATE_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        license_key: state.licenseKey,
        license_key_instance_id: state.licenseKeyInstanceId,
      }),
    });
  } catch {
    // Best-effort remote deactivation; local state is always cleared
  }
}
