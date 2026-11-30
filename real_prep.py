#Real data: turns the Oracle's Elixir file into the same games format as generator.py
#  team A = the team with first pick (2026 First Selection: it can be either side)
#  roles come from each player's position
#outputs data/games_real.csv and data/real_champions.json (id, name, most-played role)
#usage: python real_prep.py
import csv
import json
from collections import Counter, defaultdict

import pandas as pd

RAW = "2026_LoL_esports_match_data_from_OraclesElixir.csv"
GAMES_OUT = "data/games_real.csv"
CHAMPS_OUT = "data/real_champions.json"
POSITIONS = {"top": "top", "jng": "jungle", "mid": "mid", "bot": "bot", "sup": "support"}
ROLES = ["top", "jungle", "mid", "bot", "support"]


def main():
    #read patch as a string so "16.10" doesn't become 16.1
    df = pd.read_csv(RAW, low_memory=False, dtype={"patch": str})

    #drop the whole game if any of its 12 rows is marked partial
    partial = df.loc[df["datacompleteness"] != "complete", "gameid"].unique()
    df = df[~df["gameid"].isin(partial)]

    players = df[df["position"] != "team"]
    teams = df[df["position"] == "team"]

    #champion name -> id (only champions that were actually picked)
    names = sorted(players["champion"].dropna().unique())
    champ_id = {name: i for i, name in enumerate(names)}

    #each champion's most-played role
    role_counts = defaultdict(Counter)
    for _, r in players.iterrows():
        role_counts[r["champion"]][POSITIONS[r["position"]]] += 1

    #each game's picks per side, and each side's bans/first pick/result
    picks = defaultdict(dict)
    for _, r in players.iterrows():
        picks[(r["gameid"], r["side"])][POSITIONS[r["position"]]] = champ_id[r["champion"]]
    side_info = {}
    for _, r in teams.iterrows():
        bans = [r[f"ban{k}"] for k in range(1, 6)]
        side_info[(r["gameid"], r["side"])] = (r["firstPick"], bans, r["result"])

    rows, skipped = [], 0
    for gameid in teams["gameid"].unique():
        blue, red = side_info.get((gameid, "Blue")), side_info.get((gameid, "Red"))
        pb, pr = picks.get((gameid, "Blue"), {}), picks.get((gameid, "Red"), {})
        if not blue or not red or len(pb) != 5 or len(pr) != 5 or pd.isna(blue[0]):
            skipped += 1
            continue
        #team A = whichever side picked first
        if blue[0] == 1:
            a_side, b_side, a_picks, b_picks = blue, red, pb, pr
        else:
            a_side, b_side, a_picks, b_picks = red, blue, pr, pb
        #keep bans of champions that appear in the pick list (a few never-picked champs are dropped)
        bans = [champ_id[b] for b in a_side[1] + b_side[1] if isinstance(b, str) and b in champ_id]
        if not bans:
            skipped += 1
            continue
        row = {f"a_{r}": a_picks[r] for r in ROLES}
        row.update({f"b_{r}": b_picks[r] for r in ROLES})
        row["bans"] = ";".join(str(b) for b in bans)
        row["a_win"] = int(a_side[2])
        rows.append(row)

    with open(GAMES_OUT, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=rows[0].keys())
        w.writeheader()
        w.writerows(rows)

    champs = [{"id": champ_id[n], "name": n, "role": role_counts[n].most_common(1)[0][0]} for n in names]
    with open(CHAMPS_OUT, "w") as f:
        json.dump(champs, f, indent=1)

    a_wins = sum(r["a_win"] for r in rows) / len(rows)
    print(f"saved {len(rows)} games ({skipped} skipped) and {len(champs)} champions")
    print(f"first-pick team win rate: {a_wins:.1%}")
    print("champions per main role:", dict(Counter(c["role"] for c in champs)))


if __name__ == "__main__":
    main()
