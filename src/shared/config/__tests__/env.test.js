import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseEnv, normalizeBaseUrl } from '../env';

describe('normalizeBaseUrl', () => {
  it('normalizes "/" to empty string so Axios does not double-prefix /api routes', () => {
    expect(normalizeBaseUrl('/')).toBe('');
    expect(normalizeBaseUrl('  /  ')).toBe('');
  });

  it('strips trailing slashes from absolute URLs and sub-paths', () => {
    expect(normalizeBaseUrl('https://localhost:7220/')).toBe('https://localhost:7220');
    expect(normalizeBaseUrl('https://api.eco.org///')).toBe('https://api.eco.org');
    expect(normalizeBaseUrl('/backend/')).toBe('/backend');
  });
});

describe('parseEnv', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('applies local development defaults when DEV is true and URLs are omitted', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const parsed = parseEnv({ DEV: true, PROD: false });

    expect(parsed.VITE_API_BASE_URL).toBe('https://localhost:7220');
    expect(parsed.VITE_AUTH_API_BASE_URL).toBe('https://localhost:7218');
    expect(parsed.VITE_AUTH_TRANSPORT).toBe('legacy-bearer');
    expect(parsed.VITE_AUTH_RESEND_PATH).toBeUndefined();
    expect(parsed.VITE_GOOGLE_CLIENT_ID).toBe('your-google-client-id.apps.googleusercontent.com');
    expect(parsed.VITE_TURNSTILE_SITE_KEY).toBe('');
    expect(warnSpy).toHaveBeenCalledTimes(2);
  });

  it('fails fast in PROD when VITE_API_BASE_URL or VITE_AUTH_API_BASE_URL is missing or invalid', () => {
    expect(() =>
      parseEnv({
        DEV: false,
        PROD: true,
        VITE_AUTH_API_BASE_URL: 'https://auth.example.com',
        VITE_GOOGLE_CLIENT_ID: 'real-client-id',
        VITE_TURNSTILE_SITE_KEY: '0x4AAAAAA-prod-site-key',
      })
    ).toThrow(/VITE_API_BASE_URL/);

    expect(() =>
      parseEnv({
        DEV: false,
        PROD: true,
        VITE_API_BASE_URL: 'https://api.example.com',
        VITE_GOOGLE_CLIENT_ID: 'real-client-id',
        VITE_TURNSTILE_SITE_KEY: '0x4AAAAAA-prod-site-key',
      })
    ).toThrow(/VITE_AUTH_API_BASE_URL/);

    expect(() =>
      parseEnv({
        DEV: true,
        PROD: true,
        VITE_GOOGLE_CLIENT_ID: 'real-client-id',
        VITE_TURNSTILE_SITE_KEY: '0x4AAAAAA-prod-site-key',
      })
    ).toThrow(/VITE_API_BASE_URL/);

    expect(() =>
      parseEnv({
        DEV: false,
        PROD: true,
        VITE_API_BASE_URL: 'ftp://invalid.example.com',
        VITE_AUTH_API_BASE_URL: 'not-a-url',
        VITE_GOOGLE_CLIENT_ID: 'real-client-id',
        VITE_TURNSTILE_SITE_KEY: '0x4AAAAAA-prod-site-key',
      })
    ).toThrow(/Invalid environment configuration/);
  });

  it('normalizes "/" and trailing slashes in parsed PROD URLs', () => {
    const parsed = parseEnv({
      DEV: false,
      PROD: true,
      VITE_API_BASE_URL: '/',
      VITE_AUTH_API_BASE_URL: 'https://auth.eco.org///',
      VITE_AUTH_TRANSPORT: 'cookie-proxy',
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
      VITE_TURNSTILE_SITE_KEY: '0x4AAAAAA-prod-site-key',
    });

    expect(parsed.VITE_API_BASE_URL).toBe('');
    expect(parsed.VITE_AUTH_API_BASE_URL).toBe('https://auth.eco.org');
    expect(parsed.VITE_AUTH_TRANSPORT).toBe('cookie-proxy');
    expect(parsed.VITE_TURNSTILE_SITE_KEY).toBe('0x4AAAAAA-prod-site-key');
  });

  it('validates VITE_AUTH_TRANSPORT enum and rejects unsupported values', () => {
    const legacy = parseEnv({
      DEV: true,
      PROD: false,
      VITE_AUTH_TRANSPORT: 'legacy-bearer',
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
    });
    expect(legacy.VITE_AUTH_TRANSPORT).toBe('legacy-bearer');

    const cookieProxy = parseEnv({
      DEV: true,
      PROD: false,
      VITE_AUTH_TRANSPORT: 'cookie-proxy',
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
    });
    expect(cookieProxy.VITE_AUTH_TRANSPORT).toBe('cookie-proxy');

    const emptyDefaultsToLegacy = parseEnv({
      DEV: true,
      PROD: false,
      VITE_AUTH_TRANSPORT: '   ',
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
    });
    expect(emptyDefaultsToLegacy.VITE_AUTH_TRANSPORT).toBe('legacy-bearer');

    expect(() =>
      parseEnv({
        DEV: true,
        PROD: false,
        VITE_AUTH_TRANSPORT: 'invalid-mode',
        VITE_GOOGLE_CLIENT_ID: 'real-client-id',
      })
    ).toThrow(/VITE_AUTH_TRANSPORT/);
  });

  it('validates VITE_AUTH_RESEND_PATH must start with "/" when provided', () => {
    const omitted = parseEnv({
      DEV: true,
      PROD: false,
      VITE_AUTH_RESEND_PATH: '   ',
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
    });
    expect(omitted.VITE_AUTH_RESEND_PATH).toBeUndefined();

    const valid = parseEnv({
      DEV: true,
      PROD: false,
      VITE_AUTH_RESEND_PATH: '/api/auth/resend-verification/',
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
    });
    expect(valid.VITE_AUTH_RESEND_PATH).toBe('/api/auth/resend-verification');

    expect(() =>
      parseEnv({
        DEV: true,
        PROD: false,
        VITE_AUTH_RESEND_PATH: 'api/auth/resend-verification',
        VITE_GOOGLE_CLIENT_ID: 'real-client-id',
      })
    ).toThrow(/VITE_AUTH_RESEND_PATH/);
  });

  it('allows empty VITE_TURNSTILE_SITE_KEY in DEV with warning and fails fast in PROD', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const devParsed = parseEnv({
      DEV: true,
      PROD: false,
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
      VITE_TURNSTILE_SITE_KEY: '   ',
    });
    expect(devParsed.VITE_TURNSTILE_SITE_KEY).toBe('');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('VITE_TURNSTILE_SITE_KEY is not set')
    );

    expect(() =>
      parseEnv({
        DEV: false,
        PROD: true,
        VITE_API_BASE_URL: '/',
        VITE_AUTH_API_BASE_URL: '/',
        VITE_GOOGLE_CLIENT_ID: 'real-client-id',
      })
    ).toThrow(/VITE_TURNSTILE_SITE_KEY/);

    expect(() =>
      parseEnv({
        DEV: false,
        PROD: true,
        VITE_API_BASE_URL: '/',
        VITE_AUTH_API_BASE_URL: '/',
        VITE_GOOGLE_CLIENT_ID: 'real-client-id',
        VITE_TURNSTILE_SITE_KEY: '   ',
      })
    ).toThrow(/VITE_TURNSTILE_SITE_KEY/);
  });

  it('accepts valid https:// VITE_SENTRY_DSN and rejects http:// or malformed URLs', () => {
    const omitted = parseEnv({
      DEV: true,
      PROD: false,
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
      VITE_TURNSTILE_SITE_KEY: 'dev-site-key',
      VITE_SENTRY_DSN: '   ',
    });
    expect(omitted.VITE_SENTRY_DSN).toBeUndefined();

    const valid = parseEnv({
      DEV: true,
      PROD: false,
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
      VITE_TURNSTILE_SITE_KEY: 'dev-site-key',
      VITE_SENTRY_DSN: 'https://public@o12345.ingest.us.sentry.io/67890',
    });
    expect(valid.VITE_SENTRY_DSN).toBe(
      'https://public@o12345.ingest.us.sentry.io/67890'
    );

    expect(() =>
      parseEnv({
        DEV: true,
        PROD: false,
        VITE_GOOGLE_CLIENT_ID: 'real-client-id',
        VITE_TURNSTILE_SITE_KEY: 'dev-site-key',
        VITE_SENTRY_DSN: 'http://public@ingest.sentry.io/123',
      })
    ).toThrow(/VITE_SENTRY_DSN/);

    expect(() =>
      parseEnv({
        DEV: true,
        PROD: false,
        VITE_GOOGLE_CLIENT_ID: 'real-client-id',
        VITE_TURNSTILE_SITE_KEY: 'dev-site-key',
        VITE_SENTRY_DSN: 'not-a-dsn-url',
      })
    ).toThrow(/VITE_SENTRY_DSN/);
  });

  it('accepts and normalizes optional VITE_CF_WEB_ANALYTICS_TOKEN', () => {
    const empty = parseEnv({
      DEV: true,
      PROD: false,
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
      VITE_TURNSTILE_SITE_KEY: 'dev-site-key',
      VITE_CF_WEB_ANALYTICS_TOKEN: '   ',
    });
    expect(empty.VITE_CF_WEB_ANALYTICS_TOKEN).toBeUndefined();

    const valid = parseEnv({
      DEV: true,
      PROD: false,
      VITE_GOOGLE_CLIENT_ID: 'real-client-id',
      VITE_TURNSTILE_SITE_KEY: 'dev-site-key',
      VITE_CF_WEB_ANALYTICS_TOKEN: '  cf-beacon-token-123  ',
    });
    expect(valid.VITE_CF_WEB_ANALYTICS_TOKEN).toBe('cf-beacon-token-123');
  });
});
