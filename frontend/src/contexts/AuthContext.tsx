import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, getToken, post, setToken } from '../lib/api';
import type { LoginResponse, Me, Role } from '../types';

interface AuthContextValue {
  me: Me | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<LoginResponse>;
  adoptSession: (res: LoginResponse) => void;
  logout: () => void;
  refresh: () => Promise<void>;
  homePath: (role?: Role | string | null) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const HOME_BY_ROLE: Record<string, string> = {
  customer: '/customer',
  center_owner: '/center',
  technician: '/technician',
  station_operator: '/operator',
  super_admin: '/admin',
  spare_parts_supplier: '/supplier',
  support_agent: '/support',
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getToken()));

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setMe(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api<Me>('/auth/me');
      setMe({ user: data.user, organization: data.organization ?? null, center: data.center ?? null, technician: data.technician ?? null });
    } catch {
      setToken(null);
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const adoptSession = useCallback((res: LoginResponse) => {
    setToken(res.token);
    setMe({ user: res.user, organization: res.organization ?? null, center: res.center ?? null, technician: res.technician ?? null });
    setLoading(false);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await post<LoginResponse>('/auth/login', { email, password });
      adoptSession(res);
      return res;
    },
    [adoptSession],
  );

  const logout = useCallback(() => {
    setToken(null);
    setMe(null);
  }, []);

  const homePath = useCallback((role?: Role | string | null) => HOME_BY_ROLE[role ?? me?.user.role ?? ''] ?? '/', [me]);

  const value = useMemo<AuthContextValue>(
    () => ({ me, loading, login, adoptSession, logout, refresh, homePath }),
    [me, loading, login, adoptSession, logout, refresh, homePath],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
