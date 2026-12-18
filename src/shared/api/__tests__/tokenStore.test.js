import { describe, it, expect, vi, afterEach } from 'vitest';
import { createTokenStore } from '../tokenStore';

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

describe('createTokenStore', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('legacy-bearer mode', () => {
    it('writes and reads accessToken and refreshToken across memory and storage', () => {
      const storage = createFakeStorage();
      const store = createTokenStore({ mode: 'legacy-bearer', storage });

      store.setTokens({ accessToken: 'at-1', refreshToken: 'rt-1' });

      expect(store.getAccessToken()).toBe('at-1');
      expect(store.getRefreshToken()).toBe('rt-1');
      expect(storage.getItem('accessToken')).toBe('at-1');
      expect(storage.getItem('refreshToken')).toBe('rt-1');

      // Simulate page reload reading persisted tokens into a fresh store instance
      const reloadedStore = createTokenStore({ mode: 'legacy-bearer', storage });
      expect(reloadedStore.getAccessToken()).toBe('at-1');
      expect(reloadedStore.getRefreshToken()).toBe('rt-1');
    });

    it('preserves existing refreshToken when refreshToken is undefined and removes null tokens', () => {
      const storage = createFakeStorage({
        accessToken: 'old-at',
        refreshToken: 'keep-rt',
      });
      const store = createTokenStore({ mode: 'legacy-bearer', storage });

      store.setTokens({ accessToken: 'new-at' });
      expect(storage.getItem('accessToken')).toBe('new-at');
      expect(storage.getItem('refreshToken')).toBe('keep-rt');

      store.setTokens({ accessToken: null, refreshToken: null });
      expect(store.getAccessToken()).toBeNull();
      expect(store.getRefreshToken()).toBeNull();
      expect(storage.has('accessToken')).toBe(false);
      expect(storage.has('refreshToken')).toBe(false);
    });
  });

  describe('cookie-proxy mode', () => {
    it('keeps accessToken strictly in memory, purges storage tokens, and returns null refreshToken', () => {
      const storage = createFakeStorage({
        accessToken: 'stale-at',
        refreshToken: 'stale-rt',
      });
      const store = createTokenStore({ mode: 'cookie-proxy', storage });

      expect(store.getAccessToken()).toBeNull();
      expect(store.getRefreshToken()).toBeNull();

      store.setTokens({ accessToken: 'ram-at', refreshToken: 'ignored-rt' });

      expect(store.getAccessToken()).toBe('ram-at');
      expect(store.getRefreshToken()).toBeNull();
      expect(storage.has('accessToken')).toBe(false);
      expect(storage.has('refreshToken')).toBe(false);

      // Fresh instance should not pick up any token from storage
      const freshStore = createTokenStore({ mode: 'cookie-proxy', storage });
      expect(freshStore.getAccessToken()).toBeNull();
    });
  });

  describe('getStoredUser and setStoredUser', () => {
    it('round-trips valid user objects', () => {
      const storage = createFakeStorage();
      const store = createTokenStore({ mode: 'legacy-bearer', storage });
      const user = { id: 'u-1', email: 'eco@example.com', role: 'Admin' };

      store.setStoredUser(user);

      expect(store.getStoredUser()).toEqual(user);
    });

    it('returns null without throwing and clears storage on corrupt JSON', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const storage = createFakeStorage({ user: '{bad-json' });
      const store = createTokenStore({ mode: 'legacy-bearer', storage });

      expect(store.getStoredUser()).toBeNull();
      expect(storage.has('user')).toBe(false);
      expect(warnSpy).toHaveBeenCalledOnce();
    });

    it('returns null without throwing and clears storage on non-object JSON values', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      for (const rawValue of ['123', 'null', '[1, 2, 3]', '"plain-string"']) {
        const storage = createFakeStorage({ user: rawValue });
        const store = createTokenStore({ mode: 'legacy-bearer', storage });

        expect(store.getStoredUser()).toBeNull();
        expect(storage.has('user')).toBe(false);
      }

      expect(warnSpy).toHaveBeenCalledTimes(4);
    });
  });

  describe('clearSession', () => {
    it('clears memory access token and removes user, accessToken, and refreshToken from storage', () => {
      const storage = createFakeStorage({
        user: JSON.stringify({ id: 'u-1' }),
        accessToken: 'at-1',
        refreshToken: 'rt-1',
      });
      const store = createTokenStore({ mode: 'legacy-bearer', storage });
      store.setTokens({ accessToken: 'at-1', refreshToken: 'rt-1' });

      store.clearSession();

      expect(store.getAccessToken()).toBeNull();
      expect(store.getRefreshToken()).toBeNull();
      expect(store.getStoredUser()).toBeNull();
      expect(storage.has('user')).toBe(false);
      expect(storage.has('accessToken')).toBe(false);
      expect(storage.has('refreshToken')).toBe(false);
    });
  });
});
