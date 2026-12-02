import { useEffect, useMemo, useState } from "react";
import { loadModel, predictWin } from "./solver/model.js";
import { DraftState } from "./solver/draft.js";
import { MCTS } from "./solver/mcts.js";
import { loadIcons } from "./icons.js";
import { SIDE, ROLE_LABEL, Portrait, ChampGrid } from "./ui.jsx";
import CompareView from "./CompareView.jsx";
const ITERATIONS = 3000;

export default function App() {
  const [model, setModel] = useState(null);
  const [icons, setIcons] = useState({});
  const [error, setError] = useState(null);
  const [history, setHistory] = useState([]); // champions chosen, in draft order
  const [locked, setLocked] = useState(new Set()); // Fearless: champions used in earlier games of the series
  const [editLocks, setEditLocks] = useState(false); // while on, clicking a champion locks/unlocks it
  const [suggestions, setSuggestions] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("solver"); // "solver" = MCTS top 3, "compare" = 4 boards: You, MCTS, Greedy, Alpha-beta

  // load the trained model (real pro games) and the champion portraits
  useEffect(() => {
    loadModel(`${import.meta.env.BASE_URL}model-real.json`).then(
      (m) => {
        setModel(m);
        loadIcons(m.champions.map((c) => c.name)).then(setIcons);
      },
      () => setError("Couldn't load the trained model. Run real_learn.py and rebuild.")
    );
  }, []);

  // replay the history to get the current draft state
  const state = useMemo(() => {
    if (!model) return null;
    return history.reduce((s, champ) => s.nextState(champ), new DraftState(model, null, null, 0, locked));
  }, [model, history, locked]);

  const done = state?.isDone();
  const [team, action] = state && !done ? state.currentTurn() : [null, null];
  const solverTurn = !done && !editLocks; // the solver suggests a move for whichever team is up
  const legal = useMemo(() => new Set(state && !done ? state.legalMoves() : []), [state, done]);

  // when it's the solver's turn, run MCTS (in a timeout so the board can repaint first)
  useEffect(() => {
    setSuggestions(null);
    if (!state || !solverTurn || tab !== "solver") return;
    setThinking(true);
    const id = setTimeout(() => {
      setSuggestions(new MCTS(model, { iterations: ITERATIONS }).topMoves(state, 3));
      setThinking(false);
    }, 30);
    return () => clearTimeout(id);
  }, [state, solverTurn, model, tab]);

  if (error) return <p className="status">{error}</p>;
  if (!model) return <p className="status">Loading the trained model…</p>;

  const nameOf = (c) => model.champions.find((x) => x.id === c)?.name ?? `#${c}`;
  const champ = { real: true, nameOf, label: nameOf, icon: (c) => icons[nameOf(c)] };

  // champions in this game's draft can't be locked (that would undo the draft)
  const usedNow = new Set(state.used());
  for (const c of locked) usedNow.delete(c);
  const toggleLock = (c) => {
    if (usedNow.has(c)) return;
    const next = new Set(locked);
    next.has(c) ? next.delete(c) : next.add(c);
    setLocked(next);
  };

  const choose = (c) => {
    if (editLocks) return toggleLock(c);
    if (!legal.has(c)) return;
    setHistory([...history, c]);
    setSearch("");
  };
  // grid badges: the solver's top 3
  const rank = Object.fromEntries((suggestions ?? []).map((s, i) => [s.champ, i + 1]));

  // split the history into each team's bans and picks, in the order they happened
  const slots = { A: { ban: [], pick: [] }, B: { ban: [], pick: [] } };
  history.forEach((c, i) => {
    const [t, a] = model.draftOrder[i];
    slots[t][a].push(c);
  });


  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <h1>Draft Solver</h1>
          <p>
            MCTS trained on {model.games.toLocaleString()} pro games 2026
          </p>
        </div>
        <SeriesBan locked={locked} model={model} champ={champ} onUnlock={toggleLock} editing={editLocks} />
        <div className="controls">
          <div className="tabs" role="tablist" aria-label="View">
            <button role="tab" aria-selected={tab === "solver"} className={tab === "solver" ? "on" : ""} onClick={() => setTab("solver")}>
              Solver
            </button>
            <button role="tab" aria-selected={tab === "compare"} className={tab === "compare" ? "on" : ""} onClick={() => { setTab("compare"); setEditLocks(false); }}>
              Compare
            </button>
          </div>
          {tab === "solver" && (
            <>
              <button onClick={() => setHistory(history.slice(0, -1))} disabled={!history.length}>
                Undo
              </button>
              <button onClick={() => setHistory([])} disabled={!history.length}>
                Reset game
              </button>
            </>
          )}
          <button disabled={tab !== "solver"} className={editLocks ? "on" : ""} aria-pressed={editLocks} onClick={() => setEditLocks(!editLocks)}>
            {editLocks ? "Done" : "Series bans"}
          </button>
          <button onClick={() => setLocked(new Set())} disabled={!locked.size}>
            Clear series
          </button>
        </div>
      </header>

      {tab === "compare" ? (
        <CompareView model={model} champ={champ} locked={locked} />
      ) : (
      <>
      <StepRail order={model.draftOrder} step={history.length} />

      <main className="board">
        <TeamColumn side="A" picks={slots.A.pick} model={model} champ={champ} active={team === "A" && action === "pick"} />

        <section className="center">
          {editLocks ? (
            <div className="banner lock-mode">
              <p className="banner-title">Series bans</p>
              <p className="banner-sub">
                Click champions used in earlier games of the series. They can't be picked by either team. Click again to
                unlock, then press Done.
              </p>
            </div>
          ) : (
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
          )}
          <ChampGrid
            model={model}
            champ={champ}
            search={search}
            setSearch={setSearch}
            isTaken={(c) => (editLocks ? usedNow.has(c) : !legal.has(c))}
            onChoose={choose}
            badges={rank}
            tileProps={(c) => ({ isLocked: locked.has(c), editLocks, done })}
          />
        </section>

        <TeamColumn side="B" picks={slots.B.pick} model={model} champ={champ} active={team === "B" && action === "pick"} />
      </main>

      <section className="bans">
        <BanRow side="A" bans={slots.A.ban} champ={champ} active={team === "A" && action === "ban"} />
        <BanRow side="B" bans={slots.B.ban} champ={champ} active={team === "B" && action === "ban"} />
      </section>
      </>
      )}
    </div>
  );
}

