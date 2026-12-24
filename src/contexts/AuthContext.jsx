import React, { createContext, useState, useContext, useEffect } from 'react';
import authApi from '../utils/authApi';
import { env } from '../shared/config/env';
import { tokenStore } from '../shared/api/tokenStore';
import { authEndpoints } from '../shared/api/authEndpoints';
import {
  refreshSession,
  setOnAuthFailure,
  setOnTokenRefreshed,
} from '../shared/api/httpClient';
import { getApiErrorMessage } from '../shared/lib/apiError';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessToken] = useState(null);

  useEffect(() => {
    let isMounted = true;

    setOnAuthFailure(({ silent } = {}) => {
      if (!isMounted) return;
      setUser(null);
      setAccessToken(null);
      if (
        !silent &&
        typeof window !== 'undefined' &&
        window.location?.pathname !== '/login'
      ) {
        window.location.href = '/login';
      }
    });

    setOnTokenRefreshed((nextToken) => {
      if (!isMounted) return;
      setAccessToken(nextToken ?? null);
    });

    const initAuth = async () => {
      const storedUser = tokenStore.getStoredUser();
      const storedAccessToken = tokenStore.getAccessToken();

      if (env.VITE_AUTH_TRANSPORT === 'cookie-proxy') {
        if (storedUser && !storedAccessToken) {
          try {
            const refreshedAccessToken = await refreshSession({ silent: true });
            if (isMounted) {
              setUser(storedUser);
              setAccessToken(refreshedAccessToken);
            }
          } catch {
            // refreshSession already cleared session and invoked onAuthFailure({ silent: true })
          }
        } else if (storedUser && storedAccessToken) {
          if (isMounted) {
            setUser(storedUser);
            setAccessToken(storedAccessToken);
          }
        }
      } else if (storedUser && storedAccessToken) {
        if (isMounted) {
          setUser(storedUser);
          setAccessToken(storedAccessToken);
        }
      }

      if (isMounted) {
        setLoading(false);
      }
    };

    initAuth();

    return () => {
      isMounted = false;
      setOnAuthFailure(null);
      setOnTokenRefreshed(null);
    };
  }, []);

  const login = async (email, password, turnstileToken) => {
    try {
      const headers = turnstileToken
        ? { 'X-Turnstile-Token': turnstileToken }
        : undefined;
      const response = await authApi.post(
        authEndpoints.login,
        { email, password },
        { _skipAuthRefresh: true, ...(headers ? { headers } : {}) }
      );
      const {
        accessToken: nextAccessToken,
        refreshToken: nextRefreshToken,
        user: userData,
      } = response.data;

      tokenStore.setTokens({
        accessToken: nextAccessToken,
        refreshToken: nextRefreshToken,
      });
      tokenStore.setStoredUser(userData);

      setUser(userData);
      setAccessToken(nextAccessToken ?? null);

      return { success: true, user: userData };
    } catch (error) {
      return {
        success: false,
        message: getApiErrorMessage(error, 'Đăng nhập thất bại'),
      };
    }
  };

  const register = async (
    username,
    email,
    password,
    confirmPassword,
    turnstileToken
  ) => {
    try {
      const headers = turnstileToken
        ? { 'X-Turnstile-Token': turnstileToken }
        : undefined;
      const response = await authApi.post(
        authEndpoints.register,
        {
          username,
          email,
          password,
          confirmPassword,
        },
        { _skipAuthRefresh: true, ...(headers ? { headers } : {}) }
      );
      return { success: true, message: response.data?.message };
    } catch (error) {
      return {
        success: false,
        message: getApiErrorMessage(error, 'Đăng ký thất bại'),
      };
    }
  };

  const logout = async () => {
    try {
      const currentRefreshToken = tokenStore.getRefreshToken();
      if (env.VITE_AUTH_TRANSPORT === 'cookie-proxy') {
        await authApi.post(authEndpoints.logout, {}, { _skipAuthRefresh: true });
      } else if (currentRefreshToken) {
        await authApi.post(
          authEndpoints.logout,
          { refreshToken: currentRefreshToken },
          { _skipAuthRefresh: true }
        );
      }
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      tokenStore.clearSession();
      setUser(null);
      setAccessToken(null);
    }
  };

  const forgotPassword = async (email, turnstileToken) => {
    try {
      const headers = turnstileToken
        ? { 'X-Turnstile-Token': turnstileToken }
        : undefined;
      const response = await authApi.post(
        authEndpoints.forgotPassword,
        { email },
        { _skipAuthRefresh: true, ...(headers ? { headers } : {}) }
      );
      return { success: true, message: response.data?.message };
    } catch (error) {
      return {
        success: false,
        message: getApiErrorMessage(error, 'Gửi mã xác thực thất bại'),
      };
    }
  };

  const resetPassword = async (email, code, newPassword, confirmPassword) => {
    try {
      const response = await authApi.post(
        authEndpoints.resetPassword,
        {
          email,
          code,
          newPassword,
          confirmPassword,
        },
        { _skipAuthRefresh: true }
      );
      return { success: true, message: response.data?.message };
    } catch (error) {
      return {
        success: false,
        message: getApiErrorMessage(error, 'Đặt lại mật khẩu thất bại'),
      };
    }
  };

  const verifyEmail = async (email, code) => {
    try {
      const response = await authApi.post(
        authEndpoints.verifyEmail,
        {
          email,
          code,
        },
        { _skipAuthRefresh: true }
      );
      return { success: true, message: response.data?.message };
    } catch (error) {
      return {
        success: false,
        message: getApiErrorMessage(error, 'Xác thực email thất bại'),
      };
    }
  };

  const resendVerificationCode = async (email) => {
    try {
      await authApi.post(
        authEndpoints.resendVerification,
        { email },
        { _skipAuthRefresh: true }
      );
      return {
        success: true,
        message: 'Mã xác thực mới đã được gửi đến email của bạn',
      };
    } catch (error) {
      if (
        error?.response?.status === 404 &&
        env.VITE_AUTH_TRANSPORT === 'legacy-bearer'
      ) {
        return {
          success: false,
          message:
            'Tính năng gửi lại mã đang được nâng cấp sang máy chủ xác thực mới. Vui lòng thử lại sau hoặc dùng email khác.',
        };
      }
      return {
        success: false,
        message: getApiErrorMessage(error, 'Gửi lại mã xác thực thất bại'),
      };
    }
  };

  const googleLogin = async (idToken, deviceType = 'Web') => {
    try {
      const response = await authApi.post(
        authEndpoints.googleLogin,
        {
          idToken,
          deviceType,
        },
        { _skipAuthRefresh: true }
      );

      const {
        accessToken: nextAccessToken,
        refreshToken: nextRefreshToken,
        user: userData,
      } = response.data;

      tokenStore.setTokens({
        accessToken: nextAccessToken,
        refreshToken: nextRefreshToken,
      });
      tokenStore.setStoredUser(userData);

      setUser(userData);
      setAccessToken(nextAccessToken ?? null);

      return { success: true, user: userData };
    } catch (error) {
      return {
        success: false,
        message: getApiErrorMessage(error, 'Đăng nhập Google thất bại'),
      };
    }
  };

  const value = {
    user,
    accessToken,
    loading,
    login,
    register,
    logout,
    forgotPassword,
    resetPassword,
    verifyEmail,
    resendVerificationCode,
    googleLogin,
    isAuthenticated: !!user,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
