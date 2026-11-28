// Exact material rules shared by the drills and by the offline checker.
// Everything here plays real legal moves (pins, x-rays and king safety included).
import { Chess } from "../vendor/chess.js";

export const COIN = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const KING = 1000; // a king may capture, but is never "won"
export const other = (c) => (c === "w" ? "b" : "w");
export function nullFen(fen) { const p = fen.split(" "); p[1] = p[1] === "w" ? "b" : "w"; p[3] = "-"; return p.join(" "); }

// Legal captures on one square for the side to move (no promotions, no en passant).
function capsOn(c, sq) {
  return c.moves({ verbose: true }).filter((m) => m.to === sq && m.captured && !m.promotion && !m.flags.includes("e"));
}
function cost(m) { return m.piece === "k" ? KING : COIN[m.piece]; }

// Best result (in coins, for the side to move) of trading on `sq`, where each side may stop at any time.
// The first capture may be made by any piece; after that each side recaptures with its cheapest legal piece.
// Returns { net, line } or null when the side to move cannot capture on sq.
export function exchange(fen, sq) {
  const c = new Chess(fen);
  const first = capsOn(c, sq);
  if (!first.length) return null;
  let best = null;
  for (const m of first) {
    const t = new Chess(fen);
    const gained = COIN[t.get(sq).type];
    t.move(m);
    const r = cont(t, sq, m);
    const net = gained - r.net; // opponent's best continuation is subtracted
    if (!best || net > best.net) best = { net, line: [m.san, ...r.line] };
  }
  return best;
}
// Side to move may recapture (cheapest) or stop. Returns its best net and the line it plays.
function cont(c, sq, last, depth = 0) {
  const caps = capsOn(c, sq).sort((a, b) => cost(a) - cost(b));
  if (!caps.length || depth > 14) return { net: 0, line: [] };
  const m = caps[0];
  const victim = c.get(sq);
  const gained = victim.type === "k" ? KING : COIN[victim.type];
  c.move(m);
  // A king that captured into a defended square is illegal already, so legal moves cover it.
  const r = cont(c, sq, m, depth + 1);
  c.undo();
  const net = gained - r.net;
  return net > 0 ? { net, line: [m.san, ...r.line] } : { net: 0, line: [] };
}

// Pieces of `color` that the other side wins material by attacking right now.
// Works whoever is to move: if it's `color` to move, we ask "if it were their move".
export function loosePieces(fen, color) {
  let f = fen;
  const c0 = new Chess(fen);
  if (c0.turn() === color) {
    if (c0.inCheck()) return null; // not a fair question
    f = nullFen(fen);
  }
  let c;
  try { c = new Chess(f); } catch { return null; }
  if (c.inCheck()) return null; // the side to move is in check: captures are forced, skip
  const out = [];
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== color || p.type === "k") continue;
    const r = exchange(f, p.square);
    if (r && r.net > 0) out.push(p.square);
  }
  return out.sort();
}

// Sweep answer keys for the side to move.
export function sweepKeys(fen) {
  const c = new Chess(fen);
  const me = c.turn();
  const ms = c.moves({ verbose: true });
  const keys = {
    caps: [...new Set(ms.filter((m) => m.captured).map((m) => (m.flags.includes("e") ? m.to[0] + m.from[1] : m.to)))].sort(),
    checks: [...new Set(ms.filter((m) => /[+#]/.test(m.san)).map((m) => m.to))].sort(),
    theirs: c.inCheck() ? null : loosePieces(fen, other(me)),
    mine: c.inCheck() ? null : loosePieces(fen, me),
  };
  return keys;
}
