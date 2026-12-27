// AuthModal.jsx
// Simple Sign Up / Log In modal dialog.
import React, { useState } from 'react';

export default function AuthModal({ onClose, onLogin, onSignup }) {
  const [mode, setMode] = useState('login'); // 'login' or 'signup'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await onLogin({ email, password });
      } else {
        await onSignup({ name, email, password });
      }
      onClose();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={mode === 'login' ? 'Log In' : 'Sign Up'}>
      <div className="modal-card">
        <div className="modal-header">
          <h3>{mode === 'login' ? 'Log In to Krikbuzz Live' : 'Create Fan Account'}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            ✕
          </button>
        </div>

        <form className="stack-sm" onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name">Name</label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@example.com"
            />
          </div>

          <div>
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
            />
          </div>

          {errorMsg && <p className="error-text" role="alert">{errorMsg}</p>}

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Please wait...' : mode === 'login' ? 'Log In' : 'Sign Up'}
          </button>
        </form>

        <p className="modal-switch">
          {mode === 'login' ? (
            <>New here? <button type="button" className="link-btn" onClick={() => setMode('signup')}>Create account</button></>
          ) : (
            <>Already have an account? <button type="button" className="link-btn" onClick={() => setMode('login')}>Log in</button></>
          )}
        </p>
      </div>
    </div>
  );
}
