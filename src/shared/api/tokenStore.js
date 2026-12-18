import { env } from '../config/env';

const ACCESS_TOKEN_KEY = 'accessToken';
const REFRESH_TOKEN_KEY = 'refreshToken';
const USER_KEY = 'user';

function getBrowserStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Creates a strategy-isolated token & user session store.
 * - 'legacy-bearer': caches access token in RAM and persists tokens in storage for F5 compatibility.
 * - 'cookie-proxy': stores access token strictly in RAM and purges token keys from storage.
 */
export function createTokenStore({
  mode = env.VITE_AUTH_TRANSPORT,
  storage = getBrowserStorage(),
} = {}) {
  let memoryAccessToken = null;

  const isCookieProxy = mode === 'cookie-proxy';

  const setTokens = ({ accessToken, refreshToken } = {}) => {
    memoryAccessToken = accessToken ?? null;

    if (isCookieProxy) {
      storage?.removeItem(ACCESS_TOKEN_KEY);
      storage?.removeItem(REFRESH_TOKEN_KEY);
      return;
    }

    if (accessToken) {
      storage?.setItem(ACCESS_TOKEN_KEY, accessToken);
    } else {
      storage?.removeItem(ACCESS_TOKEN_KEY);
    }

    if (refreshToken !== undefined) {
      if (refreshToken) {
        storage?.setItem(REFRESH_TOKEN_KEY, refreshToken);
      } else {
        storage?.removeItem(REFRESH_TOKEN_KEY);
      }
    }
  };

  const getAccessToken = () => {
    if (isCookieProxy) {
      return memoryAccessToken;
    }
    return memoryAccessToken ?? storage?.getItem(ACCESS_TOKEN_KEY) ?? null;
  };

  const getRefreshToken = () => {
    if (isCookieProxy) {
      return null;
    }
    return storage?.getItem(REFRESH_TOKEN_KEY) ?? null;
  };

  const getStoredUser = () => {
    const raw = storage?.getItem(USER_KEY);
    if (!raw) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw);
      if (!isPlainObject(parsed)) {
        console.warn('[tokenStore] Stored user is not a valid object; clearing.');
        storage?.removeItem(USER_KEY);
        return null;
      }
      return parsed;
    } catch (error) {
      console.warn('[tokenStore] Failed to parse stored user JSON; clearing.', error);
      storage?.removeItem(USER_KEY);
      return null;
    }
  };

  const setStoredUser = (user) => {
    if (isPlainObject(user)) {
      storage?.setItem(USER_KEY, JSON.stringify(user));
    } else {
      storage?.removeItem(USER_KEY);
    }
  };

  const clearSession = () => {
    memoryAccessToken = null;
    storage?.removeItem(USER_KEY);
    storage?.removeItem(ACCESS_TOKEN_KEY);
    storage?.removeItem(REFRESH_TOKEN_KEY);
  };

  return {
    mode,
    setTokens,
    getAccessToken,
    getRefreshToken,
    getStoredUser,
    setStoredUser,
    clearSession,
  };
}

export const tokenStore = createTokenStore();
