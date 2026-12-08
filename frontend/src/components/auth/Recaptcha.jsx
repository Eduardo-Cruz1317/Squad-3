
'use client';

import { useEffect, useRef, useState } from 'react';
import Script from 'next/script';

export default function Recaptcha({ onToken, resetKey = 0 }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenRef = useRef(onToken);

  const [scriptReady, setScriptReady] = useState(false);

  const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!scriptReady || !siteKey || !window.grecaptcha || !containerRef.current) {
      return;
    }

    window.grecaptcha.ready(() => {
      if (!containerRef.current || widgetIdRef.current !== null) {
        return;
      }

      widgetIdRef.current = window.grecaptcha.render(
        containerRef.current,
        {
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
        }
      );
    });
  }, [scriptReady, siteKey]);

  useEffect(() => {
    if (widgetIdRef.current !== null && window.grecaptcha) {
      window.grecaptcha.reset(widgetIdRef.current);
    }

    onTokenRef.current('');
  }, [resetKey]);

  if (!siteKey) {
    return <p>Chave pública do reCAPTCHA não configurada.</p>;
  }

  return (
    <>
      <Script
        src="https://www.google.com/recaptcha/api.js?render=explicit&hl=pt-BR"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
      />

      <div ref={containerRef} className="recaptcha-container" />
    </>
  );
}
