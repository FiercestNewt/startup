import React from 'react';
import { displayName, formatMoney, formatSigned, toneOf } from '../api';
import { Avatar } from '../ui';

const MEDALS = ['🥇', '🥈', '🥉'];

export function Leaderboard({ entries, you, title = 'Leaderboard', className = '' }) {
  return (
    <aside className={`card leaderboard ${className}`} aria-labelledby="leaderboard-title">
      <h2 id="leaderboard-title">{title}</h2>
      <ol>
        {entries.map((player, index) => (
          <li key={player.email} className={player.email === you ? 'is-you' : ''}>
            <span className="rank" aria-label={`Rank ${index + 1}`}>{MEDALS[index] ?? index + 1}</span>
            <Avatar email={player.email} />
            <span className="player-name">
              {displayName(player.email)}
              {player.email === you && <span className="muted"> (you)</span>}
            </span>
            <span className="player-score">
              <strong>{formatMoney(player.score)}</strong>
              <small className={toneOf(player.change)}>{formatSigned(player.change)}</small>
            </span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
