import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CUSTOM_TAUNT_MAX_LENGTH } from '@golu/shared';
import { Settings } from '../src/ui/settings/Settings';
import { TauntManager, validateTauntText } from '../src/ui/settings/TauntManager';
import { fakeApi, fakeClient, renderApp } from './fixtures';

describe('taunt validation (mirrors CreateTauntSchema)', () => {
  it('accepts normal text and trims it', () => {
    expect(validateTauntText('  Skill issue  ')).toBeNull();
  });
  it('rejects empty, whitespace-only, overlong and control-character text', () => {
    expect(validateTauntText('')).toBe('Taunt cannot be empty');
    expect(validateTauntText('    ')).toBe('Taunt cannot be empty');
    expect(validateTauntText('x'.repeat(CUSTOM_TAUNT_MAX_LENGTH + 1))).toContain(
      `at most ${CUSTOM_TAUNT_MAX_LENGTH}`,
    );
    expect(validateTauntText('bad\u0007text')).toBe('Taunt contains invalid characters');
  });
});

const taunt = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  text: 'Sorry bol do',
  enabled: true,
  createdAt: '2026-01-01T00:00:00Z',
};

describe('TauntManager', () => {
  it('shows validation errors without calling the server', async () => {
    const api = fakeApi();
    renderApp(<TauntManager />, { api });
    fireEvent.click(screen.getByTestId('taunt-add'));
    expect((await screen.findByTestId('taunt-error')).textContent).toBe('Taunt cannot be empty');
    expect(api.createTaunt).not.toHaveBeenCalled();
  });

  it('adds, edits, toggles and deletes taunts', async () => {
    const api = fakeApi({
      listTaunts: vi.fn(() => Promise.resolve({ ok: true as const, data: [taunt] })),
      createTaunt: vi.fn((text: string) =>
        Promise.resolve({
          ok: true as const,
          data: { ...taunt, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', text },
        }),
      ),
      updateTaunt: vi.fn((id: string, patch: { text?: string; enabled?: boolean }) =>
        Promise.resolve({ ok: true as const, data: { ...taunt, id, ...patch } }),
      ),
    });
    renderApp(<TauntManager />, { api });
    await screen.findByTestId(`taunt-item-${taunt.id}`);

    fireEvent.change(screen.getByTestId('taunt-new-input'), {
      target: { value: '  Ab toh gaya tu ' },
    });
    fireEvent.click(screen.getByTestId('taunt-add'));
    await waitFor(() => {
      expect(api.createTaunt).toHaveBeenCalledWith('Ab toh gaya tu');
    });
    await screen.findByText('Ab toh gaya tu');

    fireEvent.click(screen.getByTestId(`taunt-toggle-${taunt.id}`));
    await waitFor(() => {
      expect(api.updateTaunt).toHaveBeenCalledWith(taunt.id, { enabled: false });
    });

    fireEvent.click(screen.getByTestId(`taunt-edit-${taunt.id}`));
    fireEvent.change(screen.getByTestId(`taunt-edit-input-${taunt.id}`), { target: { value: '' } });
    fireEvent.click(screen.getByTestId(`taunt-save-${taunt.id}`));
    expect((await screen.findByTestId('taunt-error')).textContent).toBe('Taunt cannot be empty');
    fireEvent.change(screen.getByTestId(`taunt-edit-input-${taunt.id}`), {
      target: { value: 'New text' },
    });
    fireEvent.click(screen.getByTestId(`taunt-save-${taunt.id}`));
    await waitFor(() => {
      expect(api.updateTaunt).toHaveBeenCalledWith(taunt.id, { text: 'New text' });
    });

    fireEvent.click(screen.getByTestId(`taunt-delete-${taunt.id}`));
    await waitFor(() => {
      expect(api.deleteTaunt).toHaveBeenCalledWith(taunt.id);
    });
    await waitFor(() => {
      expect(screen.queryByTestId(`taunt-item-${taunt.id}`)).toBeNull();
    });
  });

  it('renders HTML-like custom taunts as plain text', async () => {
    const evil = { ...taunt, text: '<b>hi</b><script>boom()</script>' };
    const api = fakeApi({
      listTaunts: vi.fn(() => Promise.resolve({ ok: true as const, data: [evil] })),
    });
    const { container } = renderApp(<TauntManager />, { api });
    await screen.findByText(evil.text);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });

  it('shows a friendly error when the taunt endpoint is missing', async () => {
    const api = fakeApi({
      listTaunts: vi.fn(() =>
        Promise.resolve({
          ok: false as const,
          status: 404,
          error: 'not_found',
          message: 'This feature is not available on the server yet.',
        }),
      ),
    });
    renderApp(<TauntManager />, { api });
    expect((await screen.findByTestId('taunt-load-error')).textContent).toContain('not available');
  });
});

describe('Settings', () => {
  it('applies mute and reduced-motion immediately and saves them to the profile', async () => {
    const profile = { displayName: 'Asha', avatarId: 'star', settings: {} };
    const api = fakeApi({
      patchProfile: vi.fn(() => Promise.resolve({ ok: true as const, data: profile })),
    });
    const { dispatched } = renderApp(<Settings />, { api, client: fakeClient() });
    fireEvent.click(screen.getByTestId('settings-master-mute'));
    fireEvent.click(screen.getByTestId('settings-reduced-motion-on'));
    await waitFor(() => {
      expect(api.patchProfile).toHaveBeenCalledWith({ settings: { masterMuted: true } });
    });
    const changes = dispatched.filter((a) => a.type === 'settings/set');
    expect(changes[0]).toMatchObject({ settings: { masterMuted: true } });
    expect(changes[1]).toMatchObject({ settings: { reducedMotion: 'on' } });
  });

  it('validates the display name length', async () => {
    const api = fakeApi();
    renderApp(<Settings />, { api, client: fakeClient() });
    fireEvent.change(screen.getByTestId('settings-display-name'), { target: { value: '   ' } });
    fireEvent.click(screen.getByTestId('settings-save-name'));
    expect((await screen.findByTestId('settings-name-msg')).textContent).toContain('1–24');
    expect(api.patchProfile).not.toHaveBeenCalled();
  });

  it('defaults vibration on, saves the toggle and notes the iPhone limitation', async () => {
    const profile = { displayName: 'Asha', avatarId: 'star', settings: {} };
    const api = fakeApi({
      patchProfile: vi.fn(() => Promise.resolve({ ok: true as const, data: profile })),
    });
    const { dispatched } = renderApp(<Settings />, { api, client: fakeClient() });
    const box = screen.getByTestId<HTMLInputElement>('settings-vibration');
    expect(box.checked).toBe(true);
    expect(screen.getByTestId('settings-vibration-note').textContent).toContain('iPhone');
    fireEvent.click(box);
    await waitFor(() => {
      expect(api.patchProfile).toHaveBeenCalledWith({ settings: { vibration: false } });
    });
    expect(dispatched.find((a) => a.type === 'settings/set')).toMatchObject({
      settings: { vibration: false },
    });
  });
});
