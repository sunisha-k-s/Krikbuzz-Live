// models.js
// All MongoDB collections (Mongoose models) in one easy-to-read file.
const mongoose = require('mongoose');

// 1. User: stores fans and admins who log in to predict, chat, or simulate.
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    // Role is ALWAYS set on the server: 'fan' on signup, 'admin' only for seeded admin.
    role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
  },
  { timestamps: true }
);

// 2. Ball: every single delivery bowled in a match, stored with a unique increasing seq.
const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    // seq always increases (1, 2, 3, ...) forever for a match, even across loops.
    // This makes reconnect replay (?since=<seq>) simple and reliable.
    seq: { type: Number, required: true },
    // round tracks which loop of the demo match this ball belongs to (starts at 1).
    round: { type: Number, default: 1 },
    innings: { type: Number, required: true }, // 1 or 2
    over: { type: Number, required: true }, // 1-based over number (1, 2, 3, ...)
    ballInOver: { type: Number, required: true }, // 1 to 6 for legal balls
    batter: { type: String, required: true },
    bowler: { type: String, required: true },
    runsBat: { type: Number, default: 0 }, // runs scored off the bat
    extraType: { type: String, enum: ['none', 'wide', 'noball'], default: 'none' },
    extraRuns: { type: Number, default: 0 },
    totalRuns: { type: Number, required: true }, // runsBat + extraRuns
    isLegal: { type: Boolean, default: true }, // wides and no-balls are NOT legal balls
    isWicket: { type: Boolean, default: false },
    wicketText: { type: String, default: '' },
    // One-line AI commentary attached after saving (never blocks the live ball!).
    commentary: { type: String, default: '' },
    battingTeam: { type: String, default: 'IND' },
    bowlingTeam: { type: String, default: 'AUS' },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);
// Guarantee no two balls in the same match ever share a sequence number.
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

// 3. Prediction: one prediction per fan per (match, round, innings, over).
const predictionSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    round: { type: Number, default: 1 },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
    scored: { type: Boolean, default: false },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, default: null },
    points: { type: Number, default: 0 },
  },
  { timestamps: true }
);
// Unique index prevents double predictions at the database level too.
predictionSchema.index(
  { matchId: 1, round: 1, userId: 1, innings: 1, over: 1 },
  { unique: true }
);

// 4. ChatMessage: stores allowed fan chat messages per match.
const chatMessageSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true },
    text: { type: String, required: true, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

const User = mongoose.model('User', userSchema);
const Ball = mongoose.model('Ball', ballSchema);
const Prediction = mongoose.model('Prediction', predictionSchema);
const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);

module.exports = { User, Ball, Prediction, ChatMessage };
