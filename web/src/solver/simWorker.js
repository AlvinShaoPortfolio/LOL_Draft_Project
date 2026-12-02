// Round-robin tournament for the Compare tab, run off the main thread.
// Every algorithm drafts Blue against each of the other two (Red). Each game starts from a random
// "opening" (the first bans drawn from pro ban rates) so games differ, then the algorithms take over.
// After each move the worker reports the draft so far (for the live board); after each game, its score.
import { predictWin } from "./model.js";
import { DraftState } from "./draft.js";
import { MCTS } from "./mcts.js";
import { greedyMove, alphaBetaMove, pickRateMove } from "./baselines.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let paused = false;

self.onmessage = ({ data }) => {
  if (data.type === "pause") paused = true;
  else if (data.type === "resume") paused = false;
  else run(data);
};

async function run({ model, rounds, iterations, opening, locked, moveDelay }) {
  const algos = {
    mcts: (s) => new MCTS(model, { iterations }).topMoves(s, 1)[0].champ,
    greedy: (s) => greedyMove(model, s),
    ab: (s) => alphaBetaMove(model, s).champ,
  };
  const keys = Object.keys(algos);
  const pairs = keys.flatMap((d) => keys.filter((o) => o !== d).map((o) => [d, o])); // [Blue, Red]
  let game = 0;
  for (let r = 0; r < rounds; r++) {
    for (const [drafter, opponent] of pairs) {
      let s = new DraftState(model, null, null, 0, new Set(locked));
      const history = [];
      while (!s.isDone()) {
        const c = s.step < opening ? pickRateMove(model, s) : s.currentTurn()[0] === "A" ? algos[drafter](s) : algos[opponent](s);
        s = s.nextState(c);
        history.push(c);
        self.postMessage({ type: "move", game, drafter, opponent, history: [...history] });
        await sleep(moveDelay); // lets you watch the draft fill in (and lets pause/resume messages arrive)
        while (paused) await sleep(100);
      }
      self.postMessage({ type: "result", game, drafter, opponent, history, winChance: predictWin(model, s.picks) });
      game++;
    }
  }
  self.postMessage({ type: "done" });
}
