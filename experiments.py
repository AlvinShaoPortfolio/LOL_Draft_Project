#Experiments: runs the comparisons for the presentation and appends them to results/results.csv
#usage: python experiments.py <experiment name>   (or "all")
#this is the JUDGE side, so it uses referee.py through tournament.py
import csv
import os
import random
import statistics
import sys
import time

from learn import learn, accuracy
from bots import RandomBot, PickRateBot, GreedyBot, AlphaBetaBot
from mcts import MCTSBot
from tournament import run_matchup
import referee

RESULTS = "results/results.csv"


#scores drafts with the TRUE hidden rules -- diagnostic only (upper bound), never used by the solver
class TrueRules:
    def predict_win(self, picks):
        return referee.exact_win_prob(picks)


def save(experiment, name_1, name_2, chance, wins, num_drafts, seconds):
    new_file = not os.path.exists(RESULTS)
    with open(RESULTS, "a", newline="") as f:
        w = csv.writer(f)
        if new_file:
            w.writerow(["experiment", "drafter", "opponent", "true_win_chance", "wins", "drafts", "seconds"])
        w.writerow([experiment, name_1, name_2, round(chance, 4), wins, num_drafts, round(seconds)])
    print(f"[{experiment}] {name_1} vs {name_2}: true win chance {chance:.1%}, record {wins}-{num_drafts - wins} ({seconds:.0f}s)")


def matchup(experiment, name_1, name_2, d1, d2, roles, num_drafts):
    t = time.time()
    chance, wins = run_matchup(d1, d2, roles, num_drafts)
    save(experiment, name_1, name_2, chance, wins, num_drafts, time.time() - t)


def main(which):
    s = learn()
    roles, model = s["champ_roles"], s["model"]
    pr, br = s["pick_rate"], s["ban_rate"]
    rand = RandomBot(random.Random(1))
    pickrate = PickRateBot(pr, br, random.Random(2))
    greedy = GreedyBot(model)

    def mcts(iters=500, c=0.03, rollout="pickrate", m=model, seed=0):
        return MCTSBot(m, pr, br, iterations=iters, c=c, rollout=rollout, rng=random.Random(seed))

    #win model quality: accuracy, and how closely its predictions follow the true odds
    if which in ("model", "all"):
        test = s["test"][:2000]
        pred = [model.predict_win(g) for g in test]
        truth = [referee.exact_win_prob(g) for g in test]
        true_acc = sum((t >= 0.5) == (g["a_win"] == 1) for t, g in zip(truth, test)) / len(test)
        print(f"[model] test accuracy {accuracy(model, s['test']):.3f} | true-rules accuracy (ceiling) {true_acc:.3f} "
              f"| corr(predicted, true odds) {statistics.correlation(pred, truth):.2f}")

    #baselines against each other
    if which in ("bots", "all"):
        matchup("bots", "Greedy", "Random", greedy, rand, roles, 1000)
        matchup("bots", "Pick-rate", "Random", pickrate, rand, roles, 1000)
        matchup("bots", "Greedy", "Pick-rate", greedy, pickrate, roles, 1000)

    #main result: MCTS against every baseline
    if which in ("main", "all"):
        matchup("main", "MCTS", "Random", mcts(), rand, roles, 200)
        matchup("main", "MCTS", "Pick-rate", mcts(), pickrate, roles, 200)
        matchup("main", "MCTS", "Greedy", mcts(), greedy, roles, 200)

    #parameter: number of iterations
    if which in ("iterations", "all"):
        for iters, n in [(50, 200), (200, 200), (1000, 100)]:
            matchup("iterations", f"MCTS {iters} iters", "Greedy", mcts(iters=iters), greedy, roles, n)

    #parameter: exploration constant (textbook 1.4 vs tuned)
    if which in ("exploration", "all"):
        for c in [1.4, 0.3]:
            matchup("exploration", f"MCTS c={c}", "Greedy", mcts(c=c), greedy, roles, 200)

    #design choice: how rollouts finish the draft
    if which in ("rollout", "all"):
        for r in ["random", "model"]:
            matchup("rollout", f"MCTS {r} rollouts", "Greedy", mcts(rollout=r), greedy, roles, 200)

    #minimax with alpha-beta (depth 2, beam 10) against the baselines and MCTS
    if which in ("alphabeta", "all"):
        ab = AlphaBetaBot(model)
        matchup("alphabeta", "Alpha-beta", "Random", ab, rand, roles, 200)
        matchup("alphabeta", "Alpha-beta", "Pick-rate", ab, pickrate, roles, 200)
        matchup("alphabeta", "Alpha-beta", "Greedy", ab, greedy, roles, 200)
        matchup("alphabeta", "MCTS", "Alpha-beta", mcts(), ab, roles, 200)
        #MCTS with the website's settings: ban pruning + competent (model) rollouts
        web = MCTSBot(model, pr, br, rollout="model", prune_bans=True, rng=random.Random(0))
        matchup("alphabeta", "MCTS (web settings)", "Greedy", web, greedy, roles, 200)
        matchup("alphabeta", "MCTS (web settings)", "Alpha-beta", web, ab, roles, 200)

    #parameter: does more search let MCTS pull ahead of alpha-beta? (not in "all": slow)
    if which == "abiters":
        ab = AlphaBetaBot(model)
        matchup("abiters", "MCTS 2000 iters", "Alpha-beta", mcts(iters=2000), ab, roles, 100)
        web = MCTSBot(model, pr, br, iterations=2000, rollout="model", prune_bans=True, rng=random.Random(0))
        matchup("abiters", "MCTS 2000 iters (web settings)", "Alpha-beta", web, ab, roles, 100)

    #upper bound: same search, but scored with the true rules instead of the learned model
    if which in ("upper", "all"):
        matchup("upper", "MCTS + true rules", "Greedy", mcts(m=TrueRules()), greedy, roles, 40)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "all")
