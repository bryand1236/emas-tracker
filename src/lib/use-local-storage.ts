"use client";

import { useCallback, useSyncExternalStore } from "react";

const LOCAL_EVENT = "emas-tracker-storage";

export function useLocalStorageValue(
  key: string,
  fallback: string
): [string, (next: string | null) => void] {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const handleStorage = (e: StorageEvent) => {
        if (e.key === null || e.key === key) onStoreChange();
      };
      const handleCustom = (e: Event) => {
        const detail = (e as CustomEvent<{ key: string }>).detail;
        if (!detail || detail.key === key) onStoreChange();
      };
      window.addEventListener("storage", handleStorage);
      window.addEventListener(LOCAL_EVENT, handleCustom);
      return () => {
        window.removeEventListener("storage", handleStorage);
        window.removeEventListener(LOCAL_EVENT, handleCustom);
      };
    },
    [key]
  );

  const getSnapshot = useCallback(() => {
    try {
      const val = localStorage.getItem(key);
      return val ?? fallback;
    } catch {
      return fallback;
    }
  }, [key, fallback]);

  const getServerSnapshot = useCallback(() => fallback, [fallback]);

  const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setValue = useCallback(
    (next: string | null) => {
      try {
        if (next === null) {
          localStorage.removeItem(key);
        } else {
          localStorage.setItem(key, next);
        }
        window.dispatchEvent(new CustomEvent(LOCAL_EVENT, { detail: { key } }));
      } catch {
        // Ignore storage errors
      }
    },
    [key]
  );

  return [value, setValue];
}
