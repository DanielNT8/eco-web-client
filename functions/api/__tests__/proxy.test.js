import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { onRequest } from '../[[path]]';

const BASE_ENV = {
  API_UPSTREAM_URL: 'https://api.eco.internal',
  AUTH_UPSTREAM_URL: 'https://auth.eco.internal',
  TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
  TURNSTILE_ENFORCE: 'true',
};

function createContext(url, init = {}, envOverrides = {}) {
  const request = new Request(url, init);
  return {
    request,
    env: {
      ...BASE_ENV,
      ...envOverrides,
    },
  };
}

describe('Cloudflare Pages /api/[[path]] proxy', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('routes /api/donations/history to API_UPSTREAM_URL preserving query string', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const response = await onRequest(
      createContext('https://eco.pages.dev/api/donations/history?page=2&limit=10', {
        method: 'GET',
        headers: {
          Cookie: 'session=abc',
          'CF-Connecting-IP': '203.0.113.10',
        },
      })
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [targetUrl, fetchInit] = fetchMock.mock.calls[0];
    expect(targetUrl).toBe('https://api.eco.internal/api/donations/history?page=2&limit=10');
    expect(fetchInit.method).toBe('GET');
    expect(fetchInit.redirect).toBe('manual');
    expect(fetchInit.headers.get('Cookie')).toBe('session=abc');
    expect(fetchInit.headers.get('X-Forwarded-For')).toBe('203.0.113.10');
    expect(fetchInit.headers.get('X-Forwarded-Proto')).toBe('https');
    expect(fetchInit.headers.get('X-Forwarded-Host')).toBe('eco.pages.dev');
  });

  it('routes /api/auth/login and /api/v1/auth/refresh-token to AUTH_UPSTREAM_URL', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ accessToken: 'new-token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ accessToken: 'refreshed-token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const loginRes = await onRequest(
      createContext('https://eco.pages.dev/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Turnstile-Token': 'valid-login-token',
        },
        body: JSON.stringify({ email: 'user@eco.org', password: 'secret' }),
      })
    );

    expect(loginRes.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify'
    );
    expect(fetchMock.mock.calls[1][0]).toBe('https://auth.eco.internal/api/auth/login');

    const refreshRes = await onRequest(
      createContext('https://eco.pages.dev/api/v1/auth/refresh-token', {
        method: 'POST',
      })
    );

    expect(refreshRes.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toBe(
      'https://auth.eco.internal/api/v1/auth/refresh-token'
    );
  });

  it('falls back /api/auth/* to API_UPSTREAM_URL when AUTH_UPSTREAM_URL is omitted or empty', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }));

    await onRequest(
      createContext(
        'https://eco.pages.dev/api/auth/me',
        { method: 'GET' },
        { AUTH_UPSTREAM_URL: undefined }
      )
    );
    await onRequest(
      createContext(
        'https://eco.pages.dev/api/v1/auth/refresh-token',
        { method: 'POST' },
        { AUTH_UPSTREAM_URL: '   ' }
      )
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.eco.internal/api/auth/me');
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://api.eco.internal/api/v1/auth/refresh-token'
    );
  });

  it('rejects path traversal (.. and %2e%2e) with 400 RFC 7807 application/problem+json', async () => {
    // Raw un-normalized request URL (standard Request normalizes '/..' before onRequest sees it)
    const rawDotDot = await onRequest({
      request: {
        url: 'https://eco.pages.dev/api/donations/../admin/users',
        method: 'GET',
        headers: new Headers(),
      },
      env: { ...BASE_ENV },
    });
    const segmentDotDot = await onRequest(
      createContext('https://eco.pages.dev/api/donations/..%2fadmin/users', {
        method: 'GET',
      })
    );
    const encodedSegmentDotDot = await onRequest(
      createContext('https://eco.pages.dev/api/donations/%2e%2e%2fadmin/users', {
        method: 'GET',
      })
    );
    const encodedRawDotDot = await onRequest({
      request: {
        url: 'https://eco.pages.dev/api/donations/%2e%2e/admin/users',
        method: 'GET',
        headers: new Headers(),
      },
      env: { ...BASE_ENV },
    });

    for (const res of [
      rawDotDot,
      segmentDotDot,
      encodedSegmentDotDot,
      encodedRawDotDot,
    ]) {
      expect(res.status).toBe(400);
      expect(res.headers.get('Content-Type')).toContain('application/problem+json');
      const body = await res.json();
      expect(body).toMatchObject({
        status: 400,
        errorCode: 'VALIDATION_FAILED',
      });
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails closed cleanly with 500 RFC 7807 when API_UPSTREAM_URL is missing or invalid', async () => {
    const missingRes = await onRequest(
      createContext(
        'https://eco.pages.dev/api/donations/history',
        { method: 'GET' },
        { API_UPSTREAM_URL: undefined, AUTH_UPSTREAM_URL: undefined }
      )
    );

    expect(missingRes.status).toBe(500);
    expect(missingRes.headers.get('Content-Type')).toContain('application/problem+json');
    expect(await missingRes.json()).toMatchObject({
      status: 500,
      errorCode: 'INTERNAL_SERVER_ERROR',
    });

    const invalidRes = await onRequest(
      createContext(
        'https://eco.pages.dev/api/donations/history',
        { method: 'GET' },
        { API_UPSTREAM_URL: 'ftp://invalid.internal' }
      )
    );

    expect(invalidRes.status).toBe(500);
    expect(invalidRes.headers.get('Content-Type')).toContain('application/problem+json');
    expect(await invalidRes.json()).toMatchObject({
      status: 500,
      errorCode: 'INTERNAL_SERVER_ERROR',
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('verifies Turnstile siteverify on protected POST routes and strips X-Turnstile-Token before forwarding', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ checkoutUrl: 'https://pay.payos.vn/123' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const response = await onRequest(
      createContext('https://eco.pages.dev/api/donations/', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Turnstile-Token': 'cf-valid-token',
          'Idempotency-Key': '11111111-1111-4111-8111-111111111111',
          'CF-Connecting-IP': '198.51.100.42',
        },
        body: JSON.stringify({ amount: 50000, description: 'Ung ho' }),
      })
    );

    expect(response.status).toBe(201);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [verifyUrl, verifyInit] = fetchMock.mock.calls[0];
    expect(verifyUrl).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(verifyInit.method).toBe('POST');
    const verifyParams = new URLSearchParams(verifyInit.body);
    expect(verifyParams.get('secret')).toBe('test-turnstile-secret');
    expect(verifyParams.get('response')).toBe('cf-valid-token');
    expect(verifyParams.get('remoteip')).toBe('198.51.100.42');

    const [upstreamUrl, upstreamInit] = fetchMock.mock.calls[1];
    expect(upstreamUrl).toBe('https://api.eco.internal/api/donations/');
    expect(upstreamInit.headers.get('X-Turnstile-Token')).toBeNull();
    expect(upstreamInit.headers.get('Idempotency-Key')).toBe(
      '11111111-1111-4111-8111-111111111111'
    );
  });

  it('returns 403 TURNSTILE_VERIFICATION_FAILED when X-Turnstile-Token is missing or siteverify fails', async () => {
    const missingTokenRes = await onRequest(
      createContext('https://eco.pages.dev/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Hello' }),
      })
    );

    expect(missingTokenRes.status).toBe(403);
    expect(missingTokenRes.headers.get('Content-Type')).toContain('application/problem+json');
    expect(await missingTokenRes.json()).toMatchObject({
      status: 403,
      errorCode: 'TURNSTILE_VERIFICATION_FAILED',
    });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const failedVerifyRes = await onRequest(
      createContext('https://eco.pages.dev/api/feedbacks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Turnstile-Token': 'bad-token',
        },
        body: JSON.stringify({ content: 'Feedback' }),
      })
    );

    expect(failedVerifyRes.status).toBe(403);
    expect(failedVerifyRes.headers.get('Content-Type')).toContain('application/problem+json');
    expect(await failedVerifyRes.json()).toMatchObject({
      status: 403,
      errorCode: 'TURNSTILE_VERIFICATION_FAILED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify'
    );
  });

  it('does NOT gate /api/donations/webhook with Turnstile verification', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const response = await onRequest(
      createContext('https://eco.pages.dev/api/donations/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-signature': 'hmac-sha256',
        },
        body: JSON.stringify({ code: '00' }),
      })
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.eco.internal/api/donations/webhook'
    );
  });

  it('fails closed with 500 RFC 7807 when TURNSTILE_ENFORCE !== "false" and TURNSTILE_SECRET_KEY is missing', async () => {
    const response = await onRequest(
      createContext(
        'https://eco.pages.dev/api/auth/register',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Turnstile-Token': 'some-token',
          },
          body: JSON.stringify({ email: 'new@eco.org' }),
        },
        {
          TURNSTILE_SECRET_KEY: undefined,
          TURNSTILE_ENFORCE: undefined,
        }
      )
    );

    expect(response.status).toBe(500);
    expect(response.headers.get('Content-Type')).toContain('application/problem+json');
    expect(await response.json()).toMatchObject({
      status: 500,
      errorCode: 'INTERNAL_SERVER_ERROR',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('preserves multiple Set-Cookie headers and strips Domain=... attribute', async () => {
    const upstreamHeaders = new Headers({
      'Content-Type': 'application/json',
    });
    upstreamHeaders.append(
      'Set-Cookie',
      'eco_refresh=rt123; Path=/; HttpOnly; Secure; Domain=auth.eco.internal; SameSite=Lax'
    );
    upstreamHeaders.append(
      'Set-Cookie',
      'eco_csrf=csrf456; Domain=.eco.internal; Path=/; Secure; SameSite=Lax'
    );

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: upstreamHeaders,
      })
    );

    const response = await onRequest(
      createContext('https://eco.pages.dev/api/auth/refresh-token', {
        method: 'POST',
      })
    );

    expect(response.status).toBe(200);
    const cookies = response.headers.getSetCookie();
    expect(cookies).toHaveLength(2);
    expect(cookies[0]).toBe(
      'eco_refresh=rt123; Path=/; HttpOnly; Secure; SameSite=Lax'
    );
    expect(cookies[1]).toBe('eco_csrf=csrf456; Path=/; Secure; SameSite=Lax');
  });

  it('streams SSE text/event-stream responses directly with no-cache and X-Accel-Buffering headers', async () => {
    const encoder = new TextEncoder();
    const sseStream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"status":"PAID"}\n\n'));
        controller.close();
      },
    });

    fetchMock.mockResolvedValueOnce(
      new Response(sseStream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
        },
      })
    );

    const response = await onRequest(
      createContext('https://eco.pages.dev/api/donations/123/stream', {
        method: 'GET',
      })
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/event-stream');
    expect(response.headers.get('Cache-Control')).toBe('no-cache, no-transform');
    expect(response.headers.get('X-Accel-Buffering')).toBe('no');
    expect(await response.text()).toBe('data: {"status":"PAID"}\n\n');
  });

  it('returns 502 RFC 7807 INTERNAL_SERVER_ERROR without leaking upstream URL when fetch throws', async () => {
    fetchMock.mockRejectedValueOnce(
      new Error('connect ECONNREFUSED https://api.eco.internal:443')
    );

    const response = await onRequest(
      createContext('https://eco.pages.dev/api/donations/history', {
        method: 'GET',
      })
    );

    expect(response.status).toBe(502);
    expect(response.headers.get('Content-Type')).toContain('application/problem+json');
    const rawBody = await response.text();
    const parsed = JSON.parse(rawBody);
    expect(parsed).toMatchObject({
      status: 502,
      errorCode: 'INTERNAL_SERVER_ERROR',
    });
    expect(rawBody).not.toContain('api.eco.internal');
    expect(rawBody).not.toContain('ECONNREFUSED');
  });

  it('blocks case-variant and repeated-slash Turnstile bypass attempts and routes valid auth requests to AUTH_UPSTREAM_URL', async () => {
    for (const bypassUrl of [
      'https://eco.pages.dev/api/Auth/Login',
      'https://eco.pages.dev/api/DONATIONS',
      'https://eco.pages.dev/api/auth//login',
    ]) {
      const blocked = await onRequest(
        createContext(bypassUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        })
      );

      expect(blocked.status).toBe(403);
      expect(blocked.headers.get('Content-Type')).toContain('application/problem+json');
      expect(await blocked.json()).toMatchObject({
        status: 403,
        errorCode: 'TURNSTILE_VERIFICATION_FAILED',
      });
    }

    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const mixedCaseValid = await onRequest(
      createContext('https://eco.pages.dev/api/Auth/Login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Turnstile-Token': 'valid-token-1',
        },
        body: JSON.stringify({ email: 'a@eco.org' }),
      })
    );
    expect(mixedCaseValid.status).toBe(200);
    expect(fetchMock.mock.calls[1][0]).toBe('https://auth.eco.internal/api/Auth/Login');

    const repeatedSlashValid = await onRequest(
      createContext('https://eco.pages.dev/api/auth//login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Turnstile-Token': 'valid-token-2',
        },
        body: JSON.stringify({ email: 'a@eco.org' }),
      })
    );
    expect(repeatedSlashValid.status).toBe(200);
    expect(fetchMock.mock.calls[3][0]).toBe('https://auth.eco.internal/api/auth/login');
  });

  it('strips dynamic Connection-listed hop-by-hop headers before forwarding upstream', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 200 }));

    const response = await onRequest(
      createContext('https://eco.pages.dev/api/donations/history', {
        method: 'GET',
        headers: {
          Connection: 'keep-alive, X-Custom-Hop',
          'X-Custom-Hop': 'secret-hop',
          'X-Safe-Header': 'preserve-me',
        },
      })
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, upstreamInit] = fetchMock.mock.calls[0];
    expect(upstreamInit.headers.get('Connection')).toBeNull();
    expect(upstreamInit.headers.get('X-Custom-Hop')).toBeNull();
    expect(upstreamInit.headers.get('X-Safe-Header')).toBe('preserve-me');
  });

  it('rejects non-localhost http:// upstreams cleanly without calling fetch', async () => {
    for (const badUpstream of ['http://api.eco.internal', 'http://169.254.169.254']) {
      const response = await onRequest(
        createContext(
          'https://eco.pages.dev/api/donations/history',
          { method: 'GET' },
          { API_UPSTREAM_URL: badUpstream }
        )
      );

      expect(response.status).toBe(500);
      expect(response.headers.get('Content-Type')).toContain('application/problem+json');
      expect(await response.json()).toMatchObject({
        status: 500,
        errorCode: 'INTERNAL_SERVER_ERROR',
      });
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
