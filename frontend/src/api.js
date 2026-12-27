// api.js
// Simple fetch helpers to talk to our Express REST API.

const API_BASE = import.meta.env.VITE_API_URL || '';

export function getWsUrl(matchId, since) {
  // If VITE_WS_URL is provided in production, use it; otherwise derive from current page host
  const customWs = import.meta.env.VITE_WS_URL;
  if (customWs) {
    return `${customWs}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
}

async function request(path, options = {}, token = null) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const error = new Error(data.error || `Request failed (${res.status})`);
    error.status = res.status;
    error.reason = data.reason || '';
    throw error;
  }
  return data;
}

export const api = {
  getMatches: () => request('/api/matches'),
  getBalls: (matchId, since = 0) => request(`/api/matches/${matchId}/balls?since=${since}`),
  getLeaderboard: (matchId) => request(`/api/matches/${matchId}/leaderboard`),
  getChat: (matchId) => request(`/api/matches/${matchId}/chat`),
  getMyPredictions: (matchId, token) =>
    request(`/api/matches/${matchId}/predictions/me`, {}, token),

  signup: (payload) =>
    request('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  getMe: (token) => request('/api/auth/me', {}, token),

  submitPrediction: (matchId, payload, token) =>
    request(`/api/matches/${matchId}/predictions`, { method: 'POST', body: JSON.stringify(payload) }, token),

  sendChat: (matchId, text, token) =>
    request(`/api/matches/${matchId}/chat`, { method: 'POST', body: JSON.stringify({ text }) }, token),

  askMatch: (matchId, question) =>
    request(`/api/matches/${matchId}/ask`, { method: 'POST', body: JSON.stringify({ question }) }),

  simulateBall: (matchId, token) =>
    request(`/api/matches/${matchId}/simulate`, { method: 'POST', body: JSON.stringify({}) }, token),
};