// position icon from web/public/roles/<role>.png
function RoleIcon({ role, size = 18 }) {
  return (
    <img
      className="role-icon"
      src={`${import.meta.env.BASE_URL}roles/${role}.png`}
      alt={ROLE_LABEL[role]}
      title={ROLE_LABEL[role]}
      width={size}
      height={size}
    />
  );
}

// broadcast-style "Series ban" panel: Fearless locks grouped by role, two rows each
function SeriesBan({ locked, model, champ, onUnlock, editing }) {
  const byRole = model.roles.map((r) => [...locked].filter((c) => model.champRole[c] === r));
  return (
    <section className={`series${editing ? " editing" : ""}${locked.size ? "" : " empty"}`} aria-label="Series bans">
      <h2>Series ban</h2>
      {locked.size === 0 ? (
        <p className="series-empty">Fearless: none yet</p>
      ) : (
        <div className="series-groups">
          {byRole.map((champs, i) => (
            <div key={model.roles[i]} className="series-role">
              <RoleIcon role={model.roles[i]} size={20} />
              <div className="series-group">
                {champs.map((c) => (
                  <button key={c} className="series-champ" title={`${champ.label(c)} (click to unlock)`} onClick={() => onUnlock(c)}>
                    <Portrait c={c} champ={champ} size="sban-icon" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// the 20 draft steps across the top: whose turn, ban or pick, and which ones the solver makes
function StepRail({ order, step }) {
  return (
    <ol className="rail" aria-label="Draft order">
      {order.map(([t, a], i) => (
        <li
          key={i}
          className={`rail-step side-${t} step-${a}${i < step ? " past" : ""}${i === step ? " now" : ""}`}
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
                {champ.real && <Portrait c={c} champ={champ} size="pick" />}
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
          {bans[i] !== undefined && (champ.real ? <Portrait c={bans[i]} champ={champ} size="banned" /> : bans[i])}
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
          Model's estimate: <b className="c-blue">Blue {(blue * 100).toFixed(1)}%</b> ·{" "}
          <b className="c-red">Red {((1 - blue) * 100).toFixed(1)}%</b>
        </p>
      </div>
    );
  }
  return (
    <div className={`banner side-${team}`}>
      <p className="banner-title">
        {SIDE[team]} {action}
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
