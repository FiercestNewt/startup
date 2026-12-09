import React from 'react';
import { displayName } from './api';

export function Toast({ toast }) {
  return (
    <div className="toast-region" aria-live="polite" role="status">
      {toast && (
        <div key={toast.id} className={`toast toast-${toast.tone}`}>
          {toast.text}
        </div>
      )}
    </div>
  );
}

export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="spinner-wrap" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ icon = '📈', title, children, actions }) {
  return (
    <section className="card empty-state">
      <div className="empty-icon" aria-hidden="true">{icon}</div>
      <h1>{title}</h1>
      {children && <p className="muted">{children}</p>}
      {actions && <div className="button-row">{actions}</div>}
    </section>
  );
}

export function Avatar({ email }) {
  const name = displayName(email);
  // Pick a stable color for each player.
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return (
    <span className="avatar" style={{ '--avatar-hue': hash }} aria-hidden="true">
      {name.charAt(0).toUpperCase() || '?'}
    </span>
  );
}
