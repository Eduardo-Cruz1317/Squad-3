'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { clearSession } from '@/services/auth';
import { getCurrentUser, getProgress } from '@/services/user';

const SessionContext = createContext(null);

/** Dados da pessoa logada usados pela navbar e pelos menus. */
export function SessionProvider({ children }) {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [progress, setProgress] = useState(null);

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

  const logout = useCallback(() => {
    clearSession();
    router.replace('/login');
  }, [router]);

  /**
   * Atualiza o XP/nível mostrado nos menus sem recarregar a página (ex.: depois de concluir uma quest).
   * Recebe { xp, level }; ignora valores inválidos.
   */
  const updateProgress = useCallback((next) => {
    if (!Number.isFinite(next?.xp) || !Number.isFinite(next?.level)) return;
    setProgress({ xp: next.xp, level: next.level });
  }, []);

  /** Troca os dados da pessoa logada nos menus (ex.: depois de editar o perfil). */
  const updateUser = useCallback((next) => {
    if (next && typeof next === 'object') setUser(next);
  }, []);

  const value = useMemo(
    () => ({ user, progress, logout, updateProgress, updateUser }),
    [user, progress, logout, updateProgress, updateUser],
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
