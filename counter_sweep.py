#Experiment: does MCTS's edge over Greedy grow when counters matter more?
#usage: python counter_sweep.py <scale>     (1 = default world, 2 = counters twice as strong, ...)
#each scale gets its own games file, so data/games.csv (the default world) is untouched
import os
import random
import sys
import time

os.environ["COUNTER_SCALE"] = sys.argv[1] if len(sys.argv) > 1 else "1"   #must be set before importing rules

import generator
from learn import learn
from bots import GreedyBot
from mcts import MCTSBot
import experiments as E


def main():
    scale = os.environ["COUNTER_SCALE"]
    path = f"data/games_counter{scale}.csv"
    generator.save(generator.generate(generator.NUM_GAMES), path)

    s = learn(path)
    roles, model = s["champ_roles"], s["model"]
    pr, br = s["pick_rate"], s["ban_rate"]
    greedy = GreedyBot(model)

    mcts = MCTSBot(model, pr, br, rng=random.Random(0))
    E.matchup(f"counters x{scale}", "MCTS", "Greedy", mcts, greedy, roles, 100)

    upper = MCTSBot(E.TrueRules(), pr, br, rng=random.Random(0))
    E.matchup(f"counters x{scale}", "MCTS + true rules", "Greedy", upper, greedy, roles, 40)


if __name__ == "__main__":
    main()
