// Real champion icons from Riot's Data Dragon (the official image source for fan projects).
// Champion names in the data ("Wukong", "Kai'Sa") don't always match Data Dragon's ids
// ("MonkeyKing", "Kaisa"), so we match on the display name instead.
// If Data Dragon can't be reached, tiles fall back to the champion's initials.

const DDRAGON = "https://ddragon.leagueoflegends.com";
const normalize = (name) => name.toLowerCase().replace(/[^a-z]/g, "");

export async function loadIcons(names) {
  try {
    const [version] = await (await fetch(`${DDRAGON}/api/versions.json`)).json();
    const { data } = await (await fetch(`${DDRAGON}/cdn/${version}/data/en_US/champion.json`)).json();
    const byName = {};
    for (const champ of Object.values(data)) {
      byName[normalize(champ.name)] = `${DDRAGON}/cdn/${version}/img/champion/${champ.image.full}`;
      byName[normalize(champ.id)] = byName[normalize(champ.name)];
    }
    return Object.fromEntries(names.map((n) => [n, byName[normalize(n)] ?? null]));
  } catch {
    return {};
  }
}
