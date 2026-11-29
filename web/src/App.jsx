import { useEffect, useMemo, useState } from "react";
import { loadModel, predictWin } from "./solver/model.js";
import { DraftState } from "./solver/draft.js";
import { MCTS } from "./solver/mcts.js";

// Team A drafts first and is shown as Blue; Team B is Red.
const SIDE = { A: "Blue", B: "Red" };
const ROLE_LABEL = { top: "Top", jungle: "Jungle", mid: "Mid", bot: "Bot", support: "Support" };
const ITERATIONS = 2000;

export default function App() {
  const [model, setModel] = useState(null);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]); // champions chosen, in draft order
  const [solverSide, setSolverSide] = useState("B"); // which team the solver drafts for
  const [suggestions, setSuggestions] = useState(null);
  const [thinking, setThinking] = useState(false);

  useEffect(() => {
    loadModel(`${import.meta.env.BASE_URL}model.json`).then(setModel, () =>
      setError("Couldn't load the trained model. Run export_model.py and rebuild.")
    );
  }, []);

  // replay the history to get the current draft state
  const state = useMemo(() => {
    if (!model) return null;
    return history.reduce((s, champ) => s.nextState(champ), new DraftState(model));
  }, [model, history]);

  const done = state?.isDone();
  const [team, action] = state && !done ? state.currentTurn() : [null, null];
  const solverTurn = !done && team === solverSide;
  const legal = useMemo(() => new Set(state && !done ? state.legalMoves() : []), [state, done]);

  // when it's the solver's turn, run MCTS (in a timeout so the board can repaint first)
  useEffect(() => {
    setSuggestions(null);
    if (!state || !solverTurn) return;
    setThinking(true);
    const id = setTimeout(() => {
      setSuggestions(new MCTS(model, { iterations: ITERATIONS }).topMoves(state, 3));
      setThinking(false);
    }, 30);
    return () => clearTimeout(id);
  }, [state, solverTurn, model]);

  if (error) return <p className="status">{error}</p>;
  if (!model) return <p className="status">Loading the trained model…</p>;

  const choose = (champ) => legal.has(champ) && setHistory([...history, champ]);
  const rank = Object.fromEntries((suggestions ?? []).map((s, i) => [s.champ, i + 1]));

  // split the history into each team's bans and picks, in the order they happened
  const slots = { A: { ban: [], pick: [] }, B: { ban: [], pick: [] } };
  history.forEach((champ, i) => {
    const [t, a] = model.draftOrder[i];
    slots[t][a].push(champ);
  });

  const byRole = model.roles.map((r) => ({
    role: r,
    champs: model.champions.filter((c) => c.role === r).map((c) => c.id),
  }));

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <h1>Draft Solver</h1>
          <p>Monte Carlo Tree Search on a 60-champion Mini-LoL world</p>
        </div>
        <div className="controls">
          <label className="field">
            <span>Solver drafts for</span>
            <select value={solverSide} onChange={(e) => setSolverSide(e.target.value)}>
              <option value="A">Blue (first pick)</option>
              <option value="B">Red</option>
            </select>
          </label>
          <button onClick={() => setHistory(history.slice(0, -1))} disabled={!history.length}>
            Undo
          </button>
          <button onClick={() => setHistory([])} disabled={!history.length}>
            Reset
          </button>
        </div>
      </header>

      <StepRail order={model.draftOrder} step={history.length} solverSide={solverSide} />
      <p className="rail-legend">
        Draft order, left to right. Underline shows the team; <b>gold</b> marks the solver's turns.
      </p>

      <main className="board">
        <TeamColumn side="A" picks={slots.A.pick} model={model} active={team === "A" && action === "pick"} />

        <section className="center">
          <TurnBanner
            done={done}
            team={team}
            action={action}
            solverTurn={solverTurn}
            thinking={thinking}
            suggestions={suggestions}
            onChoose={choose}
            model={model}
            state={state}
          />
          <div className="grid" role="group" aria-label="Champions">
            {byRole.map(({ role, champs }) => (
              <div className="role-row" key={role}>
                <span className="role-tag">{ROLE_LABEL[role]}</span>
                <div className="tiles">
                  {champs.map((c) => {
                    const taken = !legal.has(c);
                    return (
                      <button
                        key={c}
                        className={`tile role-${role}${taken ? " taken" : ""}${rank[c] ? " suggested" : ""}`}
                        onClick={() => choose(c)}
                        disabled={taken || done}
                        aria-label={`${ROLE_LABEL[role]} ${c}${rank[c] ? `, solver pick ${rank[c]}` : ""}`}
                      >
                        <span className="tile-id">{c}</span>
                        {rank[c] && <span className="tile-rank">{rank[c]}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>

        <TeamColumn side="B" picks={slots.B.pick} model={model} active={team === "B" && action === "pick"} />
      </main>

      <footer className="bans">
        <BanRow side="A" bans={slots.A.ban} active={team === "A" && action === "ban"} />
        <BanRow side="B" bans={slots.B.ban} active={team === "B" && action === "ban"} />
      </footer>
    </div>
  );
}

// the 20 draft steps across the top: whose turn, ban or pick, and which ones the solver makes
function StepRail({ order, step, solverSide }) {
  return (
    <ol className="rail" aria-label="Draft order">
      {order.map(([t, a], i) => (
        <li
          key={i}
          className={`rail-step side-${t} step-${a}${i < step ? " past" : ""}${i === step ? " now" : ""}${
            t === solverSide ? " solver" : ""
          }`}
          aria-current={i === step ? "step" : undefined}
          title={`Step ${i + 1}: ${SIDE[t]} ${a}`}
        >
          <span>{a}</span>
        </li>
      ))}
    </ol>
  );
}

function TeamColumn({ side, picks, model, active }) {
  return (
    <section className={`team side-${side}${active ? " active" : ""}`} aria-label={`${SIDE[side]} picks`}>
      <h2>{SIDE[side]}</h2>
      {[0, 1, 2, 3, 4].map((i) => {
        const c = picks[i];
        const role = c !== undefined ? model.champRole[c] : null;
        const next = active && i === picks.length;
        return (
          <div key={i} className={`slot${c !== undefined ? " filled" : ""}${next ? " next" : ""}`}>
            <span className="slot-label">{SIDE[side][0]}{i + 1}</span>
            {c !== undefined && (
              <span className={`slot-champ role-${role}`}>
                <strong>{c}</strong> {ROLE_LABEL[role]}
              </span>
            )}
          </div>
        );
      })}
    </section>
  );
}

function BanRow({ side, bans, active }) {
  return (
    <div className={`ban-row side-${side}${active ? " active" : ""}`}>
      <span className="ban-title">{SIDE[side]} bans</span>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className={`ban${bans[i] !== undefined ? " filled" : ""}${active && i === bans.length ? " next" : ""}`}>
          {bans[i] ?? ""}
        </span>
      ))}
    </div>
  );
}

function TurnBanner({ done, team, action, solverTurn, thinking, suggestions, onChoose, model, state }) {
  if (done) {
    const blue = predictWin(model, state.picks);
    return (
      <div className="banner done">
        <p className="banner-title">Draft complete</p>
        <p className="banner-sub">
          Solver's estimate: <b className="c-blue">Blue {(blue * 100).toFixed(1)}%</b> ·{" "}
          <b className="c-red">Red {((1 - blue) * 100).toFixed(1)}%</b>
        </p>
      </div>
    );
  }
  return (
    <div className={`banner side-${team}`}>
      <p className="banner-title">
        {SIDE[team]} {action}
        <span className="banner-hint">{solverTurn ? " · solver's turn" : " · your turn, choose any open champion"}</span>
      </p>
      {solverTurn && (
        <div className="suggestions" aria-live="polite">
          {thinking || !suggestions ? (
            <p className="banner-sub">Simulating {ITERATIONS.toLocaleString()} drafts…</p>
          ) : (
            suggestions.map((s, i) => (
              <button key={s.champ} className="suggestion" onClick={() => onChoose(s.champ)}>
                <span className="sug-rank">{i + 1}</span>
                <span className="sug-champ">
                  {s.champ} <small>{ROLE_LABEL[model.champRole[s.champ]]}</small>
                </span>
                <span className="sug-stat">{(s.winChance * 100).toFixed(1)}% win</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
