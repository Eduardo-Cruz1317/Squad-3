'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Gesto de "puxar para atualizar" (telas de toque): com a página no topo, arrastar para
 * baixo além de `threshold` px e soltar chama `onRefresh`. Devolve `{ pull, ready }` para
 * desenhar o indicador. Enquanto ativo, desliga o "pull-to-refresh" nativo do navegador
 * (que recarregaria a página inteira) com `overscroll-behavior-y: contain`.
 */
export function usePullToRefresh(onRefresh, { enabled = true, threshold = 70 } = {}) {
  const [pull, setPull] = useState(0);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!enabled) return undefined;

    const root = document.documentElement;
    const previousOverscroll = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = 'contain';

    let startY = null;
    let distance = 0;

    const reset = () => {
      startY = null;
      distance = 0;
      setPull(0);
    };
    const onStart = (event) => {
      startY = window.scrollY <= 0 && event.touches.length === 1 ? event.touches[0].clientY : null;
      distance = 0;
    };
    const onMove = (event) => {
      if (startY === null) return;
      if (window.scrollY > 0) {
        reset();
        return;
      }
      distance = Math.max(0, event.touches[0].clientY - startY);
      setPull(Math.min(distance, threshold * 1.5));
    };
    const onEnd = () => {
      const shouldRefresh = startY !== null && distance >= threshold;
      reset();
      if (shouldRefresh) onRefreshRef.current?.();
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', reset);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', reset);
      root.style.overscrollBehaviorY = previousOverscroll;
    };
  }, [enabled, threshold]);

  return { pull, ready: pull >= threshold };
}
