import axios from 'axios';
import { env } from '../config/env';
import { tokenStore } from './tokenStore';
import { getAuthEndpoints } from './authEndpoints';

function defaultBrowserAuthFailure() {
  if (typeof window !== 'undefined' && window.location?.pathname !== '/login') {
    window.location.href = '/login';
  }
}

/**
 * Creates paired business (apiClient) and identity (authClient) Axios instances
 * sharing a single-flight 401 refresh lock so concurrent expired requests only trigger
 * one refresh call.
 */
export function createHttpClients({
  mode = env.VITE_AUTH_TRANSPORT,
  apiBaseURL = env.VITE_API_BASE_URL,
  authBaseURL = env.VITE_AUTH_API_BASE_URL,
  tokenStore: store = tokenStore,
  endpoints = getAuthEndpoints(mode, env),
  adapter,
  onAuthFailure: initialOnAuthFailure,
  onTokenRefreshed: initialOnTokenRefreshed,
} = {}) {
  const withCredentials = mode === 'cookie-proxy';
  const commonConfig = {
    timeout: 10000,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    withCredentials,
    ...(adapter ? { adapter } : {}),
  };

  const apiClient = axios.create({
    ...commonConfig,
    baseURL: apiBaseURL,
  });

  const authClient = axios.create({
    ...commonConfig,
    baseURL: authBaseURL,
  });

  // Bare client without 401 interceptors so refresh failures never recurse.
  const rawRefreshClient = axios.create({
    ...commonConfig,
    baseURL: authBaseURL,
  });

  let refreshPromise = null;
  let onAuthFailureHandler = initialOnAuthFailure ?? defaultBrowserAuthFailure;
  let onTokenRefreshedHandler = initialOnTokenRefreshed ?? null;

  const setOnAuthFailure = (handler) => {
    onAuthFailureHandler =
      typeof handler === 'function' ? handler : defaultBrowserAuthFailure;
  };

  const setOnTokenRefreshed = (handler) => {
    onTokenRefreshedHandler = typeof handler === 'function' ? handler : null;
  };

  async function performRefresh({ silent = false } = {}) {
    try {
      let response;

      if (mode === 'cookie-proxy') {
        response = await rawRefreshClient.post(
          endpoints.refreshToken,
          {},
          { _skipAuthRefresh: true, withCredentials: true }
        );
      } else {
        const currentRefreshToken = store.getRefreshToken();
        if (!currentRefreshToken) {
          throw new Error('Missing refresh token');
        }

        response = await rawRefreshClient.post(
          endpoints.refreshToken,
          {
            accessToken: store.getAccessToken(),
            refreshToken: currentRefreshToken,
          },
          { _skipAuthRefresh: true }
        );
      }

      const { accessToken, refreshToken: nextRefreshToken } = response.data || {};
      if (!accessToken) {
        throw new Error('Refresh response did not include accessToken');
      }

      if (mode === 'cookie-proxy') {
        store.setTokens({ accessToken });
      } else {
        store.setTokens({
          accessToken,
          refreshToken: nextRefreshToken ?? store.getRefreshToken(),
        });
      }

      onTokenRefreshedHandler?.(accessToken);
      return accessToken;
    } catch (refreshError) {
      store.clearSession();
      onAuthFailureHandler?.({ silent });
      throw refreshError;
    }
  }

  function runSingleFlightRefresh(options = {}) {
    if (refreshPromise) {
      return refreshPromise;
    }

    refreshPromise = performRefresh(options).finally(() => {
      refreshPromise = null;
    });

    return refreshPromise;
  }

  function attachInterceptors(client) {
    client.interceptors.request.use(
      (config) => {
        const token = store.getAccessToken();
        if (token) {
          config.headers = config.headers || {};
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    client.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error?.config;

        if (
          error?.response?.status !== 401 ||
          !originalRequest ||
          originalRequest._retry === true ||
          originalRequest._skipAuthRefresh === true
        ) {
          return Promise.reject(error);
        }

        originalRequest._retry = true;

        const newAccessToken = await runSingleFlightRefresh();
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
        return client(originalRequest);
      }
    );
  }

  attachInterceptors(apiClient);
  attachInterceptors(authClient);

  return {
    apiClient,
    authClient,
    setOnAuthFailure,
    setOnTokenRefreshed,
    refreshSession: runSingleFlightRefresh,
  };
}

const defaultClients = createHttpClients();

export const apiClient = defaultClients.apiClient;
export const authClient = defaultClients.authClient;
export const setOnAuthFailure = defaultClients.setOnAuthFailure;
export const setOnTokenRefreshed = defaultClients.setOnTokenRefreshed;
export const refreshSession = defaultClients.refreshSession;
