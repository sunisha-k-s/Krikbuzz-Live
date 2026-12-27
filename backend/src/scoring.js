// scoring.js
// Pure cricket calculation helpers (no database calls) so they are easy to read and unit test.

const VALID_BUCKETS = ['0-5', '6-10', '11+'];

// Turns total runs in an over into one of the three prediction buckets.
function getBucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

// Scores a fan's prediction:
// - Exact bucket match  -> 10 points
// - Adjacent bucket     -> 3 points
// - Far bucket          -> 0 points
function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = getBucketForRuns(actualRuns);
  if (predictedBucket === actualBucket) {
    return { actualBucket, points: 10 };
  }

  const predIndex = VALID_BUCKETS.indexOf(predictedBucket);
  const actualIndex = VALID_BUCKETS.indexOf(actualBucket);
  const distance = Math.abs(predIndex - actualIndex);

  if (distance === 1) {
    return { actualBucket, points: 3 };
  }
  return { actualBucket, points: 0 };
}

// Formats legal ball count into standard cricket overs text, e.g. 7 legal balls -> "1.1".
function formatOvers(legalBalls) {
  const completedOvers = Math.floor(legalBalls / 6);
  const remainingBalls = legalBalls % 6;
  return `${completedOvers}.${remainingBalls}`;
}

// Computes the full scorecard for a list of balls in ONE round of a match.
function computeScorecard(balls, oversPerInnings = 5) {
  const inningsMap = {
    1: { innings: 1, battingTeam: 'IND', bowlingTeam: 'AUS', runs: 0, wickets: 0, legalBalls: 0, fours: 0, sixes: 0, extras: 0 },
    2: { innings: 2, battingTeam: 'AUS', bowlingTeam: 'IND', runs: 0, wickets: 0, legalBalls: 0, fours: 0, sixes: 0, extras: 0 },
  };

  const batterStats = {}; // name -> { runs, balls, fours, sixes }
  const bowlerStats = {}; // name -> { runsConceded, wickets, legalBalls }

  for (const ball of balls) {
    const inn = inningsMap[ball.innings] || inningsMap[1];
    inn.battingTeam = ball.battingTeam || inn.battingTeam;
    inn.bowlingTeam = ball.bowlingTeam || inn.bowlingTeam;
    inn.runs += ball.totalRuns;
    inn.extras += ball.extraRuns || 0;
    if (ball.isLegal) inn.legalBalls += 1;
    if (ball.isWicket) inn.wickets += 1;
    if (ball.runsBat === 4) inn.fours += 1;
    if (ball.runsBat === 6) inn.sixes += 1;

    // Track batting totals
    if (!batterStats[ball.batter]) {
      batterStats[ball.batter] = { name: ball.batter, runs: 0, balls: 0, fours: 0, sixes: 0 };
    }
    batterStats[ball.batter].runs += ball.runsBat;
    if (ball.extraType !== 'wide') {
      batterStats[ball.batter].balls += 1;
    }
    if (ball.runsBat === 4) batterStats[ball.batter].fours += 1;
    if (ball.runsBat === 6) batterStats[ball.batter].sixes += 1;

    // Track bowling totals
    if (!bowlerStats[ball.bowler]) {
      bowlerStats[ball.bowler] = { name: ball.bowler, runs: 0, wickets: 0, legalBalls: 0 };
    }
    bowlerStats[ball.bowler].runs += ball.totalRuns;
    if (ball.isLegal) bowlerStats[ball.bowler].legalBalls += 1;
    if (ball.isWicket) bowlerStats[ball.bowler].wickets += 1;
  }

  // Decide which innings is currently active
  const lastBall = balls[balls.length - 1] || null;
  const currentInnings = lastBall ? lastBall.innings : 1;
  const current = inningsMap[currentInnings];

  const oversText = formatOvers(current.legalBalls);
  const oversDecimal = current.legalBalls / 6;
  const runRate = oversDecimal > 0 ? Number((current.runs / oversDecimal).toFixed(2)) : 0;

  // Determine the next over open for predictions
  const startedOversInCurrentInnings = Math.floor(current.legalBalls / 6) + 1;
  const currentOver = lastBall ? lastBall.over : 0;
  let nextPredictionInnings = currentInnings;
  let nextPredictionOver = 1;

  if (balls.length === 0) {
    nextPredictionInnings = 1;
    nextPredictionOver = 1;
  } else if (currentOver >= oversPerInnings && current.legalBalls >= oversPerInnings * 6) {
    // End of innings -> next over belongs to innings 2 (or new round)
    nextPredictionInnings = currentInnings === 1 ? 2 : 1;
    nextPredictionOver = 1;
  } else {
    // Current over has started so it is locked; next over is open
    nextPredictionInnings = currentInnings;
    nextPredictionOver = Math.max(currentOver + 1, startedOversInCurrentInnings);
    if (nextPredictionOver > oversPerInnings) {
      nextPredictionInnings = currentInnings === 1 ? 2 : 1;
      nextPredictionOver = 1;
    }
  }

  const batters = Object.values(batterStats).sort((a, b) => b.runs - a.runs);
  const bowlers = Object.values(bowlerStats)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .map((bw) => ({ ...bw, overs: formatOvers(bw.legalBalls) }));

  const target = currentInnings === 2 ? inningsMap[1].runs + 1 : null;

  return {
    currentInnings,
    battingTeam: current.battingTeam,
    bowlingTeam: current.bowlingTeam,
    runs: current.runs,
    wickets: current.wickets,
    legalBalls: current.legalBalls,
    overs: oversText,
    runRate,
    fours: current.fours,
    sixes: current.sixes,
    extras: current.extras,
    target,
    currentOver,
    oversPerInnings,
    latestSeq: lastBall ? lastBall.seq : 0,
    nextPrediction: { innings: nextPredictionInnings, over: nextPredictionOver },
    innings1: {
      ...inningsMap[1],
      overs: formatOvers(inningsMap[1].legalBalls),
    },
    innings2: {
      ...inningsMap[2],
      overs: formatOvers(inningsMap[2].legalBalls),
    },
    batters,
    bowlers,
    topScorer: batters[0] || null,
    topBowler: bowlers[0] || null,
  };
}

// Checks whether a prediction for (innings, over) is locked because that over has started.
function isOverLocked(ballsInRound, innings, over) {
  return ballsInRound.some(
    (b) => b.innings > innings || (b.innings === innings && b.over >= over)
  );
}

// Calculates total runs scored in a specific (innings, over) of a round.
function getOverRuns(ballsInRound, innings, over) {
  return ballsInRound
    .filter((b) => b.innings === innings && b.over === over)
    .reduce((sum, b) => sum + b.totalRuns, 0);
}

module.exports = {
  VALID_BUCKETS,
  getBucketForRuns,
  scorePrediction,
  formatOvers,
  computeScorecard,
  isOverLocked,
  getOverRuns,
};
