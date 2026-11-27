#Solver: learns from game results only.
import csv
import math
import random
from sklearn.linear_model import LogisticRegression
from draft import ROLES

GAMES_FILE = "data/games.csv"
TEST_FRACTION = 0.2
C_REGULARIZATION = 0.002  #strong regularization: 1,800+ weights would overfit otherwise

#converts a csv line to picks. Basically just reversing what generator.py did
def load_games(path=GAMES_FILE):
    games = []
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            game = {
                "A": {role: int(row[f"a_{role}"]) for role in ROLES},
                "B": {role: int(row[f"b_{role}"]) for role in ROLES},
                "bans": [int(c) for c in row["bans"].split(";")],
                "a_win": int(row["a_win"]),
            }
            games.append(game)
    return games

#shuffling and splitting games into 80% training and 20% testing
def split_games(games, test_fraction=TEST_FRACTION, seed=0):
    games = games[:]
    random.Random(seed).shuffle(games)
    cut = int(len(games) * (1 - test_fraction))
    return games[:cut], games[cut:]

#creates a dictionary to keep track of all roles a character plays char_num: {roles}
def champ_roles_from(games):
    champ_roles = {}
    for game in games:
        for team in ["A", "B"]:
            for role, champ in game[team].items():
                champ_roles.setdefault(champ, set()).add(role)
    return champ_roles

#how often each champion is picked / banned, out of all games 
def pick_ban_rates(games, champions):
    picks = {c: 0 for c in champions}
    bans = {c: 0 for c in champions}
    for game in games:
        for team in ["A", "B"]:
            for champ in game[team].values():
                picks[champ] += 1
        for champ in game["bans"]:
            bans[champ] += 1
    n = len(games)
    pick_rate = {c: picks[c] / n for c in champions}
    ban_rate = {c: bans[c] / n for c in champions}
    return pick_rate, ban_rate

#every feature the model learns a weight for, built once from the champion roles:
#  ("champ", c)       -> how good champion c is overall
#  ("lane", i, j)     -> i's edge over j when they face each other in lane (same role, i < j)
#  ("syn", i, j)      -> bonus when i and j are on the same team (different roles, i < j)
def feature_keys(champions, champ_roles):
    keys = [("champ", c) for c in champions]
    for x in range(len(champions)):
        for y in range(x + 1, len(champions)):
            i, j = champions[x], champions[y]
            if champ_roles[i] & champ_roles[j]:
                keys.append(("lane", i, j))
            else:
                keys.append(("syn", i, j))
    return keys


#turning one game into a list of numbers for logistic regression, one slot per feature key:
#  champ: 1 if on team A, -1 if on team B, 0 if unpicked
#  lane:  1 if A has i facing B's j, -1 if A has j facing B's i, 0 otherwise
#  syn:   1 if both on team A, -1 if both on team B, 0 otherwise
def features(picks, index):
    x = [0] * len(index)
    a, b = picks["A"], picks["B"]

    for champ in a.values():
        x[index[("champ", champ)]] = 1
    for champ in b.values():
        x[index[("champ", champ)]] = -1

    for role in ROLES:
        i, j = min(a[role], b[role]), max(a[role], b[role])
        x[index[("lane", i, j)]] = 1 if a[role] == i else -1

    for team, sign in [(a, 1), (b, -1)]:
        champs = sorted(team.values())
        for p in range(len(champs)):
            for q in range(p + 1, len(champs)):
                x[index[("syn", champs[p], champs[q])]] = sign
    return x


#trained win model: stores the learned weights over the training games
#weights = champion -> overall value, lane = (i, j) -> i's edge over j, syn = (i, j) -> teammate bonus
class WinModel:
    def __init__(self, bias, weights, lane, syn):
        self.bias = bias
        self.weights = weights
        self.lane = lane
        self.syn = syn

    #chance team A wins, from a finished draft's picks
    def predict_win(self, picks):
        a, b = picks["A"], picks["B"]
        score = self.bias

        #champion values: A's add, B's subtract
        for champ in a.values():
            score += self.weights[champ]
        for champ in b.values():
            score -= self.weights[champ]

        #lane matchups: A's laner's edge over B's laner in each role
        for role in ROLES:
            i, j = a[role], b[role]
            score += self.lane[(i, j)] if i < j else -self.lane[(j, i)]

        #teammate synergy: A's pairs add, B's pairs subtract
        for team, sign in [(a, 1), (b, -1)]:
            champs = sorted(team.values())
            for p in range(len(champs)):
                for q in range(p + 1, len(champs)):
                    score += sign * self.syn[(champs[p], champs[q])]

        return 1 / (1 + math.exp(-score))


#trains logistic regression on the training games
def train_model(train_games, champions, champ_roles):
    keys = feature_keys(champions, champ_roles)
    index = {k: n for n, k in enumerate(keys)}

    #inputs
    X = [features(g, index) for g in train_games]

    #the answers
    y = [g["a_win"] for g in train_games]

    #creating the model (C controls how much it trusts rare pairs; lower = more cautious)
    lr = LogisticRegression(C=C_REGULARIZATION, max_iter=2000)

    #training
    lr.fit(X, y)

    #splitting the learned weights back into champion / lane / synergy dicts
    coef = lr.coef_[0]
    weights, lane, syn = {}, {}, {}
    for k, n in index.items():
        if k[0] == "champ":
            weights[k[1]] = float(coef[n])
        elif k[0] == "lane":
            lane[(k[1], k[2])] = float(coef[n])
        else:
            syn[(k[1], k[2])] = float(coef[n])
    return WinModel(float(lr.intercept_[0]), weights, lane, syn)


#fraction of games where the model picked the right winner
def accuracy(model, games):
    correct = 0
    for g in games:
        predicted_a = model.predict_win(g) >= 0.5

        if predicted_a == (g["a_win"] == 1):
            correct += 1
    return correct / len(games)

#runs the entire pipeline to learn
def learn(path=GAMES_FILE):
    games = load_games(path) #reading games.csv
    train, test = split_games(games) # splitting games 80/20
    champ_roles = champ_roles_from(games) # who plays what roles
    champions = sorted(champ_roles) # getting the list of all champion ids
    pick_rate, ban_rate = pick_ban_rates(train, champions) # getting the popularity of characters
    model = train_model(train, champions, champ_roles) #train the model
    return { #putting everything in one dict
        "champ_roles": champ_roles,
        "pick_rate": pick_rate,
        "ban_rate": ban_rate,
        "model": model,
        "train": train,
        "test": test,
    }

if __name__ == "__main__":
    s = learn()
    model = s["model"]
    print(f"champions: {len(s['champ_roles'])}")
    print(f"train accuracy: {accuracy(model, s['train']):.3f}")
    print(f"test accuracy:  {accuracy(model, s['test']):.3f}")
    top = sorted(model.weights, key=lambda c: -model.weights[c])[:5]
    print("highest learned weights:", [(c, round(model.weights[c], 3)) for c in top])
