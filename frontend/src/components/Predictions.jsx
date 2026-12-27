// Predictions.jsx
// Lets logged-in fans predict the runs bucket for the next over and shows the live leaderboard.
import React, { useState } from 'react';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs' },
  { id: '6-10', label: '6–10 runs' },
  { id: '11+', label: '11+ runs' },
];

export default function Predictions({
  user,
  scorecard,
  myPredictions,
  leaderboard,
  onSubmitPrediction,
  onOpenAuth,
}) {
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const nextPred = scorecard?.nextPrediction;
  const alreadyPredicted = nextPred
    ? myPredictions.find((p) => p.innings === nextPred.innings && p.over === nextPred.over)
    : null;

  async function handlePick(bucket) {
    if (!nextPred) return;
    setErrorMsg('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      await onSubmitPrediction(nextPred.innings, nextPred.over, bucket);
      setStatusMsg(`Saved! You predicted ${bucket} runs for Innings ${nextPred.innings}, Over ${nextPred.over}.`);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="stack">
      <section className="card" aria-label="Next over prediction">
        <h3>Predict Next Over Runs</h3>
        <p className="muted small">
          Exact bucket: <strong>10 pts</strong> · Adjacent bucket: <strong>3 pts</strong>. Locks as soon as the over begins.
        </p>

        {!user ? (
          <div className="empty-box">
            <p className="muted">Log in to submit predictions and join the leaderboard.</p>
            <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
              Log In / Sign Up
            </button>
          </div>
        ) : nextPred ? (
          <div>
            <p className="predict-target">
              Open now: <strong>Innings {nextPred.innings}, Over {nextPred.over}</strong>
            </p>

            {alreadyPredicted ? (
              <p className="success-box" role="status">
                Locked in! Your pick: <strong>{alreadyPredicted.bucket} runs</strong>.
              </p>
            ) : (
              <div className="bucket-grid">
                {BUCKETS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    disabled={submitting}
                    className="btn btn-bucket"
                    onClick={() => handlePick(b.id)}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            )}

            {statusMsg && <p className="success-text" role="status">{statusMsg}</p>}
            {errorMsg && <p className="error-text" role="alert">{errorMsg}</p>}
          </div>
        ) : (
          <p className="muted">Loading match state...</p>
        )}

        {user && myPredictions.length > 0 && (
          <div className="history-box">
            <h4>Your Predictions</h4>
            <ul className="simple-list">
              {myPredictions.map((p) => (
                <li key={p._id} className="list-row">
                  <span>Inn {p.innings}, Ov {p.over} — Pick: <strong>{p.bucket}</strong></span>
                  <span className={p.scored ? 'tag-scored' : 'tag-pending'}>
                    {p.scored ? `${p.actualRuns} runs (+${p.points} pts)` : 'Pending'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="card" aria-label="Leaderboard">
        <h3>Live Leaderboard</h3>
        {leaderboard.length === 0 ? (
          <p className="muted">No scored predictions yet. Complete an over to see rankings!</p>
        ) : (
          <table className="leader-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Fan</th>
                <th>Exact</th>
                <th>Points</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((row, idx) => (
                <tr key={row.userId}>
                  <td>{idx + 1}</td>
                  <td>{row.name}</td>
                  <td>{row.correct}/{row.total}</td>
                  <td><strong>{row.points}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
