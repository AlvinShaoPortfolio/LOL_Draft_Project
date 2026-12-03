#Experiment: with stronger counters, does MCTS pull ahead of alpha-beta?
#usage: python counter_ab.py <scale>     (uses data/games_counter<scale>.csv made by counter_sweep.py; 1 = data/games.csv)
import os
import random
import sys

os.environ["COUNTER_SCALE"] = sys.argv[1] if len(sys.argv) > 1 else "1"   #must be set before importing rules

from learn import learn
from bots import GreedyBot, AlphaBetaBot
from mcts import MCTSBot
import experiments as E


def main():
    scale = os.environ["COUNTER_SCALE"]
    path = "data/games.csv" if scale == "1" else f"data/games_counter{scale}.csv"
    s = learn(path)
    roles, model = s["champ_roles"], s["model"]
    pr, br = s["pick_rate"], s["ban_rate"]
    ab = AlphaBetaBot(model)

    E.matchup(f"counters x{scale}", "Alpha-beta", "Greedy", ab, GreedyBot(model), roles, 100)
    E.matchup(f"counters x{scale}", "MCTS", "Alpha-beta", MCTSBot(model, pr, br, rng=random.Random(0)), ab, roles, 100)


if __name__ == "__main__":
    main()
