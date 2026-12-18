import { describe, it, expect, vi, afterEach } from 'vitest';
import { createTokenStore } from '../tokenStore';
import { getAuthEndpoints } from '../authEndpoints';
import { createHttpClients } from '../httpClient';

function createFakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    has(key) {
      return map.has(key);
    },
  };
}

function createAxiosError(status, config, data = {}) {
  const error = new Error(`Request failed with status code ${status}`);
  error.isAxiosError = true;
  error.config = config;
  error.response = {
    status,
    statusText: String(status),
    headers: {},
    config,
    data,
  };
  return error;
}

function createOkResponse(config, data = {}) {
  return {
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
    data,
  };
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createHttpClients', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('deduplicates 3 concurrent 401 responses across apiClient and authClient into 1 refresh call and replays all 3', async () => {
    const storage = createFakeStorage();
    const store = createTokenStore({ mode: 'legacy-bearer', storage });
    store.setTokens({ accessToken: 'expired-at', refreshToken: 'valid-rt' });
    store.setStoredUser({ id: 'u-1', role: 'Admin' });

    const refreshGate = createDeferred();
    const refreshStartedGate = createDeferred();
    const initialCallsGate = createDeferred();
    let initial401Calls = 0;
    let refreshCalls = 0;
    const observedRequests = [];

    const adapter = vi.fn(async (config) => {
      observedRequests.push({
        baseURL: config.baseURL,
        url: config.url,
        auth: config.headers?.Authorization,
        data: config.data,
      });

      if (config.url === '/api/auth/refresh-token') {
        refreshCalls += 1;
        refreshStartedGate.resolve();
        await refreshGate.promise;
        return createOkResponse(config, {
          accessToken: 'fresh-at',
          refreshToken: 'fresh-rt',
        });
      }

      if (config.headers?.Authorization === 'Bearer expired-at') {
        initial401Calls += 1;
        if (initial401Calls === 3) {
          initialCallsGate.resolve();
        }
        throw createAxiosError(401, config, { errorCode: 'AUTH_UNAUTHORIZED' });
      }

      if (config.headers?.Authorization === 'Bearer fresh-at') {
        return createOkResponse(config, { ok: true, path: config.url });
      }

      throw createAxiosError(401, config);
    });

    const onTokenRefreshed = vi.fn();
    const onAuthFailure = vi.fn();

    const { apiClient, authClient } = createHttpClients({
      mode: 'legacy-bearer',
      apiBaseURL: 'https://api.test',
      authBaseURL: 'https://auth.test',
      tokenStore: store,
      endpoints: getAuthEndpoints('legacy-bearer', {}),
      adapter,
      onAuthFailure,
      onTokenRefreshed,
    });

    const p1 = apiClient.get('/api/events');
    const p2 = apiClient.get('/api/donations');
    const p3 = authClient.get('/api/auth/profile');

    // Wait deterministically until all 3 initial requests hit 401 and the single refresh call starts
    await Promise.all([initialCallsGate.promise, refreshStartedGate.promise]);
    expect(refreshCalls).toBe(1);

    refreshGate.resolve();
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

    expect(refreshCalls).toBe(1);
    expect(r1.status).toBe(200);
    expect(r1.data).toEqual({ ok: true, path: '/api/events' });
    expect(r2.status).toBe(200);
    expect(r2.data).toEqual({ ok: true, path: '/api/donations' });
    expect(r3.status).toBe(200);
    expect(r3.data).toEqual({ ok: true, path: '/api/auth/profile' });

    expect(store.getAccessToken()).toBe('fresh-at');
    expect(store.getRefreshToken()).toBe('fresh-rt');
    expect(onTokenRefreshed).toHaveBeenCalledTimes(1);
    expect(onTokenRefreshed).toHaveBeenCalledWith('fresh-at');
    expect(onAuthFailure).not.toHaveBeenCalled();

    const refreshReq = observedRequests.find((r) => r.url === '/api/auth/refresh-token');
    expect(JSON.parse(refreshReq.data)).toEqual({
      accessToken: 'expired-at',
      refreshToken: 'valid-rt',
    });
  });

  it('clears session, rejects queued callers, and invokes onAuthFailure when refresh fails', async () => {
    const storage = createFakeStorage({
      user: JSON.stringify({ id: 'u-1' }),
    });
    const store = createTokenStore({ mode: 'legacy-bearer', storage });
    store.setTokens({ accessToken: 'expired-at', refreshToken: 'revoked-rt' });

    const refreshGate = createDeferred();
    const refreshStartedGate = createDeferred();
    const initialCallsGate = createDeferred();
    let initial401Calls = 0;
    let refreshCalls = 0;

    const adapter = vi.fn(async (config) => {
      if (config.url === '/api/auth/refresh-token') {
        refreshCalls += 1;
        refreshStartedGate.resolve();
        await refreshGate.promise;
        throw createAxiosError(401, config, { message: 'Invalid refresh token' });
      }
      initial401Calls += 1;
      if (initial401Calls === 2) {
        initialCallsGate.resolve();
      }
      throw createAxiosError(401, config);
    });

    const onAuthFailure = vi.fn();

    const { apiClient, authClient } = createHttpClients({
      mode: 'legacy-bearer',
      apiBaseURL: 'https://api.test',
      authBaseURL: 'https://auth.test',
      tokenStore: store,
      endpoints: getAuthEndpoints('legacy-bearer', {}),
      adapter,
      onAuthFailure,
    });

    const p1 = apiClient.get('/api/events');
    const p2 = authClient.get('/api/auth/profile');

    await Promise.all([initialCallsGate.promise, refreshStartedGate.promise]);
    expect(refreshCalls).toBe(1);

    refreshGate.resolve();

    await expect(p1).rejects.toMatchObject({ response: { status: 401 } });
    await expect(p2).rejects.toMatchObject({ response: { status: 401 } });

    expect(refreshCalls).toBe(1);
    expect(store.getAccessToken()).toBeNull();
    expect(store.getRefreshToken()).toBeNull();
    expect(store.getStoredUser()).toBeNull();
    expect(onAuthFailure).toHaveBeenCalledTimes(1);
    expect(onAuthFailure).toHaveBeenCalledWith({ silent: false });
  });

  it('does not trigger refresh or onAuthFailure when _skipAuthRefresh is true', async () => {
    const storage = createFakeStorage();
    const store = createTokenStore({ mode: 'legacy-bearer', storage });
    store.setTokens({ accessToken: 'existing-at', refreshToken: 'existing-rt' });

    let refreshCalls = 0;
    const adapter = vi.fn(async (config) => {
      if (config.url === '/api/auth/refresh-token') {
        refreshCalls += 1;
      }
      throw createAxiosError(401, config, { message: 'Invalid credentials' });
    });

    const onAuthFailure = vi.fn();

    const { authClient } = createHttpClients({
      mode: 'legacy-bearer',
      apiBaseURL: 'https://api.test',
      authBaseURL: 'https://auth.test',
      tokenStore: store,
      endpoints: getAuthEndpoints('legacy-bearer', {}),
      adapter,
      onAuthFailure,
    });

    await expect(
      authClient.post(
        '/api/auth/login',
        { email: 'user@example.com', password: 'wrong' },
        { _skipAuthRefresh: true }
      )
    ).rejects.toMatchObject({ response: { status: 401 } });

    expect(refreshCalls).toBe(0);
    expect(onAuthFailure).not.toHaveBeenCalled();
    expect(store.getAccessToken()).toBe('existing-at');
  });

  it('prevents infinite retry loop via _retry guard when replayed request also returns 401', async () => {
    const storage = createFakeStorage();
    const store = createTokenStore({ mode: 'legacy-bearer', storage });
    store.setTokens({ accessToken: 'expired-at', refreshToken: 'valid-rt' });

    let refreshCalls = 0;
    let protectedCalls = 0;

    const adapter = vi.fn(async (config) => {
      if (config.url === '/api/auth/refresh-token') {
        refreshCalls += 1;
        return createOkResponse(config, {
          accessToken: 'still-rejected-at',
          refreshToken: 'next-rt',
        });
      }

      protectedCalls += 1;
      throw createAxiosError(401, config, { errorCode: 'AUTH_UNAUTHORIZED' });
    });

    const onAuthFailure = vi.fn();

    const { apiClient } = createHttpClients({
      mode: 'legacy-bearer',
      apiBaseURL: 'https://api.test',
      authBaseURL: 'https://auth.test',
      tokenStore: store,
      endpoints: getAuthEndpoints('legacy-bearer', {}),
      adapter,
      onAuthFailure,
    });

    await expect(apiClient.get('/api/admin/stats')).rejects.toMatchObject({
      response: { status: 401 },
    });

    expect(refreshCalls).toBe(1);
    expect(protectedCalls).toBe(2);
    expect(onAuthFailure).not.toHaveBeenCalled();
  });

  it('configures withCredentials, sends {} to /api/v1/auth/refresh-token, and writes zero tokens to storage in cookie-proxy mode', async () => {
    const storage = createFakeStorage({
      accessToken: 'legacy-leftover',
      refreshToken: 'legacy-rt-leftover',
    });
    const store = createTokenStore({ mode: 'cookie-proxy', storage });
    store.setTokens({ accessToken: 'expired-mem-at' });

    let refreshRequest = null;

    const adapter = vi.fn(async (config) => {
      if (config.url === '/api/v1/auth/refresh-token') {
        refreshRequest = {
          url: config.url,
          withCredentials: config.withCredentials,
          data: config.data,
        };
        return createOkResponse(config, { accessToken: 'cookie-fresh-at' });
      }

      if (config.headers?.Authorization === 'Bearer expired-mem-at') {
        throw createAxiosError(401, config);
      }

      if (config.headers?.Authorization === 'Bearer cookie-fresh-at') {
        return createOkResponse(config, { ok: true });
      }

      throw createAxiosError(401, config);
    });

    const { apiClient, authClient } = createHttpClients({
      mode: 'cookie-proxy',
      apiBaseURL: '',
      authBaseURL: '',
      tokenStore: store,
      endpoints: getAuthEndpoints('cookie-proxy', {}),
      adapter,
    });

    expect(apiClient.defaults.withCredentials).toBe(true);
    expect(authClient.defaults.withCredentials).toBe(true);

    const response = await apiClient.get('/api/v1/profile');

    expect(response.status).toBe(200);
    expect(refreshRequest).toEqual({
      url: '/api/v1/auth/refresh-token',
      withCredentials: true,
      data: '{}',
    });
    expect(store.getAccessToken()).toBe('cookie-fresh-at');
    expect(storage.has('accessToken')).toBe(false);
    expect(storage.has('refreshToken')).toBe(false);
  });

  it('does not redirect when default browser onAuthFailure runs on /login, and redirects from other paths', async () => {
    const storage = createFakeStorage();
    const store = createTokenStore({ mode: 'legacy-bearer', storage });

    const adapter = vi.fn(async (config) => {
      throw createAxiosError(401, config);
    });

    const mockLocationOnLogin = {
      pathname: '/login',
      href: 'https://eco.test/login',
    };
    vi.stubGlobal('window', { location: mockLocationOnLogin });

    const { apiClient } = createHttpClients({
      mode: 'legacy-bearer',
      apiBaseURL: 'https://api.test',
      authBaseURL: 'https://auth.test',
      tokenStore: store,
      endpoints: getAuthEndpoints('legacy-bearer', {}),
      adapter,
    });

    // Missing refresh token causes performRefresh to fail and invoke defaultBrowserAuthFailure
    await expect(apiClient.get('/api/protected')).rejects.toThrow(/Missing refresh token/);
    expect(mockLocationOnLogin.href).toBe('https://eco.test/login');

    const mockLocationOnAdmin = {
      pathname: '/admin/dashboard',
      href: 'https://eco.test/admin/dashboard',
    };
    vi.stubGlobal('window', { location: mockLocationOnAdmin });

    await expect(apiClient.get('/api/protected')).rejects.toThrow(/Missing refresh token/);
    expect(mockLocationOnAdmin.href).toBe('/login');
  });
});
