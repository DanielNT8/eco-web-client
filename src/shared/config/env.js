import { z } from 'zod';

const DEV_DEFAULT_API_BASE_URL = 'https://localhost:7220';
const DEV_DEFAULT_AUTH_API_BASE_URL = 'https://localhost:7218';
const DEFAULT_GOOGLE_CLIENT_ID = 'your-google-client-id.apps.googleusercontent.com';

/**
 * Normalizes base URLs for Axios:
 * - '/' -> '' (so '/api/...' routes never become '//api/...')
 * - strips trailing slashes from absolute URLs and sub-paths
 */
export function normalizeBaseUrl(value) {
  const trimmed = value.trim();
  if (trimmed === '/') {
    return '';
  }
  return trimmed.replace(/\/+$/, '');
}

function isValidBaseUrl(value) {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const baseUrlSchema = z
  .string({
    required_error: 'is required',
    invalid_type_error: 'must be a string',
  })
  .trim()
  .min(1, 'cannot be empty')
  .refine(isValidBaseUrl, {
    message: 'must be a valid http(s) URL or a relative path starting with /',
  })
  .transform(normalizeBaseUrl);

const optionalPathSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z
    .string()
    .trim()
    .refine((value) => value.startsWith('/') && !value.startsWith('//'), {
      message: 'must start with a single /',
    })
    .transform((value) => (value === '/' ? '/' : value.replace(/\/+$/, '')))
    .optional()
);

const optionalHttpsUrlSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z
    .string()
    .trim()
    .refine(
      (value) => {
        try {
          const parsed = new URL(value);
          return parsed.protocol === 'https:';
        } catch {
          return false;
        }
      },
      { message: 'must be a valid https:// URL' }
    )
    .optional()
);

const optionalNonEmptyStringSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(1).optional()
);

/**
 * Validates and normalizes Vite environment configuration.
 * Defaults local URLs only when DEV === true and PROD !== true; fails fast in production.
 */
export function parseEnv(rawEnv = {}) {
  const isDev = rawEnv?.DEV === true && rawEnv?.PROD !== true;

  const candidate = {
    VITE_AUTH_TRANSPORT:
      typeof rawEnv?.VITE_AUTH_TRANSPORT === 'string' && rawEnv.VITE_AUTH_TRANSPORT.trim() === ''
        ? undefined
        : rawEnv?.VITE_AUTH_TRANSPORT,
    VITE_API_BASE_URL:
      rawEnv?.VITE_API_BASE_URL ?? (isDev ? DEV_DEFAULT_API_BASE_URL : undefined),
    VITE_AUTH_API_BASE_URL:
      rawEnv?.VITE_AUTH_API_BASE_URL ?? (isDev ? DEV_DEFAULT_AUTH_API_BASE_URL : undefined),
    VITE_AUTH_RESEND_PATH: rawEnv?.VITE_AUTH_RESEND_PATH,
    VITE_GOOGLE_CLIENT_ID:
      rawEnv?.VITE_GOOGLE_CLIENT_ID === undefined
        ? DEFAULT_GOOGLE_CLIENT_ID
        : rawEnv.VITE_GOOGLE_CLIENT_ID,
    VITE_TURNSTILE_SITE_KEY:
      rawEnv?.VITE_TURNSTILE_SITE_KEY === undefined && isDev
        ? ''
        : rawEnv?.VITE_TURNSTILE_SITE_KEY,
    VITE_SENTRY_DSN: rawEnv?.VITE_SENTRY_DSN,
    VITE_CF_WEB_ANALYTICS_TOKEN: rawEnv?.VITE_CF_WEB_ANALYTICS_TOKEN,
  };

  const turnstileSiteKeySchema = isDev
    ? z.string().trim()
    : z
        .string({
          required_error: 'is required in production',
          invalid_type_error: 'must be a string',
        })
        .trim()
        .min(1, 'is required in production');

  const schema = z.object({
    VITE_AUTH_TRANSPORT: z
      .enum(['legacy-bearer', 'cookie-proxy'])
      .default('legacy-bearer'),
    VITE_API_BASE_URL: baseUrlSchema,
    VITE_AUTH_API_BASE_URL: baseUrlSchema,
    VITE_AUTH_RESEND_PATH: optionalPathSchema,
    VITE_GOOGLE_CLIENT_ID: z.string().trim().min(1, 'cannot be empty'),
    VITE_TURNSTILE_SITE_KEY: turnstileSiteKeySchema,
    VITE_SENTRY_DSN: optionalHttpsUrlSchema,
    VITE_CF_WEB_ANALYTICS_TOKEN: optionalNonEmptyStringSchema,
  });

  const result = schema.safeParse(candidate);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `- ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  if (isDev && result.data.VITE_GOOGLE_CLIENT_ID === DEFAULT_GOOGLE_CLIENT_ID) {
    console.warn(
      '[env] VITE_GOOGLE_CLIENT_ID is using the placeholder value. Set your real Client ID in .env for Google OAuth.'
    );
  }

  if (isDev && !result.data.VITE_TURNSTILE_SITE_KEY) {
    console.warn(
      '[env] VITE_TURNSTILE_SITE_KEY is not set. Cloudflare Turnstile widget is disabled in local development.'
    );
  }

  return Object.freeze({
    ...result.data,
    DEV: Boolean(rawEnv?.DEV),
    PROD: Boolean(rawEnv?.PROD),
  });
}

export const env = parseEnv(import.meta.env);
