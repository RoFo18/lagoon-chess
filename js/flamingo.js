// Flamingo: blindfold drills. See the board, lose the board, keep the board in your head.
import { Chess } from "../vendor/chess.js";
import { Board, sqName } from "./board.js";
import { S, save, bump } from "./store.js";
import { h, pick, shuffle, flamingoSVG, setFlock, maybeSeal, QUIPS, toast } from "./ui.js";
import { OPENING_LINES } from "./data.js";

export const MODES = {
  glance: { name: "Glance", sub: "Look. Memorize. Lose it all.", desc: (L) => `You get ${glanceSecs(L)} seconds with the position.` },
  wade: { name: "Wade", sub: "Start position, then moves read aloud. No board.", desc: (L) => `${wadeMoves(L)} moves in your head.` },
  deep: { name: "Deep Water", sub: "A real middlegame vanishes. Then it keeps going.", desc: (L) => `${deepMoves(L)} moves past a position you saw for 6 seconds.` },
};
const glanceSecs = (L) => Math.max(3, 12 - L);
const wadeMoves = (L) => Math.min(24, 1 + L * 2);
const deepMoves = (L) => Math.min(14, L + 1);

const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const PLURAL = { p: "pawns", n: "knights", b: "bishops", r: "rooks", q: "queens", k: "kings" };
const colorName = (c) => (c === "w" ? "white" : "black");

function sources() {
  const mine = Object.values(S.games).filter((g) => g.sans && g.sans.length >= 20).map((g) => ({ name: `your game vs. ${g.opp}`, sans: g.sans }));
  const book = OPENING_LINES.map(([n, l]) => ({ name: n, sans: l.split(" ") }));
  // Mix: his own games when we have them (they're more interesting to him), book lines otherwise.
  return mine.length >= 3 ? (Math.random() < 0.7 ? mine : book) : book;
}

function pieceSquares(c) {
  const out = {};
  for (const row of c.board()) for (const sq of row) if (sq) (out[sq.color + sq.type] = out[sq.color + sq.type] || []).push(sq.square);
  return out;
}

function makeQuestion(c, mode, L, touched) {
  const ps = pieceSquares(c);
  const types = [];
  if (Math.random() < 0.45 || mode === "glance") {
    for (const k in ps) if (ps[k].length <= 2 && (k[1] !== "p" || ps[k].length <= 2)) types.push("tap");
  }
  const r = Math.random();
  if (types.length && r < 0.4) {
    let keys = Object.keys(ps).filter((k) => ps[k].length <= 2);
    if (touched.length) { const tk = keys.filter((k) => ps[k].some((s) => touched.includes(s))); if (tk.length && Math.random() < 0.7) keys = tk; }
    const k = pick(keys);
    const n = ps[k].length;
    return { kind: "tap", answer: ps[k].slice().sort(), prompt: n === 1 ? `Tap the ${colorName(k[0])} ${NAMES[k[1]]}.` : `Tap both ${colorName(k[0])} ${PLURAL[k[1]]}.` };
  }
  if (r < 0.78 || L < 3) {
    let sq;
    if (touched.length && Math.random() < 0.7) sq = pick(touched);
    else {
      const occ = Object.values(ps).flat();
      sq = Math.random() < 0.7 ? pick(occ) : sqName(Math.floor(Math.random() * 8), 2 + Math.floor(Math.random() * 4));
    }
    const p = c.get(sq);
    return { kind: "what", sq, answer: p ? p.color + p.type : "empty", prompt: `What's on ${sq}?` };
  }
  // Attacked?
  const occ = Object.entries(ps).filter(([k]) => k[1] !== "k").flatMap(([k, v]) => v.map((s) => [k, s]));
  const [k, sq] = pick(occ);
  const by = k[0] === "w" ? "b" : "w";
  return { kind: "yn", sq, answer: c.isAttacked(sq, by) ? "yes" : "no", prompt: `Is the ${colorName(k[0])} ${NAMES[k[1]]} on ${sq} attacked by ${by === "w" ? "White" : "Black"}?` };
}

