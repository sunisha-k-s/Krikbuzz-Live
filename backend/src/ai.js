// ai.js
// Grounded AI helpers for:
// 1. One-line ball commentary (never blocks live ball broadcast)
// 2. Fan chat moderation (blocks abuse with HTTP 422)
// 3. "Ask the match" Q&A (uses ONLY stored ball data; refuses unknown questions)
//
// If GEMINI_API_KEY is set, we call Google Gemini REST API using built-in fetch().
// If not set (or if Gemini fails), safe deterministic fallbacks run automatically.

const GEMINI_KEY = (process.env.GEMINI_API_KEY || '').trim();

// Simple helper to call Gemini REST API with a short timeout.
async function callGemini(prompt, maxTokens = 120) {
  if (!GEMINI_KEY) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(GEMINI_KEY)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: maxTokens, temperature: 0.2 },
      }),
    });

    if (!response.ok) return null;
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return text ? text.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// ---------- 1. BALL COMMENTARY ----------
function fallbackCommentary(ball) {
  const overLabel = `${ball.over - 1}.${ball.ballInOver}`;
  if (ball.isWicket) {
    return `WICKET at ${overLabel}! ${ball.bowler} removes ${ball.batter}. ${ball.wicketText || 'Big breakthrough!'}`;
  }
  if (ball.extraType === 'wide') {
    return `Wide ball from ${ball.bowler}. Extra run added for ${ball.battingTeam}.`;
  }
  if (ball.extraType === 'noball') {
    return `No-ball by ${ball.bowler}! ${ball.totalRuns} run(s) added to the total.`;
  }
  if (ball.runsBat === 6) {
    return `SIX! ${ball.batter} launches ${ball.bowler} over the rope at ${overLabel}!`;
  }
  if (ball.runsBat === 4) {
    return `FOUR! Crisp shot by ${ball.batter} off ${ball.bowler} for a boundary.`;
  }
  if (ball.runsBat === 0) {
    return `Dot ball. Tight line from ${ball.bowler} to ${ball.batter}.`;
  }
  return `${ball.runsBat} run${ball.runsBat > 1 ? 's' : ''} taken by ${ball.batter} off ${ball.bowler}.`;
}

async function generateCommentary(ball) {
  const prompt = [
    'Write ONE short, exciting cricket commentary sentence (max 18 words).',
    'Use ONLY the ball data below. Do not invent any extra stats, stadium names, or player history.',
    JSON.stringify({
      over: `${ball.over - 1}.${ball.ballInOver}`,
      batter: ball.batter,
      bowler: ball.bowler,
      runsBat: ball.runsBat,
      extraType: ball.extraType,
      totalRuns: ball.totalRuns,
      isWicket: ball.isWicket,
    }),
  ].join('\n');

  const aiText = await callGemini(prompt, 60);
  return aiText || fallbackCommentary(ball);
}

// ---------- 2. CHAT MODERATION ----------
// Word list fallback catches common abuse even when no API key is configured.
const BLOCKED_WORDS = [
  'idiot', 'stupid', 'trash', 'loser', 'kill', 'hate', 'abuse',
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'damn', 'moron',
  'scam', 'spam', 'racist', 'die', 'slur',
];

async function moderateChatMessage(text) {
  const lower = text.toLowerCase();
  const matched = BLOCKED_WORDS.find((word) => new RegExp(`\\b${word}\\b`, 'i').test(lower));
  if (matched) {
    return { allowed: false, reason: 'Contains abusive or inappropriate language.' };
  }

  // Optional LLM moderation check if Gemini key is configured
  if (GEMINI_KEY) {
    const prompt = [
      'You are a strict cricket fan chat moderator.',
      'Reply with ONLY "ALLOW" or "BLOCK".',
      'Block insults, hate speech, threats, harassment, or spam. Friendly banter like "great shot!" is ALLOW.',
      `Message: "${text}"`,
    ].join('\n');

    const verdict = await callGemini(prompt, 10);
    if (verdict && verdict.toUpperCase().includes('BLOCK')) {
      return { allowed: false, reason: 'Message flagged by AI moderation.' };
    }
  }

  return { allowed: true, reason: '' };
}

