import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DotField from './DotField';
import { activeGroup, displayName, requestApi } from '../api';
import { useLiveSocket, useToast } from '../hooks';
import { Avatar, Spinner, Toast } from '../ui';

function AuthPanel({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isLogin = mode === 'login';

  async function authenticate(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await requestApi(isLogin ? '/auth/login' : '/auth/create', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onAuthenticated(user);
    } catch (requestError) {
      setError(requestError.message);
      setBusy(false);
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
  }

  return (
    <div className="auth-layout">
      <section className="hero">
        <p className="eyebrow">Multiplayer stock market game</p>
        <h1>Grow ur <span className="accent">Stonks</span></h1>
        <p className="tagline">
          A 20-second market showdown. Buy low, sell high, and finish with the biggest portfolio.
        </p>
        <ol className="how-it-works">
          <li><strong>$1,000</strong> to start</li>
          <li><strong>4 stocks</strong> moving every second</li>
          <li><strong>20 seconds</strong> to beat your friends</li>
        </ol>
      </section>

      <form className="card auth-card" onSubmit={authenticate}>
        <div className="tabs" role="tablist" aria-label="Account">
          <button type="button" role="tab" aria-selected={isLogin} className="tab" onClick={() => switchMode('login')}>
            Log in
          </button>
          <button type="button" role="tab" aria-selected={!isLogin} className="tab" onClick={() => switchMode('create')}>
            Create account
          </button>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}

        <label htmlFor="email">Email</label>
        <input
          id="email"
          className="input"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        <label htmlFor="password">Password</label>
        <input
          id="password"
          className="input"
          type="password"
          autoComplete={isLogin ? 'current-password' : 'new-password'}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'One moment…' : isLogin ? 'Log in' : 'Create account'}
        </button>
      </form>
    </div>
  );
}

function GroupCard({ group, user, busy, onStart, onLeave, onRejoin, onCopy }) {
  const isHost = group.host === user.email;
  const started = group.status === 'started';

  return (
    <section className="card group-card">
      <p className="eyebrow">{started ? 'Game in progress' : 'Group lobby'}</p>
      <h1>{group.name}</h1>

      <div className="code-box">
        <div>
          <span className="code-label">Invite code</span>
          <strong className="join-code">{group.code}</strong>
        </div>
        <button type="button" className="btn btn-ghost btn-small" onClick={onCopy}>Copy</button>
      </div>

      <h2 className="section-label">Players · {group.players.length}</h2>
      <ul className="player-list">
        {group.players.map((player) => (
          <li key={player}>
            <Avatar email={player} />
            <span className="player-name">{displayName(player)}</span>
            {player === group.host && <span className="badge">Host</span>}
            {player === user.email && <span className="badge badge-you">You</span>}
          </li>
        ))}
      </ul>

      <div className="group-actions">
        {started ? (
          <button type="button" className="btn btn-primary btn-block" onClick={onRejoin}>Rejoin game</button>
        ) : isHost ? (
          <>
            <button type="button" className="btn btn-primary btn-block" onClick={onStart} disabled={busy}>
              {busy ? 'Starting…' : 'Start game'}
            </button>
            <p className="hint">Everyone in the lobby jumps in together. Players can still join until you start.</p>
          </>
        ) : (
          <p className="waiting"><span className="pulse-dot" aria-hidden="true" />Waiting for {displayName(group.host)} to start…</p>
        )}
        <button type="button" className="btn btn-ghost btn-block" onClick={onLeave} disabled={busy}>
          {started ? 'Back to lobby' : isHost ? 'Close group' : 'Leave group'}
        </button>
      </div>
    </section>
  );
}

