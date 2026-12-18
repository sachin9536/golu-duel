import { createContext, useContext } from 'react';
import type { Dispatch } from 'react';
import type { AudioManager } from '../audio/audioManager';
import type { GameClient } from '../net/gameClient';
import type { Api } from '../net/api';
import type { AppAction, AppState } from '../state/reducer';

export interface AppContextValue {
  state: AppState;
  dispatch: Dispatch<AppAction>;
  api: Api;
  audio: AudioManager;
  client: GameClient | null;
  /** Effective reduced-motion flag (in-app override combined with the OS preference). */
  reducedMotion: boolean;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const v = useContext(AppContext);
  if (!v) throw new Error('useApp must be used inside <AppContext.Provider>');
  return v;
}

export function useClient(): GameClient {
  const { client } = useApp();
  if (!client) throw new Error('Game client is not connected yet');
  return client;
}
