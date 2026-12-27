// auth.js
// Handles password hashing, JWT tokens, and server-side role checks.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { User } = require('./models');

const JWT_SECRET = process.env.JWT_SECRET || 'krikbuzz-dev-secret-change-in-production';

function createToken(user) {
  return jwt.sign(
    { userId: user._id.toString(), role: user.role, name: user.name },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// Removes sensitive fields before sending a user object to the client.
function safeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

// Middleware: requires a valid "Authorization: Bearer <token>" header.
async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;

    if (!token) {
      return res.status(401).json({ error: 'Missing Bearer token. Please log in.' });
    }

    const payload = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(payload.userId).lean();
    if (!user) {
      return res.status(401).json({ error: 'User not found.' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

// Middleware: only allows users whose role in the database is 'admin'.
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  return next();
}

// Seeds one default admin account on server startup so admin endpoints can be tested.
async function ensureAdminUser() {
  const email = (process.env.ADMIN_EMAIL || 'admin@krikbuzz.local').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Admin@123';
  const name = process.env.ADMIN_NAME || 'Match Admin';

  const existing = await User.findOne({ email });
  if (existing) {
    return existing;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const admin = await User.create({ name, email, passwordHash, role: 'admin' });
  console.log(`Seeded admin account: ${email}`);
  return admin;
}

module.exports = { createToken, safeUser, requireAuth, requireAdmin, ensureAdminUser };
