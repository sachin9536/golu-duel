import { useCallback, useEffect, useState } from 'react';
import type { CustomTaunt } from '@golu/shared';
import type { Api } from '../../net/api';

export interface TauntsState {
  taunts: CustomTaunt[];
  loading: boolean;
  error: string | null;
  reload: () => void;
}

export function useTaunts(api: Api, enabled = true): TauntsState {
  const [taunts, setTaunts] = useState<CustomTaunt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [loadedNonce, setLoadedNonce] = useState(-1);
  const reload = useCallback(() => {
    setNonce((n) => n + 1);
  }, []);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    void api.listTaunts().then((r) => {
      if (!live) return;
      if (r.ok) {
        setTaunts(r.data);
        setError(null);
      } else setError(r.message);
      setLoadedNonce(nonce);
    });
    return () => {
      live = false;
    };
  }, [api, enabled, nonce]);
  return { taunts, loading: enabled && loadedNonce !== nonce, error, reload };
}
