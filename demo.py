#Live demo for the presentation: MCTS drafts against Greedy step by step,
#then the finished draft is played out roll by roll.
#usage: python demo.py [seed]
import random
import sys

from learn import learn
from bots import GreedyBot
from mcts import MCTSBot
from draft import DRAFT_STATE, DRAFT_ORDER
from referee import exact_win_prob, demo_match


def main(seed=7):
    s = learn()
    roles = s["champ_roles"]
    mcts = MCTSBot(s["model"], s["pick_rate"], s["ban_rate"], iterations=500, rng=random.Random(seed))
    greedy = GreedyBot(s["model"])
    drafters = {"A": ("MCTS", mcts), "B": ("Greedy", greedy)}

    #the draft, one step at a time
    print("=== DRAFT (A = MCTS, B = Greedy) ===")
    state = DRAFT_STATE(roles)
    while not state.is_done():
        team, action = DRAFT_ORDER[state.step]
        name, drafter = drafters[team]
        if name == "MCTS":
            top = mcts.top_moves(state)
            options = ", ".join(f"{c} ({p:.0%})" for c, _, p in top)
            champ = top[0][0]
            print(f"step {state.step + 1:>2}: {team} {action:<4} {champ:>2}   MCTS top 3: {options}")
        else:
            champ = drafter.choose_move(state)
            print(f"step {state.step + 1:>2}: {team} {action:<4} {champ:>2}")
        state = state.next_state(champ)

    #final teams
    print("\n=== FINAL TEAMS ===")
    for team in ["A", "B"]:
        print(f"{team} ({drafters[team][0]}): {state.picks[team]}")
    print(f"true chance MCTS wins: {exact_win_prob(state.picks):.1%}")

    #the match, roll by roll
    print("\n=== MATCH ===")
    winner = demo_match(state.picks, random.Random(seed))
    print(f"\nwinner: {drafters[winner][0]}")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 7)
