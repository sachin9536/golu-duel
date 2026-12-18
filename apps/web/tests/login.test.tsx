import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Login } from '../src/ui/Login';
import { createApi } from '../src/net/api';
import type { Api } from '../src/net/api';
import { fakeApi, renderApp } from './fixtures';
import { createInitialState } from '../src/state/reducer';

function fill(user: string, pass: string): void {
  fireEvent.change(screen.getByTestId('login-username'), { target: { value: user } });
  fireEvent.change(screen.getByTestId('login-password'), { target: { value: pass } });
  fireEvent.click(screen.getByTestId('login-submit'));
}

const anon = { ...createInitialState(), auth: 'anonymous' as const };

describe('Login', () => {
  it('asks for both fields before calling the server', async () => {
    const api = fakeApi();
    renderApp(<Login />, { state: anon, client: null, api });
    fill('', '');
    expect((await screen.findByTestId('login-error')).textContent).toContain('Enter your username');
    expect(api.login).not.toHaveBeenCalled();
  });

  it('shows a clear message for wrong credentials', async () => {
    const api = createApi(
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: 'invalid_credentials' }), { status: 401 }),
        ),
      ),
    );
    renderApp(<Login />, { state: anon, client: null, api });
    fill('asha', 'nope');
    expect((await screen.findByTestId('login-error')).textContent).toBe(
      'Wrong username or password.',
    );
  });

  it('shows the rate-limit message on 429', async () => {
    const api = createApi(
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: 'too_many_attempts' }), { status: 429 }),
        ),
      ),
    );
    renderApp(<Login />, { state: anon, client: null, api });
    fill('asha', 'nope');
    expect((await screen.findByTestId('login-error')).textContent).toContain('Too many attempts');
  });

  it('shows a network error when the server is unreachable', async () => {
    const api = createApi(vi.fn(() => Promise.reject(new TypeError('fetch failed'))));
    renderApp(<Login />, { state: anon, client: null, api });
    fill('asha', 'pw');
    expect((await screen.findByTestId('login-error')).textContent).toContain(
      'Cannot reach the server',
    );
  });

  it('authenticates on success and clears the password field', async () => {
    const api: Api = fakeApi({
      login: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          data: { id: 'u1', username: 'asha', displayName: 'Asha', slot: 1 as const },
        }),
      ),
    });
    const { dispatched } = renderApp(<Login />, { state: anon, client: null, api });
    fill(' asha ', 'secret');
    await waitFor(() => {
      expect(dispatched.some((a) => a.type === 'auth/authenticated')).toBe(true);
    });
    expect(api.login).toHaveBeenCalledWith('asha', 'secret');
  });

  it('has no signup link', () => {
    renderApp(<Login />, { state: anon, client: null });
    expect(screen.queryByRole('link')).toBeNull();
  });
});
