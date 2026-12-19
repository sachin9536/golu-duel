import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { MatchSummary, MatchView } from '@golu/shared';
import { AudioManager } from '../audio/audioManager';
import { readMasterVolume } from '../audio/gain';
import { sceneOfScreen } from '../audio/music';
import { createApi, type Api } from '../net/api';
import { createGameClient, type GameClient } from '../net/gameClient';
import { createSocketPort } from '../net/port';
import { appReducer, createInitialState, screenOf, type AppAction } from '../state/reducer';
import {
  DEFAULT_SETTINGS,
  loadLocalSettings,
  mergeSettings,
  saveLocalSettings,
} from '../state/settings';
import { Battle } from '../ui/battle/Battle';
import { CharacterSelect } from '../ui/CharacterSelect';
import { ConnectionBanner } from '../ui/common/ConnectionBanner';
import { SceneBackground } from '../ui/common/SceneBackground';
import { VsSplash, type VsSide } from '../ui/VsSplash';
import { NoticeToast } from '../ui/common/NoticeToast';
import { History } from '../ui/history/History';
import { Lobby } from '../ui/Lobby';
import { Login } from '../ui/Login';
import { Result } from '../ui/result/Result';
import { Settings } from '../ui/settings/Settings';
import { AppContext, type AppContextValue } from './context';
import { useReducedMotion } from './useReducedMotion';

export interface AppServices {
  api: Api;
  audio: AudioManager;
  createClient: (deps: {
    dispatch: (a: AppAction) => void;
    audio: AudioManager;
    onAuthProblem: () => void;
    getMatch: () => MatchView | null;
    fetchSummary: (matchId: string) => Promise<MatchSummary | null>;
  }) => GameClient;
}

function defaultCreateClient(deps: Parameters<AppServices['createClient']>[0]): GameClient {
  return createGameClient({ port: createSocketPort(), ...deps });
}