function GroupLobby({ user }) {
  const navigate = useNavigate();
  const [group, setGroup] = useState(null);
  const [restoring, setRestoring] = useState(true);
  const [groupName, setGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, showToast] = useToast();
  const lastStatus = useRef(null);

  // Come back to the lobby you were in after a refresh.
  useEffect(() => {
    const code = activeGroup.get();
    if (!code) {
      setRestoring(false);
      return;
    }
    requestApi(`/groups/${code}`)
      .then((savedGroup) => {
        if (savedGroup.status === 'finished' || !savedGroup.players.includes(user.email)) {
          activeGroup.clear();
        } else {
          setGroup(savedGroup);
        }
      })
      .catch(() => activeGroup.clear())
      .finally(() => setRestoring(false));
  }, [user.email]);

  // Live lobby updates: players joining or leaving, and the host starting.
  useLiveSocket(group ? { type: 'subscribe-group', code: group.code } : null, (message) => {
    if (message.type === 'state') {
      setGroup(message.group);
    } else if (message.type === 'closed') {
      activeGroup.clear();
      setGroup(null);
      showToast(message.msg, 'error');
    }
  });

  // Jump into the game when the host starts it.
  useEffect(() => {
    if (lastStatus.current === 'lobby' && group?.status === 'started') {
      navigate('/play');
    }
    lastStatus.current = group?.status ?? null;
  }, [group?.status, navigate]);

  async function run(action) {
    setBusy(true);
    try {
      await action();
    } catch (requestError) {
      showToast(requestError.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  function enterGroup(nextGroup) {
    activeGroup.set(nextGroup.code);
    setGroup(nextGroup);
  }

  const createGroup = (event) => {
    event.preventDefault();
    return run(async () => {
      enterGroup(await requestApi('/groups', { method: 'POST', body: JSON.stringify({ name: groupName }) }));
    });
  };

  const joinGroup = (event) => {
    event.preventDefault();
    return run(async () => {
      enterGroup(await requestApi(`/groups/${joinCode}/join`, { method: 'POST', body: '{}' }));
    });
  };

  const playSolo = () => run(async () => {
    const soloGroup = await requestApi('/games/solo', { method: 'POST', body: '{}' });
    activeGroup.set(soloGroup.code);
    navigate('/play');
  });

  const startGame = () => run(async () => {
    await requestApi(`/groups/${group.code}/start`, { method: 'POST', body: '{}' });
    navigate('/play');
  });

  const leaveGroup = () => run(async () => {
    if (group.status === 'lobby') {
      await requestApi(`/groups/${group.code}/leave`, { method: 'DELETE' });
    }
    activeGroup.clear();
    setGroup(null);
  });

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(group.code);
      showToast('Invite code copied');
    } catch {
      showToast(`Your code is ${group.code}`);
    }
  }

  if (restoring) return <Spinner label="Loading your lobby…" />;

  return (
    <div className="lobby">
      {group ? (
        <GroupCard
          group={group}
          user={user}
          busy={busy}
          onStart={startGame}
          onLeave={leaveGroup}
          onRejoin={() => navigate('/play')}
          onCopy={copyCode}
        />
      ) : (
        <>
          <header className="lobby-header">
            <h1>Ready to trade, <span className="accent">{displayName(user.email)}</span>?</h1>
            <p className="muted">Play a quick solo round or challenge your friends.</p>
          </header>

          <div className="lobby-grid">
            <section className="card lobby-option lobby-option-featured">
              <div className="option-icon" aria-hidden="true">⚡</div>
              <h2>Play solo</h2>
              <p className="muted">Jump straight into a 20-second round and chase a high score.</p>
              <button type="button" className="btn btn-primary btn-block" onClick={playSolo} disabled={busy}>
                Start solo game
              </button>
            </section>

            <form className="card lobby-option" onSubmit={createGroup}>
              <div className="option-icon" aria-hidden="true">👥</div>
              <h2>Create a group</h2>
              <label htmlFor="group-name">Group name</label>
              <input
                id="group-name"
                className="input"
                placeholder="Friday traders"
                value={groupName}
                onChange={(event) => setGroupName(event.target.value)}
                required
                maxLength={50}
              />
              <button type="submit" className="btn btn-secondary btn-block" disabled={busy}>Create group</button>
            </form>

            <form className="card lobby-option" onSubmit={joinGroup}>
              <div className="option-icon" aria-hidden="true">🔑</div>
              <h2>Join a group</h2>
              <label htmlFor="join-code">Invite code</label>
              <input
                id="join-code"
                className="input code-input"
                placeholder="ABCDEF"
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                required
                minLength={6}
                maxLength={6}
                autoComplete="off"
                spellCheck="false"
              />
              <button type="submit" className="btn btn-secondary btn-block" disabled={busy}>Join group</button>
            </form>
          </div>
        </>
      )}
      <Toast toast={toast} />
    </div>
  );
}

export function Login({ user, setUser, authChecked }) {
  return (
    <main className="home-main">
      <div className="dot-field-background" aria-hidden="true">
        <DotField
          gradientFrom="#22c55e"
          gradientTo="#38bdf8"
          dotRadius={1.5}
          dotSpacing={14}
          cursorRadius={240}
          bulgeStrength={0.6}
          glowRadius={160}
          glowColor="#bbf7d0"
          gradientAngle={135}
          glowIntensity={0.7}
          baseOpacity={0.35}
          speed={1}
          interactive
          intro
          lightMode={false}
        />
      </div>

      <div className="home-content">
        {!authChecked ? (
          <Spinner />
        ) : user ? (
          <GroupLobby user={user} />
        ) : (
          <AuthPanel onAuthenticated={setUser} />
        )}
      </div>
    </main>
  );
}
