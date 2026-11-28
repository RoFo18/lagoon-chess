// Flamingo: five drills that use a big working memory as the engine for scanning, switching and judgment.
// Rules: no timers, no waiting screens, one literal sentence per step, humor only in feedback.
import { Chess } from "../vendor/chess.js";
import { Board, sqName } from "./board.js";
import { analyze, winP, fmtScore } from "./engine.js";
import { S, save, day } from "./store.js";
import { h, pick, shuffle, flamingoSVG, setFlock, maybeSeal, QUIPS } from "./ui.js";

export const DRILLS = {
  hidden: { name: "Hidden Tactic", sub: "The board disappears. Moves keep coming. Then find the win.", lvl: (L) => `${hiddenK(L)} moves read out before you strike.` },
  sweep: { name: "Sweep", sub: "Find every capture, every check, every loose piece. All of them.", lvl: (L) => (L < 3 ? "Positions with a few answers." : "Busy positions. More to find.") },
  eyes: { name: "Their Eyes", sub: "After every move, say what the other side wants.", lvl: (L) => `${eyesK(L)} moves${L >= 3 ? ", board hidden" : ", board visible"}.` },
  calc: { name: "Calculate & Appraise", sub: "Play a line in your head. Then count the coins.", lvl: (L) => `Lines of ${calcK(L)} moves.` },
  count: { name: "Count the Exchange", sub: "Attackers, defenders, coins. Should you take?", lvl: (L) => (L < 3 ? "Simple trades." : "Long trades with hidden attackers.") },
};
const ORDER = ["hidden", "sweep", "eyes", "count", "calc"];
const hiddenK = (L) => Math.min(6, 1 + L);
const eyesK = (L) => Math.min(5, 2 + Math.floor((L - 1) / 2));
const calcK = (L) => Math.min(7, 2 + L);

const COIN = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const side = (c) => (c === "w" ? "White" : "Black");
const other = (c) => (c === "w" ? "b" : "w");
const uciOf = (m) => m.from + m.to + (m.promotion || "");
const pieceName = (ch, sq) => { const p = ch.get(sq); return p ? `the ${p.color === "w" ? "white" : "black"} ${NAME[p.type]} on ${sq}` : sq; };
function coins(c) { let w = 0, b = 0; for (const row of c.board()) for (const p of row) if (p) (p.color === "w" ? (w += COIN[p.type]) : (b += COIN[p.type])); return { w, b }; }
function nullFen(fen) { const p = fen.split(" "); p[1] = p[1] === "w" ? "b" : "w"; p[3] = "-"; return p.join(" "); }

// ---------- position sources ----------
let poolP = null;
function loadPool() {
  if (!poolP) poolP = fetch("data/pool.json").then((r) => r.json()).catch(() => []);
  return poolP;
}
async function tacticItem() {
  const book = await loadPool();
  const mine = S.mine || [];
  const src = mine.length >= 8 && Math.random() < 0.5 ? mine : book;
  const it = pick(src);
  return { sans: it.s.split(" "), best: it.b, bestSan: it.bs, score: it.sc, pv: (it.pv || it.b).split(" "), from: it.g ? `your game vs. ${it.g}` : `a ${it.o} game` };
}
function play(sans, n) { const c = new Chess(); for (let i = 0; i < n; i++) c.move(sans[i]); return c; }

