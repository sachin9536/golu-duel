import { useEffect, useState } from 'react';
import {
  resolveReducedMotion,
  systemPrefersReducedMotion,
  type ReducedMotionPref,
} from '../state/settings';

/** In-app override ('on'/'off') wins; 'system' follows prefers-reduced-motion live. */
export function useReducedMotion(pref: ReducedMotionPref): boolean {
  const [system, setSystem] = useState(systemPrefersReducedMotion);
  useEffect(() => {
    let mql: MediaQueryList;
    try {
      mql = globalThis.matchMedia('(prefers-reduced-motion: reduce)');
    } catch {
      return undefined;
    }
    const onChange = (): void => {
      setSystem(mql.matches);
    };
    mql.addEventListener('change', onChange);
    return () => {
      mql.removeEventListener('change', onChange);
    };
  }, []);
  return pref === 'system' ? system : resolveReducedMotion(pref);
}
