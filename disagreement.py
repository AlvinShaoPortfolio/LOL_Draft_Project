#Experiment: at each MCTS turn, what would Greedy have done instead, and why do they differ?
#usage: python disagreement.py <counter scale> <num drafts>
#judge side: uses rules.py only to label moves (e.g. "is this a real counter?")
import os
import random
import sys
from collections import Counter

os.environ["COUNTER_SCALE"] = sys.argv[1] if len(sys.argv) > 1 else "1"   #must be set before importing rules

import rules
from learn import learn
from bots import GreedyBot
from mcts import MCTSBot
from draft import DRAFT_STATE, DRAFT_ORDER


def role_of(champ, roles):
    return next(iter(roles[champ]))


#labels one disagreement between MCTS's move and Greedy's move at the same state
def label(state, team, action, mcts_move, greedy_move, roles):
    opponent = "B" if team == "A" else "A"
    if action == "ban":
        g_role = role_of(greedy_move, roles)
        if state.picks[opponent][g_role] is not None:
            return "ban: Greedy would waste it (opponent already has that role)"
        return "ban: different target"
    m_role = role_of(mcts_move, roles)
    enemy = state.picks[opponent][m_role]
    if enemy is not None:
        if rules.counter[mcts_move][enemy] > 0:
            return "pick: counter-pick vs a locked-in laner"
        return "pick: vs a locked-in laner, not a counter"
    return "pick: different choice before seeing the opposing laner"


def main():
    num_drafts = int(sys.argv[2]) if len(sys.argv) > 2 else 40
    scale = os.environ["COUNTER_SCALE"]
    path = "data/games.csv" if scale in ("1", "1.0") else f"data/games_counter{scale}.csv"
    s = learn(path)
    roles = s["champ_roles"]
    mcts = MCTSBot(s["model"], s["pick_rate"], s["ban_rate"], rng=random.Random(0))
    greedy = GreedyBot(s["model"])

    turns = 0
    labels = Counter()
    for d in range(num_drafts):
        mcts_team = "A" if d % 2 == 0 else "B"
        state = DRAFT_STATE(roles)
        while not state.is_done():
            team, action = DRAFT_ORDER[state.step]
            if team == mcts_team:
                m, g = mcts.choose_move(state), greedy.choose_move(state)
                turns += 1
                if m != g:
                    labels[label(state, team, action, m, g, roles)] += 1
                move = m
            else:
                move = greedy.choose_move(state)
            state = state.next_state(move)

    disagree = sum(labels.values())
    print(f"counters x{scale}: {turns} MCTS turns, agreed with Greedy on {turns - disagree} ({(turns - disagree) / turns:.0%}), "
          f"disagreed on {disagree} ({disagree / turns:.0%})")
    for name, n in labels.most_common():
        print(f"  {n:>4}  {name}")


if __name__ == "__main__":
    main()
