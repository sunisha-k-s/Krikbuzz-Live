// server.js
// Main entry point: connects MongoDB, starts Express REST API, attaches WebSocket (/ws),
// and kicks off the always-live demo match simulator.
require('dotenv').config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { WebSocketServer, WebSocket } = require('ws');

const { Ball } = require('./models');
const { ensureAdminUser } = require('./auth');
const { createRoutes } = require('./routes');
const { startDemoSimulator } = require('./simulator');

const PORT = Number(process.env.PORT || 5000);
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz_live';

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());

// Store connected WebSocket clients grouped by matchId: Map<matchId, Set<WebSocket>>
const rooms = new Map();

function addClientToRoom(matchId, ws) {
  if (!rooms.has(matchId)) {
    rooms.set(matchId, new Set());
  }
  rooms.get(matchId).add(ws);
}

function removeClientFromRoom(matchId, ws) {
  const room = rooms.get(matchId);
  if (!room) return;
  room.delete(ws);
  if (room.size === 0) rooms.delete(matchId);
}

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

// Broadcast a JSON event to every client watching a match.
// If a client is still replaying missed balls, queue the live message so nothing is lost or out of order!
function broadcast(matchId, payload) {
  const room = rooms.get(matchId);
  if (!room) return;

  for (const ws of room) {
    if (ws.isReplaying) {
      ws.pendingQueue.push(payload);
    } else {
      sendJson(ws, payload);
    }
  }
}

// Mount REST API routes under /api
app.use('/api', createRoutes(broadcast));

// Create HTTP server so Express and WebSocket share the same port
const server = http.createServer(app);

// Attach WebSocket server at path /ws?matchId=<id>&since=<seq>
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', async (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const matchId = url.searchParams.get('matchId') || 'demo';
  const sinceParam = Number.parseInt(url.searchParams.get('since') || '0', 10);
  const since = Number.isFinite(sinceParam) ? sinceParam : 0;

  // Hold live broadcasts in a small queue until DB replay finishes
  ws.isReplaying = true;
  ws.pendingQueue = [];
  addClientToRoom(matchId, ws);

  ws.on('close', () => removeClientFromRoom(matchId, ws));
  ws.on('error', () => removeClientFromRoom(matchId, ws));

  try {
    // Step 1: Replay every missed ball from MongoDB in exact ascending seq order
    const missedBalls = await Ball.find({ matchId, seq: { $gt: since } })
      .sort({ seq: 1 })
      .lean();

    let lastSentSeq = since;
    for (const ball of missedBalls) {
      sendJson(ws, { type: 'ball', ...ball });
      if (ball.seq > lastSentSeq) {
        lastSentSeq = ball.seq;
      }
    }

    // Step 2: Flush any live events that arrived during replay (skipping duplicate seqs)
    for (const event of ws.pendingQueue) {
      if (event.type === 'ball' && event.seq <= lastSentSeq) {
        continue;
      }
      sendJson(ws, event);
      if (event.type === 'ball' && event.seq > lastSentSeq) {
        lastSentSeq = event.seq;
      }
    }
  } catch (err) {
    sendJson(ws, { type: 'error', message: 'Failed to replay missed balls.' });
  } finally {
    ws.pendingQueue = [];
    ws.isReplaying = false;
  }
});

async function start() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log(`Connected to MongoDB at ${MONGODB_URI}`);

    await ensureAdminUser();

    server.listen(PORT, () => {
      console.log(`Krikbuzz Live backend running at http://localhost:${PORT}`);
      console.log(`WebSocket endpoint ready at ws://localhost:${PORT}/ws?matchId=demo&since=0`);
      startDemoSimulator(broadcast);
    });
  } catch (err) {
    console.error('Startup failed:', err.message);
    process.exit(1);
  }
}

start();
