import { useEffect, useMemo, useState } from "react";
import { loadModel, predictWin } from "./solver/model.js";
import { DraftState } from "./solver/draft.js";
import { MCTS } from "./solver/mcts.js";
import { loadIcons } from "./icons.js";

// Team A drafts first and is shown as Blue; Team B is Red.
const SIDE = { A: "Blue", B: "Red" };
const ROLE_LABEL = { top: "Top", jungle: "Jungle", mid: "Mid", bot: "Bot", support: "Support" };
const ITERATIONS = 2000;
const WORLDS = {
  real: { label: "Real League", file: "model-real.json" },
  synthetic: { label: "Mini-LoL (synthetic)", file: "model-synthetic.json" },
};

export default function App() {
  const [world, setWorld] = useState("real");
  const [models, setModels] = useState({});
  const [icons, setIcons] = useState({});
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]); // champions chosen, in draft order
  const [solverSide, setSolverSide] = useState("B"); // which team the solver drafts for
  const [suggestions, setSuggestions] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [search, setSearch] = useState("");

  const model = models[world];

  // load each world's model the first time it's selected
  useEffect(() => {
    if (models[world]) return;
    loadModel(`${import.meta.env.BASE_URL}${WORLDS[world].file}`).then(
      (m) => {
        setModels((prev) => ({ ...prev, [world]: m }));
        if (world === "real") loadIcons(m.champions.map((c) => c.name)).then(setIcons);
      },
      () => setError("Couldn't load the trained model. Run the export scripts and rebuild.")
    );
  }, [world, models]);

  const switchWorld = (w) => {
    setWorld(w);
    setHistory([]);
    setSearch("");
  };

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

  const real = world === "real";
  const nameOf = (c) => model.champions.find((x) => x.id === c)?.name ?? `#${c}`;
  const label = (c) => (real ? nameOf(c) : `#${c}`);
  const champ = { real, nameOf, label, icon: (c) => (real ? icons[nameOf(c)] : null) };

  const choose = (c) => {
    if (!legal.has(c)) return;
    setHistory([...history, c]);
    setSearch("");
  };
  const rank = Object.fromEntries((suggestions ?? []).map((s, i) => [s.champ, i + 1]));

  // split the history into each team's bans and picks, in the order they happened
  const slots = { A: { ban: [], pick: [] }, B: { ban: [], pick: [] } };
  history.forEach((c, i) => {
    const [t, a] = model.draftOrder[i];
    slots[t][a].push(c);
  });

  const q = search.trim().toLowerCase();
  const byRole = model.roles.map((r) => ({
    role: r,
    champs: model.champions
      .filter((c) => c.role === r)
      .filter((c) => !q || label(c.id).toLowerCase().includes(q))
      .sort((x, y) => label(x.id).localeCompare(label(y.id), undefined, { numeric: true }))
      .map((c) => c.id),
  }));

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <h1>Draft Solver</h1>
          <p>
            {real
              ? `Monte Carlo Tree Search with a win model trained on ${model.games.toLocaleString()} 2026 pro games`
              : "Monte Carlo Tree Search on a 60-champion simulated world"}
          </p>
        </div>
        <div className="controls">
          <div className="world-toggle" role="radiogroup" aria-label="World">
            {Object.entries(WORLDS).map(([w, { label: l }]) => (
              <button key={w} role="radio" aria-checked={world === w} className={world === w ? "on" : ""} onClick={() => switchWorld(w)}>
                {l}
              </button>
            ))}
          </div>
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
        <TeamColumn side="A" picks={slots.A.pick} model={model} champ={champ} active={team === "A" && action === "pick"} />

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
            champ={champ}
          />
          <input
            className="search"
            type="search"
            placeholder={real ? "Search champions" : "Search by number"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search champions"
          />
          <div className={`grid${real ? " real" : ""}`} role="group" aria-label="Champions">
            {byRole.map(({ role, champs }) => (
              <div className="role-row" key={role}>
                <span className="role-tag">{ROLE_LABEL[role]}</span>
                <div className="tiles">
                  {champs.length === 0 && <span className="none">No matches</span>}
                  {champs.map((c) => (
                    <ChampTile
                      key={c}
                      c={c}
                      role={role}
                      champ={champ}
                      taken={!legal.has(c)}
                      done={done}
                      rank={rank[c]}
                      onChoose={choose}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <TeamColumn side="B" picks={slots.B.pick} model={model} champ={champ} active={team === "B" && action === "pick"} />
      </main>

      <section className="bans">
        <BanRow side="A" bans={slots.A.ban} champ={champ} active={team === "A" && action === "ban"} />
        <BanRow side="B" bans={slots.B.ban} champ={champ} active={team === "B" && action === "ban"} />
      </section>

      <footer className="fine">
        {real ? (
          <>
            <p>
              Win model accuracy on {Math.round(model.games * 0.2).toLocaleString()} held-out pro games:{" "}
              {(model.testAccuracy * 100).toFixed(1)}%. Real recommendations aren't proven optimal: there's no
              ground truth for real games. The solver was validated in the synthetic world first.
            </p>
            <p>
              Match data from Oracle's Elixir. Champion images from Riot Games' Data Dragon. Draft Solver isn't endorsed
              by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in
              producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or
              registered trademarks of Riot Games, Inc.
            </p>
          </>
        ) : (
          <p>
            Mini-LoL: 60 made-up champions with hidden strengths, counters, and synergies. The solver only learned from
            simulated match results, never the hidden values.
          </p>
        )}
      </footer>
    </div>
  );
}

function Portrait({ c, champ, size = "md" }) {
  const src = champ.icon(c);
  if (src) return <img className={`portrait ${size}`} src={src} alt="" loading="lazy" />;
  const text = champ.real ? champ.nameOf(c).replace(/[^A-Za-z ]/g, "").split(" ").map((w) => w[0]).join("").slice(0, 2) : c;
  return <span className={`portrait ${size} fallback`}>{text}</span>;
}

function ChampTile({ c, role, champ, taken, done, rank, onChoose }) {
  return (
    <button
      className={`tile role-${role}${taken ? " taken" : ""}${rank ? " suggested" : ""}`}
      onClick={() => onChoose(c)}
      disabled={taken || done}
      aria-label={`${champ.label(c)}, ${ROLE_LABEL[role]}${rank ? `, solver pick ${rank}` : ""}`}
      title={champ.label(c)}
    >
      {champ.real ? (
        <>
          <Portrait c={c} champ={champ} />
          <span className="tile-name">{champ.nameOf(c)}</span>
        </>
      ) : (
        <span className="tile-id">{c}</span>
      )}
      {rank && <span className="tile-rank">{rank}</span>}
    </button>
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

function TeamColumn({ side, picks, model, champ, active }) {
  return (
    <section className={`team side-${side}${active ? " active" : ""}`} aria-label={`${SIDE[side]} picks`}>
      <h2>{SIDE[side]}</h2>
      {[0, 1, 2, 3, 4].map((i) => {
        const c = picks[i];
        const role = c !== undefined ? model.champRole[c] : null;
        const next = active && i === picks.length;
        return (
          <div key={i} className={`slot${c !== undefined ? " filled" : ""}${next ? " next" : ""}`}>
            <span className="slot-label">
              {SIDE[side][0]}
              {i + 1}
            </span>
            {c !== undefined && (
              <span className="slot-champ">
                {champ.real && <Portrait c={c} champ={champ} size="sm" />}
                <span>
                  <strong>{champ.label(c)}</strong>
                  <small>{ROLE_LABEL[role]}</small>
                </span>
              </span>
            )}
          </div>
        );
      })}
    </section>
  );
}

function BanRow({ side, bans, champ, active }) {
  return (
    <div className={`ban-row side-${side}${active ? " active" : ""}`}>
      <span className="ban-title">{SIDE[side]} bans</span>
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={`ban${bans[i] !== undefined ? " filled" : ""}${active && i === bans.length ? " next" : ""}`}
          title={bans[i] !== undefined ? champ.label(bans[i]) : undefined}
        >
          {bans[i] !== undefined && (champ.real ? <Portrait c={bans[i]} champ={champ} size="ban" /> : bans[i])}
        </span>
      ))}
    </div>
  );
}

function TurnBanner({ done, team, action, solverTurn, thinking, suggestions, onChoose, model, state, champ }) {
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
                {champ.real && <Portrait c={s.champ} champ={champ} size="sm" />}
                <span className="sug-text">
                  <span className="sug-champ">
                    {champ.label(s.champ)} <small>{ROLE_LABEL[model.champRole[s.champ]]}</small>
                  </span>
                  <span className="sug-stat">{(s.winChance * 100).toFixed(1)}% win</span>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
