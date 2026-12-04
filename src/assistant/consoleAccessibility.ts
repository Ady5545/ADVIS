import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

export const QUIET_CONSOLE_KEY = 'advis.assistant.quiet-console.v1';
const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function readQuietPreference(storage?: Pick<Storage, 'getItem'>): boolean {
  try { return storage?.getItem(QUIET_CONSOLE_KEY) === 'true'; }
  catch { return false; }
}

export function writeQuietPreference(storage: Pick<Storage, 'setItem'> | undefined, quiet: boolean): void {
  try { storage?.setItem(QUIET_CONSOLE_KEY, String(quiet)); }
  catch { /* The in-memory preference remains usable. */ }
}

export function resolveReducedMotion(quiet: boolean, preference: boolean): boolean {
  return quiet || preference;
}

export function subscribeToMotionPreference(query: MediaQueryList | undefined, onChange: () => void): () => void {
  if (typeof query?.addEventListener === 'function') {
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }
  if (typeof query?.addListener === 'function') {
    query.addListener(onChange);
    return () => query.removeListener(onChange);
  }
  return () => {};
}

function localStorageIfAvailable(): Storage | undefined {
  try { return typeof window === 'undefined' ? undefined : window.localStorage; }
  catch { return undefined; }
}

function mediaQuery(): MediaQueryList | undefined {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(MOTION_QUERY) : undefined;
}

const subscribe = (onChange: () => void) => subscribeToMotionPreference(mediaQuery(), onChange);
const readMotionPreference = () => mediaQuery()?.matches ?? false;
const noMotionPreference = () => false;

export function useConsoleAccessibility(): { quiet: boolean; setQuiet: (value: boolean) => void; reducedMotion: boolean } {
  const [quiet, setCurrentQuiet] = useState(() => readQuietPreference(localStorageIfAvailable()));
  const preference = useSyncExternalStore(subscribe, readMotionPreference, noMotionPreference);
  const setQuiet = useCallback((value: boolean) => {
    setCurrentQuiet(value);
    writeQuietPreference(localStorageIfAvailable(), value);
  }, []);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === QUIET_CONSOLE_KEY || event.key === null) {
        setCurrentQuiet(readQuietPreference(localStorageIfAvailable()));
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  return { quiet, setQuiet, reducedMotion: resolveReducedMotion(quiet, preference) };
}