// ---------- 3. ASK THE MATCH (GROUNDED Q&A) ----------
function fallbackAnswerQuestion(question, scorecard, recentBalls) {
  const q = question.toLowerCase().trim();

  if (recentBalls.length === 0) {
    return 'No balls have been bowled yet in this match, so I cannot answer that yet.';
  }

  // Top scorer / batter questions
  if (q.includes('top scorer') || q.includes('highest scorer') || q.includes('most runs') || q.includes('leading scorer')) {
    if (!scorecard.topScorer) return 'No batting data is available yet.';
    const t = scorecard.topScorer;
    return `The top scorer in the stored match data is ${t.name} with ${t.runs} run(s) off ${t.balls} ball(s) (${t.fours} four(s), ${t.sixes} six(es)).`;
  }

  // Best bowler / most wickets
  if (q.includes('top bowler') || q.includes('best bowler') || q.includes('most wicket') || q.includes('wicket taker') || q.includes('leading bowler')) {
    if (!scorecard.topBowler) return 'No bowling data is available yet.';
    const bw = scorecard.topBowler;
    return `The leading bowler in the stored match data is ${bw.name} with ${bw.wickets} wicket(s) for ${bw.runs} run(s) in ${bw.overs} over(s).`;
  }

  // Run rate
  if (q.includes('run rate') || q.includes('rpo')) {
    return `The current run rate for ${scorecard.battingTeam} is ${scorecard.runRate} runs per over (${scorecard.runs}/${scorecard.wickets} in ${scorecard.overs} overs).`;
  }

  // Boundaries / fours / sixes
  if (q.includes('six') || q.includes('6s')) {
    return `In the current innings, ${scorecard.battingTeam} has hit ${scorecard.sixes} six(es).`;
  }
  if (q.includes('four') || q.includes('4s') || q.includes('boundar')) {
    return `In the current innings, ${scorecard.battingTeam} has hit ${scorecard.fours} four(s) and ${scorecard.sixes} six(es).`;
  }

  // Extras
  if (q.includes('extra') || q.includes('wide') || q.includes('no ball') || q.includes('noball')) {
    return `There have been ${scorecard.extras} extra run(s) in the current innings.`;
  }

  // Last ball
  if (q.includes('last ball') || q.includes('latest ball') || q.includes('previous ball')) {
    const last = recentBalls[recentBalls.length - 1];
    return `Last ball (seq #${last.seq}, over ${last.over - 1}.${last.ballInOver}): ${last.bowler} to ${last.batter} — ${last.totalRuns} run(s)${last.isWicket ? ' (WICKET!)' : ''}.`;
  }

  // Current score / wickets / overs
  if (q.includes('score') || q.includes('wicket') || q.includes('over') || q.includes('status') || q.includes('target')) {
    const targetText = scorecard.target ? ` Target is ${scorecard.target}.` : '';
    return `${scorecard.battingTeam} is ${scorecard.runs}/${scorecard.wickets} in ${scorecard.overs} overs (run rate ${scorecard.runRate}).${targetText}`;
  }

  // If the question asks something NOT in our match records, refuse honestly!
  return 'I can only answer questions using the stored match data (score, wickets, overs, run rate, top scorer, top bowler, fours, sixes, extras, or last ball). I cannot answer that from the available data.';
}

async function answerMatchQuestion(question, scorecard, recentBalls) {
  // Build a compact, strictly factual snapshot from MongoDB balls only.
  const facts = {
    battingTeam: scorecard.battingTeam,
    bowlingTeam: scorecard.bowlingTeam,
    currentInnings: scorecard.currentInnings,
    score: `${scorecard.runs}/${scorecard.wickets}`,
    overs: scorecard.overs,
    runRate: scorecard.runRate,
    target: scorecard.target,
    fours: scorecard.fours,
    sixes: scorecard.sixes,
    extras: scorecard.extras,
    topScorer: scorecard.topScorer,
    topBowler: scorecard.topBowler,
    batters: scorecard.batters,
    bowlers: scorecard.bowlers,
    lastFiveBalls: recentBalls.slice(-5).map((b) => ({
      seq: b.seq,
      over: `${b.over - 1}.${b.ballInOver}`,
      batter: b.batter,
      bowler: b.bowler,
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      extraType: b.extraType,
    })),
  };

  if (GEMINI_KEY) {
    const prompt = [
      'You are "Ask the Match", a strictly grounded cricket stats assistant.',
      'RULES:',
      '1. Answer ONLY using the JSON MATCH DATA below.',
      '2. NEVER invent, guess, or recall any number, player stat, career record, weather, or prediction.',
      '3. If the JSON does not contain the answer, reply: "I cannot answer that from the stored match data."',
      '4. Keep the answer concise (1-2 sentences).',
      '',
      `JSON MATCH DATA: ${JSON.stringify(facts)}`,
      '',
      `QUESTION: ${question}`,
    ].join('\n');

    const aiAnswer = await callGemini(prompt, 120);
    if (aiAnswer) {
      return { answer: aiAnswer, source: 'gemini' };
    }
  }

  return {
    answer: fallbackAnswerQuestion(question, scorecard, recentBalls),
    source: 'grounded-fallback',
  };
}

module.exports = { generateCommentary, moderateChatMessage, answerMatchQuestion };