export function App({ services }: { services?: Partial<AppServices> }) {
  const api = useMemo(() => services?.api ?? createApi(), [services?.api]);
  const audio = useMemo(() => services?.audio ?? new AudioManager(), [services?.audio]);
  const createClient = services?.createClient ?? defaultCreateClient;
  const [state, dispatch] = useReducer(appReducer, undefined, () =>
    createInitialState(loadLocalSettings()),
  );
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });
  const reducedMotion = useReducedMotion(state.settings.reducedMotion);
  const authed = state.auth === 'authenticated';
  const screen = screenOf(state);
  const match = state.match;

  // Select -> battle: show the VS splash once. Derived during render from the screen change, so
  // the splash is mounted in the same commit that mounts the battle (no flash of the arena).
  const [prevScreen, setPrevScreen] = useState(screen);
  const [splash, setSplash] = useState<{ left: VsSide; right: VsSide } | null>(null);
  if (prevScreen !== screen) {
    setPrevScreen(screen);
    if (screen !== 'battle') {
      if (splash) setSplash(null);
    } else if (prevScreen === 'select' && match) {
      const mine = match.players[match.yourSlot - 1] ?? null;
      const theirs = match.players[match.yourSlot === 1 ? 1 : 0] ?? null;
      setSplash({
        left: { name: mine?.displayName ?? 'You', characterId: mine?.characterId ?? null },
        right: {
          name: theirs?.displayName ?? 'Opponent',
          characterId: theirs?.characterId ?? null,
        },
      });
    }
  }
  const endSplash = useCallback(() => {
    setSplash(null);
  }, []);

  // Who am I? (The session lives in an HttpOnly cookie; the server answers.)
  useEffect(() => {
    let live = true;
    void api.me().then((r) => {
      if (!live) return;
      dispatch(r.ok ? { type: 'auth/authenticated', user: r.data } : { type: 'auth/anonymous' });
    });
    return () => {
      live = false;
    };
  }, [api]);

  const recheckSession = useCallback(() => {
    void api.me().then((r) => {
      if (!r.ok && r.status === 401) dispatch({ type: 'auth/anonymous' });
    });
  }, [api]);

  const getMatch = useCallback(() => stateRef.current.match, []);

  // One socket client per signed-in session (creating it does not open the connection).
  const client = useMemo(
    () =>
      authed
        ? // The client only calls getMatch from event handlers, never during render.
          // eslint-disable-next-line react-hooks/refs
          createClient({
            dispatch,
            audio,
            onAuthProblem: recheckSession,
            getMatch,
            fetchSummary: (matchId) => api.getMatch(matchId).then((r) => (r.ok ? r.data : null)),
          })
        : null,
    [authed, createClient, audio, recheckSession, api, getMatch],
  );
  useEffect(() => {
    if (!client) return undefined;
    client.connect();
    return () => {
      client.disconnect();
      audio.cancelScheduled();
    };
  }, [client, audio]);
  // Release the AudioContext when the app unmounts (it is recreated lazily if needed).
  useEffect(
    () => () => {
      audio.dispose();
    },
    [audio],
  );

  // The server profile is the source of truth for preferences once loaded.
  useEffect(() => {
    if (!authed) return undefined;
    let live = true;
    void api.getProfile().then((r) => {
      if (!live || !r.ok) return;
      dispatch({
        type: 'profile/set',
        profile: { displayName: r.data.displayName, avatarId: r.data.avatarId },
      });
      dispatch({
        type: 'settings/set',
        settings: mergeSettings(DEFAULT_SETTINGS, r.data.settings),
      });
    });
    return () => {
      live = false;
    };
  }, [api, authed]);

  // Apply settings: audio, local cache, document hint for CSS.
  useEffect(() => {
    const { masterMuted, musicVolume, effectsVolume, dialogueVolume } = state.settings;
    audio.setSettings({
      masterMuted,
      masterVolume: readMasterVolume(state.settings),
      musicVolume,
      effectsVolume,
      dialogueVolume,
    });
    saveLocalSettings(state.settings);
  }, [audio, state.settings]);
  // Background music follows the scene (starts after the first gesture; see AudioManager).
  const arenaId = match?.arena.id ?? null;
  const lowHp = match?.players.some((p) => (p?.combat?.health ?? 100) < 30) ?? false;
  const resultOutcome =
    match?.outcome?.kind === 'win' && match.outcome.winnerSlot === match.yourSlot
      ? 'victory'
      : 'defeat';
  useEffect(() => {
    if (screen === 'loading') return;
    audio.setScene(sceneOfScreen(screen), { arenaId, lowHp, outcome: resultOutcome });
  }, [audio, screen, arenaId, lowHp, resultOutcome]);
  useEffect(() => {
    document.documentElement.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
  }, [reducedMotion]);

  // Browsers keep audio locked until a gesture (iOS especially).
  useEffect(() => {
    const unlock = (): void => {
      audio.unlock();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [audio]);

  // Come back from the background / network loss: reconnect and resync, never forfeit.
  useEffect(() => {
    if (!client) return undefined;
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') void client.resync();
    };
    const onOnline = (): void => {
      void client.resync();
    };
    const onOffline = (): void => {
      dispatch({ type: 'connection/changed', status: 'offline' });
    };
    // A bfcache restore (mobile Safari) fires pageshow, not visibilitychange; timers were frozen.
    const onPageShow = (e: PageTransitionEvent): void => {
      if (e.persisted) void client.resync();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('focus', onOnline);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('focus', onOnline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [client]);

  const value: AppContextValue = { state, dispatch, api, audio, client, reducedMotion };
  const clearNotice = useCallback(() => {
    dispatch({ type: 'notice/clear' });
  }, []);

  let body;
  if (screen === 'loading' || (screen !== 'login' && !client)) {
    body = (
      <main className="scene scene--center" aria-busy="true">
        <div className="loader" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <p className="loader__text">{screen === 'loading' ? 'Loading…' : 'Connecting…'}</p>
      </main>
    );
  } else if (screen === 'login') body = <Login />;
  else if (screen === 'battle' && match) body = <Battle view={match} />;
  else if (screen === 'result' && match) body = <Result view={match} />;
  else if (screen === 'select' && match) body = <CharacterSelect view={match} />;
  else if (screen === 'history') body = <History />;
  else if (screen === 'settings') body = <Settings />;
  else body = <Lobby />;
  const inBattle = screen === 'battle' && client !== null && match !== null;

  return (
    <AppContext.Provider value={value}>
      <div className="app" data-screen={screen}>
        {!inBattle && <SceneBackground />}
        {authed && <ConnectionBanner status={state.connection} />}
        {inBattle ? (
          body
        ) : (
          <div className="scene-wrap" key={screen}>
            {body}
          </div>
        )}
        {splash && inBattle && (
          <VsSplash
            left={splash.left}
            right={splash.right}
            reduced={reducedMotion}
            onDone={endSplash}
          />
        )}
        <NoticeToast notice={state.notice} onClear={clearNotice} />
      </div>
    </AppContext.Provider>
  );
}
