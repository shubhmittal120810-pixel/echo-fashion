import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { ApiError, authApi, notificationsApi, setApiToken, setUnauthorizedHandler } from '../api/api';
import type { Employee } from '../types';

const TOKEN_KEY = 'echo.employee.session.v1';

type NoticeTone = 'info' | 'warning' | 'success';

interface AuthContextValue {
  booting: boolean;
  token: string | null;
  expiresAt: string | null;
  employee: Employee | null;
  permissions: string[];
  unreadCount: number;
  notice: string | null;
  noticeTone: NoticeTone;
  login: (employeeId: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  refreshUnread: () => Promise<number>;
  setUnreadCount: (count: number) => void;
  changePassword: (currentPassword: string, newPassword: string) => Promise<string>;
  setNotice: (message: string | null, tone?: NoticeTone) => void;
  hasPerm: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [unreadCount, setUnreadCountState] = useState(0);
  const [notice, setNoticeState] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<NoticeTone>('info');

  const setNotice = useCallback((message: string | null, tone: NoticeTone = 'info') => {
    setNoticeState(message);
    setNoticeTone(tone);
  }, []);

  const clearSession = useCallback(async () => {
    setApiToken(null);
    setToken(null);
    setExpiresAt(null);
    setEmployee(null);
    setPermissions([]);
    setUnreadCountState(0);
    try {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    } catch {
      // Ignore storage errors during sign-out; the in-memory token is already gone.
    }
  }, []);

  // Any authenticated request that comes back 401 ends the session cleanly.
  useEffect(() => {
    setUnauthorizedHandler((error: ApiError) => {
      const message =
        error.code === 'SESSION_EXPIRED'
          ? 'Your session has expired. Please sign in again.'
          : error.code === 'ACCOUNT_INACTIVE'
            ? 'Your account has been deactivated. Please contact an administrator.'
            : 'Your session is no longer valid. Please sign in again.';
      void clearSession().then(() => {
        setNoticeState(message);
        setNoticeTone('warning');
      });
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // Restore a stored session on launch.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync(TOKEN_KEY);
        if (!raw) return;
        const stored = JSON.parse(raw) as { token?: string; expiresAt?: string };
        if (!stored.token) return;
        setApiToken(stored.token);
        const me = await authApi.me();
        if (cancelled) return;
        setToken(stored.token);
        setExpiresAt(me.sessionExpiresAt || stored.expiresAt || null);
        setEmployee(me.employee);
        setPermissions(me.permissions || []);
        setUnreadCountState(me.unreadNotifications || 0);
      } catch (err) {
        setApiToken(null);
        try {
          await SecureStore.deleteItemAsync(TOKEN_KEY);
        } catch {
          // ignore
        }
        if (!cancelled && err instanceof ApiError && err.code === 'SESSION_EXPIRED') {
          setNoticeState('Your session has expired. Please sign in again.');
          setNoticeTone('warning');
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (employeeId: string, password: string) => {
    const res = await authApi.login(employeeId.trim().toUpperCase(), password);
    setApiToken(res.token);
    try {
      await SecureStore.setItemAsync(TOKEN_KEY, JSON.stringify({ token: res.token, expiresAt: res.expiresAt }));
    } catch {
      // Session still works in memory if secure storage is unavailable.
    }
    setToken(res.token);
    setExpiresAt(res.expiresAt);
    setEmployee(res.employee);
    setPermissions(res.permissions || []);
    setUnreadCountState(res.unreadNotifications || 0);
    setNoticeState(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      if (token) await authApi.logout();
    } catch {
      // Signing out locally must always succeed, even if the network call fails.
    }
    await clearSession();
    setNoticeState(null);
  }, [token, clearSession]);

  const refreshMe = useCallback(async () => {
    try {
      const me = await authApi.me();
      setEmployee(me.employee);
      setPermissions(me.permissions || []);
      setUnreadCountState(me.unreadNotifications || 0);
      if (me.sessionExpiresAt) setExpiresAt(me.sessionExpiresAt);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      // Network hiccups keep the current session state.
    }
  }, []);

  const refreshUnread = useCallback(async () => {
    try {
      const res = await notificationsApi.list({ unread: true, limit: 1 });
      setUnreadCountState(res.unreadCount || 0);
      return res.unreadCount || 0;
    } catch {
      return 0;
    }
  }, []);

  const setUnreadCount = useCallback((count: number) => {
    setUnreadCountState(Math.max(0, count));
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const res = await authApi.changePassword(currentPassword, newPassword);
    setEmployee(res.employee);
    return res.message;
  }, []);

  const hasPerm = useCallback((permission: string) => permissions.includes(permission), [permissions]);

  const value = useMemo<AuthContextValue>(
    () => ({
      booting,
      token,
      expiresAt,
      employee,
      permissions,
      unreadCount,
      notice,
      noticeTone,
      login,
      logout,
      refreshMe,
      refreshUnread,
      setUnreadCount,
      changePassword,
      setNotice,
      hasPerm
    }),
    [
      booting,
      token,
      expiresAt,
      employee,
      permissions,
      unreadCount,
      notice,
      noticeTone,
      login,
      logout,
      refreshMe,
      refreshUnread,
      setUnreadCount,
      changePassword,
      setNotice,
      hasPerm
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