export function flamingoSession(host, mode, onExit, { quota = 0, onQuota } = {}) {
  let streak = 0, run = 0, answered = 0;
  const wrap = h("div", { class: "flamingo-stage" });
  host.replaceChildren(wrap);
  const boardHost = h("div", { class: "board-wrap" });
  const side = h("div", { class: "side" });
  const bird = h("div", { class: "bird", html: flamingoSVG() });
  wrap.appendChild(h("div", { class: "trainer" }, boardHost, side));
  const board = new Board(boardHost, { orientation: "w" });
  setFlock(0);

  function level() { return S.flamingo[mode] || 1; }
  function setLevel(L) { S.flamingo[mode] = Math.max(1, L); S.flamingo.best[mode] = Math.max(S.flamingo.best[mode] || 1, S.flamingo[mode]); save(); }

  function round() {
    const L = level();
    board.clearMarks(); board.lastMove(null); board.setHidden(false); board.onTap = null;
    const src = pick(sources());
    const c = new Chess();
    let showAt = 0, extra = [];
    if (mode === "glance") {
      const p = Math.min(src.sans.length, 8 + Math.floor(Math.random() * Math.max(1, Math.min(src.sans.length, 30) - 8)));
      for (let i = 0; i < p; i++) c.move(src.sans[i]);
    } else if (mode === "wade") {
      const k = Math.min(wadeMoves(L), src.sans.length);
      extra = src.sans.slice(0, k);
    } else {
      const k = deepMoves(L);
      const maxStart = Math.max(8, src.sans.length - k);
      showAt = Math.min(maxStart, 8 + Math.floor(Math.random() * Math.max(1, Math.min(maxStart, 24) - 8)));
      for (let i = 0; i < showAt; i++) c.move(src.sans[i]);
      extra = src.sans.slice(showAt, showAt + k);
    }
    board.setFen(c.fen());
    const head = h("div", {}, h("div", { class: "eyebrow" }, `${MODES[mode].name} · level ${L}`), h("div", { class: "meta" }, `From: ${src.name}`));
    const body = h("div", { class: "step" });
    side.replaceChildren(head, bird, body, h("div", { class: "row end" }, h("button", { class: "btn ghost sm", onclick: () => { board.onTap = null; onExit(); } }, "Get out of the water")));
    bird.firstChild.classList.remove("wobble", "proud");

    const secs = mode === "glance" ? glanceSecs(L) : mode === "deep" ? 6 : 0;
    if (secs) {
      const bar = h("div", { class: "timer" }, h("i", { style: `animation-duration:${secs}s` }));
      body.replaceChildren(h("p", { class: "lead" }, mode === "glance" ? "Memorize this. All of it." : "Memorize this. Then it keeps moving without you watching."), bar,
        h("button", { class: "btn ghost sm", onclick: () => { clearTimeout(tmr); afterLook(); } }, "I've got it"));
      var tmr = setTimeout(afterLook, secs * 1000);
    } else {
      body.replaceChildren(h("p", { class: "lead" }, "Starting position. Look all you want, it's the one you know."), h("button", { class: "btn", onclick: afterLook }, "Go blind"));
    }

    function afterLook() {
      board.setHidden(true);
      if (!extra.length) return ask([]);
      let i = 0;
      const touched = [];
      const big = h("div", { class: "callout" });
      const nextBtn = h("button", { class: "btn" }, "Next move");
      const counter = h("div", { class: "fine" });
      body.replaceChildren(h("p", { class: "lead" }, "Play these in your head. No peeking, the board is gone anyway."), big, counter, nextBtn);
      const show = () => {
        const ply = c.history().length;
        const fullMove = Math.floor(ply / 2) + 1;
        const m = c.move(extra[i]);
        touched.push(m.to); if (!touched.includes(m.from)) touched.push(m.from);
        big.textContent = (m.color === "w" ? `${fullMove}. ` : `${fullMove}… `) + m.san;
        counter.textContent = `Move ${i + 1} of ${extra.length}`;
        i++;
        if (i >= extra.length) { nextBtn.textContent = "Ask me"; nextBtn.onclick = () => ask(touched.slice(-4)); }
      };
      nextBtn.onclick = show;
      show();
    }

    function ask(touched) {
      const q = makeQuestion(c, mode, L, touched);
      const out = h("div", {});
      const done = (ok, given) => {
        board.onTap = null;
        board.setHidden(false);
        board.clearMarks();
        const ans = q.kind === "tap" ? q.answer : [q.sq];
        board.mark(ans, "mk-good");
        if (!ok && q.kind === "tap") board.mark(given.filter((s) => !q.answer.includes(s)), "mk-bad");
        answered++; bump("fq"); if (ok) bump("fok");
        if (ok) { streak++; run++; bird.firstChild.classList.add("proud"); } else { streak = 0; bird.firstChild.classList.add("wobble"); }
        setFlock(streak);
        let note = "";
        if (ok && run >= 3) { setLevel(L + 1); run = 0; note = ` Level ${L + 1} unlocked.`; }
        if (!ok) { run = 0; if (L > 1) { setLevel(L - 1); note = ` Back to level ${L - 1} for a minute.`; } }
        const expl = q.kind === "what" ? `It's ${q.answer === "empty" ? "empty" : "the " + colorName(q.answer[0]) + " " + NAMES[q.answer[1]]}.` : q.kind === "yn" ? `The answer is ${q.answer}.` : "";
        out.replaceChildren(h("p", { class: ok ? "good big" : "bad big" }, (ok ? pick(QUIPS.right) : pick(QUIPS.wrong)) + note), expl ? h("p", {}, expl) : null,
          h("button", { class: "btn", onclick: () => { if (quota && answered >= quota && onQuota) { onQuota(); return; } round(); } }, quota && answered >= quota ? "Done for today" : "Again"));
        if (ok) maybeSeal(out);
      };
      if (q.kind === "tap") {
        const chosen = new Set();
        board.onTap = (sq) => { chosen.has(sq) ? chosen.delete(sq) : chosen.add(sq); board.clearMarks(); board.mark([...chosen], "mk-pick"); };
        body.replaceChildren(h("p", { class: "lead q" }, q.prompt), h("p", { class: "fine" }, "Tap squares on the blank board. Tap again to undo."),
          h("button", { class: "btn", onclick: () => { const g = [...chosen].sort(); done(g.length === q.answer.length && g.every((s, j) => s === q.answer[j]), g); } }, "That's my answer"), out);
      } else if (q.kind === "what") {
        board.mark([q.sq], "mk-pick");
        const opts = ["empty", "wk", "wq", "wr", "wb", "wn", "wp", "bk", "bq", "br", "bb", "bn", "bp"];
        const grid = h("div", { class: "pgrid" }, opts.map((o) => h("button", { class: "pbtn", title: o, onclick: () => done(o === q.answer, []) },
          o === "empty" ? h("span", { class: "empty" }, "empty") : h("span", { html: `<svg viewBox="0 0 40 40"><use href="#pc-${o}"/></svg>` }))));
        body.replaceChildren(h("p", { class: "lead q" }, q.prompt), grid, out);
      } else {
        board.mark([q.sq], "mk-pick");
        body.replaceChildren(h("p", { class: "lead q" }, q.prompt),
          h("div", { class: "row" }, h("button", { class: "btn", onclick: () => done(q.answer === "yes", []) }, "Yes"), h("button", { class: "btn", onclick: () => done(q.answer === "no", []) }, "No")), out);
      }
    }
  }
  round();
}
