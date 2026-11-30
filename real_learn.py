#Real data: trains the same kind of win model on real pro games and exports it for the website.
#differences from learn.py (needed for ~170 champions and ~10k games):
#  - matchup/synergy weights only for pairs that actually appeared together (unseen pairs count as 0)
#  - sparse matrices so the ~10,000 x ~20,000 feature table fits in memory
#  - the regularization strength is chosen on a validation split, then tested on held-out games
#usage: python real_learn.py
import json
from collections import defaultdict

from scipy.sparse import lil_matrix
from sklearn.linear_model import LogisticRegression

from draft import DRAFT_ORDER, ROLES
from learn import load_games, split_games, pick_ban_rates, accuracy, WinModel

GAMES = "data/games_real.csv"
CHAMPS = "data/real_champions.json"
OUTPUT = "web/public/model-real.json"


#feature keys from the games themselves: every champion, plus every lane matchup / teammate pair that appeared
def feature_keys(games, champions):
    keys = {("champ", c) for c in champions}
    for g in games:
        a, b = g["A"], g["B"]
        for role in ROLES:
            keys.add(("lane",) + tuple(sorted((a[role], b[role]))))
        for team in (a, b):
            cs = sorted(team.values())
            for p in range(5):
                for q in range(p + 1, 5):
                    keys.add(("syn", cs[p], cs[q]))
    return {k: n for n, k in enumerate(sorted(keys))}


#same encoding as learn.features, but sparse and skipping pairs the model never saw
def build_matrix(games, index):
    X = lil_matrix((len(games), len(index)))
    for row, g in enumerate(games):
        a, b = g["A"], g["B"]
        for c in a.values():
            X[row, index[("champ", c)]] = 1
        for c in b.values():
            X[row, index[("champ", c)]] = -1
        for role in ROLES:
            i, j = sorted((a[role], b[role]))
            k = ("lane", i, j)
            if k in index:
                X[row, index[k]] = 1 if a[role] == i else -1
        for team, sign in ((a, 1), (b, -1)):
            cs = sorted(team.values())
            for p in range(5):
                for q in range(p + 1, 5):
                    k = ("syn", cs[p], cs[q])
                    if k in index:
                        X[row, index[k]] = sign
    return X.tocsr()


def fit(train, champions, C):
    index = feature_keys(train, champions)
    lr = LogisticRegression(C=C, max_iter=3000).fit(build_matrix(train, index), [g["a_win"] for g in train])
    weights, lane, syn = {}, defaultdict(float), defaultdict(float)
    for k, n in index.items():
        w = float(lr.coef_[0][n])
        if k[0] == "champ":
            weights[k[1]] = w
        elif k[0] == "lane":
            lane[(k[1], k[2])] = w
        else:
            syn[(k[1], k[2])] = w
    return WinModel(float(lr.intercept_[0]), weights, lane, syn)


#temperature that makes predictions best match real outcomes (lowest log loss) on held-out games
def fit_temperature(model, games):
    import math
    scores = []
    for g in games:
        p = model.predict_win(g)
        scores.append(math.log(p / (1 - p)))
    best = None
    for T in [t / 20 for t in range(10, 81)]:
        loss = 0
        for z, g in zip(scores, games):
            q = 1 / (1 + math.exp(-z / T))
            loss -= math.log(q) if g["a_win"] else math.log(1 - q)
        if best is None or loss < best[1]:
            best = (T, loss)
    return best[0]


def scale(model, T):
    return WinModel(
        model.bias / T,
        {c: w / T for c, w in model.weights.items()},
        defaultdict(float, {k: w / T for k, w in model.lane.items()}),
        defaultdict(float, {k: w / T for k, w in model.syn.items()}),
    )


def main():
    champs = json.load(open(CHAMPS))
    champions = [c["id"] for c in champs]
    games = load_games(GAMES)
    train, test = split_games(games)
    fit_set, val = split_games(train, test_fraction=0.2, seed=1)

    #choose regularization on the validation split
    best = None
    for C in [0.003, 0.01, 0.03, 0.1]:
        acc = accuracy(fit(fit_set, champions, C), val)
        print(f"C={C}: validation accuracy {acc:.3f}")
        if best is None or acc > best[1]:
            best = (C, acc)

    #calibration: the raw model is overconfident, so find a temperature T on the validation split
    #(p = sigmoid(score / T)) and divide every weight by T. Same rankings, more honest percentages.
    T = fit_temperature(fit(fit_set, champions, best[0]), val)
    print(f"calibration temperature T={T:.2f}")
    model = scale(fit(train, champions, best[0]), T)
    print(f"chosen C={best[0]} | train {accuracy(model, train):.3f} | held-out test {accuracy(model, test):.3f} "
          f"({len(test)} games never seen in training)")

    pick_rate, ban_rate = pick_ban_rates(train, champions)
    data = {
        "world": "real",
        "roles": ROLES,
        "draftOrder": [list(s) for s in DRAFT_ORDER],
        "champions": champs,
        "pickRate": {c: round(pick_rate[c], 5) for c in champions},
        "banRate": {c: round(ban_rate[c], 5) for c in champions},
        "bias": round(model.bias, 6),
        "weights": {c: round(w, 6) for c, w in model.weights.items()},
        "lane": {f"{i},{j}": round(w, 6) for (i, j), w in model.lane.items() if abs(w) > 1e-6},
        "syn": {f"{i},{j}": round(w, 6) for (i, j), w in model.syn.items() if abs(w) > 1e-6},
        "testAccuracy": round(accuracy(model, test), 4),
        "games": len(games),
    }
    with open(OUTPUT, "w") as f:
        json.dump(data, f)
    top = sorted(champs, key=lambda c: -model.weights[c["id"]])[:5]
    print("highest learned champion values:", [(c["name"], round(model.weights[c["id"]], 3)) for c in top])
    print(f"saved {OUTPUT}")


if __name__ == "__main__":
    main()
