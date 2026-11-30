// Port of draft.py: the draft state, legal moves, and turn order.
// Team "A" drafts first, "B" second (same as the Python version).

export class DraftState {
  // locked = champions picked in earlier games of a Fearless series (unavailable to both teams)
  constructor(model, picks = null, bans = null, step = 0, locked = new Set()) {
    this.model = model; // has roles, draftOrder, champRole (champion -> role)
    this.locked = locked;
    // each team starts with all 5 roles empty (null)
    this.picks = picks ?? {
      A: Object.fromEntries(model.roles.map((r) => [r, null])),
      B: Object.fromEntries(model.roles.map((r) => [r, null])),
    };
    this.bans = bans ?? new Set();
    this.step = step;
  }

  // [team, "ban" | "pick"] for the current step
  currentTurn() {
    return this.model.draftOrder[this.step];
  }

  isDone() {
    return this.step === this.model.draftOrder.length;
  }

  // returns a NEW state with the move applied (the old one is unchanged, like the Python version)
  nextState(champ) {
    const [team, choice] = this.currentTurn();
    const next = new DraftState(
      this.model,
      { A: { ...this.picks.A }, B: { ...this.picks.B } },
      new Set(this.bans),
      this.step + 1,
      this.locked // never changes during a game, so it's shared
    );
    if (choice === "ban") {
      next.bans.add(champ);
    } else {
      next.picks[team][this.model.champRole[champ]] = champ;
    }
    return next;
  }

  // every champion already banned or picked by either team, plus Fearless locks
  used() {
    const used = new Set([...this.bans, ...this.locked]);
    for (const team of ["A", "B"]) {
      for (const c of Object.values(this.picks[team])) if (c !== null) used.add(c);
    }
    return used;
  }

  // champions the current team can legally choose at this step
  legalMoves() {
    const [team, choice] = this.currentTurn();
    const used = this.used();
    const available = this.model.champions.map((c) => c.id).filter((c) => !used.has(c));
    if (choice === "ban") return available;
    // picks also need the champion's role to still be open for this team
    return available.filter((c) => this.picks[team][this.model.champRole[c]] === null);
  }
}
