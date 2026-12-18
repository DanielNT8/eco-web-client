import { env } from '../config/env';

/**
 * Resolves authentication API routes based on the active transport strategy.
 */
export function getAuthEndpoints(
  mode = env.VITE_AUTH_TRANSPORT,
  currentEnv = env
) {
  if (mode === 'cookie-proxy') {
    return Object.freeze({
      login: '/api/v1/auth/login',
      register: '/api/v1/auth/register',
      logout: '/api/v1/auth/logout',
      refreshToken: '/api/v1/auth/refresh-token',
      forgotPassword: '/api/v1/auth/forgot-password',
      resetPassword: '/api/v1/auth/reset-password',
      verifyEmail: '/api/v1/auth/verify-email',
      googleLogin: '/api/v1/auth/google-login',
      resendVerification:
        currentEnv?.VITE_AUTH_RESEND_PATH || '/api/v1/auth/resend-verification',
    });
  }

  if (mode === 'legacy-bearer') {
    return Object.freeze({
      login: '/api/auth/login',
      register: '/api/auth/register',
      logout: '/api/auth/logout',
      refreshToken: '/api/auth/refresh-token',
      forgotPassword: '/api/auth/forgot-password',
      resetPassword: '/api/auth/reset-password',
      verifyEmail: '/api/auth/verify-email',
      googleLogin: '/api/auth/google-login',
      resendVerification:
        currentEnv?.VITE_AUTH_RESEND_PATH || '/api/auth/resend-verification',
    });
  }

  throw new Error(`Unsupported auth transport mode: ${mode}`);
}

export const authEndpoints = getAuthEndpoints();
