#Exports everything the web solver needs to web/public/model.json
#(the browser can't run scikit-learn, so it reads the trained weights instead)
#usage: python export_model.py
import json
from learn import learn
from draft import DRAFT_ORDER, ROLES

OUTPUT = "web/public/model-synthetic.json"


def main():
    s = learn()
    m = s["model"]
    champions = sorted(s["champ_roles"])
    data = {
        "world": "synthetic",
        "roles": ROLES,
        "draftOrder": [list(step) for step in DRAFT_ORDER],
        "champions": [{"id": c, "role": next(iter(s["champ_roles"][c]))} for c in champions],
        "pickRate": {c: round(s["pick_rate"][c], 5) for c in champions},
        "banRate": {c: round(s["ban_rate"][c], 5) for c in champions},
        "bias": round(m.bias, 6),
        "weights": {c: round(w, 6) for c, w in m.weights.items()},
        #tuple keys aren't allowed in JSON, so (i, j) becomes "i,j"
        "lane": {f"{i},{j}": round(w, 6) for (i, j), w in m.lane.items()},
        "syn": {f"{i},{j}": round(w, 6) for (i, j), w in m.syn.items()},
    }
    with open(OUTPUT, "w") as f:
        json.dump(data, f)
    print(f"saved model for {len(champions)} champions to {OUTPUT}")


if __name__ == "__main__":
    main()
