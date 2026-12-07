'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { exchangeBetterAuthSession } from '@/services/auth';
import { AuthShell, styles } from '@/components/auth/AuthShell';

export default function GoogleAuthCallbackPage() {
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get('error');

    if (oauthError) {
      setError('Login com Google cancelado ou não autorizado.');
      return () => {
        active = false;
      };
    }

    exchangeBetterAuthSession()
      .then(() => {
        if (active) window.location.replace('/');
      })
      .catch((exchangeError) => {
        if (active) setError(exchangeError.message || 'Não foi possível concluir o login com Google.');
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthShell
      titleId="google-callback-titulo"
      title={error ? 'Não foi possível entrar' : 'Finalizando seu login'}
      subtitle={error ? 'Tente novamente ou use outra forma de acesso.' : 'Estamos preparando sua sessão.'}
    >
      {error ? (
        <>
          <div className={styles.error} role="alert">{error}</div>
          <p className={styles.footer}>
            <Link href="/login" className={styles.footerLink}>Voltar ao login</Link>
          </p>
        </>
      ) : (
        <p className={styles.info} role="status">Aguarde enquanto confirmamos sua conta...</p>
      )}
    </AuthShell>
  );
}
