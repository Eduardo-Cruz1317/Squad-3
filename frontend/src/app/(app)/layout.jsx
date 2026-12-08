'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar/Navbar';
import { SessionProvider } from '@/components/session/SessionProvider';
import { initializeSession } from '@/services/http';
import styles from './layout.module.css';

/**
 * Layout protegido: restaura a sessão pelo cookie HttpOnly no navegador.
 */
export default function AppLayout({ children }) {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    let active = true;
    initializeSession().then((restored) => {
      if (!active) return;
      if (restored) setAuthorized(true);
      else router.replace('/login');
    });
    return () => {
      active = false;
    };
  }, [router]);

  if (!authorized) {
    return <div className={styles.shell} aria-busy="true" />;
  }

  return (
    <SessionProvider>
      <div className={styles.shell}>
        <a className={styles.skipLink} href="#conteudo">Pular para o conteúdo</a>
        <Navbar />
        <main id="conteudo" className={styles.main} tabIndex={-1}>
          {children}
        </main>
      </div>
    </SessionProvider>
  );
}
