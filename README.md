# Krikbuzz Live (Simple Full-Stack Build)

A basic, easy-to-understand **live cricket match centre with AI** built using:
1. **React** (Vite) — mobile-first frontend
2. **Node.js** — backend runtime
3. **Express.js** — REST APIs
4. **MongoDB** (Mongoose) — stores users, balls, predictions, and chat messages
5. **WebSocket (`ws`)** — real-time ball and chat updates

---

## Project Structure

```
Krikbuzz Live/
├── backend/
│   ├── .env.example          # Environment variables template
│   ├── src/
│   │   ├── server.js         # Express + MongoDB + WebSocket (/ws) + simulator startup
│   │   ├── models.js         # 4 Mongoose schemas: User, Ball, Prediction, ChatMessage
│   │   ├── auth.js           # bcrypt password hashing, JWT tokens, fan/admin middleware
│   │   ├── scoring.js        # Pure cricket math: overs, run rate, buckets, points
│   │   ├── ai.js             # Grounded commentary, moderation (422), Ask the Match Q&A
│   │   ├── simulator.js      # Always-live "demo" match (1 ball every 2.5s, loops forever)
│   │   └── routes.js         # All required REST API endpoints
│   └── test/
│       ├── scoring.test.js   # Unit tests (no DB needed)
│       └── contract.test.js  # Contract test against running backend
└── frontend/
    └── src/
        ├── App.jsx           # Main app + reconnecting WebSocket (?since=<lastSeq>)
        ├── api.js            # Simple fetch helpers
        ├── index.css         # Clean mobile-first CSS
        └── components/       # Scoreboard, BallFeed, Predictions, FanChat, AskMatch, AuthModal
```

---

## How to Run Locally

### 1. Start MongoDB
Make sure MongoDB is running on `mongodb://127.0.0.1:27017` (or put your MongoDB Atlas URI in `backend/.env`).

### 2. Start the Backend
```bash
cd backend
npm install
npm start
```
The backend runs at `http://localhost:5000` and immediately starts the always-live `demo` match (1 ball every 2.5 seconds).

Default seeded admin account (for testing `POST /api/matches/:id/simulate`):
- **Email:** `admin@krikbuzz.local`
- **Password:** `Admin@123`

*(Optional)* Add a `GEMINI_API_KEY` in `backend/.env` to enable live Gemini LLM calls for commentary, moderation, and Q&A. Without a key, the app still works completely using safe, grounded built-in logic.

### 3. Start the Frontend
Open a second terminal:
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser!

### 4. Run Tests
```bash
cd backend
npm test              # Runs pure unit tests for scoring logic
npm run test:contract # Run while backend is running to verify the full API + WS contract
```

---

## API Contract Implemented

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `{ "status": "ok" }` |
| `POST` | `/api/auth/signup` | Public | `{ email, password, name }` -> `{ token, user }` (`role: "fan"`) |
| `POST` | `/api/auth/login` | Public | `{ email, password }` -> `{ token, user }` |
| `GET` | `/api/matches` | Public | Returns active matches including `demo` scorecard |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Returns `{ balls: [...] }` after `seq` |
| `WS` | `/ws?matchId=<id>&since=<seq>` | Public | Replays missed balls in order, then streams live `{ type: "ball", seq, ... }` |
| `POST` | `/api/matches/:id/predictions` | Fan/Admin | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`). Locked once over starts; 1 per fan per over. |
| `GET` | `/api/matches/:id/leaderboard` | Public | Returns live leaderboard sorted by points |
| `POST` | `/api/matches/:id/chat` | Fan/Admin | `{ text }` — rate limit 5 msg / 10s (429), abuse blocked (422) |
| `POST` | `/api/matches/:id/ask` | Public | `{ question }` -> `{ answer }` strictly from stored balls |
| `POST` | `/api/matches/:id/simulate` | **Admin only** | Manually triggers one ball (403 for fans) |

---

## Walkthrough Cheat-Sheet (Easy Answers)

1. **How does a reconnecting fan get missed balls?**
   - Every ball has a strictly increasing integer `seq` stored in MongoDB with a unique index `{ matchId, seq }`.
   - The React client keeps `lastSeqRef.current` in memory. When the WebSocket reconnects, it connects to `/ws?matchId=demo&since=<lastSeq>`.
   - On the server (`src/server.js`), we temporarily set `ws.isReplaying = true`, query MongoDB for all balls with `seq > since` sorted ascending, send them first, and queue any live balls that arrive during that query so nothing is missed or duplicated.

2. **How do we stop the AI from inventing stats?**
   - Before answering in `src/ai.js`, we compute a strict JSON summary directly from the stored MongoDB balls (runs, wickets, overs, run rate, top scorer, top bowler, last 5 balls).
   - The Gemini prompt explicitly forbids inventing numbers and instructs it to refuse if a fact is not in the JSON.
   - If Gemini is not configured or times out, our deterministic fallback answers only from that computed scorecard and politely refuses out-of-scope questions.
   - Ball commentary is generated **asynchronously after** the ball is broadcast, so AI latency never slows down the live feed.

3. **What breaks first at 100,000 fans?**
   - First bottleneck: **one single Node.js WebSocket server** holding 100,000 open sockets (RAM + CPU loop in `broadcast()`) and **MongoDB** getting hammered by every reconnecting client querying missed balls.
   - Next fix: run multiple backend instances behind a load balancer connected via **Redis pub/sub** for WebSocket fan-out, cache recent balls (`seq > N`) in Redis instead of querying MongoDB for every reconnect, and move chat rate-limiting into Redis so limits stay consistent across instances.
