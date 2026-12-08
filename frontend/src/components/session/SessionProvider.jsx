'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { logoutSession } from '@/services/auth';
import { getCurrentUser, getProgress } from '@/services/user';

const SessionContext = createContext(null);

/** Dados da pessoa logada usados pela navbar e pelos menus. */
export function SessionProvider({ children }) {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [progress, setProgress] = useState(null);
  const [logoutError, setLogoutError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([getCurrentUser(), getProgress()])
      .then(([currentUser, currentProgress]) => {
        if (!active) return;
        setUser(currentUser);
        setProgress(currentProgress);
      })
      .catch(() => {
        // A navbar continua utilizável sem os dados (mostra um avatar neutro).
      });
    return () => {
      active = false;
    };
  }, []);

  const logout = useCallback(async () => {
    setLogoutError('');
    try {
      await logoutSession();
      router.replace('/login');
    } catch (error) {
      setLogoutError(error.message || 'Não foi possível encerrar a sessão. Tente novamente.');
    }
  }, [router]);

  const value = useMemo(
    () => ({ user, progress, logout, logoutError }),
    [user, progress, logout, logoutError],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** Como useSession, mas devolve null fora do <SessionProvider> (componentes usados em mais de um lugar). */
export function useOptionalSession() {
  return useContext(SessionContext);
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession deve ser usado dentro de <SessionProvider>.');
  return context;
}

/** "Nível 7 · 640 XP" */
export function formatLevelSummary(progress) {
  return progress ? `Nível ${progress.level} · ${progress.xp} XP` : '';
}