// ---------- shared session shell ----------
export function flamingoSession(host, { start = "hidden", quota = 0, onDone, onExit } = {}) {
  let n = 0, streak = 0;
  const run = {}; // consecutive-correct counter per drill
  const queue = [];
  const rot = [start, ...ORDER.filter((d) => d !== start)];
  let ri = 0;
  const nextDrill = () => { if (!queue.length) { const d = rot[ri++ % rot.length]; queue.push(d, d); } return queue.shift(); };

  const boardHost = h("div", { class: "board-wrap" });
  const sidePane = h("div", { class: "side" });
  host.replaceChildren(h("div", { class: "trainer" }, boardHost, sidePane));
  const board = new Board(boardHost, { orientation: "w" });
  const bird = h("div", { class: "bird", html: flamingoSVG() });
  const head = h("div", {});
  const body = h("div", { class: "step" });
  const coinBar = h("div", { class: "coins" });
  const foot = h("div", { class: "row end" }, h("button", { class: "btn ghost sm", onclick: () => { board.onTap = null; onExit && onExit(); } }, "Leave the lagoon"));
  sidePane.replaceChildren(head, bird, coinBar, body, foot);
  setFlock(0);

  const level = (d) => S.flamingo[d] || 1;
  async function next() {
    if (quota && n >= quota) { onDone && onDone(); return; }
    const d = nextDrill();
    const L = level(d);
    board.onTap = null; board.unbind(); board.clearMarks(); board.lastMove(null); board.setHidden(false);
    coinBar.replaceChildren();
    bird.firstChild.classList.remove("wobble", "proud");
    head.replaceChildren(h("div", { class: "eyebrow" }, `${DRILLS[d].name} · level ${L}${quota ? ` · ${n + 1} of ${quota}` : ""}`));
    body.replaceChildren(h("p", { class: "fine" }, "Setting up…"));
    let res;
    try { res = await RUN[d]({ board, body, coinBar, L }); }
    catch (e) { console.error(e); res = { ok: false, skip: true, msg: "That one broke. Skipping it." }; }
    n++;
    if (!res.skip) record(d, res.ok);
    if (res.ok) { streak++; bird.firstChild.classList.add("proud"); } else { streak = 0; bird.firstChild.classList.add("wobble"); }
    setFlock(streak);
    let note = "";
    if (!res.skip) {
      if (res.ok) { run[d] = (run[d] || 0) + 1; if (run[d] >= 3) { S.flamingo[d] = L + 1; S.flamingo.best[d] = Math.max(S.flamingo.best[d] || 1, L + 1); run[d] = 0; note = `Level ${L + 1} unlocked.`; } }
      else { run[d] = 0; if (L > 1) { S.flamingo[d] = L - 1; note = `Back to level ${L - 1} for now.`; } }
      save();
    }
    const fb = h("div", { class: "feedback" },
      h("p", { class: res.ok ? "good big" : "bad big" }, res.msg || (res.ok ? pick(QUIPS.right) : pick(QUIPS.wrong))),
      ...(res.detail || []).map((t) => (typeof t === "string" ? h("p", {}, t) : t)),
      note ? h("p", { class: "fine" }, note) : null,
      h("button", { class: "btn", onclick: next }, quota && n >= quota ? "Done" : "Next"));
    body.appendChild(fb);
    if (res.ok) maybeSeal(fb);
    fb.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  function record(d, ok) {
    const dd = day();
    dd.drills = dd.drills || {};
    const x = (dd.drills[d] = dd.drills[d] || { n: 0, ok: 0 });
    x.n++; if (ok) x.ok++;
    dd.fq++; if (ok) dd.fok++;
    save();
  }
  next();
}

// Tap-to-move that never shows legal-move dots (so a hidden board gives nothing away)
// and that can play on an internal position while the display stays frozen.
function tapMover(board, c, color, onMove) {
  let from = null;
  board.onTap = (sq) => {
    const p = c.get(sq);
    if (from) {
      const mv = c.moves({ square: from, verbose: true }).find((m) => m.to === sq && (!m.promotion || m.promotion === "q"));
      if (mv) { board.clearMarks(); from = null; onMove(mv); return; }
    }
    if (p && p.color === c.turn() && (color === "both" || p.color === color)) { from = sq; board.clearMarks(); board.mark([sq], "mk-pick"); }
    else { from = null; board.clearMarks(); }
  };
}
const moveText = (m, plyBefore) => { const num = Math.floor(plyBefore / 2) + 1; return m.color === "w" ? `${num}. ${m.san}` : `${num}… ${m.san}`; };

// ---------- A. Sweep ----------
function hangingFor(c, color) {
  const out = [];
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== color || p.type === "k") continue;
    const att = c.attackers(p.square, other(color));
    if (!att.length) continue;
    const def = c.attackers(p.square, color);
    const cheapest = Math.min(...att.map((s) => COIN[c.get(s).type] || 100));
    if (!def.length || cheapest < COIN[p.type]) out.push(p.square);
  }
  return out;
}
function sweepQuestion(c) {
  const me = c.turn(), opp = other(me);
  const ms = c.moves({ verbose: true });
  const qs = [
    { k: "caps", prompt: "Tap every enemy piece you can capture right now.", ans: [...new Set(ms.filter((m) => m.captured).map((m) => (m.flags.includes("e") ? m.to[0] + m.from[1] : m.to)))] },
    { k: "checks", prompt: "Tap every square where one of your pieces can give check.", ans: [...new Set(ms.filter((m) => /[+#]/.test(m.san)).map((m) => m.to))] },
    { k: "mine", prompt: "Tap each of your pieces that is attacked and not safely defended.", ans: hangingFor(c, me) },
    { k: "theirs", prompt: "Tap each enemy piece that is attacked by you and not safely defended.", ans: (() => { const t = new Chess(nullFen(c.fen())); return hangingFor(t, opp); })() },
  ];
  return qs;
}
async function runSweep({ board, body, L }) {
  // Positions: his own scanning misses first, then the bank.
  let fen, from;
  const own = S.sweepFens || [];
  if (own.length && Math.random() < 0.5) { fen = pick(own); from = "a position from one of your own games"; }
  else { const it = await tacticItem(); const ply = Math.max(10, it.sans.length - Math.floor(Math.random() * 6)); fen = play(it.sans, Math.min(ply, it.sans.length)).fen(); from = it.from; }
  const c = new Chess(fen);
  const qs = sweepQuestion(c).filter((q) => (L < 3 ? q.ans.length <= 3 : q.ans.length <= 7));
  const nonEmpty = qs.filter((q) => q.ans.length);
  const q = nonEmpty.length && Math.random() < 0.85 ? pick(nonEmpty) : pick(qs.length ? qs : sweepQuestion(c));
  board.flip(c.turn()); board.setFen(fen);
  return new Promise((resolve) => {
    const chosen = new Set();
    board.onTap = (sq) => { chosen.has(sq) ? chosen.delete(sq) : chosen.add(sq); board.clearMarks(); board.mark([...chosen], "mk-pick"); };
    const finish = () => {
      board.onTap = null;
      const ans = new Set(q.ans), got = [...chosen];
      const hit = got.filter((s) => ans.has(s)), wrong = got.filter((s) => !ans.has(s)), missed = q.ans.filter((s) => !chosen.has(s));
      board.clearMarks(); board.mark(hit, "mk-good"); board.mark(missed, "mk-miss"); board.mark(wrong, "mk-bad");
      const ok = !wrong.length && !missed.length;
      const detail = [];
      if (!q.ans.length) detail.push(ok ? "There were none." : "There were none in this position.");
      else detail.push(`You found ${hit.length} of ${q.ans.length}.`);
      if (missed.length) detail.push("Missed: " + missed.map((s) => (q.k === "checks" ? s : pieceName(c, s))).join(", ") + ". They're marked in gold.");
      if (wrong.length) detail.push("Not right: " + wrong.join(", ") + " (marked red).");
      if (missed.length) detail.push(h("p", { class: "fine" }, "Sweep the whole board every time: back rank to back rank, and check the long diagonals and backward moves."));
      body.querySelector(".sweep-ctl").remove();
      resolve({ ok, detail });
    };
    body.replaceChildren(
      h("p", { class: "fine" }, `You are ${side(c.turn())}, and it's your move. From ${from}.`),
      h("p", { class: "lead q" }, q.prompt),
      h("div", { class: "sweep-ctl row" }, h("button", { class: "btn", onclick: finish }, "Done"), h("button", { class: "btn ghost", onclick: () => { chosen.clear(); finish(); } }, "There are none")));
  });
}

// ---------- B. Hidden Tactic ----------
async function runHidden({ board, body, L }) {
  const it = await tacticItem();
  const P = it.sans.length;
  const k = Math.min(hiddenK(L), P - 8);
  const startPly = P - k;
  const c = play(it.sans, startPly);
  const solver = play(it.sans, P).turn();
  board.flip(solver); board.setFen(c.fen());
  return new Promise((resolve) => {
    body.replaceChildren(h("p", { class: "fine" }, `From ${it.from}. You will play ${side(solver)}.`),
      h("p", { class: "lead" }, "Study the position. Tap Hide when you have it."),
      h("button", { class: "btn", onclick: readOut }, "Hide the board"));
    function readOut() {
      board.setHidden(true);
      let i = 0;
      const big = h("div", { class: "callout" });
      const counter = h("div", { class: "fine" });
      const btn = h("button", { class: "btn" }, "Next move");
      body.replaceChildren(h("p", { class: "lead" }, "Play each move in your head."), big, counter, btn);
      const step = () => {
        const ply = startPly + i;
        const m = c.move(it.sans[ply]);
        big.textContent = moveText(m, ply);
        counter.textContent = `Move ${i + 1} of ${k}`;
        i++;
        if (i >= k) { btn.textContent = "I'm ready"; btn.onclick = solve; }
      };
      btn.onclick = step; step();
    }
    function solve() {
      board.setFen(c.fen());
      body.replaceChildren(h("p", { class: "lead q" }, `${side(solver)} to move. Find the move that wins.`),
        h("p", { class: "fine" }, "Tap the piece's square, then the square it goes to. The board stays blank."),
        h("button", { class: "btn ghost sm", onclick: () => giveUp() }, "Show me"));
      tapMover(board, c, solver, async (mv) => {
        board.onTap = null;
        body.replaceChildren(h("p", { class: "fine" }, `You played ${mv.san}. Checking…`));
        const u = uciOf(mv);
        let ok = u === it.best, mine = it.score;
        if (!ok) {
          const t = new Chess(c.fen()); t.move(mv);
          if (t.isCheckmate()) { ok = true; mine = 10000; }
          else { const r = await analyze(t.fen(), { depth: 12 }); mine = -r.lines[0].score; ok = mine >= it.score - 60 && mine >= 150; }
        }
        reveal(ok, mv, mine);
      });
    }
    function giveUp() { board.onTap = null; reveal(false, null, null); }
    function reveal(ok, mv, mine) {
      board.setHidden(false); board.setFen(c.fen());
      board.arrows([{ from: it.best.slice(0, 2), to: it.best.slice(2, 4), cls: "a-best" }]);
      const line = pvText(c.fen(), it.pv);
      const detail = [];
      if (mv) detail.push(ok ? (uciOf(mv) === it.best ? `${mv.san} is the move.` : `${mv.san} works too. The engine's first choice was ${it.bestSan}.`) : `${mv.san} gives ${fmtScore(mine)}. The winning move was ${it.bestSan} (${fmtScore(it.score)}).`);
      else detail.push(`The winning move was ${it.bestSan} (${fmtScore(it.score)}).`);
      detail.push(h("div", { class: "pv" }, h("span", { class: "eyebrow" }, "Main line "), line));
      resolve({ ok, detail });
    }
  });
}
function pvText(fen, pv) {
  const c = new Chess(fen); const out = [];
  for (const u of pv.slice(0, 6)) { try { const ply = (c.moveNumber() - 1) * 2 + (c.turn() === "b" ? 1 : 0); const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }); out.push(out.length === 0 || m.color === "w" ? moveText(m, ply) : m.san); } catch { break; } }
  return out.join(" ");
}

// ---------- C. Their Eyes ----------
async function threatOf(fen) {
  // What does the side that just moved want next? (They "move again" in a null-move search.)
  const c = new Chess(fen);
  const mover = other(c.turn());
  if (c.inCheck()) { const ks = c.board().flat().find((p) => p && p.type === "k" && p.color === c.turn()).square; return { kind: "check", squares: [ks], text: `${side(mover)} is giving check to the king on ${ks}.` }; }
  const now = await analyze(fen, { depth: 10 });
  const moverNow = -now.lines[0].score;
  let nf; try { nf = nullFen(fen); new Chess(nf); } catch { return { kind: "none", squares: [], text: "" }; }
  const r = await analyze(nf, { depth: 10, multipv: 2 });
  const gain = r.lines[0].score - moverNow;
  if (gain < 150 || !r.lines[0].pv.length) return { kind: "none", squares: [], text: `${side(mover)} has no real threat.` };
  const good = r.lines.filter((l) => l.pv.length && l.score >= r.lines[0].score - 60);
  const t = new Chess(nf);
  const ms = good.map((l) => t.moves({ verbose: true }).find((m) => uciOf(m) === l.pv[0] || (m.from + m.to) === l.pv[0].slice(0, 4))).filter(Boolean);
  return { kind: "threat", squares: [...new Set(ms.map((m) => m.to))], text: `${side(mover)} wants ${ms[0] ? ms[0].san : "to strike"}${ms[0] && ms[0].captured ? `, winning ${NAME[ms[0].captured]}` : ""}.` };
}
async function runEyes({ board, body, L }) {
  const it = await tacticItem();
  const k = eyesK(L);
  const P = it.sans.length;
  const startPly = P - k;
  const c = play(it.sans, startPly);
  const hidden = L >= 3;
  board.flip(play(it.sans, P).turn()); board.setFen(c.fen());
  // Pre-compute threats while he studies the starting position.
  const steps = [];
  const t = new Chess(c.fen());
  const threatsP = (async () => { for (let i = 0; i < k; i++) { const ply = startPly + i; const m = t.move(it.sans[ply]); steps.push({ m, ply, threat: await threatOf(t.fen()) }); } })();
  return new Promise((resolve) => {
    body.replaceChildren(h("p", { class: "fine" }, `From ${it.from}.`),
      h("p", { class: "lead" }, hidden ? "Study the position. Tap Start when you have it. The board will disappear." : "Study the position. Tap Start."),
      h("button", { class: "btn", onclick: async () => { body.replaceChildren(h("p", { class: "fine" }, "One second…")); await threatsP; go(0, 0); } }, "Start"));
    function go(i, right) {
      if (i >= k) {
        board.setHidden(false); board.setFen(t.fen()); board.clearMarks();
        return resolve({ ok: right >= k, msg: right >= k ? pick(QUIPS.right) : right >= k - 1 ? "Close. One slipped by." : pick(QUIPS.wrong), detail: [`${right} of ${k} right.`] });
      }
      const s = steps[i];
      if (hidden) board.setHidden(true);
      const shown = play(it.sans, s.ply + 1);
      board.setFen(shown.fen()); board.clearMarks(); if (!hidden) board.lastMove(s.m.from, s.m.to);
      const mover = side(s.m.color);
      const chosen = new Set();
      board.onTap = (sq) => { chosen.clear(); chosen.add(sq); board.clearMarks(); board.mark([sq], "mk-pick"); };
      const answer = (none) => {
        board.onTap = null;
        const ok = none ? s.threat.kind === "none" : s.threat.kind !== "none" && [...chosen].some((q) => s.threat.squares.includes(q));
        board.clearMarks(); if (s.threat.squares.length) board.mark(s.threat.squares, "mk-good");
        body.replaceChildren(h("div", { class: "callout sm" }, moveText(s.m, s.ply)),
          h("p", { class: ok ? "good" : "bad" }, ok ? "Yes." : "No."), h("p", {}, s.threat.kind === "none" ? `${mover} has no real threat here.` : s.threat.text),
          h("button", { class: "btn", onclick: () => go(i + 1, right + (ok ? 1 : 0)) }, i + 1 >= k ? "See the board" : "Next move"));
      };
      body.replaceChildren(h("div", { class: "callout" }, moveText(s.m, s.ply)),
        h("p", { class: "lead q" }, `What does ${mover} want to do next?`),
        h("p", { class: "fine" }, `Tap the square ${mover} wants to move a piece to or capture on. If ${mover} has no threat, tap No threat.`),
        h("div", { class: "row" }, h("button", { class: "btn", onclick: () => answer(false) }, "That square"), h("button", { class: "btn ghost", onclick: () => answer(true) }, "No threat")),
        h("p", { class: "fine" }, `Move ${i + 1} of ${k}`));
    }
  });
}

// ---------- D. Calculate & Appraise ----------
function coinChip(c) { const { w, b } = coins(c); return `Coins now: White ${w} · Black ${b}`; }
async function runCalc({ board, body, coinBar, L }) {
  const it = await tacticItem();
  const c0 = play(it.sans, it.sans.length);
  const me = c0.turn();
  const plies = calcK(L);
  board.flip(me); board.setFen(c0.fen());
  coinBar.textContent = coinChip(c0);
  const c = new Chess(c0.fen());
  window.__calc = c; // test hook
  return new Promise((resolve) => {
    const list = h("div", { class: "pv" });
    const upd = () => { const hs = c.history({ verbose: true }); list.textContent = hs.length ? hs.map((m, i) => (i === 0 || m.color === "w" ? moveText(m, (c0.moveNumber() - 1) * 2 + (c0.turn() === "b" ? 1 : 0) + i) : m.san)).join(" ") : "No moves yet."; };
    const undo = h("button", { class: "btn ghost sm", onclick: () => { c.undo(); upd(); listen(); } }, "Undo");
    body.replaceChildren(h("p", { class: "fine" }, `From ${it.from}. You are ${side(me)}.`),
      h("p", { class: "lead q" }, `Play the best line for both sides, ${plies} moves in total.`),
      h("p", { class: "fine" }, "The board does not move. Keep the position in your head and tap the moves on the frozen board."),
      list, h("div", { class: "row" }, undo));
    upd();
    const listen = () => tapMover(board, c, "both", (mv) => { c.move(mv); upd(); if (c.history().length >= plies || c.isGameOver()) appraise(); else listen(); });
    listen();
    function appraise() {
      board.onTap = null;
      const real = coins(c);
      let diff = 0;
      const val = h("span", { class: "num" }, "0");
      const pm = (d) => h("button", { class: "pm", onclick: () => { diff += d; val.textContent = (diff > 0 ? "+" : "") + diff; } }, d > 0 ? "+" : "−");
      const verdicts = [["w2", "White clearly better"], ["w1", "White a bit better"], ["eq", "Equal"], ["b1", "Black a bit better"], ["b2", "Black clearly better"]];
      body.replaceChildren(list,
        h("p", { class: "lead q" }, "Appraise the final position."),
        h("div", { class: "stepper" }, h("span", { class: "lbl" }, "Coins: White minus Black"), pm(-1), val, pm(1)),
        h("p", { class: "fine" }, "Then pick who is better:"),
        h("div", { class: "vgrid" }, verdicts.map(([k, t]) => h("button", { class: "btn ghost sm", onclick: () => grade(k) }, t))));
      async function grade(k) {
        body.replaceChildren(list, h("p", { class: "fine" }, "Checking with the engine…"));
        let ev;
        if (c.isCheckmate()) ev = c.turn() === "w" ? -10000 : 10000;
        else if (c.isDraw()) ev = 0;
        else { const r = await analyze(c.fen(), { depth: 12 }); ev = c.turn() === "w" ? r.lines[0].score : -r.lines[0].score; }
        const bucket = ev > 200 ? "w2" : ev > 60 ? "w1" : ev >= -60 ? "eq" : ev >= -200 ? "b1" : "b2";
        const order = verdicts.map((v) => v[0]);
        const close = Math.abs(order.indexOf(bucket) - order.indexOf(k)) <= 1;
        const coinsOk = diff === real.w - real.b;
        const first = c.history({ verbose: true })[0];
        board.setFen(c.fen());
        board.arrows([{ from: it.best.slice(0, 2), to: it.best.slice(2, 4), cls: "a-best" }]);
        const detail = [
          coinsOk ? `Coins right: ${real.w - real.b > 0 ? "+" : ""}${real.w - real.b}.` : `Coins: White ${real.w}, Black ${real.b}, so ${real.w - real.b > 0 ? "+" : ""}${real.w - real.b}. You said ${diff > 0 ? "+" : ""}${diff}.`,
          `Engine says ${fmtScore(ev)} for White: ${verdicts.find((v) => v[0] === bucket)[1].toLowerCase()}. You said ${verdicts.find((v) => v[0] === k)[1].toLowerCase()}.`,
          first && uciOf(first) !== it.best ? `Your line started with ${first.san}. The strongest first move was ${it.bestSan}.` : `You started with the strongest move, ${it.bestSan}.`,
          h("p", { class: "fine" }, "The board now shows the end of your line. The arrow is the best first move from the start."),
        ];
        resolve({ ok: coinsOk && close, detail });
      }
    }
  });
}

// ---------- E. Count the Exchange ----------
function see(fen, target) {
  // Static exchange on one square, using real legal moves (pins and x-rays included), cheapest capturer each time.
  const c = new Chess(fen);
  const gain = [];
  let victim = c.get(target);
  if (!victim) return null;
  const seq = [];
  let d = 0;
  while (true) {
    const caps = c.moves({ verbose: true }).filter((m) => m.to === target && m.captured && !m.promotion);
    if (!caps.length) break;
    caps.sort((a, b) => (COIN[a.piece] || 100) - (COIN[b.piece] || 100));
    const m = caps[0];
    gain[d] = COIN[victim.type] - (d ? gain[d - 1] : 0);
    seq.push(m);
    c.move(m);
    victim = c.get(target);
    d++;
    if (d > 12) break;
  }
  if (!seq.length) return null;
  for (let i = gain.length - 1; i > 0; i--) gain[i - 1] = -Math.max(-gain[i - 1], gain[i]);
  return { net: gain[0], seq };
}
async function findExchange(L) {
  const book = await loadPool();
  for (let tries = 0; tries < 60; tries++) {
    const it = pick(book);
    const sans = it.s.split(" ");
    const ply = 12 + Math.floor(Math.random() * Math.max(1, sans.length - 12));
    const c = play(sans, Math.min(ply, sans.length));
    const me = c.turn(), opp = other(me);
    const targets = [...new Set(c.moves({ verbose: true }).filter((m) => m.captured && !m.promotion && m.captured !== "k").map((m) => m.to))];
    for (const sq of shuffle(targets)) {
      const att = c.moves({ verbose: true }).filter((m) => m.to === sq && m.captured).map((m) => m.from);
      const def = c.attackers(sq, opp);
      if (!def.length) continue;
      if (L < 3 && att.length + def.length > 3) continue;
      if (L >= 3 && att.length + def.length < 3) continue;
      const r = see(c.fen(), sq);
      if (!r) continue;
      return { c, sq, att: [...new Set(att)], def, ...r };
    }
  }
  return null;
}
async function runCount({ board, body, coinBar, L }) {
  const x = await findExchange(L);
  if (!x) return { ok: false, skip: true, msg: "Couldn't find a trade. Skipping." };
  const { c, sq } = x;
  const me = c.turn();
  board.flip(me); board.setFen(c.fen()); board.mark([sq], "mk-pick");
  coinBar.textContent = "Coin values: pawn 1, knight 3, bishop 3, rook 5, queen 9.";
  return new Promise((resolve) => {
    let a = 0, dcount = 0, net = 0;
    const stepper = (label, get, set, allowNeg) => {
      const v = h("span", { class: "num" }, "0");
      const fmt = (n) => (allowNeg && n > 0 ? "+" + n : String(n));
      return h("div", { class: "stepper" }, h("span", { class: "lbl" }, label),
        h("button", { class: "pm", onclick: () => { set(allowNeg ? get() - 1 : Math.max(0, get() - 1)); v.textContent = fmt(get()); } }, "−"), v,
        h("button", { class: "pm", onclick: () => { set(get() + 1); v.textContent = fmt(get()); } }, "+"));
    };
    body.replaceChildren(
      h("p", { class: "fine" }, `You are ${side(me)}. The square ${sq} holds ${pieceName(c, sq)}.`),
      h("p", { class: "lead q" }, `Trade on ${sq}: count it out.`),
      stepper(`Your pieces that can capture on ${sq}`, () => a, (v) => (a = v)),
      stepper(`Their pieces that defend ${sq}`, () => dcount, (v) => (dcount = v)),
      stepper("Coins you gain if you start trading (negative = you lose coins)", () => net, (v) => (net = v), true),
      h("p", { class: "fine" }, "Rules: each side always captures with its cheapest piece, and each side can stop when another capture would lose coins."),
      h("button", { class: "btn", onclick: grade }, "Lock it in"));
    function grade() {
      const okA = a === x.att.length, okD = dcount === x.def.length, okN = net === x.net;
      board.clearMarks(); board.mark([sq], "mk-pick");
      board.arrows([...x.att.map((s) => ({ from: s, to: sq, cls: "a-best" })), ...x.def.map((s) => ({ from: s, to: sq, cls: "a-threat" }))]);
      const seqTxt = x.seq.map((m) => m.san).join(", ");
      const verdict = x.net > 0 ? `Taking wins ${x.net} coin${x.net === 1 ? "" : "s"}.` : x.net === 0 ? "Taking is an even trade." : `Taking loses ${-x.net} coin${x.net === -1 ? "" : "s"}. Don't.`;
      resolve({ ok: okN, detail: [
        `${okA ? "✓" : "✗"} Attackers: ${x.att.length}. ${okD ? "✓" : "✗"} Defenders: ${x.def.length}.`,
        `${okN ? "✓" : "✗"} ${verdict}`,
        h("p", { class: "fine" }, `The full trade: ${seqTxt}. Teal arrows are yours, red are theirs. Pieces hiding behind others join in later.`),
      ] });
    }
  });
}

const RUN = { sweep: runSweep, hidden: runHidden, eyes: runEyes, calc: runCalc, count: runCount };
