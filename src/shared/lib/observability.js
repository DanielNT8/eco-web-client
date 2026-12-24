import { env } from '../config/env';

const CF_BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';
const CF_BEACON_ATTR = 'data-eco-cf-beacon';

let sentryInitialized = false;

export async function initSentry() {
  if (!env.VITE_SENTRY_DSN || sentryInitialized) {
    return;
  }

  sentryInitialized = true;
  try {
    const Sentry = await import('@sentry/react');
    Sentry.init({
      dsn: env.VITE_SENTRY_DSN,
      environment: env.PROD ? 'production' : 'development',
      sendDefaultPii: false,
      tracesSampleRate: env.PROD ? 0.1 : 0,
    });
  } catch (error) {
    sentryInitialized = false;
    if (env.DEV) {
      console.warn('[observability] Failed to initialize Sentry:', error);
    }
  }
}

export function initCloudflareWebAnalytics() {
  const token = env.VITE_CF_WEB_ANALYTICS_TOKEN;
  if (!token || typeof document === 'undefined') {
    return;
  }

  const existing = document.querySelector(
    `script[${CF_BEACON_ATTR}="true"], script[src="${CF_BEACON_SRC}"]`
  );
  if (existing) {
    return;
  }

  const script = document.createElement('script');
  script.defer = true;
  script.src = CF_BEACON_SRC;
  script.setAttribute(CF_BEACON_ATTR, 'true');
  script.setAttribute('data-cf-beacon', JSON.stringify({ token }));
  document.head.appendChild(script);
}

export function initObservability() {
  initCloudflareWebAnalytics();
  void initSentry();
}
