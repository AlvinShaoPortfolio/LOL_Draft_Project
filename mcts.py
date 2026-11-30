#Solver: Monte Carlo Tree Search drafter.
import math
import random
from draft import DRAFT_ORDER


#one node = one draft state in the search tree
class Node:
    def __init__(self, state, parent=None, move=None, untried=None):
        self.state = state
        self.parent = parent
        self.move = move            #the champion picked/banned to get here
        self.children = []
        self.untried = untried      #legal moves not expanded yet
        self.visits = 0
        self.a_value = 0.0          #sum of team A's win chance over every rollout through here

    #team whose turn it is at this node
    def team_to_move(self):
        return DRAFT_ORDER[self.state.step][0]


class MCTSBot:
    def __init__(self, model, pick_rate, ban_rate, iterations=500, c=0.03, rollout="pickrate", prune_bans=False, rng=None):
        self.model = model
        self.pick_rate = pick_rate
        self.ban_rate = ban_rate
        self.iterations = iterations
        #exploration constant in UCB1. small because win chances only range ~0.45-0.55;
        #a big c (like the textbook 1.4) would drown out those differences
        self.c = c
        #how rollouts fill in the rest of the draft:
        #  "pickrate" -> like a typical player (popular champs more likely)
        #  "model"    -> leans toward champions the win model rates highly
        #  "random"   -> any legal move
        self.rollout_policy = rollout
        #only search bans in roles the opponent still needs (the website uses this; off by default so
        #the reported experiments stay reproducible)
        self.prune_bans = prune_bans
        self.rng = rng or random.Random()

    #------------------------------------------------------------------
    #returns the most visited move after running the search
    def choose_move(self, state):
        root = self.search(state)
        best = max(root.children, key=lambda child: child.visits)
        return best.move

    #top n moves with their visit count and estimated win chance (for the front end / demo)
    def top_moves(self, state, n=3):
        root = self.search(state)
        team = root.team_to_move()
        ranked = sorted(root.children, key=lambda child: -child.visits)[:n]
        return [(ch.move, ch.visits, self.win_rate(ch, team)) for ch in ranked]

    #------------------------------------------------------------------
    #runs all iterations from this state and returns the root of the tree
    def search(self, state):
        root = Node(state, untried=self.candidate_moves(state))
        for _ in range(self.iterations):
            node = self.select(root)          #1. selection
            node = self.expand(node)          #2. expansion
            a_chance = self.rollout(node)     #3. rollout + evaluation
            self.backpropagate(node, a_chance)  #4. backpropagation
        return root

    #1. walk down the tree with UCB1 until a node still has untried moves (or the draft is over)
    def select(self, node):
        while not node.untried and node.children:
            node = max(node.children, key=lambda child: self.ucb1(node, child))
        return node

    #2. add one untried move as a new child
    def expand(self, node):
        if node.state.is_done():
            return node
        move = node.untried.pop(self.rng.randrange(len(node.untried)))
        new_state = node.state.next_state(move)
        untried = [] if new_state.is_done() else self.candidate_moves(new_state)
        child = Node(new_state, parent=node, move=move, untried=untried)
        node.children.append(child)
        return child

    #3. finish the draft quickly, weighted by pick/ban rates, then score it with the win model
    def rollout(self, node):
        state = node.state
        while not state.is_done():
            state = state.next_state(self.rollout_move(state))
        return self.model.predict_win(state.picks)

    #4. add this rollout's result to every node on the path back to the root
    def backpropagate(self, node, a_chance):
        while node is not None:
            node.visits += 1
            node.a_value += a_chance
            node = node.parent

    #------------------------------------------------------------------
    #UCB1: average win chance (for the team choosing at parent) + exploration bonus
    def ucb1(self, parent, child):
        team = parent.team_to_move()
        exploit = self.win_rate(child, team)
        explore = self.c * math.sqrt(math.log(parent.visits) / child.visits)
        return exploit + explore

    #average win chance through this node, from the given team's point of view
    def win_rate(self, node, team):
        avg_a = node.a_value / node.visits
        return avg_a if team == "A" else 1 - avg_a

    #moves the search considers: for bans, skip champions in roles the opponent already filled
    #(that ban is wasted -- they can't pick it anyway -- and only removes your own options)
    def candidate_moves(self, state):
        moves = state.legal_moves()
        team, action = DRAFT_ORDER[state.step]
        if not self.prune_bans or action != "ban":
            return moves
        opponent = "B" if team == "A" else "A"
        useful = [c for c in moves if state.picks[opponent][next(iter(state.champ_roles[c]))] is None]
        return useful or moves

    #one rollout move, chosen by the rollout policy
    def rollout_move(self, state):
        moves = self.candidate_moves(state)
        if self.rollout_policy == "random":
            return self.rng.choice(moves)
        if self.rollout_policy == "model":
            #softmax over the model's champion values (0.05 = how sharply it prefers the best)
            weights = [math.exp(self.model.weights[c] / 0.05) for c in moves]
        else:
            _, choice = DRAFT_ORDER[state.step]
            rates = self.ban_rate if choice == "ban" else self.pick_rate
            weights = [rates[c] + 1e-6 for c in moves]
        return self.rng.choices(moves, weights=weights)[0]
