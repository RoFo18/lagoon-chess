// Tiny persistent store on localStorage, wrapped so a full or blocked store never crashes the app.
const KEY = "lagoon.v1";
const DEFAULT = {
  username: "akfosd",
  uscf: "30705857",
  games: {},          // id -> {id,url,pgn?,color,opp,date,tc,analyzed,cards}
  cards: {},          // id -> exhibit card
  belts: {},          // beltId -> {wins:[dateStr], attempts}
  flamingo: { hidden: 1, sweep: 1, eyes: 1, calc: 1, count: 1, best: {} },
  mine: [],           // tactic positions mined from his own games
  sweepFens: [],      // positions from his scanning misses
  days: {},           // "YYYY-MM-DD" -> stats
  seals: [],          // hanzi collected
  lastReport: 0,
  lastFetch: 0,
};
let state;
try { state = Object.assign(structuredClone(DEFAULT), JSON.parse(localStorage.getItem(KEY) || "{}")); }
catch { state = structuredClone(DEFAULT); }
// migrate older saves
for (const k of ["hidden", "sweep", "eyes", "calc", "count"]) if (!state.flamingo[k]) state.flamingo[k] = 1;
state.flamingo.best = state.flamingo.best || {};
state.mine = state.mine || []; state.sweepFens = state.sweepFens || [];

export const S = state;
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {
    // Out of space: drop stored PGNs of analyzed games and retry once.
    for (const g of Object.values(state.games)) if (g.analyzed) delete g.pgn;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  }
}
export function today() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
export function day(dstr = today()) {
  if (!state.days[dstr]) state.days[dstr] = { fq: 0, fok: 0, mSeen: 0, mOk: 0, eTry: 0, eWin: 0, sq: 0, sqOk: 0, ms: 0, tags: {}, drills: {}, scan: 0, judg: 0 };
  return state.days[dstr];
}
export function bump(field, n = 1) { day()[field] += n; save(); }
export function resetAll() { localStorage.removeItem(KEY); location.reload(); }
