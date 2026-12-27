// routes.js
// All REST API endpoints matching the required Krikbuzz Live contract.
const express = require('express');
const bcrypt = require('bcryptjs');
const { User, Ball, Prediction, ChatMessage } = require('./models');
const { createToken, safeUser, requireAuth, requireAdmin } = require('./auth');
const { VALID_BUCKETS, computeScorecard, isOverLocked } = require('./scoring');
const { moderateChatMessage, answerMatchQuestion } = require('./ai');
const { DEMO_MATCH_ID, OVERS_PER_INNINGS, getCurrentRoundInfo, bowlNextBall } = require('./simulator');

// Simple in-memory chat rate limiter: max 5 messages per 10 seconds per user.
const chatTimestamps = new Map();
function isRateLimited(userId) {
  const now = Date.now();
  const windowMs = 10_000;
  const limit = 5;

  const history = (chatTimestamps.get(userId) || []).filter((ts) => now - ts < windowMs);
  if (history.length >= limit) {
    chatTimestamps.set(userId, history);
    return true;
  }
  history.push(now);
  chatTimestamps.set(userId, history);
  return false;
}

function createRoutes(broadcast) {
  const router = express.Router();

  // 1. Health check
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // 2. Auth: Sign Up (always creates a 'fan' role on the server)
  router.post('/auth/signup', async (req, res) => {
    try {
      const { email, password, name } = req.body || {};
      if (!email || !password || !name) {
        return res.status(400).json({ error: 'name, email, and password are required.' });
      }
      if (String(password).length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }

      const normalizedEmail = String(email).toLowerCase().trim();
      const existing = await User.findOne({ email: normalizedEmail });
      if (existing) {
        return res.status(409).json({ error: 'Email already registered. Please log in.' });
      }

      const passwordHash = await bcrypt.hash(String(password), 10);
      const user = await User.create({
        name: String(name).trim(),
        email: normalizedEmail,
        passwordHash,
        role: 'fan', // Server enforces 'fan' — clients cannot make themselves admin
      });

      const token = createToken(user);
      return res.status(201).json({ token, user: safeUser(user) });
    } catch (err) {
      return res.status(500).json({ error: 'Could not create user.' });
    }
  });

  // 3. Auth: Log In
  router.post('/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ error: 'email and password are required.' });
      }

      const user = await User.findOne({ email: String(email).toLowerCase().trim() });
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const matches = await bcrypt.compare(String(password), user.passwordHash);
      if (!matches) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const token = createToken(user);
      return res.json({ token, user: safeUser(user) });
    } catch (err) {
      return res.status(500).json({ error: 'Could not log in.' });
    }
  });

  // Current user profile (helpful for frontend session restore)
  router.get('/auth/me', requireAuth, (req, res) => {
    res.json({ user: safeUser(req.user) });
  });

  // 4. List matches (includes the always-live 'demo' match with its current scorecard)
  router.get('/matches', async (_req, res) => {
    try {
      const { round, ballsInRound } = await getCurrentRoundInfo(DEMO_MATCH_ID);
      const scorecard = computeScorecard(ballsInRound, OVERS_PER_INNINGS);

      res.json({
        matches: [
          {
            id: DEMO_MATCH_ID,
            title: 'IND vs AUS — Live Demo T5',
            status: 'LIVE',
            round,
            scorecard,
          },
        ],
      });
    } catch (err) {
      res.status(500).json({ error: 'Could not fetch matches.' });
    }
  });

  // 5. Get missed balls after a given sequence number (?since=<seq>)
  router.get('/matches/:id/balls', async (req, res) => {
    try {
      const matchId = req.params.id;
      const since = Number.parseInt(req.query.since, 10);
      const minSeq = Number.isFinite(since) ? since : 0;

      const balls = await Ball.find({ matchId, seq: { $gt: minSeq } })
        .sort({ seq: 1 })
        .lean();

      res.json({ balls });
    } catch (err) {
      res.status(500).json({ error: 'Could not fetch balls.' });
    }
  });

  // 6. Submit an over prediction (one per fan per over; locked once over starts)
  router.post('/matches/:id/predictions', requireAuth, async (req, res) => {
    try {
      const matchId = req.params.id;
      const { innings, over, bucket } = req.body || {};

      const inningsNum = Number(innings);
      const overNum = Number(over);

      if (![1, 2].includes(inningsNum)) {
        return res.status(400).json({ error: 'innings must be 1 or 2.' });
      }
      if (!Number.isInteger(overNum) || overNum < 1) {
        return res.status(400).json({ error: 'over must be a positive integer.' });
      }
      if (!VALID_BUCKETS.includes(bucket)) {
        return res.status(400).json({ error: 'bucket must be "0-5", "6-10", or "11+".' });
      }

      const { round, ballsInRound } = await getCurrentRoundInfo(matchId);

      // Lock check: reject if this over has already started
      if (isOverLocked(ballsInRound, inningsNum, overNum)) {
        return res.status(409).json({ error: `Over ${overNum} (innings ${inningsNum}) is already locked.` });
      }

      const prediction = await Prediction.create({
        matchId,
        round,
        userId: req.user._id,
        userName: req.user.name,
        innings: inningsNum,
        over: overNum,
        bucket,
      });

      return res.status(201).json({ prediction });
    } catch (err) {
      // MongoDB duplicate key error (code 11000) means user already predicted this over
      if (err && err.code === 11000) {
        return res.status(409).json({ error: 'You already submitted a prediction for this over.' });
      }
      return res.status(500).json({ error: 'Could not save prediction.' });
    }
  });

  // Get logged-in user's predictions for the current round
  router.get('/matches/:id/predictions/me', requireAuth, async (req, res) => {
    try {
      const matchId = req.params.id;
      const { round } = await getCurrentRoundInfo(matchId);
      const predictions = await Prediction.find({
        matchId,
        round,
        userId: req.user._id,
      })
        .sort({ innings: -1, over: -1 })
        .lean();

      res.json({ predictions });
    } catch (err) {
      res.status(500).json({ error: 'Could not fetch your predictions.' });
    }
  });

  // 7. Live leaderboard (sorted by total points across scored predictions)
  router.get('/matches/:id/leaderboard', async (req, res) => {
    try {
      const matchId = req.params.id;
      const rows = await Prediction.aggregate([
        { $match: { matchId, scored: true } },
        {
          $group: {
            _id: '$userId',
            name: { $last: '$userName' },
            points: { $sum: '$points' },
            total: { $sum: 1 },
            correct: {
              $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] },
            },
          },
        },
        { $sort: { points: -1, correct: -1, name: 1 } },
        { $limit: 50 },
        {
          $project: {
            _id: 0,
            userId: { $toString: '$_id' },
            name: 1,
            points: 1,
            total: 1,
            correct: 1,
          },
        },
      ]);

      res.json({ leaderboard: rows });
    } catch (err) {
      res.status(500).json({ error: 'Could not fetch leaderboard.' });
    }
  });

  // Get recent chat messages so new fans see context
  router.get('/matches/:id/chat', async (req, res) => {
    try {
      const messages = await ChatMessage.find({ matchId: req.params.id })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      res.json({ messages: messages.reverse() });
    } catch (err) {
      res.status(500).json({ error: 'Could not fetch chat messages.' });
    }
  });

  // 8. Post a fan chat message (auth + 5 msg / 10s rate limit + AI moderation -> 422)
  router.post('/matches/:id/chat', requireAuth, async (req, res) => {
    try {
      const matchId = req.params.id;
      const text = String((req.body && req.body.text) || '').trim();

      if (!text) {
        return res.status(400).json({ error: 'Message text cannot be empty.' });
      }
      if (text.length > 300) {
        return res.status(400).json({ error: 'Message must be 300 characters or fewer.' });
      }

      // Rate limit check (5 messages per 10 seconds)
      if (isRateLimited(req.user._id.toString())) {
        return res.status(429).json({ error: 'Too many messages. Limit is 5 messages per 10 seconds.' });
      }

      // AI moderation check (blocks abuse with HTTP 422)
      const moderation = await moderateChatMessage(text);
      if (!moderation.allowed) {
        return res.status(422).json({
          error: 'Message blocked by moderation.',
          reason: moderation.reason,
        });
      }

      const saved = await ChatMessage.create({
        matchId,
        userId: req.user._id,
        userName: req.user.name,
        text,
      });

      const message = {
        _id: saved._id.toString(),
        matchId: saved.matchId,
        userId: saved.userId.toString(),
        userName: saved.userName,
        text: saved.text,
        createdAt: saved.createdAt,
      };

      // Broadcast chat message in real time to everyone watching this match
      if (broadcast) {
        broadcast(matchId, { type: 'chat', message });
      }

      return res.status(201).json({ message });
    } catch (err) {
      return res.status(500).json({ error: 'Could not post chat message.' });
    }
  });

  // 9. "Ask the match" — grounded AI Q&A from stored balls only
  router.post('/matches/:id/ask', async (req, res) => {
    try {
      const matchId = req.params.id;
      const question = String((req.body && req.body.question) || '').trim();

      if (!question) {
        return res.status(400).json({ error: 'Please provide a question.' });
      }

      const { ballsInRound } = await getCurrentRoundInfo(matchId);
      const scorecard = computeScorecard(ballsInRound, OVERS_PER_INNINGS);
      const result = await answerMatchQuestion(question, scorecard, ballsInRound);

      return res.json({ answer: result.answer, source: result.source });
    } catch (err) {
      return res.status(500).json({ error: 'Could not answer question.' });
    }
  });

  // 10. Admin-only manual ball trigger
  router.post('/matches/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
    try {
      const result = await bowlNextBall(req.params.id, broadcast, req.body || {});
      if (!result) {
        return res.status(409).json({ error: 'Another delivery is being simulated right now. Try again.' });
      }
      return res.status(201).json(result);
    } catch (err) {
      return res.status(500).json({ error: 'Could not simulate ball.' });
    }
  });

  return router;
}

module.exports = { createRoutes };
