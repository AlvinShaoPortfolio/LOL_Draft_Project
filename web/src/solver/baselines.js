// The other drafters shown in the Compare tab (ports of GreedyBot and AlphaBetaBot in bots.py).
import { predictWin } from "./model.js";

// Greedy: always takes the highest-rated legal champion, for picks and bans alike.
// It never thinks about the opponent's next move (so it can waste bans on roles they've filled).
export function greedyMove(model, state) {
  const moves = state.legalMoves();
  return moves.reduce((best, c) => (model.weights[c] > model.weights[best] ? c : best), moves[0]);
}

// legal moves, best-rated first; bans skip roles the opponent already filled
function orderedMoves(model, state, beam) {
  let moves = state.legalMoves();
  const [team, action] = state.currentTurn();
  if (action === "ban") {
    const opponent = team === "A" ? "B" : "A";
    const useful = moves.filter((c) => state.picks[opponent][model.champRole[c]] === null);
    if (useful.length) moves = useful;
  }
  return moves.sort((x, y) => model.weights[y] - model.weights[x]).slice(0, beam);
}

// past the search depth: both teams take the highest-rated option until the draft ends
function greedyFinish(model, state, beam) {
  while (!state.isDone()) state = state.nextState(orderedMoves(model, state, beam)[0]);
  return predictWin(model, state.picks);
}

// minimax with alpha-beta pruning: team A maximizes A's win chance, team B minimizes it
function alphabeta(model, state, depth, alpha, beta, beam) {
  if (state.isDone()) return predictWin(model, state.picks);
  if (depth === 0) return greedyFinish(model, state, beam);
  const maximizing = state.currentTurn()[0] === "A";
  let value = maximizing ? -1 : 2;
  for (const c of orderedMoves(model, state, beam)) {
    const v = alphabeta(model, state.nextState(c), depth - 1, alpha, beta, beam);
    if (maximizing) {
      value = Math.max(value, v);
      alpha = Math.max(alpha, value);
    } else {
      value = Math.min(value, v);
      beta = Math.min(beta, value);
    }
    if (alpha >= beta) break; // the other team already has a better option elsewhere: prune
  }
  return value;
}

// best move for the team whose turn it is, plus that team's win chance under perfect play
export function alphaBetaMove(model, state, { depth = 2, beam = 10 } = {}) {
  const team = state.currentTurn()[0];
  let best = null;
  let bestA = null;
  for (const c of orderedMoves(model, state, beam)) {
    const v = alphabeta(model, state.nextState(c), depth - 1, -1, 2, beam);
    if (bestA === null || (team === "A" ? v > bestA : v < bestA)) {
      best = c;
      bestA = v;
    }
  }
  return { champ: best, winChance: team === "A" ? bestA : 1 - bestA };
}

// Pick-rate drafter: plays like an average pro team. Picks are drawn in proportion to how often
// pros picked each champion (bans: how often they banned it). Used for random tournament openings.
export function pickRateMove(model, state, rng = Math.random) {
  const moves = state.legalMoves();
  const rates = state.currentTurn()[1] === "ban" ? model.banRate : model.pickRate;
  const w = moves.map((c) => (rates[c] ?? 0) + 1e-4);
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < moves.length; i++) if ((r -= w[i]) <= 0) return moves[i];
  return moves[moves.length - 1];
}
