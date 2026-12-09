import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { displayName, formatMoney, formatSigned, requestApi, toneOf } from '../api';
import { useLiveSocket } from '../hooks';
import { EmptyState, Spinner } from '../ui';

const MEDALS = ['🥇', '🥈', '🥉'];

export function Scores({ user }) {
  const [scores, setScores] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    requestApi('/scores')
      .then(setScores)
      .catch((requestError) => setError(requestError.message));
  }, []);

  // New scores arrive over the WebSocket the moment any game ends.
  const connection = useLiveSocket({ type: 'subscribe-scores' }, (message) => {
    if (message.type === 'scores') {
      setScores(message.scores);
      setError('');
    }
  });

  const myName = user ? displayName(user.email) : null;

  let content;
  if (scores === null && error) {
    content = <EmptyState icon="⚠️" title="Couldn't load scores">{error}</EmptyState>;
  } else if (scores === null) {
    content = <Spinner label="Loading scores…" />;
  } else if (scores.length === 0) {
    content = (
      <EmptyState icon="🏁" title="No scores yet" actions={<Link className="btn btn-primary" to="/">Play a round</Link>}>
        Finish a game to claim the top spot.
      </EmptyState>
    );
  } else {
    content = (
      <div className="card table-card">
        <table className="scores-table">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Player</th>
              <th scope="col" className="numeric">Final value</th>
              <th scope="col" className="numeric">Profit</th>
              <th scope="col" className="hide-small">Mode</th>
              <th scope="col" className="hide-small">Date</th>
            </tr>
          </thead>
          <tbody>
            {scores.map((entry, index) => (
              <tr key={entry.id} className={entry.name === myName ? 'is-you' : ''}>
                <td className="rank">{MEDALS[index] ?? index + 1}</td>
                <td>{entry.name}</td>
                <td className="numeric"><strong>{formatMoney(entry.score)}</strong></td>
                <td className={`numeric ${toneOf(entry.change)}`}>{formatSigned(entry.change)}</td>
                <td className="hide-small"><span className="badge">{entry.solo ? 'Solo' : 'Group'}</span></td>
                <td className="hide-small muted">{new Date(entry.date).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <main className="page">
      <header className="page-header">
        <h1>High scores</h1>
        <p className="muted">
          The ten best final portfolios of all time.{' '}
          <span className={`live-indicator ${connection === 'open' ? 'is-live' : ''}`}>
            <span className="pulse-dot" aria-hidden="true" />
            {connection === 'open' ? 'Live' : 'Connecting'}
          </span>
        </p>
      </header>
      {content}
    </main>
  );
}
