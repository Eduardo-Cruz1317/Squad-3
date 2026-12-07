'use client';

import { useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { styles } from './AuthShell';

export default function Recaptcha({ onToken, resetKey = 0 }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenRef = useRef(onToken);
  const [scriptReady, setScriptReady] = useState(
    () => typeof window !== 'undefined' && Boolean(window.grecaptcha?.render),
  );

  const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.grecaptcha?.render) {
      setScriptReady(true);
    }
  }, []);

  useEffect(() => {
    if (!scriptReady || !siteKey || !window.grecaptcha || !containerRef.current) {
      return undefined;
    }

    let cancelled = false;

    const renderWidget = () => {
      if (cancelled || !containerRef.current || widgetIdRef.current !== null || !window.grecaptcha?.render) {
        return;
      }

      widgetIdRef.current = window.grecaptcha.render(containerRef.current, {
        sitekey: siteKey,
        callback: (token) => {
          onTokenRef.current(token);
        },
        'expired-callback': () => {
          onTokenRef.current('');
        },
        'error-callback': () => {
          onTokenRef.current('');
        },
      });
    };

    if (typeof window.grecaptcha.ready === 'function') {
      window.grecaptcha.ready(renderWidget);
    } else {
      renderWidget();
    }

    return () => {
      cancelled = true;
      widgetIdRef.current = null;
    };
  }, [scriptReady, siteKey]);

  useEffect(() => {
    if (resetKey === 0) return;
    if (widgetIdRef.current !== null && window.grecaptcha?.reset) {
      window.grecaptcha.reset(widgetIdRef.current);
    }
    onTokenRef.current('');
  }, [resetKey]);

  if (!siteKey) {
    return (
      <p className={styles.info} role="status">
        Chave pública do reCAPTCHA não configurada.
      </p>
    );
  }

  return (
    <>
      <Script
        src="https://www.google.com/recaptcha/api.js?render=explicit&hl=pt-BR"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
      />
      <div
        ref={containerRef}
        className={styles.recaptchaContainer}
        data-testid="recaptcha-widget"
      />
    </>
  );
}
