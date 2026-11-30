// Port of mcts.py: Monte Carlo Tree Search drafter.
import { predictWin } from "./model.js";

// moves the solver considers. For bans, only champions in roles the OPPONENT still needs:
// banning a role the opponent already filled is wasted (they can't pick it anyway) and only
// removes options from your own team. Pruning these also leaves more simulations for real choices.
// (you can still ban anything yourself; this only filters the solver's search)
export function candidateMoves(state) {
  const moves = state.legalMoves();
  const [team, action] = state.currentTurn();
  if (action !== "ban") return moves;
  const opponent = team === "A" ? "B" : "A";
  const useful = moves.filter((c) => state.picks[opponent][state.model.champRole[c]] === null);
  return useful.length ? useful : moves;
}

// one node = one draft state in the search tree
class Node {
  constructor(state, parent = null, move = null) {
    this.state = state;
    this.parent = parent;
    this.move = move; // the champion picked/banned to get here
    this.children = [];
    this.untried = state.isDone() ? [] : candidateMoves(state); // moves not expanded yet
    this.visits = 0;
    this.aValue = 0; // sum of team A's win chance over every rollout through here
  }

  teamToMove() {
    return this.state.currentTurn()[0];
  }
}

export class MCTS {
  // c is small because win chances only range ~0.45-0.55 (the textbook 1.4 drowns that out)
  constructor(model, { iterations = 500, c = 0.03, rollout = "model" } = {}) {
    this.model = model;
    // how simulated drafters behave in rollouts:
    //   "model"    -> competent: lean toward champions the model rates highly (so bans matter)
    //   "pickrate" -> typical: popular champions more likely
    this.rolloutPolicy = rollout;
    this.iterations = iterations;
    this.c = c;
  }

  // top n moves as { champ, visits, winChance } for the team whose turn it is
  topMoves(state, n = 3) {
    const root = this.search(state);
    const team = root.teamToMove();
    return [...root.children]
      .sort((x, y) => y.visits - x.visits)
      .slice(0, n)
      .map((ch) => ({ champ: ch.move, visits: ch.visits, winChance: this.winRate(ch, team) }));
  }

  search(state) {
    const root = new Node(state);
    for (let i = 0; i < this.iterations; i++) {
      let node = this.select(root); // 1. selection
      node = this.expand(node); // 2. expansion
      const aChance = this.rollout(node); // 3. rollout + evaluation
      this.backpropagate(node, aChance); // 4. backpropagation
    }
    return root;
  }

  // 1. walk down with UCB1 until a node still has untried moves (or the draft is over)
  select(node) {
    while (node.untried.length === 0 && node.children.length > 0) {
      let best = null;
      let bestScore = -Infinity;
      for (const child of node.children) {
        const s = this.ucb1(node, child);
        if (s > bestScore) {
          bestScore = s;
          best = child;
        }
      }
      node = best;
    }
    return node;
  }

  // 2. add one untried move as a new child
  expand(node) {
    if (node.state.isDone()) return node;
    const k = Math.floor(Math.random() * node.untried.length);
    const move = node.untried.splice(k, 1)[0];
    const child = new Node(node.state.nextState(move), node, move);
    node.children.push(child);
    return child;
  }

  // 3. finish the draft quickly (weighted by pick/ban rates), then score it with the win model
  rollout(node) {
    let state = node.state;
    while (!state.isDone()) state = state.nextState(this.rolloutMove(state));
    return predictWin(this.model, state.picks);
  }

  // 4. add this rollout's result to every node on the path back to the root
  backpropagate(node, aChance) {
    while (node !== null) {
      node.visits += 1;
      node.aValue += aChance;
      node = node.parent;
    }
  }

  // average win chance for the team choosing at parent + exploration bonus
  ucb1(parent, child) {
    const exploit = this.winRate(child, parent.teamToMove());
    const explore = this.c * Math.sqrt(Math.log(parent.visits) / child.visits);
    return exploit + explore;
  }

  winRate(node, team) {
    const avgA = node.aValue / node.visits;
    return team === "A" ? avgA : 1 - avgA;
  }

  // one rollout move, chosen by the rollout policy
  rolloutMove(state) {
    const moves = candidateMoves(state);
    let weights;
    if (this.rolloutPolicy === "model") {
      // 0.03 = how sharply it prefers the strongest options
      weights = moves.map((c) => Math.exp(this.model.weights[c] / 0.03));
    } else {
      const rates = state.currentTurn()[1] === "ban" ? this.model.banRate : this.model.pickRate;
      weights = moves.map((c) => rates[c] + 1e-6);
    }
    let r = Math.random() * weights.reduce((x, y) => x + y, 0);
    for (let i = 0; i < moves.length; i++) {
      r -= weights[i];
      if (r <= 0) return moves[i];
    }
    return moves[moves.length - 1];
  }
}
