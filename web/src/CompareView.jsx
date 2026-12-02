// Compare tab: a round-robin tournament between MCTS, Alpha-beta, and Greedy on the real model.
// Top: the game being drafted right now. Bottom: one lane per algorithm, one dot per game it drafted
// as Blue (colored by opponent), and a line at its average. Single games can go either way;
// the averages show which algorithm drafts better.
import { useEffect, useRef, useState } from "react";
import { SIDE, ROLE_LABEL, Portrait } from "./ui.jsx";

const ROUNDS = 10; // each round = every algorithm drafts Blue once against each other algorithm
const ITERATIONS = 1000; // MCTS simulations per move here (the Solver tab uses 3,000) so a run takes ~2 minutes
const OPENING = 6; // the first 6 bans come from pro ban rates, so every game starts differently
const MOVE_DELAY = 40; // ms between moves, so the live board is watchable
const ALGOS = {
  mcts: { name: "MCTS", color: "var(--gold)" },
  ab: { name: "Alpha-beta", color: "#4fb3a9" },
  greedy: { name: "Greedy", color: "#c77dba" },
};
const ORDER = ["mcts", "ab", "greedy"];
// lane axis: 35% to 65% win chance
const LO = 0.35;
const HI = 0.65;
const xPct = (w) => ((Math.max(LO, Math.min(HI, w)) - LO) / (HI - LO)) * 100;

