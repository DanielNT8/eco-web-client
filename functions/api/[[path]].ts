interface Env {
  API_UPSTREAM_URL?: string;
  AUTH_UPSTREAM_URL?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_ENFORCE?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

interface TurnstileVerifyResponse {
  success?: boolean;
}

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const TURNSTILE_PROTECTED_PATHS = new Set([
  '/api/auth/login',
  '/api/v1/auth/login',
  '/api/auth/register',
  '/api/v1/auth/register',
  '/api/auth/forgot-password',
  '/api/v1/auth/forgot-password',
  '/api/donations',
  '/api/v1/donations',
  '/api/contacts',
  '/api/v1/contacts',
  '/api/feedbacks',
  '/api/v1/feedbacks',
]);

const STRIPPED_REQUEST_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'host',
  'x-turnstile-token',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'set-cookie',
]);

function problemResponse(
  status: number,
  title: string,
  detail: string,
  errorCode: string,
  type: string
): Response {
  return new Response(
    JSON.stringify({
      type,
      title,
      status,
      detail,
      errorCode,
    }),
    {
      status,
      headers: {
        'Content-Type': 'application/problem+json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }
  );
}

function extractRawPath(requestUrl: string): string {
  const withoutFragment = requestUrl.split('#')[0];
  const withoutQuery = withoutFragment.split('?')[0];
  const schemeIndex = withoutQuery.indexOf('://');
  if (schemeIndex === -1) {
    return withoutQuery;
  }
  const pathStart = withoutQuery.indexOf('/', schemeIndex + 3);
  return pathStart === -1 ? '/' : withoutQuery.slice(pathStart);
}

function hasPathTraversal(requestUrl: string, parsedPathname: string): boolean {
  if (!parsedPathname.startsWith('/api/') && parsedPathname !== '/api') {
    return true;
  }

  const pathsToInspect = [extractRawPath(requestUrl), parsedPathname];
  for (const path of pathsToInspect) {
    const segments = path.split('/');
    for (const segment of segments) {
      if (!segment) {
        continue;
      }
      if (segment.toLowerCase().includes('%2e%2e') || segment.includes('..') || segment.includes('\\')) {
        return true;
      }
      try {
        const decoded = decodeURIComponent(segment);
        if (decoded.includes('..') || decoded.includes('\\')) {
          return true;
        }
      } catch {
        return true;
      }
    }
  }

  return false;
}

function isAuthRoute(normalizedPath: string): boolean {
  return (
    normalizedPath === '/api/auth' ||
    normalizedPath.startsWith('/api/auth/') ||
    normalizedPath === '/api/v1/auth' ||
    normalizedPath.startsWith('/api/v1/auth/')
  );
}

function getSetCookies(headers: Headers): string[] {
  const extended = headers as Headers & {
    getSetCookie?: () => string[];
    raw?: () => Record<string, string[]>;
  };
  if (typeof extended.getSetCookie === 'function') {
    return extended.getSetCookie();
  }
  if (typeof extended.raw === 'function') {
    const rawHeaders = extended.raw();
    if (Array.isArray(rawHeaders?.['set-cookie'])) {
      return rawHeaders['set-cookie'];
    }
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

function stripCookieDomain(cookieValue: string): string {
  return cookieValue.replace(/;\s*Domain=[^;]*/gi, '');
}

async function verifyTurnstileToken(
  secretKey: string,
  token: string,
  remoteIp: string | null
): Promise<boolean> {
  const body = new URLSearchParams({
    secret: secretKey,
    response: token,
  });
  if (remoteIp) {
    body.set('remoteip', remoteIp);
  }

  const verifyResponse = await fetch(TURNSTILE_VERIFY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!verifyResponse.ok) {
    return false;
  }

  const result = (await verifyResponse.json()) as TurnstileVerifyResponse;
  return result?.success === true;
}

const LOCAL_HTTP_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function isAllowedUpstreamUrl(parsed: URL): boolean {
  if (parsed.protocol === 'https:') {
    return true;
  }
  if (parsed.protocol === 'http:') {
    return LOCAL_HTTP_HOSTS.has(parsed.hostname.toLowerCase());
  }
  return false;
}

function getDynamicHopByHopHeaders(headers: Headers): Set<string> {
  const extra = new Set<string>();
  const connectionHeader = headers.get('connection');
  if (connectionHeader) {
    for (const token of connectionHeader.split(',')) {
      const normalized = token.trim().toLowerCase();
      if (normalized) {
        extra.add(normalized);
      }
    }
  }
  return extra;
}

function buildUpstreamHeaders(request: Request, url: URL): Headers {
  const dynamicHopByHop = getDynamicHopByHopHeaders(request.headers);
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lowerKey = key.toLowerCase();
    if (!STRIPPED_REQUEST_HEADERS.has(lowerKey) && !dynamicHopByHop.has(lowerKey)) {
      headers.set(key, value);
    }
  });

  const existingXff = request.headers.get('X-Forwarded-For');
  const cfConnectingIp = request.headers.get('CF-Connecting-IP');
  if (cfConnectingIp) {
    headers.set(
      'X-Forwarded-For',
      existingXff ? `${existingXff}, ${cfConnectingIp}` : cfConnectingIp
    );
  } else if (existingXff) {
    headers.set('X-Forwarded-For', existingXff);
  }

  headers.set('X-Forwarded-Proto', 'https');
  headers.set('X-Forwarded-Host', url.host);

  return headers;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);

  if (hasPathTraversal(request.url, url.pathname)) {
    return problemResponse(
      400,
      'Bad Request',
      'The requested API path is invalid.',
      'VALIDATION_FAILED',
      'https://tools.ietf.org/html/rfc9110#section-15.5.1'
    );
  }

  const collapsedPathname = url.pathname.replace(/\/{2,}/g, '/');
  const normalizedPath = collapsedPathname.replace(/\/+$/, '').toLowerCase() || '/';
  const useAuthUpstream = isAuthRoute(normalizedPath);
  const rawUpstream =
    (useAuthUpstream ? env.AUTH_UPSTREAM_URL?.trim() : undefined) ||
    env.API_UPSTREAM_URL?.trim();

  if (!rawUpstream) {
    return problemResponse(
      500,
      'Internal Server Error',
      'API upstream origin is not configured.',
      'INTERNAL_SERVER_ERROR',
      'https://tools.ietf.org/html/rfc9110#section-15.6.1'
    );
  }

  let expectedUrl: URL;
  let targetUrl: URL;
  try {
    expectedUrl = new URL(rawUpstream);
    if (!isAllowedUpstreamUrl(expectedUrl)) {
      throw new Error('Unsupported upstream protocol or host');
    }
    targetUrl = new URL(collapsedPathname + url.search, expectedUrl.origin);
  } catch {
    return problemResponse(
      500,
      'Internal Server Error',
      'API upstream origin is invalid.',
      'INTERNAL_SERVER_ERROR',
      'https://tools.ietf.org/html/rfc9110#section-15.6.1'
    );
  }

  if (targetUrl.origin !== expectedUrl.origin) {
    return problemResponse(
      400,
      'Bad Request',
      'The requested API target origin is not allowed.',
      'VALIDATION_FAILED',
      'https://tools.ietf.org/html/rfc9110#section-15.5.1'
    );
  }

  const method = request.method.toUpperCase();
  if (method === 'POST' && TURNSTILE_PROTECTED_PATHS.has(normalizedPath)) {
    const shouldEnforce = env.TURNSTILE_ENFORCE !== 'false';
    if (shouldEnforce) {
      const secretKey = env.TURNSTILE_SECRET_KEY?.trim();
      if (!secretKey) {
        return problemResponse(
          500,
          'Internal Server Error',
          'Human verification service is not configured.',
          'INTERNAL_SERVER_ERROR',
          'https://tools.ietf.org/html/rfc9110#section-15.6.1'
        );
      }

      const token = request.headers.get('X-Turnstile-Token')?.trim();
      if (!token) {
        return problemResponse(
          403,
          'Forbidden',
          'Human verification failed. Please complete the challenge and try again.',
          'TURNSTILE_VERIFICATION_FAILED',
          'https://tools.ietf.org/html/rfc9110#section-15.5.4'
        );
      }

      let verified = false;
      try {
        verified = await verifyTurnstileToken(
          secretKey,
          token,
          request.headers.get('CF-Connecting-IP')
        );
      } catch {
        verified = false;
      }

      if (!verified) {
        return problemResponse(
          403,
          'Forbidden',
          'Human verification failed. Please complete the challenge and try again.',
          'TURNSTILE_VERIFICATION_FAILED',
          'https://tools.ietf.org/html/rfc9110#section-15.5.4'
        );
      }
    }
  }

  const upstreamHeaders = buildUpstreamHeaders(request, url);
  const hasBody = method !== 'GET' && method !== 'HEAD';

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(targetUrl.toString(), {
      method,
      headers: upstreamHeaders,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
    });
  } catch {
    return problemResponse(
      502,
      'Bad Gateway',
      'Upstream service is temporarily unavailable. Please try again later.',
      'INTERNAL_SERVER_ERROR',
      'https://tools.ietf.org/html/rfc9110#section-15.6.3'
    );
  }

  const responseHeaders = new Headers();
  upstreamResponse.headers.forEach((value, key) => {
    if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
      responseHeaders.append(key, value);
    }
  });

  for (const cookie of getSetCookies(upstreamResponse.headers)) {
    responseHeaders.append('Set-Cookie', stripCookieDomain(cookie));
  }

  const contentType = upstreamResponse.headers.get('content-type') || '';
  if (contentType.toLowerCase().includes('text/event-stream')) {
    responseHeaders.set('Cache-Control', 'no-cache, no-transform');
    responseHeaders.set('X-Accel-Buffering', 'no');
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}
