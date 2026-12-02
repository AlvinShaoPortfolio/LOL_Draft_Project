// Loads the trained win model (model-real.json, exported by real_learn.py) and scores finished drafts,
// the same way WinModel.predict_win does in learn.py.

export async function loadModel(url) {
  const data = await (await fetch(url)).json();
  data.champRole = Object.fromEntries(data.champions.map((c) => [c.id, c.role]));
  return data;
}

const pairKey = (i, j) => (i < j ? `${i},${j}` : `${j},${i}`);

// chance team A wins a finished draft
export function predictWin(model, picks) {
  const a = picks.A;
  const b = picks.B;
  let score = model.bias;

  // champion values: A's add, B's subtract
  for (const c of Object.values(a)) score += model.weights[c];
  for (const c of Object.values(b)) score -= model.weights[c];

  // lane matchups: A's laner's edge over B's laner in each role
  for (const role of model.roles) {
    const i = a[role];
    const j = b[role];
    score += i < j ? model.lane[`${i},${j}`] ?? 0 : -(model.lane[`${j},${i}`] ?? 0);
  }

  // teammate synergy: A's pairs add, B's pairs subtract
  for (const [team, sign] of [[a, 1], [b, -1]]) {
    const champs = Object.values(team);
    for (let p = 0; p < champs.length; p++) {
      for (let q = p + 1; q < champs.length; q++) {
        score += sign * (model.syn[pairKey(champs[p], champs[q])] ?? 0); // unseen pairs count as 0
      }
    }
  }

  return 1 / (1 + Math.exp(-score));
}