export default function CompareView({ model, champ, locked }) {
  const [results, setResults] = useState([]); // { game, drafter, opponent, winChance }
  const [live, setLive] = useState(null); // { game, drafter, opponent, history }
  const [running, setRunning] = useState(false); // a tournament is in progress (possibly paused)
  const [paused, setPaused] = useState(false);
  const [viewing, setViewing] = useState(null); // a finished game picked from the log, shown instead of the live one
  const worker = useRef(null);
  const logRef = useRef(null);

  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    setRunning(false);
    setPaused(false);
  };
  const togglePause = () => {
    worker.current?.postMessage({ type: paused ? "resume" : "pause" });
    setPaused(!paused);
  };
  useEffect(() => stop, []); // stop the tournament when leaving the tab

  const start = () => {
    stop();
    setResults([]);
    setLive(null);
    setViewing(null);
    setRunning(true);
    const w = new Worker(new URL("./solver/simWorker.js", import.meta.url), { type: "module" });
    w.onmessage = ({ data }) => {
      if (data.type === "move") setLive(data);
      else if (data.type === "result") setResults((r) => [...r, data]);
      else stop();
    };
    w.postMessage({ type: "start", model, rounds: ROUNDS, iterations: ITERATIONS, opening: OPENING, locked: [...locked], moveDelay: MOVE_DELAY });
    worker.current = w;
  };

  // keep the log scrolled to the newest game, unless you've scrolled up to look at an older one
  useEffect(() => {
    const el = logRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 80) el.scrollTop = el.scrollHeight;
  }, [results.length]);

  const total = ROUNDS * 6;
  const stats = ORDER.map((key) => {
    const xs = results.filter((r) => r.drafter === key).map((r) => r.winChance);
    const n = xs.length;
    const mean = n ? xs.reduce((a, b) => a + b, 0) / n : null;
    const sd = n > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
    return { key, n, mean, se: sd !== null ? sd / Math.sqrt(n) : null };
  });
  const best = results.length ? Math.max(...stats.filter((s) => s.n).map((s) => s.mean)) : null;

  return (
    <main className="cmp">
      <section className="cmp-top">
        <LiveBoard
          live={viewing ?? live}
          replay={viewing !== null}
          winChance={viewing?.winChance}
          onBack={() => setViewing(null)}
          model={model}
          champ={champ}
        />
        <aside className="cmp-info">
          <h2>Tournament</h2>
          <p>Round robin on real 2026 data. First {OPENING} bans are random (pro ban rates).</p>
          <p className="cmp-progress" aria-live="polite">
            {running ? `Game ${Math.min(results.length + 1, total)} of ${total}${paused ? " · paused" : ""}` : results.length ? `${results.length} games played` : `${total} games · about 2 minutes`}
          </p>
          <div className="controls">
            {running && <button onClick={togglePause}>{paused ? "Resume" : "Stop"}</button>}
            {running || results.length ? (
              <button onClick={start}>Run again</button>
            ) : (
              <button className="on" onClick={start}>Start tournament</button>
            )}
          </div>
          <ol className="game-log" ref={logRef} aria-label="Game log">
            {results.length === 0 && <li className="game-log-empty">Finished games appear here. Click one to see its draft.</li>}
            {results.map((r) => {
              const blueFavored = r.winChance >= 0.5;
              return (
                <li key={r.game}>
                  <button className={viewing?.game === r.game ? "on" : ""} onClick={() => setViewing(r)}>
                    <span className="log-num">{r.game + 1}</span>
                    <span className={`log-team${blueFavored ? " fav" : ""}`} style={{ color: ALGOS[r.drafter].color }}>
                      {ALGOS[r.drafter].name}
                    </span>
                    <span className="log-vs">vs</span>
                    <span className={`log-team${blueFavored ? "" : " fav"}`} style={{ color: ALGOS[r.opponent].color }}>
                      {ALGOS[r.opponent].name}
                    </span>
                    <span className="log-pct">{(r.winChance * 100).toFixed(1)}%</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="cmp-legend">
            Dots and names colored by algorithm:{" "}
            {ORDER.map((k) => (
              <span key={k}>
                <span className="dot" style={{ background: ALGOS[k].color }} />
                {ALGOS[k].name}{" "}
              </span>
            ))}
            · % = Blue's win chance · bold = favored
          </p>
        </aside>
      </section>

      <section className="lanes" aria-label="Win chance per game, by Blue drafter">
        {stats.map((s) => (
          <div key={s.key} className={`lane${s.n && s.mean === best ? " best" : ""}`}>
            <div className="lane-name">
              <strong>{ALGOS[s.key].name}</strong>
              <small>drafting {SIDE.A}</small>
            </div>
            <div className="lane-track">
              <span className="lane-fifty" style={{ left: `${xPct(0.5)}%` }} />
              {results
                .filter((r) => r.drafter === s.key)
                .map((r) => (
                  <span
                    key={r.game}
                    className="lane-dot"
                    title={`vs ${ALGOS[r.opponent].name}: ${(r.winChance * 100).toFixed(1)}%`}
                    style={{ left: `${xPct(r.winChance)}%`, top: `${20 + ((r.game * 37) % 60)}%`, background: ALGOS[r.opponent].color }}
                  />
                ))}
              {s.mean !== null && <span className="lane-mean" style={{ left: `${xPct(s.mean)}%` }} />}
            </div>
            <div className="lane-num">
              {s.mean !== null ? (
                <>
                  <b>{(s.mean * 100).toFixed(1)}%</b>
                  <small>
                    {s.se !== null ? `±${(s.se * 100).toFixed(1)} · ` : ""}
                    {s.n} games
                  </small>
                </>
              ) : (
                <small>no games yet</small>
              )}
            </div>
          </div>
        ))}
        <div className="lane-axis" aria-hidden="true">
          <span />
          <div className="lane-ticks">
            {[0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65].map((t) => (
              <span key={t} style={{ left: `${xPct(t)}%` }}>
                {Math.round(t * 100)}%
              </span>
            ))}
          </div>
          <span className="lane-axis-label">model's win chance for {SIDE.A}</span>
        </div>
      </section>
    </main>
  );
}

// the game being drafted right now
function LiveBoard({ live, replay, winChance, onBack, model, champ }) {
  const history = live?.history ?? [];
  const slots = { A: { ban: [], pick: [] }, B: { ban: [], pick: [] } };
  history.forEach((c, i) => {
    const [t, a] = model.draftOrder[i];
    slots[t][a].push({ c, opening: i < OPENING });
  });
  const lastChamp = history[history.length - 1];
  const teamName = { A: live ? ALGOS[live.drafter].name : "—", B: live ? ALGOS[live.opponent].name : "—" };

  return (
    <article className="mini live">
      <header className="mini-head">
        <h3>{live ? `Game ${live.game + 1}` : "Live draft"}</h3>
        <span className="mini-note">
          {live ? `${teamName.A} vs ${teamName.B}${replay ? ` · Blue ${(winChance * 100).toFixed(1)}%` : ""}` : "Start the tournament to watch each draft"}
        </span>
        {replay && (
          <button className="back-live" onClick={onBack}>
            Back to live
          </button>
        )}
      </header>
      <div className="mini-teams">
        {["A", "B"].map((t) => (
          <div key={t} className={`mini-team side-${t}`}>
            <p className="mini-team-name">
              {SIDE[t]} · {teamName[t]}
            </p>
            {[0, 1, 2, 3, 4].map((i) => {
              const p = slots[t].pick[i];
              return (
                <div key={i} className={`mini-pick${p ? " filled" : ""}${p && p.c === lastChamp ? " last" : ""}`}>
                  {p && (
                    <>
                      <Portrait c={p.c} champ={champ} size="mini-icon" />
                      <span>{champ.label(p.c)}</span>
                      <small>{ROLE_LABEL[model.champRole[p.c]]}</small>
                    </>
                  )}
                </div>
              );
            })}
            <div className="mini-bans">
              {[0, 1, 2, 3, 4].map((i) => {
                const b = slots[t].ban[i];
                return (
                  <span
                    key={i}
                    className={`mini-ban${b?.opening ? " opening" : ""}${b && b.c === lastChamp ? " last" : ""}`}
                    title={b ? `${champ.label(b.c)}${b.opening ? " (random opening ban)" : ""}` : undefined}
                  >
                    {b && <Portrait c={b.c} champ={champ} size="banned" />}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}
