// simulator.js
// Generates an always-live demo match ("demo"): one ball every 2.5 seconds, looping forever.
// Also supports admin-triggered single balls via POST /api/matches/:id/simulate.
const { Ball, Prediction } = require('./models');
const { computeScorecard, scorePrediction, getOverRuns } = require('./scoring');
const { generateCommentary } = require('./ai');

const DEMO_MATCH_ID = 'demo';
const OVERS_PER_INNINGS = 5;
const MAX_WICKETS = 10;
const BALL_INTERVAL_MS = 2500; // < 3 seconds as required

const TEAMS = {
  1: {
    battingTeam: 'IND',
    bowlingTeam: 'AUS',
    batters: ['R. Sharma', 'S. Gill', 'V. Kohli', 'S. Iyer', 'H. Pandya', 'R. Jadeja'],
    bowlers: ['M. Starc', 'P. Cummins', 'J. Hazlewood', 'A. Zampa'],
  },
  2: {
    battingTeam: 'AUS',
    bowlingTeam: 'IND',
    batters: ['D. Warner', 'T. Head', 'S. Smith', 'G. Maxwell', 'M. Marsh', 'M. Stoinis'],
    bowlers: ['J. Bumrah', 'M. Shami', 'M. Siraj', 'K. Yadav'],
  },
};

// Simple lock so two balls are never generated at the exact same instant.
let isGenerating = false;
let simulatorTimer = null;

// Picks a realistic random cricket delivery outcome.
function pickRandomDelivery() {
  const roll = Math.random();
  if (roll < 0.06) return { runsBat: 0, extraType: 'wide', extraRuns: 1, isLegal: false, isWicket: false };
  if (roll < 0.09) return { runsBat: 1, extraType: 'noball', extraRuns: 1, isLegal: false, isWicket: false };
  if (roll < 0.16) return { runsBat: 0, extraType: 'none', extraRuns: 0, isLegal: true, isWicket: true, wicketText: 'Caught at mid-off!' };
  if (roll < 0.42) return { runsBat: 0, extraType: 'none', extraRuns: 0, isLegal: true, isWicket: false };
  if (roll < 0.68) return { runsBat: 1, extraType: 'none', extraRuns: 0, isLegal: true, isWicket: false };
  if (roll < 0.80) return { runsBat: 2, extraType: 'none', extraRuns: 0, isLegal: true, isWicket: false };
  if (roll < 0.92) return { runsBat: 4, extraType: 'none', extraRuns: 0, isLegal: true, isWicket: false };
  return { runsBat: 6, extraType: 'none', extraRuns: 0, isLegal: true, isWicket: false };
}

// Scores all unscored predictions for a completed (innings, over).
async function scoreCompletedOver(matchId, round, innings, over, ballsInRound, broadcast) {
  const pending = await Prediction.find({ matchId, round, innings, over, scored: false });
  if (pending.length === 0) return;

  const actualRuns = getOverRuns(ballsInRound, innings, over);
  for (const pred of pending) {
    const result = scorePrediction(pred.bucket, actualRuns);
    pred.scored = true;
    pred.actualRuns = actualRuns;
    pred.actualBucket = result.actualBucket;
    pred.points = result.points;
    await pred.save();
  }

  // Tell connected clients to refresh the leaderboard
  if (broadcast) {
    broadcast(matchId, { type: 'leaderboard_update', innings, over, actualRuns });
  }
}

// Gets all balls belonging to the current round of a match (for scorecard math).
async function getCurrentRoundInfo(matchId) {
  const latest = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
  const round = latest ? latest.round : 1;
  const seq = latest ? latest.seq : 0;
  const ballsInRound = await Ball.find({ matchId, round }).sort({ seq: 1 }).lean();
  return { latest, round, nextSeq: seq + 1, ballsInRound };
}

