// Contexte d'authentification + notifications (toast)
import { createContext, useContext, useState, useEffect, useCallback, createContext as createCtx } from 'react';
import { api } from './api.js';

const AuthCtx = createContext(null);
const ToastCtx = createCtx(null);

export function useAuth() {
  return useContext(AuthCtx);
}
export function useToast() {
  return useContext(ToastCtx);
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [reputation, setReputation] = useState(null);
  const [pharmacy, setPharmacy] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4200);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await api.get('/auth/me');
      setUser(data.user);
      setReputation(data.reputation);
      setPharmacy(data.pharmacy);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const login = useCallback(async (identifier, password) => {
    const data = await api.post('/auth/login', { identifier, password });
    setUser(data.user);
    await refresh();
    return data;
  }, [refresh]);

  const register = useCallback(async (payload) => {
    const data = await api.post('/auth/register', payload);
    setUser(data.user);
    await refresh();
    return data;
  }, [refresh]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setUser(null);
    setReputation(null);
    setPharmacy(null);
  }, []);

  const value = { user, setUser, reputation, pharmacy, loading, login, register, logout, refresh };
  return (
    <AuthCtx.Provider value={value}>
      <ToastCtx.Provider value={{ toast, showToast }}>{children}</ToastCtx.Provider>
    </AuthCtx.Provider>
  );
}
