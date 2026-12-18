import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { AudioManager } from '../src/audio/audioManager';
import type { AppAction } from '../src/state/reducer';
import { VS_SPLASH_MS } from '../src/ui/VsSplash';
import { fakeApi, fakeClient, makeLobby, makeView } from './fixtures';

vi.mock('../src/game/phaserArena', () => ({
  createArenaController: () => Promise.reject(new Error('no webgl in tests')),
}));

const audio = new AudioManager({ createContext: () => null });

describe('App shell', () => {
  it('shows the login screen (no signup link) when there is no session', async () => {
    const api = fakeApi();
    render(<App services={{ api, audio, createClient: () => fakeClient() }} />);
    await waitFor(() => {
      expect(screen.getByTestId('login-screen')).toBeTruthy();
    });
    expect(screen.getByRole('heading', { name: /Golu Duel/ })).toBeTruthy();
    expect(screen.queryByText(/sign ?up|register|create account/i)).toBeNull();
  });

  it('shows the lobby after a session is found and routes to battle when the server says so', async () => {
    const api = fakeApi({
      me: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          data: { id: 'user-1', username: 'asha', displayName: 'Asha', slot: 1 as const },
        }),
      ),
    });
    let dispatch: ((a: AppAction) => void) | null = null;
    const client = fakeClient();
    render(
      <App
        services={{
          api,
          audio,
          createClient: (deps) => {
            dispatch = deps.dispatch;
            return client;
          },
        }}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId('lobby-screen')).toBeTruthy();
    });
    expect(client.connect).toHaveBeenCalled();
    act(() => {
      dispatch?.({ type: 'snapshot', snapshot: { lobby: makeLobby(), match: makeView() } });
    });
    await waitFor(() => {
      expect(screen.getByTestId('battle-screen')).toBeTruthy();
    });
    // Resuming straight into a battle (refresh/reconnect) never replays the VS intro.
    expect(screen.queryByTestId('vs-splash')).toBeNull();
    // Connection banner is hidden while connected and shown when the socket drops.
    expect(screen.queryByTestId('connection-banner')).toBeNull();
    act(() => {
      dispatch?.({ type: 'connection/changed', status: 'reconnecting' });
    });
    expect(screen.getByTestId('connection-banner').getAttribute('data-status')).toBe(
      'reconnecting',
    );
  });

  it('plays the VS splash once when the match goes from character select to battle', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const api = fakeApi({
        me: vi.fn(() =>
          Promise.resolve({
            ok: true as const,
            data: { id: 'user-1', username: 'asha', displayName: 'Asha', slot: 1 as const },
          }),
        ),
      });
      let dispatch: ((a: AppAction) => void) | null = null;
      render(
        <App
          services={{
            api,
            audio,
            createClient: (deps) => {
              dispatch = deps.dispatch;
              return fakeClient();
            },
          }}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId('lobby-screen')).toBeTruthy();
      });
      act(() => {
        dispatch?.({
          type: 'snapshot',
          snapshot: { lobby: makeLobby(), match: makeView({ status: 'setup', phase: 'setup' }) },
        });
      });
      await waitFor(() => {
        expect(screen.getByTestId('select-screen')).toBeTruthy();
      });
      expect(screen.queryByTestId('vs-splash')).toBeNull();
      act(() => {
        dispatch?.({ type: 'snapshot', snapshot: { lobby: makeLobby(), match: makeView() } });
      });
      // The battle test ids are there at the same time as the splash, so nothing waits on it.
      await waitFor(() => {
        expect(screen.getByTestId('battle-screen')).toBeTruthy();
      });
      expect(screen.getByTestId('vs-splash')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(VS_SPLASH_MS + 100);
      });
      expect(screen.queryByTestId('vs-splash')).toBeNull();
      expect(screen.getByTestId('battle-screen')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});
