// AskMatch.jsx
// Grounded "Ask the match" AI Q&A box. Answers ONLY from stored match balls.
import React, { useState } from 'react';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who is the top bowler?',
  'What is the current score and run rate?',
  'How many fours and sixes so far?',
];

export default function AskMatch({ onAsk }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function askQuestion(qText) {
    const clean = qText.trim();
    if (!clean) return;
    setErrorMsg('');
    setLoading(true);

    try {
      const data = await onAsk(clean);
      setHistory((prev) => [{ q: clean, a: data.answer, source: data.source }, ...prev]);
      setQuestion('');
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="card" aria-label="Ask the Match AI">
      <h3>Ask the Match</h3>
      <p className="muted small">
        Answers come strictly from stored ball-by-ball data. Unknown questions are refused so stats are never invented.
      </p>

      <div className="suggestion-row">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className="chip"
            disabled={loading}
            onClick={() => askQuestion(s)}
          >
            {s}
          </button>
        ))}
      </div>

      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          askQuestion(question);
        }}
      >
        <label htmlFor="ask-input" className="sr-only">Ask a question about the match</label>
        <input
          id="ask-input"
          type="text"
          placeholder="Ask e.g. Who is the top scorer?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Asking...' : 'Ask'}
        </button>
      </form>

      {errorMsg && <p className="error-text" role="alert">{errorMsg}</p>}

      {history.length > 0 && (
        <div className="qa-list">
          {history.map((item, index) => (
            <div key={index} className="qa-item">
              <p className="qa-q">Q: {item.q}</p>
              <p className="qa-a">
                {item.a}
                <span className="source-tag">({item.source})</span>
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
