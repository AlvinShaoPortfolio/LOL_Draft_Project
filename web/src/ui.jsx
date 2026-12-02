// Pieces shared by the Solver view (App.jsx) and the Compare view (CompareView.jsx).

// Team A drafts first and is shown as Blue; Team B is Red.
export const SIDE = { A: "Blue", B: "Red" };
export const ROLE_LABEL = { top: "Top", jungle: "Jungle", mid: "Mid", bot: "Bot", support: "Support" };

// champion search + grid grouped by role (used by both views)
export function ChampGrid({ model, champ, search, setSearch, isTaken, onChoose, badges = {}, tileProps = () => ({}) }) {
  const q = search.trim().toLowerCase();
  const byRole = model.roles.map((r) => ({
    role: r,
    champs: model.champions
      .filter((c) => c.role === r)
      .filter((c) => !q || champ.label(c.id).toLowerCase().includes(q))
      .sort((x, y) => champ.label(x.id).localeCompare(champ.label(y.id), undefined, { numeric: true }))
      .map((c) => c.id),
  }));
  return (
    <>
      <input
        className="search"
        type="search"
        placeholder="Search champions"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        aria-label="Search champions"
      />
      <div className="grid real" role="group" aria-label="Champions">
        {byRole.map(({ role, champs }) => (
          <div className="role-row" key={role}>
            <span className="role-tag">{ROLE_LABEL[role]}</span>
            <div className="tiles">
              {champs.length === 0 && <span className="none">No matches</span>}
              {champs.map((c) => (
                <ChampTile key={c} c={c} role={role} champ={champ} taken={isTaken(c)} rank={badges[c]} onChoose={onChoose} {...tileProps(c)} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function Portrait({ c, champ, size = "md" }) {
  const src = champ.icon(c);
  if (src) return <img className={`portrait ${size}`} src={src} alt="" loading="lazy" />;
  const text = champ.real ? champ.nameOf(c).replace(/[^A-Za-z ]/g, "").split(" ").map((w) => w[0]).join("").slice(0, 2) : c;
  return <span className={`portrait ${size} fallback`}>{text}</span>;
}

export function ChampTile({ c, role, champ, taken, isLocked, editLocks, done, rank, onChoose }) {
  return (
    <button
      className={`tile role-${role}${taken ? " taken" : ""}${isLocked ? " locked" : ""}${rank ? " suggested" : ""}`}
      onClick={() => onChoose(c)}
      disabled={taken || (done && !editLocks)}
      aria-label={`${champ.label(c)}, ${ROLE_LABEL[role]}${rank ? `, solver pick ${rank}` : ""}`}
      title={isLocked ? `${champ.label(c)} (used earlier in the series)` : champ.label(c)}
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
