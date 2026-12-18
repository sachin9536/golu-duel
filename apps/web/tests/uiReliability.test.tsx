import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from '../src/ui/common/Dialog';
import { StatusChips } from '../src/ui/common/StatusChips';
import { DialogueBubbles } from '../src/ui/battle/DialogueBubbles';
import { Lobby } from '../src/ui/Lobby';
import { Settings } from '../src/ui/settings/Settings';
import type { Bubble } from '../src/state/reducer';
import { fakeApi, fakeClient, renderApp } from './fixtures';

const FAILED = { ok: false as const, status: 503, error: 'down', message: 'down' };

describe('logout', () => {
  it.each([
    ['lobby', <Lobby key="l" />, 'logout'],
    ['settings', <Settings key="s" />, 'settings-logout'],
  ])('stays signed in and tells the user when the request fails (%s)', async (_n, ui, testId) => {
    const api = fakeApi({ logout: vi.fn(() => Promise.resolve(FAILED)) });
    const client = fakeClient();
    const { dispatched } = renderApp(ui, { api, client });
    fireEvent.click(screen.getByTestId(testId));
    await waitFor(() => {
      expect(dispatched.some((a) => a.type === 'notice/set')).toBe(true);
    });
    expect(client.disconnect).not.toHaveBeenCalled();
    expect(dispatched.some((a) => a.type === 'auth/logout')).toBe(false);
  });

  it('signs out when the session is already gone (401)', async () => {
    const api = fakeApi({
      logout: vi.fn(() => Promise.resolve({ ...FAILED, status: 401, error: 'unauthenticated' })),
    });
    const client = fakeClient();
    const { dispatched } = renderApp(<Lobby />, { api, client });
    fireEvent.click(screen.getByTestId('logout'));
    await waitFor(() => {
      expect(dispatched.some((a) => a.type === 'auth/logout')).toBe(true);
    });
    expect(client.disconnect).toHaveBeenCalled();
  });
});

describe('Settings', () => {
  it('sends a debounced change immediately when leaving the screen', () => {
    const api = fakeApi();
    const { unmount } = renderApp(<Settings />, { api });
    fireEvent.change(screen.getByTestId('settings-effects-volume'), { target: { value: '35' } });
    expect(api.patchProfile).not.toHaveBeenCalled();
    unmount();
    expect(api.patchProfile).toHaveBeenCalledWith({ settings: { effectsVolume: 0.35 } });
  });
});

describe('Dialog', () => {
  function Host({ onRender }: { onRender: () => void }) {
    const [n, setN] = useState(0);
    onRender();
    return (
      <div>
        <button
          type="button"
          data-testid="outside"
          onClick={() => {
            setN(n + 1);
          }}
        >
          outside {n}
        </button>
        <Dialog
          title="T"
          onClose={() => {
            setN(0);
          }}
        >
          <button type="button" data-testid="a">
            a
          </button>
          <button type="button" data-testid="b">
            b
          </button>
        </Dialog>
      </div>
    );
  }

  it('keeps focus on re-render and traps Tab inside the dialog', () => {
    render(<Host onRender={() => undefined} />);
    const a = screen.getByTestId('a');
    const b = screen.getByTestId('b');
    expect(document.activeElement).toBe(a);
    b.focus();
    // Parent re-render (new inline onClose) must not steal focus back to the first button.
    act(() => {
      screen.getByTestId('outside').click();
    });
    expect(document.activeElement).toBe(b);
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(a);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(b);
  });
});

describe('DialogueBubbles timers', () => {
  it('does not restart older bubbles timers when a new bubble arrives', () => {
    vi.useFakeTimers();
    const onExpire = vi.fn();
    const mk = (id: number): Bubble => ({
      id,
      key: `k${id}`,
      slot: 1,
      text: `t${id}`,
      kind: 'dialogue',
      round: 1,
    });
    const { rerender } = render(
      <DialogueBubbles bubbles={[mk(1)]} mySlot={1} onExpire={onExpire} />,
    );
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    rerender(<DialogueBubbles bubbles={[mk(1), mk(2)]} mySlot={1} onExpire={onExpire} />);
    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(onExpire).toHaveBeenCalledWith(1);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(onExpire).toHaveBeenCalledWith(2);
    vi.useRealTimers();
  });
});

describe('StatusChips', () => {
  it('exposes the description without hover and toggles it on tap', () => {
    render(<StatusChips slot={1} statuses={[{ id: 'frozen', duration: 1 } as never]} />);
    const btn = screen.getByRole('button', { name: /Frozen:/ });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('status-1-frozen').className).toContain('chip--open');
  });
});
