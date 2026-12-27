'use client';

import { useEffect, useRef } from 'react';

/**
 * Coordinates browser Back button with a modal/pop-up safely under React StrictMode:
 * - Keeps onClose and disabled in refs so the effect depends ONLY on `open`.
 * - Never calls window.history.back() inside useEffect cleanup (avoids StrictMode remount loops).
 * - Pressing Back while open closes ONLY the modal (does not leave the workspace section).
 */
export function useModalHistory(open: boolean, disabled: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  const disabledRef = useRef(disabled);
  const activeRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      if (activeRef.current && typeof window !== 'undefined') {
        activeRef.current = false;
        const state = window.history.state as { logisticsModal?: boolean } | null;
        if (state?.logisticsModal) {
          window.history.back();
        }
      } else {
        activeRef.current = false;
      }
      return;
    }

    if (!activeRef.current) {
      window.history.pushState({ logisticsModal: true }, '', window.location.href);
      activeRef.current = true;
    }

    const handlePopState = () => {
      if (!activeRef.current) return;
      if (disabledRef.current) {
        window.history.pushState({ logisticsModal: true }, '', window.location.href);
        return;
      }
      activeRef.current = false;
      onCloseRef.current();
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [open]);
}
