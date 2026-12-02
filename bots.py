#Solver: baseline drafters that MCTS is compared against.
import random
from draft import DRAFT_ORDER

#picks or bans any legal champion at random (no strategy)
class RandomBot:
    def __init__(self, rng=None):
        self.rng = rng or random.Random()

    def choose_move(self, state):
        return self.rng.choice(state.legal_moves())

#drafts like a typical player: popular champions are more likely
#picks weighted by pick rate, bans weighted by ban rate
class PickRateBot:
    def __init__(self, pick_rate, ban_rate, rng=None):
        self.pick_rate = pick_rate
        self.ban_rate = ban_rate
        self.rng = rng or random.Random()

    def choose_move(self, state):
        moves = state.legal_moves()
        _, choice = DRAFT_ORDER[state.step]
        rates = self.ban_rate if choice == "ban" else self.pick_rate
        weights = [rates[c] + 1e-6 for c in moves]  
        return self.rng.choices(moves, weights=weights)[0]

#always takes the best champion right now 
#for both picks and bans -- never thinks about what the opponent does next
class GreedyBot:
    def __init__(self, model):
        self.weights = model.weights

    def choose_move(self, state):
        moves = state.legal_moves()
        return max(moves, key=lambda c: self.weights[c])


#minimax with alpha-beta pruning: assumes BOTH teams play perfectly
#  - looks DEPTH moves ahead (each team's best reply), then fills in the rest of the draft greedily
#    and scores it with the win model
#  - only the BEAM highest-rated options are searched at each turn (the full ~60-170 is too wide)
#  - team A maximizes A's win chance, team B minimizes it; whose turn it is comes from DRAFT_ORDER
#    (the draft isn't strictly alternating, so a team can move twice in a row)
class AlphaBetaBot:
    def __init__(self, model, depth=2, beam=10):
        self.model = model
        self.weights = model.weights
        self.depth = depth
        self.beam = beam

    #legal moves, best-rated first (good move ordering = more pruning); bans skip roles the opponent filled
    def ordered_moves(self, state):
        moves = state.legal_moves()
        team, action = DRAFT_ORDER[state.step]
        if action == "ban":
            opponent = "B" if team == "A" else "A"
            useful = [c for c in moves if state.picks[opponent][next(iter(state.champ_roles[c]))] is None]
            moves = useful or moves
        return sorted(moves, key=lambda c: -self.weights[c])[: self.beam]

    #past the search depth: both teams just take the highest-rated option until the draft ends
    def greedy_finish(self, state):
        while not state.is_done():
            state = state.next_state(self.ordered_moves(state)[0])
        return self.model.predict_win(state.picks)

    #returns team A's win chance under perfect play to this depth
    def alphabeta(self, state, depth, alpha, beta):
        if state.is_done():
            return self.model.predict_win(state.picks)
        if depth == 0:
            return self.greedy_finish(state)
        team, _ = DRAFT_ORDER[state.step]
        if team == "A":  #maximizing
            value = -1.0
            for c in self.ordered_moves(state):
                value = max(value, self.alphabeta(state.next_state(c), depth - 1, alpha, beta))
                alpha = max(alpha, value)
                if alpha >= beta:
                    break  #B already has a better option elsewhere: prune
            return value
        else:  #minimizing
            value = 2.0
            for c in self.ordered_moves(state):
                value = min(value, self.alphabeta(state.next_state(c), depth - 1, alpha, beta))
                beta = min(beta, value)
                if alpha >= beta:
                    break  #A already has a better option elsewhere: prune
            return value

    #best move for the team whose turn it is, and its minimax value (A's win chance)
    def best(self, state):
        team, _ = DRAFT_ORDER[state.step]
        best_move, best_value = None, None
        for c in self.ordered_moves(state):
            v = self.alphabeta(state.next_state(c), self.depth - 1, -1.0, 2.0)
            if best_value is None or (v > best_value if team == "A" else v < best_value):
                best_move, best_value = c, v
        return best_move, best_value

    def choose_move(self, state):
        return self.best(state)[0]
