import { useState, type SyntheticEvent } from 'react';
import { APP_NAME } from '@golu/shared';
import { useApp } from '../app/context';
import { CharacterArt } from './common/CharacterArt';
import { Frame } from './common/Frame';
import { GameButton } from './common/GameButton';

export function Login() {
  const { api, dispatch, audio } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: SyntheticEvent): Promise<void> => {
    e.preventDefault();
    if (busy) return;
    audio.unlock();
    if (username.trim() === '' || password === '') {
      setError('Enter your username and password.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await api.login(username.trim(), password);
    setBusy(false);
    if (res.ok) {
      setPassword('');
      dispatch({ type: 'auth/authenticated', user: res.data });
    } else {
      setError(res.message);
    }
  };

  return (
    <main className="scene scene--login" data-testid="login-screen">
      <div className="login__wizard login__wizard--left" aria-hidden="true">
        <CharacterArt id="pyromancer" size={170} idle />
      </div>
      <div className="login__wizard login__wizard--right" aria-hidden="true">
        <CharacterArt id="frost_witch" size={170} facing="left" idle />
      </div>
      <div className="login__stack">
        <header className="logo">
          <Emblem />
          <h1 className="logo__text" data-text={APP_NAME}>
            {APP_NAME}
          </h1>
          <p className="logo__tag">A private duel for two</p>
        </header>
        <Frame className="login__plaque" tone="gold">
          <form
            onSubmit={(e) => {
              void submit(e);
            }}
            noValidate
          >
            <label className="field">
              <span>Username</span>
              <input
                data-testid="login-username"
                name="username"
                placeholder="Your wizard name"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                }}
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                data-testid="login-password"
                name="password"
                placeholder="Secret word"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
              />
            </label>
            {error !== null && (
              <p className="form-error" role="alert" data-testid="login-error">
                {error}
              </p>
            )}
            <GameButton
              type="submit"
              size="xl"
              block
              pulse
              shine
              data-testid="login-submit"
              disabled={busy}
            >
              {busy ? 'Opening the gate…' : 'Enter the Arena'}
            </GameButton>
          </form>
        </Frame>
      </div>
    </main>
  );
}

/** Crossed staffs with a gem, ringed by orbiting sparks. */
function Emblem() {
  return (
    <div className="emblem" aria-hidden="true">
      <div className="emblem__orbit">
        <i />
        <i />
        <i />
        <i />
      </div>
      <svg viewBox="-60 -60 120 120" width="100%" height="100%">
        <defs>
          <radialGradient id="emb-gem" cx="0.35" cy="0.3">
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.35" stopColor="#8ff0ff" />
            <stop offset="1" stopColor="#2a6fd8" />
          </radialGradient>
        </defs>
        <circle r="52" fill="#1a0a33" stroke="#ffc93c" strokeWidth="5" />
        <circle r="44" fill="none" stroke="#e08a00" strokeWidth="2" />
        <g strokeLinecap="round">
          <line x1="-36" y1="38" x2="30" y2="-34" stroke="#3a1c08" strokeWidth="11" />
          <line x1="36" y1="38" x2="-30" y2="-34" stroke="#3a1c08" strokeWidth="11" />
          <line x1="-36" y1="38" x2="30" y2="-34" stroke="#c98a48" strokeWidth="6" />
          <line x1="36" y1="38" x2="-30" y2="-34" stroke="#c98a48" strokeWidth="6" />
        </g>
        <circle cx="-31" cy="-36" r="9" fill="#ff7a2f" stroke="#3a1c08" strokeWidth="3" />
        <circle cx="31" cy="-36" r="9" fill="#5fe3ff" stroke="#3a1c08" strokeWidth="3" />
        <path
          d="M0 -14 L12 0 L0 16 L-12 0 Z"
          fill="url(#emb-gem)"
          stroke="#ffc93c"
          strokeWidth="3"
        />
      </svg>
    </div>
  );
}
