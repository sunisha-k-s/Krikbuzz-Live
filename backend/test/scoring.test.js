// scoring.test.js
// Unit tests for pure cricket scoring and prediction logic (uses Node's built-in test runner).
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getBucketForRuns,
  scorePrediction,
  formatOvers,
  computeScorecard,
  isOverLocked,
  getOverRuns,
} = require('../src/scoring');

test('getBucketForRuns maps runs into 0-5, 6-10, 11+', () => {
  assert.equal(getBucketForRuns(0), '0-5');
  assert.equal(getBucketForRuns(5), '0-5');
  assert.equal(getBucketForRuns(6), '6-10');
  assert.equal(getBucketForRuns(10), '6-10');
  assert.equal(getBucketForRuns(11), '11+');
  assert.equal(getBucketForRuns(24), '11+');
});

test('scorePrediction awards 10 for exact, 3 for adjacent, 0 otherwise', () => {
  assert.deepEqual(scorePrediction('0-5', 4), { actualBucket: '0-5', points: 10 });
  assert.deepEqual(scorePrediction('6-10', 8), { actualBucket: '6-10', points: 10 });
  assert.deepEqual(scorePrediction('11+', 15), { actualBucket: '11+', points: 10 });

  assert.deepEqual(scorePrediction('0-5', 7), { actualBucket: '6-10', points: 3 });
  assert.deepEqual(scorePrediction('6-10', 12), { actualBucket: '11+', points: 3 });

  assert.deepEqual(scorePrediction('0-5', 14), { actualBucket: '11+', points: 0 });
  assert.deepEqual(scorePrediction('11+', 2), { actualBucket: '0-5', points: 0 });
});

test('formatOvers counts legal balls correctly', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(7), '1.1');
});

test('computeScorecard ignores wides/no-balls when counting overs', () => {
  const balls = [
    { seq: 1, innings: 1, over: 1, ballInOver: 1, batter: 'R. Sharma', bowler: 'M. Starc', runsBat: 4, extraType: 'none', extraRuns: 0, totalRuns: 4, isLegal: true, isWicket: false, battingTeam: 'IND', bowlingTeam: 'AUS' },
    { seq: 2, innings: 1, over: 1, ballInOver: 2, batter: 'R. Sharma', bowler: 'M. Starc', runsBat: 0, extraType: 'wide', extraRuns: 1, totalRuns: 1, isLegal: false, isWicket: false, battingTeam: 'IND', bowlingTeam: 'AUS' },
    { seq: 3, innings: 1, over: 1, ballInOver: 2, batter: 'R. Sharma', bowler: 'M. Starc', runsBat: 6, extraType: 'none', extraRuns: 0, totalRuns: 6, isLegal: true, isWicket: false, battingTeam: 'IND', bowlingTeam: 'AUS' },
    { seq: 4, innings: 1, over: 1, ballInOver: 3, batter: 'R. Sharma', bowler: 'M. Starc', runsBat: 0, extraType: 'none', extraRuns: 0, totalRuns: 0, isLegal: true, isWicket: true, battingTeam: 'IND', bowlingTeam: 'AUS' },
  ];

  const sc = computeScorecard(balls, 5);
  assert.equal(sc.runs, 11);
  assert.equal(sc.wickets, 1);
  assert.equal(sc.legalBalls, 3);
  assert.equal(sc.overs, '0.3');
  assert.equal(sc.runRate, 22);
  assert.equal(sc.fours, 1);
  assert.equal(sc.sixes, 1);
  assert.equal(sc.extras, 1);
  assert.equal(sc.topScorer.name, 'R. Sharma');
  assert.equal(sc.topScorer.runs, 10);
  assert.equal(getOverRuns(balls, 1, 1), 11);
  assert.equal(isOverLocked(balls, 1, 1), true);
  assert.equal(isOverLocked(balls, 1, 2), false);
});
