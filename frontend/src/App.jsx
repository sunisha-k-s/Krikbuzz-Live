// App.jsx
// Main mobile-first Krikbuzz Live application.
// Connects to the REST API and opens a WebSocket with automatic reconnect replay (?since=<seq>).
import React, { useEffect, useRef, useState } from 'react';
import { api, getWsUrl } from './api.js';
import Scoreboard from './components/Scoreboard.jsx';
import BallFeed from './components/BallFeed.jsx';
import Predictions from './components/Predictions.jsx';
import FanChat from './components/FanChat.jsx';
import AskMatch from './components/AskMatch.jsx';
import AuthModal from './components/AuthModal.jsx';

const MATCH_ID = 'demo';
const TOKEN_KEY = 'krikbuzz_token';

const TABS = [
  { id: 'feed', label: 'Live Feed' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Fan Chat' },
  { id: 'ask', label: 'Ask AI' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('feed');
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [user, setUser] = useState(null);
  const [showAuth, setShowAuth] = useState(false);

  const [scorecard, setScorecard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [wsStatus, setWsStatus] = useState('connecting');
  const [pageError, setPageError] = useState('');
  const [simError, setSimError] = useState('');

  // Tracks the latest sequence number received so reconnecting replays ONLY missed balls
  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef(new Set());

  // Helper to fetch current match summary and leaderboard
  async function refreshMatchSummary() {
    try {
      const [matchData, lbData] = await Promise.all([
        api.getMatches(),
        api.getLeaderboard(MATCH_ID),
      ]);
      const match = matchData.matches?.[0];
      if (match?.scorecard) {
        setScorecard(match.scorecard);
      }
      setLeaderboard(lbData.leaderboard || []);
    } catch (err) {
      setPageError(err.message);
    }
  }

  async function refreshMyPredictions(activeToken) {
    if (!activeToken) {
      setMyPredictions([]);
      return;
    }
    try {
      const data = await api.getMyPredictions(MATCH_ID, activeToken);
      setMyPredictions(data.predictions || []);
    } catch {
      // Ignore if token expired
    }
  }

  // Restore logged-in user on load if a token is saved in localStorage
  useEffect(() => {
    if (!token) {
      setUser(null);
      setMyPredictions([]);
      return;
    }
    api
      .getMe(token)
      .then((data) => {
        setUser(data.user);
        refreshMyPredictions(token);
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        setToken('');
        setUser(null);
      });
  }, [token]);

  // Load initial data and maintain a reconnecting WebSocket
  useEffect(() => {
    let ws = null;
    let reconnectTimer = null;
    let closedByUser = false;

    async function loadInitial() {
      try {
        const [matchData, chatData, lbData] = await Promise.all([
          api.getMatches(),
          api.getChat(MATCH_ID),
          api.getLeaderboard(MATCH_ID),
        ]);
        const match = matchData.matches?.[0];
        if (match?.scorecard) {
          setScorecard(match.scorecard);
        }
        setChatMessages(chatData.messages || []);
        setLeaderboard(lbData.leaderboard || []);
        setPageError('');
      } catch (err) {
        setPageError('Could not reach the backend server. Make sure it is running on port 5000.');
      }
    }

    function connectWebSocket() {
      if (closedByUser) return;
      const since = lastSeqRef.current;
      ws = new WebSocket(getWsUrl(MATCH_ID, since));

      ws.onopen = () => {
        setWsStatus('connected');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'ball') {
            // Deduplicate by seq so replay + live never show a ball twice
            if (seenSeqsRef.current.has(msg.seq)) return;
            seenSeqsRef.current.add(msg.seq);
            if (msg.seq > lastSeqRef.current) {
              lastSeqRef.current = msg.seq;
            }

            setBalls((prev) => [...prev, msg].slice(-120));
            if (msg.scorecard) {
              setScorecard(msg.scorecard);
            } else {
              // During replay of older balls, keep scorecard fresh from API
              refreshMatchSummary();
            }
          } else if (msg.type === 'commentary') {
            // Update one-line AI commentary asynchronously when it arrives
            setBalls((prev) =>
              prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b))
            );
          } else if (msg.type === 'chat' && msg.message) {
            setChatMessages((prev) => {
              if (prev.some((m) => m._id === msg.message._id)) return prev;
              return [...prev, msg.message].slice(-50);
            });
          } else if (msg.type === 'leaderboard_update') {
            refreshMatchSummary();
            if (token) refreshMyPredictions(token);
          }
        } catch {
          // Ignore malformed JSON frames
        }
      };

      ws.onclose = () => {
        if (closedByUser) return;
        setWsStatus('reconnecting');
        // Automatically reconnect after 2 seconds using our saved lastSeqRef
        reconnectTimer = setTimeout(connectWebSocket, 2000);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    loadInitial();
    connectWebSocket();

    return () => {
      closedByUser = true;
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  // Auth handlers
  async function handleLogin(creds) {
    const data = await api.login(creds);
    localStorage.setItem(TOKEN_KEY, data.token);
    setToken(data.token);
    setUser(data.user);
    refreshMyPredictions(data.token);
  }

  async function handleSignup(payload) {
    const data = await api.signup(payload);
    localStorage.setItem(TOKEN_KEY, data.token);
    setToken(data.token);
    setUser(data.user);
    refreshMyPredictions(data.token);
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
    setUser(null);
    setMyPredictions([]);
  }

  async function handleSubmitPrediction(innings, over, bucket) {
    await api.submitPrediction(MATCH_ID, { innings, over, bucket }, token);
    await refreshMyPredictions(token);
  }

  async function handleSendChat(text) {
    await api.sendChat(MATCH_ID, text, token);
  }

  async function handleAskMatch(question) {
    return api.askMatch(MATCH_ID, question);
  }

  async function handleSimulate() {
    setSimError('');
    try {
      await api.simulateBall(MATCH_ID, token);
    } catch (err) {
      setSimError(err.message);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-dot" aria-hidden="true" />
            <h1>Krikbuzz Live</h1>
          </div>
          {user ? (
            <div className="user-bar">
              <span className="user-name">
                {user.name} {user.role === 'admin' && <em className="role-pill">admin</em>}
              </span>
              <button type="button" className="btn btn-ghost" onClick={handleLogout}>
                Log out
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-light" onClick={() => setShowAuth(true)}>
              Log in
            </button>
          )}
        </div>
      </header>

      <main className="container">
        {pageError && (
          <div className="alert-error" role="alert">
            {pageError}
          </div>
        )}

        <Scoreboard
          scorecard={scorecard}
          balls={balls}
          wsStatus={wsStatus}
          isAdmin={user?.role === 'admin'}
          onSimulate={handleSimulate}
          simError={simError}
        />

        <nav className="tabs" role="tablist" aria-label="Match sections">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`tab-btn ${activeTab === tab.id ? 'tab-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="tab-panel" role="tabpanel">
          {activeTab === 'feed' && <BallFeed balls={balls} />}
          {activeTab === 'predict' && (
            <Predictions
              user={user}
              scorecard={scorecard}
              myPredictions={myPredictions}
              leaderboard={leaderboard}
              onSubmitPrediction={handleSubmitPrediction}
              onOpenAuth={() => setShowAuth(true)}
            />
          )}
          {activeTab === 'chat' && (
            <FanChat
              user={user}
              messages={chatMessages}
              onSendMessage={handleSendChat}
              onOpenAuth={() => setShowAuth(true)}
            />
          )}
          {activeTab === 'ask' && <AskMatch onAsk={handleAskMatch} />}
        </div>
      </main>

      {showAuth && (
        <AuthModal
          onClose={() => setShowAuth(false)}
          onLogin={handleLogin}
          onSignup={handleSignup}
        />
      )}
    </div>
  );
}
