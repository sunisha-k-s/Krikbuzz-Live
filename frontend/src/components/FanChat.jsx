// FanChat.jsx
// Real-time fan chat with rate-limit (5 msg/10s) and AI moderation feedback.
import React, { useState } from 'react';

export default function FanChat({ user, messages, onSendMessage, onOpenAuth }) {
  const [text, setText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [sending, setSending] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    setErrorMsg('');
    setSending(true);
    try {
      await onSendMessage(trimmed);
      setText('');
    } catch (err) {
      setErrorMsg(err.reason ? `${err.message} ${err.reason}` : err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card" aria-label="Live Fan Chat">
      <h3>Fan Chat</h3>
      <p className="muted small">Respectful banter only · Rate limit: 5 messages per 10 seconds.</p>

      <div className="chat-box" aria-live="polite">
        {messages.length === 0 ? (
          <p className="muted">No messages yet. Say hello!</p>
        ) : (
          messages.map((msg) => (
            <div key={msg._id} className="chat-msg">
              <strong>{msg.userName}:</strong> {msg.text}
            </div>
          ))
        )}
      </div>

      {!user ? (
        <div className="empty-box">
          <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
            Log in to chat
          </button>
        </div>
      ) : (
        <form className="inline-form" onSubmit={handleSubmit}>
          <label htmlFor="chat-input" className="sr-only">Chat message</label>
          <input
            id="chat-input"
            type="text"
            placeholder="Type a message..."
            maxLength={300}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={sending}>
            {sending ? 'Sending...' : 'Send'}
          </button>
        </form>
      )}

      {errorMsg && <p className="error-text" role="alert">{errorMsg}</p>}
    </section>
  );
}
