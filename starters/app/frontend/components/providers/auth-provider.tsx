'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { clearTokens, getToken, setTokens } from '@/lib/token';
import type { User } from '@/lib/types/api';

interface AuthState {
  /** null = nobody signed in. */
  user: User | null;
  /** true until the first "who am I" check after a page load has finished. */
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  /** Read the user again from the backend, for example after they renamed themselves. */
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    // Tell the backend so the refresh token stops working. Do not wait for it and do not care if it
    // fails: the user asked to leave, so they leave.
    apiClient.logout().catch(() => undefined).finally(clearTokens);
    setUser(null);
    router.replace('/login');
  }, [router]);

  const refresh = useCallback(async () => {
    setUser(await apiClient.me());
  }, []);

  // Once per page load: a stored token alone proves nothing, so ask the backend who it belongs to.
  useEffect(() => {
    apiClient.onUnauthorized = () => {
      setUser(null);
      router.replace('/login');
    };
    if (!getToken()) return setLoading(false);
    apiClient
      .me()
      .then(setUser)
      .catch(() => setUser(null)) // a dead session already sent us to /login through onUnauthorized
      .finally(() => setLoading(false));
  }, [router]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await apiClient.login({ email, password }); // throws ApiError; the login page shows it
      setTokens(result);
      setUser(result.user);
      router.replace('/dashboard');
    },
    [router],
  );

  const value = useMemo(() => ({ user, loading, login, logout, refresh }), [user, loading, login, logout, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
