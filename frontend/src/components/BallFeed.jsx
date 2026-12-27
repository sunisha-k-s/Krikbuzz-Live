// BallFeed.jsx
// Displays the ball-by-ball timeline with sequence numbers and one-line AI commentary.
import React from 'react';

function getBallLabel(ball) {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return 'Wd';
  if (ball.extraType === 'noball') return 'Nb';
  return String(ball.runsBat);
}

function getBallClass(ball) {
  if (ball.isWicket) return 'badge-wicket';
  if (ball.extraType !== 'none') return 'badge-extra';
  if (ball.runsBat === 6) return 'badge-six';
  if (ball.runsBat === 4) return 'badge-four';
  if (ball.runsBat === 0) return 'badge-dot';
  return 'badge-run';
}

export default function BallFeed({ balls }) {
  // Show newest delivery at the top
  const newestFirst = [...balls].reverse().slice(0, 40);

  if (newestFirst.length === 0) {
    return (
      <div className="card">
        <h3>Ball-by-Ball Commentary</h3>
        <p className="muted">Waiting for the first delivery...</p>
      </div>
    );
  }

  return (
    <div className="card" aria-label="Ball by ball feed">
      <h3>Ball-by-Ball Commentary</h3>
      <ul className="ball-list">
        {newestFirst.map((ball) => (
          <li key={ball.seq} className="ball-row">
            <div className="ball-meta">
              <span className="over-badge">{ball.over - 1}.{ball.ballInOver}</span>
              <span className={`ball-pill ${getBallClass(ball)}`}>{getBallLabel(ball)}</span>
            </div>
            <div className="ball-content">
              <p className="ball-players">
                <strong>{ball.bowler}</strong> to <strong>{ball.batter}</strong>
                <span className="seq-tag">seq #{ball.seq}</span>
              </p>
              <p className="ball-commentary">{ball.commentary || 'Delivery recorded.'}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
