import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { CAT_SKINS, CAT_SKIN_DISPLAY } from '@golu/shared';
import { useApp, useClient } from '../../app/context';
import { AVATARS } from '../../lib/avatars';
import type { SettingsPatch } from '../../net/api';
import { mergeSettings, type ReducedMotionPref } from '../../state/settings';
import { playUi } from '../../lib/sfx';
import { Avatar } from '../common/Avatar';
import { Frame } from '../common/Frame';
import { GameButton } from '../common/GameButton';
import { Icon } from '../common/Icon';
import { TauntManager } from './TauntManager';
import { vibrate, vibrationSupported } from './vibration';

const MOTION_LABEL: Record<ReducedMotionPref, string> = {
  system: 'Auto',
  on: 'Calm',
  off: 'Full',
};

export function Settings() {
  const { state, dispatch, api, audio } = useApp();
  const client = useClient();
  const user = state.user;
  const [name, setName] = useState(state.profile?.displayName ?? user?.displayName ?? '');
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [avatarMsg, setAvatarMsg] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPatch = useRef<SettingsPatch>({});

  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  });
  // Leaving the screen must not drop a debounced change: send it immediately.
  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const patch = pendingPatch.current;
      if (Object.keys(patch).length > 0) {
        pendingPatch.current = {};
        void apiRef.current.patchProfile({ settings: patch });
      }
    },
    [],
  );

  if (!user) return null;
  const s = state.settings;
  const avatarId = state.profile?.avatarId ?? 'star';

  const flush = async (): Promise<void> => {
    const patch = pendingPatch.current;
    pendingPatch.current = {};
    const r = await api.patchProfile({ settings: patch });
    setSaveMsg(r.ok ? 'Saved' : `Not saved to your account: ${r.message}`);
  };

  const changeSettings = (patch: SettingsPatch, debounce = false): void => {
    audio.unlock();
    dispatch({ type: 'settings/set', settings: mergeSettings(s, patch) });
    pendingPatch.current = { ...pendingPatch.current, ...patch };
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (debounce) {
      saveTimer.current = setTimeout(() => {
        void flush();
      }, 500);
    } else void flush();
  };

  const saveName = async (): Promise<void> => {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 24) {
      setNameMsg({ ok: false, text: 'Display name must be 1–24 characters.' });
      return;
    }
    const r = await api.patchProfile({ displayName: trimmed });
    if (r.ok) {
      setNameMsg({ ok: true, text: 'Display name saved.' });
      dispatch({
        type: 'profile/set',
        profile: { displayName: r.data.displayName, avatarId: r.data.avatarId },
      });
      dispatch({ type: 'auth/authenticated', user: { ...user, displayName: r.data.displayName } });
    } else setNameMsg({ ok: false, text: r.message });
  };

  const pickAvatar = async (id: string): Promise<void> => {
    setAvatarMsg(null);
    const r = await api.patchProfile({ avatarId: id });
    if (r.ok)
      dispatch({
        type: 'profile/set',
        profile: { displayName: r.data.displayName, avatarId: r.data.avatarId },
      });
    else setAvatarMsg(r.message);
  };

  const logout = async (): Promise<void> => {
    const r = await api.logout();
    // 401 means the session is already gone. Any other failure leaves the cookie valid, so do not
    // pretend to be signed out (matters on a shared device).
    if (!r.ok && r.status !== 401) {
      dispatch({
        type: 'notice/set',
        kind: 'error',
        text: 'Could not sign out. Check your connection and try again.',
      });
      return;
    }
    client.disconnect();
    dispatch({ type: 'auth/logout' });
  };

  return (
    <main className="scene settings" data-testid="settings-screen">
      <header className="scene__head">
        <GameButton
          variant="secondary"
          className="btn--round"
          aria-label="Back to the lobby"
          data-testid="nav-back"
          onClick={() => {
            dispatch({ type: 'nav/set', nav: 'main' });
          }}
        >
          <Icon name="back" size={26} />
        </GameButton>
        <h1 className="scene__title">Spellbook</h1>
      </header>

      <Frame title="Profile" label="Profile" tone="arcane">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void saveName();
          }}
          noValidate
        >
          <label className="field">
            <span>Display name</span>
            <input
              data-testid="settings-display-name"
              value={name}
              maxLength={24}
              onChange={(e) => {
                setName(e.target.value);
                setNameMsg(null);
              }}
            />
          </label>
          <GameButton type="submit" data-testid="settings-save-name">
            Save name
          </GameButton>
          {nameMsg && (
            <p
              className={nameMsg.ok ? 'muted' : 'form-error'}
              role={nameMsg.ok ? 'status' : 'alert'}
              data-testid="settings-name-msg"
            >
              {nameMsg.text}
            </p>
          )}
        </form>
        <fieldset className="avatars">
          <legend>Avatar</legend>
          {AVATARS.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`avatar-btn ${avatarId === a.id ? 'is-selected' : ''}`}
              aria-pressed={avatarId === a.id}
              aria-label={a.label}
              data-testid={`avatar-${a.id}`}
              onClick={() => {
                playUi(audio, 'ui_pop');
                void pickAvatar(a.id);
              }}
            >
              <Avatar id={a.id} size={36} />
            </button>
          ))}
        </fieldset>
        {avatarMsg !== null && (
          <p className="form-error" role="alert">
            {avatarMsg}
          </p>
        )}
      </Frame>

      <Frame title="Motion & sound" label="Motion and sound" tone="arcane">
        <div className="field">
          <span id="motion-label">Animations</span>
          <div
            className="segmented"
            role="radiogroup"
            aria-labelledby="motion-label"
            data-testid="settings-reduced-motion"
            data-value={s.reducedMotion}
          >
            {(['system', 'on', 'off'] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={s.reducedMotion === v}
                className={`segmented__opt${s.reducedMotion === v ? ' is-on' : ''}`}
                data-testid={`settings-reduced-motion-${v}`}
                onClick={() => {
                  playUi(audio, 'ui_click');
                  changeSettings({ reducedMotion: v });
                }}
              >
                {MOTION_LABEL[v]}
              </button>
            ))}
          </div>
        </div>
        <label className="check check--big toggle toggle--sound">
          <input
            type="checkbox"
            data-testid="settings-master-mute"
            checked={s.masterMuted}
            onChange={(e) => {
              changeSettings({ masterMuted: e.target.checked });
            }}
          />
          <span className="check__lever" aria-hidden="true" />
          <span className="toggle__text">
            Sound
            <b className={`toggle__state${s.masterMuted ? ' is-off' : ''}`}>
              {s.masterMuted ? 'OFF' : 'ON'}
            </b>
          </span>
        </label>
        <label className="field">
          <span>Master volume: {Math.round(s.masterVolume * 100)}%</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            data-testid="settings-master-volume"
            value={Math.round(s.masterVolume * 100)}
            style={fill(s.masterVolume)}
            onChange={(e) => {
              changeSettings({ masterVolume: Number(e.target.value) / 100 }, true);
            }}
          />
        </label>
        <label className="field">
          <span>Music volume: {Math.round(s.musicVolume * 100)}%</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            data-testid="settings-music-volume"
            value={Math.round(s.musicVolume * 100)}
            style={fill(s.musicVolume)}
            onChange={(e) => {
              changeSettings({ musicVolume: Number(e.target.value) / 100 }, true);
            }}
          />
        </label>
        <label className="field">
          <span>Effects volume: {Math.round(s.effectsVolume * 100)}%</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            data-testid="settings-effects-volume"
            value={Math.round(s.effectsVolume * 100)}
            style={fill(s.effectsVolume)}
            onChange={(e) => {
              changeSettings({ effectsVolume: Number(e.target.value) / 100 }, true);
            }}
          />
        </label>
        <label className="field">
          <span>Dialogue volume: {Math.round(s.dialogueVolume * 100)}%</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            data-testid="settings-dialogue-volume"
            value={Math.round(s.dialogueVolume * 100)}
            style={fill(s.dialogueVolume)}
            onChange={(e) => {
              changeSettings({ dialogueVolume: Number(e.target.value) / 100 }, true);
            }}
          />
        </label>
        <label className="check check--big toggle toggle--sound">
          <input
            type="checkbox"
            data-testid="settings-vibration"
            checked={s.vibration}
            onChange={(e) => {
              changeSettings({ vibration: e.target.checked });
              vibrate(e.target.checked, 40);
            }}
          />
          <span className="check__lever" aria-hidden="true" />
          <span className="toggle__text">
            Vibration
            <b className={`toggle__state${s.vibration ? '' : ' is-off'}`}>
              {s.vibration ? 'ON' : 'OFF'}
            </b>
          </span>
        </label>
        <p className="muted" data-testid="settings-vibration-note">
          Buzzes on big hits.{' '}
          {vibrationSupported()
            ? 'Works on Android phones.'
            : 'This device does not support vibration. iPhone Safari never does; Android Chrome does.'}
        </p>
        <p className="muted">
          Dialogue text always appears on screen, even when sound is muted or no voice clips are
          installed.
        </p>
        {saveMsg !== null && (
          <p className="muted" role="status" data-testid="settings-save-msg">
            {saveMsg}
          </p>
        )}
      </Frame>

      <Frame title="Cat companion" label="Cat companion" tone="arcane">
        <div className="field">
          <span id="catskin-label">Savita Billi's look</span>
          <div
            className="catskins"
            role="radiogroup"
            aria-labelledby="catskin-label"
            data-testid="settings-cat-skin"
            data-value={s.catSkin}
          >
            {CAT_SKINS.map((id) => {
              const d = CAT_SKIN_DISPLAY[id];
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={s.catSkin === id}
                  aria-label={d.name}
                  className={`catskin${s.catSkin === id ? ' is-on' : ''}`}
                  style={{ ['--skin' as string]: d.color }}
                  data-testid={`cat-skin-${id}`}
                  onClick={() => {
                    playUi(audio, 'ui_pop');
                    changeSettings({ catSkin: id });
                  }}
                >
                  <span className="catskin__cat" aria-hidden="true">
                    <i className="catskin__ear catskin__ear--l" />
                    <i className="catskin__ear catskin__ear--r" />
                    <i className="catskin__face" />
                  </span>
                  <span className="catskin__name">{d.name.replace(' Savita Billi', '')}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Frame>

      <TauntManager />

      <GameButton
        variant="danger"
        block
        size="lg"
        data-testid="settings-logout"
        onClick={() => {
          void logout();
        }}
      >
        <Icon name="door" size={24} /> Log out
      </GameButton>
    </main>
  );
}

type FillStyle = CSSProperties & { '--fill': string };
/** Filled-track proportion for the gem sliders (purely visual). */
function fill(v: number): FillStyle {
  return { '--fill': `${Math.round(v * 100)}%` };
}
