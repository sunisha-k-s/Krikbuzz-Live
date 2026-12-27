// Scoreboard.jsx
// Shows the live score, wickets, overs, run rate, recent balls, and mini batting summary.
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

export default function Scoreboard({ scorecard, balls, wsStatus, isAdmin, onSimulate, simError }) {
  if (!scorecard) {
    return (
      <section className="card" aria-live="polite">
        <p className="muted">Loading live scoreboard...</p>
      </section>
    );
  }

  const recentBalls = balls.slice(-6);

  return (
    <section className="card scoreboard" aria-label="Live Match Scoreboard">
      <div className="score-top-row">
        <span className="live-pill" role="status">
          <span className={`dot ${wsStatus === 'connected' ? 'dot-live' : 'dot-warn'}`} />
          {wsStatus === 'connected' ? 'LIVE' : wsStatus === 'reconnecting' ? 'RECONNECTING...' : 'CONNECTING...'}
        </span>
        <span className="innings-label">Innings {scorecard.currentInnings} · T5 Demo</span>
      </div>

      <div className="score-main">
        <div>
          <h2 className="team-name">{scorecard.battingTeam} vs {scorecard.bowlingTeam}</h2>
          <p className="big-score" aria-live="polite">
            {scorecard.runs}/{scorecard.wickets}
            <span className="overs-text"> ({scorecard.overs} ov)</span>
          </p>
        </div>
        <div className="stats-right">
          <div><span className="stat-label">CRR</span> <strong>{scorecard.runRate}</strong></div>
          <div><span className="stat-label">4s / 6s</span> <strong>{scorecard.fours} / {scorecard.sixes}</strong></div>
          {scorecard.target && (
            <div className="target-text">Target: <strong>{scorecard.target}</strong></div>
          )}
        </div>
      </div>

      {recentBalls.length > 0 && (
        <div className="recent-strip" aria-label="Last 6 deliveries">
          <span className="stat-label">Recent:</span>
          {recentBalls.map((ball) => (
            <span
              key={ball.seq}
              className={`ball-pill ${getBallClass(ball)}`}
              title={`Seq #${ball.seq}: ${ball.commentary}`}
            >
              {getBallLabel(ball)}
            </span>
          ))}
        </div>
      )}

      {scorecard.topScorer && (
        <div className="mini-leaders">
          <span>
            Top Batter: <strong>{scorecard.topScorer.name}</strong> ({scorecard.topScorer.runs} off {scorecard.topScorer.balls})
          </span>
          {scorecard.topBowler && (
            <span>
              Top Bowler: <strong>{scorecard.topBowler.name}</strong> ({scorecard.topBowler.wickets}/{scorecard.topBowler.runs})
            </span>
          )}
        </div>
      )}

      {isAdmin && (
        <div className="admin-bar">
          <button type="button" className="btn btn-secondary" onClick={onSimulate}>
            + Bowl Next Ball (Admin)
          </button>
          {simError && <span className="error-text">{simError}</span>}
        </div>
      )}
    </section>
  );
}
