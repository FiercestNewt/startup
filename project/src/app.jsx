import React, { useEffect, useState } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { Login } from './login/login';
import { Play } from './play/play';
import { Scores } from './scores/scores';
import { About } from './about/about';
import { PokemonOfTheDay } from './pokemon';
import { activeGroup, displayName, requestApi } from './api';
import { Avatar, EmptyState } from './ui';
import './app.css';

function Layout({ user, onLogout, children }) {
  const navigate = useNavigate();

  async function logout() {
    await onLogout();
    navigate('/');
  }

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <Link to="/" className="brand">
            <img src="/trophy.png" alt="" width="32" height="32" />
            <span>Grow ur <span className="accent">Stonks</span></span>
          </Link>

          <nav aria-label="Main">
            <menu className="main-nav">
              <li><NavLink to="/" end>Home</NavLink></li>
              <li><NavLink to="/play">Play</NavLink></li>
              <li><NavLink to="/scores">Scores</NavLink></li>
              <li><NavLink to="/about">About</NavLink></li>
            </menu>
          </nav>

          <div className="header-right">
            <PokemonOfTheDay />
            {user && (
              <div className="user-chip">
                <Avatar email={user.email} />
                <span className="user-name">{displayName(user.email)}</span>
                <button type="button" className="btn btn-ghost btn-small" onClick={logout}>Log out</button>
              </div>
            )}
          </div>
        </div>
      </header>

      {children}

      <footer className="site-footer">
        <span>© 2026 Ethan Geslison</span>
        <a href="https://github.com/fiercestnewt/startup">GitHub</a>
      </footer>
    </>
  );
}

function NotFound() {
  return (
    <main className="page page-center">
      <EmptyState icon="🧭" title="Page not found" actions={<Link className="btn btn-primary" to="/">Go home</Link>}>
        That page doesn't exist.
      </EmptyState>
    </main>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    requestApi('/auth/me')
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  async function logout() {
    try {
      await requestApi('/auth/logout', { method: 'DELETE' });
    } catch {
      // Logging out locally is still the right thing to do.
    }
    activeGroup.clear();
    setUser(null);
  }

  return (
    <BrowserRouter>
      <Layout user={user} onLogout={logout}>
        <Routes>
          <Route path="/" element={<Login user={user} setUser={setUser} authChecked={authChecked} />} />
          <Route path="/play" element={<Play user={user} authChecked={authChecked} />} />
          <Route path="/scores" element={<Scores user={user} />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}
