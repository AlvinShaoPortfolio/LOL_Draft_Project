# LoL Draft Solver 

**Live demo:** https://alvinshaoportfolio.github.io/LOL_Draft_Project/

# Report

## The problem

League of legends is a 5v5 MOBA where you select your champions and battle against another team to collect resources and objectives on the map. As you compete for resources you become stronger and you win when you capture the enemy’s nexus or base. 

The map is made up of three lanes and a jungle. The 5 roles consist of your two solo laners in the top and mid lane, a jungler, and a bot laner and a support. Before you load into the game you have to select your champions. 

- Laning: [BLG vs T1, Game 4, Worlds 2026 semifinal](https://youtu.be/a9qRoxg-74Y?t=773)
- Teamfighting: [BLG vs T1, Game 4, Worlds 2026 semifinal](https://youtu.be/a9qRoxg-74Y?t=1477)

This is done through a phase known as draft where you ban and select champions based on their individual strengths, their ability to synergize with each other, and how strong they are against the enemy champions.

- Drafting: [BLG vs T1, Game 4, Worlds 2026 semifinal](https://youtu.be/a9qRoxg-74Y?t=1)

There are two sides, blue and red. The order of drafting basically starts with 3 bans on each side.

My project will revolve around this part of league of legends. Essentially, can we figure out how to optimally draft champions to consistently have an edge over the enemy team?

## Draft as a Search Problem

![State and action: how one move changes the draft state](Presentation%20Images/States.png)

Draft is a 2 person, turn based game. 

A state holds the bans, each team’s picks, and the turn number. 

Our initial state has no picks, no bans, and is at turn 0. 

Each action or move adds a champion to the current team’s picks or bans and moves onto the next turn. 

The legal actions are champions that haven’t been banned or picked. If it is a pick turn then they also must be able to play a role that has not been taken yet.

Our terminal state is at turn 20 or when all moves have been taken. At this state we will take the draft and use our win model to score the draft. The score is Blue’s win chance so Blue wants to keep it high while Red wants to keep it low.


## 2. Approach

### Synthetic world 

With League of Legends game data, if our solver were to recommend a character there's no way to actually decide whether that was or wasn't the best pick.

So the approach I decided on was to create a synthetic League of Legends made up of 60 characters. These 60 characters have their own hidden strengths, counters, and synergies. Since I created all the champion stats, I can measure the true win chance of every draft the solver makes.

**Simulating data:** 
I have 2 bots that look at each champion that is selectable and randomly select champions weighted more towards stronger champions. So strong champions get picked more often.

Then I have a function that gives a point to whichever individual wins their matchup and then 2 points for whatever team wins a fight. Each of these are determined by a roll and whatever team gets 4/7 points wins the match.

### Win model

So from the 40,000 simulated games we need to figure out the actual individual strength of each champion, their counters, and their synergies. So as I go through each of these games, I am nudging the stats for each of these 3 stats up or down slightly. After a large sample of games the real effects start to add up.

### MCTS

![MCTS iteration 1](Presentation%20Images/mcts_iteration_1.png)

![MCTS iteration 2](Presentation%20Images/mcts_iteration_2.png)

![MCTS iteration 3](Presentation%20Images/mcts_iteration_3.png)

![MCTS iteration 4](Presentation%20Images/mcts_iteration_4.png)

![MCTS iteration 5](Presentation%20Images/mcts_iteration_5.png)

![MCTS iteration 6](Presentation%20Images/mcts_iteration_6.png)

Since the search space is absolutely huge depending on the number of champions in the world it is impractical to exhaustively search for the optimal pick. So instead of exhaustively searching, we can use MCTS to walk through promising choices and to simulate games to find a pick that is close to optimal.

So how MCTS works is lets say we are at a state where there are 3 characters to pick: Ashe, Caitlyn, and Vayne. The current draft is the root and there are 3 untried moves. With each iteration we run 4 steps: select, expand, rollout, backpropagation.

**Selection:** Selection walks down the tree using UCB1 until it reaches a node that can expand. Then expansion adds a new child there. If the draft is finished then the draft gets scored.

Using UCB1 we balance exploitation and exploration. So basically how well the move has scored so far and how often a child has been visited (less visits the bigger the bonus).

| Child   | Visits | Avg   | Explore bonus (c = 0.03)      | UCB1  |
|---|---|---|---|---|
| Ashe    | 60     | 0.540 | 0.03 × √(ln 100 / 60) = 0.008 | 0.548 |
| Caitlyn | 35     | 0.535 | 0.03 × √(ln 100 / 35) = 0.011 | 0.546 |
| Vayne   | 5      | 0.525 | 0.03 × √(ln 100 / 5) = 0.029  | 0.554 |

So even though Ashe has a higher avg win rate, because Vayne's exploration has been such a small sample the UCB1 formula picks Vayne because of the explorative bonus.

**Expansion:** 
Adds one new child per iteration if there are new children to add.

**Rollouts:** 
From a given node we roll out the remaining draft by picking each remaining champion at random weighted by the champion strengths, so stronger champions get picked more often. Then we score the finished draft with the full win model, including strengths, counters and synergies.

**Backpropagation:** 
Take the rollout score and walk the path back up to the root. Each node on the path gets a visit and adds the score to the total. For example, if the rollout through Vayne scored Blue 0.60, Vayne goes from 5 visits with an average of 0.525 to 6 visits with an average of 0.538, and the root goes to 101 visits. Those new averages and visit counts are what UCB1 uses in the next iteration. After thousands of iterations, MCTS picks the move with the most visits.

### Baselines

- **Greedy:** 
Take the champion that has the highest learned strength.

- **Alpha-beta with minimax:**

![Alpha-beta pruning example](Presentation%20Images/alpha_beta.png)

Looks 2 moves ahead, our pick and then the enemy's best reply. It only looks at the top 10 champions by learned strength, and after those 2 moves it finishes the rest of the draft greedily and scores it with the win model. Minimax assumes the enemy will always pick whatever is worst for us, so we pick the move whose worst case is the best. If an option is already worse than something we've found, we stop checking it, so it's faster but still gets the same answer.

## 3. Evaluation

| Tweak | Result |
|---|---|
| MCTS vs Random / Pick-rate / Greedy | 64.6% / 62.0% / 51.9% |
| Iterations 50 → 2,000 | 47.7% → 53.2% vs Greedy |
| Exploration c 1.4 → 0.03 | 49.4% → 51.9% vs Greedy |
| Rollouts random / pick-rate / model | 51.5% / 51.9% / 52.4% vs Greedy |
| True rules instead of learned model | 56.0% vs Greedy |
| Counter strength x1 / x2 / x3 / x4 | 51.9 / 51.3 / 56.8 / 56.0% (true rules: 56.0 / 58.5 / 59.7 / 60.9%) |
| MCTS vs Alpha-beta (synthetic) | ~50% |
| MCTS vs Greedy disagreement | 86–90% of turns |
| Real data, each vs MCTS opponent (60 games) | MCTS 51.7%, Alpha-beta 48.9%, Greedy 48.4% |

### Search parameters 
Iterations:
How many simulated MCTS runs before choosing a move. I tried 50 and 2000 and the winrates went from 47.7% to 53.2%. At 50 there is too few rollouts so it had too much noise. So increasing the number of iterations made the average settle more towards the truth.

C:
c controls the exploration bonus in the UCB1 formula. When I lowered it from 1.4 --> 0.03 it balanced exploitation better which led the model to be able to focus on good sub branches. 

rollouts:
The way i selected rollouts was to randomly pick champions for the rollouts but weighted more towards stronger champions so the drafts would look more like real drafts.

### Learned model vs true rules
For the simulated game, the true rule winrate sits at about 56% while the learned model sits around 52%. The disparity is winrate is due to my model's mistakes. 

If I make counters 3x stronger in the simulated games, MCTS's win rate goes up to 56.8%, because looking ahead to punish picks matters more when counters are stronger.

### Greedy, Alpha-beta, real data

MCTS beats Random 64.6%, Pick-rate 62.0%, Greedy 51.9%.

It disagrees with Greedy on 86–90% of turns.

MCTS roughly ties alpha beta in the synthetic world.

Real data: MCTS 51.7%, alpha-beta 48.9%, Greedy 48.4%.

## 4. Limitations and future work

- It is currently not possible to flexibly draft picks that can fit multiple roles.


# Running the code

## Requirements

- Python 3.10+ with `scikit-learn`, `scipy`, `pandas`
  (`pip install scikit-learn scipy pandas`)
- Node 18+ (only for running the website locally)

```bash
# 1. Synthetic world: generate 40,000 games (data/games.csv)
python generator.py

# 2. Experiments (learns the win model, then runs drafter matchups; appends to results/results.csv)
python experiments.py all          # or one of: model, bots, main, iterations, exploration, rollout, alphabeta, upper
python counter_sweep.py 3          # counter strength x3
python disagreement.py 1 100       # where MCTS and Greedy disagree

# 3. Terminal demo: MCTS vs Greedy, drafted step by step and played out
python demo.py

# 4. Real data: build the model the website uses
python real_prep.py
python real_learn.py

# 5. Website (local)
cd web && npm install && npm run dev
```
