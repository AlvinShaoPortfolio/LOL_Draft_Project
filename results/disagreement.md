# MCTS vs Greedy disagreement (40 drafts each, MCTS 500 iterations, c=0.03)

At every MCTS turn we also asked what Greedy would choose at the same state.

| | Default world (x1) | Counters x3 |
|---|---|---|
| MCTS turns | 400 | 400 |
| Agreed with Greedy | 41 (10%) | 56 (14%) |
| Disagreed | 359 (90%) | 344 (86%) |
| Ban: different target | 158 | 163 |
| Ban: Greedy would waste it (opponent already filled that role) | 38 | 36 |
| Pick: different choice before seeing the opposing laner | 56 | 60 |
| Pick vs locked-in laner: real counter | 46 | 57 |
| Pick vs locked-in laner: not a counter | 61 | 28 |
| **Counter-pick rate vs locked-in laner** | **43%** (about chance) | **67%** |

Takeaways
- Most disagreements are between near-equal options (MCTS picks among close values somewhat noisily).
- MCTS avoids a wasted ban about once per draft in both worlds.
- MCTS counter-picks on purpose once counters are big enough for the win model to learn them (43% -> 67%).

Reproduce: `python disagreement.py 1 40` and `python disagreement.py 3 40` (x3 needs `python counter_sweep.py 3` first).