// Generates, saves, and broadcasts ONE ball for the given match.
async function bowlNextBall(matchId, broadcast, override = {}) {
  if (isGenerating) {
    return null;
  }
  isGenerating = true;

  try {
    let { round, nextSeq, ballsInRound } = await getCurrentRoundInfo(matchId);

    // Inspect the current innings status
    const scorecardBefore = computeScorecard(ballsInRound, OVERS_PER_INNINGS);
    let innings = scorecardBefore.currentInnings;
    let legalBallsInInnings = scorecardBefore.legalBalls;
    let wicketsInInnings = scorecardBefore.wickets;

    // Check if the previous innings or full match just finished
    const inningsDone =
      legalBallsInInnings >= OVERS_PER_INNINGS * 6 ||
      wicketsInInnings >= MAX_WICKETS ||
      (innings === 2 && scorecardBefore.target && scorecardBefore.runs >= scorecardBefore.target);

    if (ballsInRound.length > 0 && inningsDone) {
      if (innings === 1) {
        // Move to innings 2 inside the same round
        innings = 2;
        legalBallsInInnings = 0;
        wicketsInInnings = 0;
      } else {
        // Match finished -> start a fresh loop (new round), while seq keeps increasing forever!
        round += 1;
        innings = 1;
        legalBallsInInnings = 0;
        wicketsInInnings = 0;
        ballsInRound = [];
      }
    }

    const teamInfo = TEAMS[innings];
    const over = Math.floor(legalBallsInInnings / 6) + 1; // 1-based over number
    const delivery = pickRandomDelivery();

    // Allow optional admin override from POST /api/matches/:id/simulate
    const extraType = override.extraType || delivery.extraType;
    const isLegal = override.extraType ? extraType === 'none' : delivery.isLegal;
    const extraRuns = override.extraRuns !== undefined ? Number(override.extraRuns) : (extraType === 'none' ? 0 : 1);
    const runsBat = override.runs !== undefined ? Number(override.runs) : delivery.runsBat;
    const isWicket = override.isWicket !== undefined ? Boolean(override.isWicket) : delivery.isWicket;
    const totalRuns = runsBat + extraRuns;
    const ballInOver = isLegal ? (legalBallsInInnings % 6) + 1 : Math.min((legalBallsInInnings % 6) + 1, 6);

    const batter = override.batter || teamInfo.batters[Math.min(wicketsInInnings, teamInfo.batters.length - 1)];
    const bowler = override.bowler || teamInfo.bowlers[(over - 1) % teamInfo.bowlers.length];

    // Save the ball immediately with a quick instant line (AI upgrade runs after broadcast)
    const instantCommentary = isWicket
      ? `WICKET! ${bowler} gets ${batter}!`
      : extraType !== 'none'
      ? `${extraType.toUpperCase()} by ${bowler}.`
      : runsBat === 6
      ? `SIX by ${batter}!`
      : runsBat === 4
      ? `FOUR by ${batter}!`
      : `${runsBat} run(s) — ${batter} vs ${bowler}.`;

    const ballDoc = await Ball.create({
      matchId,
      seq: nextSeq,
      round,
      innings,
      over,
      ballInOver,
      batter,
      bowler,
      runsBat,
      extraType,
      extraRuns,
      totalRuns,
      isLegal,
      isWicket,
      wicketText: isWicket ? delivery.wicketText || 'Out!' : '',
      commentary: instantCommentary,
      battingTeam: teamInfo.battingTeam,
      bowlingTeam: teamInfo.bowlingTeam,
    });

    const ball = ballDoc.toObject();
    const updatedBalls = [...ballsInRound, ball];
    const scorecard = computeScorecard(updatedBalls, OVERS_PER_INNINGS);

    // 1. Broadcast ball IMMEDIATELY so every connected client gets it in < 1 second
    if (broadcast) {
      broadcast(matchId, { type: 'ball', ...ball, scorecard });
    }

    // 2. If this delivery finished an over (6 legal balls) or ended the innings, score predictions
    const overJustFinished = isLegal && ballInOver === 6;
    const inningsJustEnded =
      scorecard.legalBalls >= OVERS_PER_INNINGS * 6 || scorecard.wickets >= MAX_WICKETS;

    if (overJustFinished || inningsJustEnded) {
      await scoreCompletedOver(matchId, round, innings, over, updatedBalls, broadcast);
    }

    // 3. Fire-and-forget AI commentary enrichment (NEVER blocks the live feed!)
    generateCommentary(ball)
      .then(async (aiLine) => {
        if (!aiLine || aiLine === ball.commentary) return;
        await Ball.updateOne({ _id: ball._id }, { $set: { commentary: aiLine } });
        if (broadcast) {
          broadcast(matchId, { type: 'commentary', seq: ball.seq, commentary: aiLine });
        }
      })
      .catch(() => {
        // Ignore commentary errors so the match feed keeps running smoothly
      });

    return { ball, scorecard };
  } finally {
    isGenerating = false;
  }
}

function startDemoSimulator(broadcast) {
  if (simulatorTimer) return;
  console.log(`Starting live demo match simulator (1 ball every ${BALL_INTERVAL_MS / 1000}s)...`);

  // Kick off the first ball right away if DB is empty
  bowlNextBall(DEMO_MATCH_ID, broadcast).catch((err) =>
    console.error('Simulator error:', err.message)
  );

  simulatorTimer = setInterval(() => {
    bowlNextBall(DEMO_MATCH_ID, broadcast).catch((err) =>
      console.error('Simulator error:', err.message)
    );
  }, BALL_INTERVAL_MS);
}

function stopDemoSimulator() {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
  }
}

module.exports = {
  DEMO_MATCH_ID,
  OVERS_PER_INNINGS,
  getCurrentRoundInfo,
  bowlNextBall,
  startDemoSimulator,
  stopDemoSimulator,
};
