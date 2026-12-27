// contract.test.js
// Quick end-to-end contract test against a running backend on http://localhost:5000.
// Run with: npm run test:contract
const assert = require('node:assert/strict');
const { WebSocket } = require('ws');

const BASE = process.env.API_BASE || 'http://localhost:5000';
const WS_URL = BASE.replace(/^http/, 'ws');

async function post(path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function get(path) {
  const res = await fetch(`${BASE}${path}`);
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function run() {
  console.log('1. Checking GET /api/health...');
  const health = await get('/api/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.data, { status: 'ok' });

  console.log('2. Checking signup and role enforcement...');
  const email = `fan_${Date.now()}@test.local`;
  const signup = await post('/api/auth/signup', { name: 'Test Fan', email, password: 'password123' });
  assert.equal(signup.status, 201);
  assert.ok(signup.data.token);
  assert.equal(signup.data.user.role, 'fan');
  const fanToken = signup.data.token;

  console.log('3. Checking fan cannot call admin simulate endpoint (403)...');
  const forbidden = await post('/api/matches/demo/simulate', {}, fanToken);
  assert.equal(forbidden.status, 403);

  console.log('4. Checking GET /api/matches and /balls?since=0...');
  const matches = await get('/api/matches');
  assert.equal(matches.status, 200);
  assert.ok(Array.isArray(matches.data.matches) && matches.data.matches.length >= 1);
  const nextPred = matches.data.matches[0].scorecard.nextPrediction;

  const ballsRes = await get('/api/matches/demo/balls?since=0');
  assert.equal(ballsRes.status, 200);
  assert.ok(Array.isArray(ballsRes.data.balls));

  console.log('5. Checking predictions (no double prediction)...');
  const pred1 = await post('/api/matches/demo/predictions', { ...nextPred, bucket: '6-10' }, fanToken);
  assert.ok([201, 409].includes(pred1.status));
  if (pred1.status === 201) {
    const pred2 = await post('/api/matches/demo/predictions', { ...nextPred, bucket: '0-5' }, fanToken);
    assert.equal(pred2.status, 409);
  }

  console.log('6. Checking chat moderation blocks abuse (HTTP 422)...');
  const abuse = await post('/api/matches/demo/chat', { text: 'you are an idiot' }, fanToken);
  assert.equal(abuse.status, 422);

  console.log('7. Checking Ask the Match returns grounded answer...');
  const ask = await post('/api/matches/demo/ask', { question: 'Who is the top scorer?' });
  assert.equal(ask.status, 200);
  assert.ok(typeof ask.data.answer === 'string' && ask.data.answer.length > 0);

  console.log('8. Checking WebSocket replay at /ws?matchId=demo&since=0...');
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_URL}/ws?matchId=demo&since=0`);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('Timed out waiting for WebSocket ball message'));
    }, 5000);

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ball') {
        assert.ok(Number.isInteger(msg.seq));
        clearTimeout(timer);
        ws.close();
        resolve();
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  console.log('All contract checks passed!');
}

run().catch((err) => {
  console.error('Contract test failed:', err);
  process.exit(1);
});
