// Flamingo: five drills for scanning, their threats, and judging trades. The board is always visible.
// Rules: no timers, one literal sentence per step, humor only in feedback.
// Answer keys come from checked banks (data/*.json, verified offline against Stockfish and legal play)
// or from exact rules in rules.js. Nothing is graded by a shortcut.
import { Chess } from "../vendor/chess.js";
import { Board } from "./board.js";
import { analyze, winP, fmtScore } from "./engine.js";
import { pauseAnalysis } from "./museum.js";
import { S, save, day } from "./store.js";
import { h, pick, shuffle, flamingoSVG, setFlock, maybeSeal, QUIPS } from "./ui.js";
import { COIN, sweepKeys } from "./rules.js";

export const DRILLS = {
  hidden: { name: "Find the Tactic", sub: "Watch the last few moves of a game. Then find the move that wins.", lvl: (L) => (L <= 2 ? "Shots you can see in one or two moves." : L <= 4 ? "Deeper shots." : "Shots the engine itself needs a while to find.") },
  sweep: { name: "Sweep", sub: "Find every capture, every check, every loose piece. All of them.", lvl: (L) => (L < 3 ? "Positions with a few answers." : "Busy positions. More to find.") },
  eyes: { name: "Their Eyes", sub: "After every move, say what the other side wants.", lvl: (L) => `${eyesK(L)} moves in a row.` },
  calc: { name: "Calculate & Appraise", sub: "Play your side against the engine for a few moves. Then judge the position.", lvl: (L) => `${calcN(L)} moves for you.` },
  count: { name: "Count the Exchange", sub: "Count the whole trade on one square. Should you take?", lvl: (L) => (L < 3 ? "Short trades." : "Long trades with pieces lined up behind.") },
};
const ORDER = ["hidden", "sweep", "eyes", "count", "calc"];
const eyesK = (L) => Math.min(5, 2 + Math.floor((L - 1) / 2));
const calcN = (L) => Math.min(5, 2 + Math.floor((L - 1) / 2));

const NAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const side = (c) => (c === "w" ? "White" : "Black");
const other = (c) => (c === "w" ? "b" : "w");
const uciOf = (m) => m.from + m.to + (m.promotion || "");
const pieceName = (ch, sq) => { const p = ch.get(sq); return p ? `the ${p.color === "w" ? "white" : "black"} ${NAME[p.type]} on ${sq}` : sq; };
function coins(c) { let w = 0, b = 0; for (const row of c.board()) for (const p of row) if (p) (p.color === "w" ? (w += COIN[p.type]) : (b += COIN[p.type])); return { w, b }; }
const plyOf = (c) => (c.moveNumber() - 1) * 2 + (c.turn() === "b" ? 1 : 0);
const moveText = (m, plyBefore) => { const num = Math.floor(plyBefore / 2) + 1; return m.color === "w" ? `${num}. ${m.san}` : `${num}… ${m.san}`; };
const uciMove = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" });

// ---------- banks ----------
const banks = {};
function bank(name) {
  if (!banks[name]) banks[name] = fetch(`data/${name}.json`).then((r) => r.json()).catch(() => []);
  return banks[name];
}
// Tactic difficulty: fd = the search depth Stockfish needs before it finds the move.
const band = (L) => (L <= 1 ? [1, 2] : L === 2 ? [1, 4] : L === 3 ? [3, 6] : L === 4 ? [5, 9] : [7, 99]);
async function tacticItem(L) {
  const book = await bank("pool");
  const [lo, hi] = band(L || 1);
  let src = book.filter((x) => x.fd >= lo && x.fd <= hi);
  if (src.length < 10) src = book;
  const mine = S.mine || [];
  if (mine.length >= 8 && Math.random() < 0.4) src = mine;
  const it = pick(src);
  return { sans: it.s.split(" "), best: it.b, bestSan: it.bs, score: it.sc, ok: it.ok || [it.b], pv: (it.pv || it.b).split(" "), from: it.g ? `your game vs. ${it.g}` : `a ${it.o} game` };
}
function play(sans, n) { const c = new Chess(); for (let i = 0; i < n; i++) c.move(sans[i]); return c; }

// ---------- shared session shell ----------
export function flamingoSession(host, { start = "hidden", quota = 0, onDone, onExit } = {}) {
  let n = 0, streak = 0;
  const run = {};
  const queue = [];
  const rot = [start, ...ORDER.filter((d) => d !== start)];
  let ri = 0;
  const nextDrill = () => { if (!queue.length) { const d = rot[ri++ % rot.length]; queue.push(d, d); } return queue.shift(); };
  pauseAnalysis(true); // keep the engine for him while he drills
  const leave = (fn) => { pauseAnalysis(false); board.onTap = null; board.unbind(); fn && fn(); };

  const boardHost = h("div", { class: "board-wrap" });
  const sidePane = h("div", { class: "side" });
  host.replaceChildren(h("div", { class: "trainer" }, boardHost, sidePane));
  const board = new Board(boardHost, { orientation: "w" });
  const bird = h("div", { class: "bird", html: flamingoSVG() });
  const head = h("div", {});
  const body = h("div", { class: "step" });
  const coinBar = h("div", { class: "coins" });
  const foot = h("div", { class: "row end" }, h("button", { class: "btn ghost sm", onclick: () => leave(onExit) }, "Leave the lagoon"));
  sidePane.replaceChildren(head, bird, coinBar, body, foot);
  setFlock(0);
  window.addEventListener("hashchange", () => pauseAnalysis(false), { once: true });

  const level = (d) => S.flamingo[d] || 1;
  async function next() {
    if (quota && n >= quota) { leave(onDone); return; }
    const d = nextDrill();
    const L = level(d);
    board.onTap = null; board.unbind(); board.clearMarks(); board.lastMove(null);
    coinBar.replaceChildren();
    bird.firstChild.classList.remove("wobble", "proud");
    head.replaceChildren(h("div", { class: "eyebrow" }, `${DRILLS[d].name} · level ${L}${quota ? ` · ${n + 1} of ${quota}` : ""}`));
    body.replaceChildren(h("p", { class: "fine" }, "Setting up…"));
    let res;
    try { res = await RUN[d]({ board, body, coinBar, L }); }
    catch (e) { console.error(e); res = { ok: false, skip: true, msg: "That one broke. Skipping it." }; }
    n++;
    if (!res.skip) record(d, res.ok);
    if (res.ok) { streak++; bird.firstChild.classList.add("proud"); } else if (!res.skip) { streak = 0; bird.firstChild.classList.add("wobble"); }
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

// Tap a piece, then its square. Works on a live board.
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
function pvText(fen, pv, n = 6) {
  const c = new Chess(fen); const out = [];
  for (const u of pv.slice(0, n)) { try { const ply = plyOf(c); const m = uciMove(c, u); out.push(out.length === 0 || m.color === "w" ? moveText(m, ply) : m.san); } catch { break; } }
  return out.join(" ");
}

// Step through moves on the visible board, one tap per move.
function replay(board, body, sans, startPly, endPly, intro, done) {
  const c = play(sans, startPly);
  board.setFen(c.fen()); board.lastMove(null);
  const big = h("div", { class: "callout" }, "Start");
  const counter = h("div", { class: "fine" }, `${endPly - startPly} moves to watch.`);
  const btn = h("button", { class: "btn" }, "Play the next move");
  const skip = h("button", { class: "btn ghost sm" }, "Skip to the position");
  body.replaceChildren(...intro, big, counter, h("div", { class: "row" }, btn, skip));
  let ply = startPly;
  const step = () => {
    const m = c.move(sans[ply]);
    board.setFen(c.fen()); board.lastMove(m.from, m.to);
    big.textContent = moveText(m, ply);
    ply++;
    counter.textContent = `Move ${ply - startPly} of ${endPly - startPly}`;
    if (ply >= endPly) { btn.textContent = "Your turn"; btn.onclick = () => done(c); skip.remove(); }
  };
  btn.onclick = step;
  skip.onclick = () => { while (ply < endPly) step(); done(c); };
}

// ---------- A. Find the Tactic ----------
async function runHidden({ board, body, L }) {
  const it = await tacticItem(L);
  const P = it.sans.length;
  const k = Math.min(4, P - 8);
  const solver = play(it.sans, P).turn();
  board.flip(solver);
  return new Promise((resolve) => {
    replay(board, body, it.sans, P - k, P, [h("p", { class: "fine" }, `From ${it.from}. You will play ${side(solver)}.`), h("p", { class: "lead" }, "Watch the last few moves. One of them was a mistake.")], (c) => solve(c));
    function solve(c) {
      window.__tac = { c, best: it.best }; // used by the automated check
      body.replaceChildren(h("p", { class: "lead q" }, `${side(solver)} to move. Find the move that wins.`),
        h("p", { class: "fine" }, "Tap the piece, then the square it goes to."),
        h("button", { class: "btn ghost sm", onclick: () => { board.onTap = null; reveal(c, false, null, null); } }, "Show me"));
      tapMover(board, c, solver, async (mv) => {
        board.onTap = null;
        const chk = h("p", { class: "fine" }, `You played ${mv.san}. Checking…`);
        body.replaceChildren(chk);
        const u = uciOf(mv);
        let ok = it.ok.includes(u), mine = it.score;
        if (!ok) {
          const t = new Chess(c.fen()); t.move(mv);
          if (t.isCheckmate()) { ok = true; mine = 10000; }
          else if (t.isDraw()) { mine = 0; }
          else {
            const r = await analyze(t.fen(), { depth: 14 });
            mine = -r.lines[0].score;
            ok = (mine >= it.score - 60 || (winP(mine) >= 0.9 && winP(mine) >= winP(it.score) - 0.04)) && mine >= 150;
          }
        }
        chk.remove();
        reveal(c, ok, mv, mine);
      });
    }
    function reveal(c, ok, mv, mine) {
      board.setFen(c.fen());
      board.arrows([{ from: it.best.slice(0, 2), to: it.best.slice(2, 4), cls: "a-best" }]);
      const detail = [];
      if (mv) detail.push(ok ? (uciOf(mv) === it.best ? `${mv.san} is the move.` : `${mv.san} works too. The engine's first choice was ${it.bestSan}.`) : `${mv.san} gives ${fmtScore(mine)}. The winning move was ${it.bestSan} (${fmtScore(it.score)}).`);
      else detail.push(`The winning move was ${it.bestSan} (${fmtScore(it.score)}).`);
      detail.push(h("div", { class: "pv" }, h("span", { class: "eyebrow" }, "Main line "), pvText(c.fen(), it.pv)));
      resolve({ ok, detail });
    }
  });
}

// ---------- B. Sweep ----------
const SWEEP_Q = {
  caps: "Tap every enemy piece you can capture right now.",
  checks: "Tap every square where one of your pieces can give check.",
  mine: "Tap each of your pieces they could win by capturing it. Count the whole trade, not just the first capture.",
  theirs: "Tap each enemy piece you could win by capturing it. Count the whole trade, not just the first capture.",
};
async function runSweep({ board, body, L }) {
  let fen, from;
  const own = S.sweepFens || [];
  if (own.length && Math.random() < 0.5) { fen = pick(own); from = "a position from one of your own games"; }
  else { const it = await tacticItem(); const ply = Math.max(10, it.sans.length - Math.floor(Math.random() * 6)); fen = play(it.sans, Math.min(ply, it.sans.length)).fen(); from = it.from; }
  const c = new Chess(fen);
  const keys = sweepKeys(fen);
  const all = Object.keys(SWEEP_Q).filter((k) => keys[k]).map((k) => ({ k, prompt: SWEEP_Q[k], ans: keys[k] }));
  const fit = all.filter((q) => (L < 3 ? q.ans.length <= 3 : q.ans.length <= 7));
  const nonEmpty = fit.filter((q) => q.ans.length);
  const q = nonEmpty.length && Math.random() < 0.85 ? pick(nonEmpty) : pick(fit.length ? fit : all);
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
      if (wrong.length) detail.push("Not right: " + wrong.map((s) => (q.k === "checks" || !c.get(s) ? s : pieceName(c, s))).join(", ") + " (marked red)." + (q.k === "mine" || q.k === "theirs" ? " Attacked, maybe, but the trade doesn't win anything." : ""));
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

// ---------- C. Their Eyes ----------
// Bank item: { s: moves before the first step, me: side he plays, steps: [{ san, kind, sq, text, ok }] }
// kind: "threat" (tap one of sq), "none" (tap No threat), "either" (borderline: both answers count),
// "check" (find the best way out: a move in ok).
async function runEyes({ board, body, L }) {
  const items = await bank("eyes");
  if (!items.length) return { ok: false, skip: true, msg: "Their Eyes is still loading. Skipping." };
  const it = pick(items);
  const k = Math.min(eyesK(L), it.steps.length);
  const steps = it.steps.slice(it.steps.length - k);
  const sans = it.s.split(" ").concat(it.steps.slice(0, it.steps.length - k).map((s) => s.san));
  const c = play(sans, sans.length);
  board.flip(it.me); board.setFen(c.fen());
  return new Promise((resolve) => {
    let right = 0;
    body.replaceChildren(h("p", { class: "fine" }, `From ${it.from}. You are ${side(it.me)}.`),
      h("p", { class: "lead" }, `${k} moves will be played. After each one, say what the side that just moved wants to do next.`),
      h("button", { class: "btn", onclick: () => go(0) }, "Start"));
    function go(i) {
      if (i >= k) return resolve({ ok: right >= k, msg: right >= k ? pick(QUIPS.right) : right >= k - 1 ? "Close. One slipped by." : pick(QUIPS.wrong), detail: [`${right} of ${k} right.`] });
      const s = steps[i];
      const ply = plyOf(c);
      const m = c.move(s.san);
      board.setFen(c.fen()); board.clearMarks(); board.lastMove(m.from, m.to);
      const mover = side(m.color), defender = side(other(m.color));
      const after = (ok, lines) => {
        board.onTap = null;
        if (ok) right++;
        board.clearMarks(); if (s.sq.length) board.mark(s.sq, "mk-good");
        body.replaceChildren(h("div", { class: "callout sm" }, moveText(m, ply)),
          h("p", { class: ok ? "good" : "bad" }, ok ? "Yes." : "No."), ...lines.map((t) => h("p", {}, t)),
          h("button", { class: "btn", onclick: () => go(i + 1) }, i + 1 >= k ? "Finish" : "Next move"));
      };
      if (s.kind === "check") {
        body.replaceChildren(h("div", { class: "callout" }, moveText(m, ply)),
          h("p", { class: "lead q" }, `That's check. Find ${defender}'s best way out.`),
          h("p", { class: "fine" }, `Tap the piece, then the square. Move ${i + 1} of ${k}.`));
        const pos = new Chess(c.fen());
        tapMover(board, pos, other(m.color), (mv) => {
          const ok = s.ok.includes(uciOf(mv));
          after(ok, [ok ? `${mv.san} is right.` : `${mv.san} isn't the best way out.`, s.text]);
        });
        return;
      }
      let chosen = null;
      board.onTap = (sq) => { chosen = sq; board.clearMarks(); board.mark([sq], "mk-pick"); };
      const answer = (none) => {
        let ok;
        if (s.kind === "either") ok = none || s.sq.includes(chosen);
        else if (s.kind === "none") ok = none;
        else ok = !none && s.sq.includes(chosen);
        after(ok, [s.text]);
      };
      body.replaceChildren(h("div", { class: "callout" }, moveText(m, ply)),
        h("p", { class: "lead q" }, `What does ${mover} want to do next?`),
        h("p", { class: "fine" }, `Tap the square ${mover} wants to move a piece to or capture on, then tap That square. If there's no threat, tap No threat.`),
        h("div", { class: "row" }, h("button", { class: "btn", onclick: () => { if (chosen) answer(false); } }, "That square"), h("button", { class: "btn ghost", onclick: () => answer(true) }, "No threat")),
        h("p", { class: "fine" }, `Move ${i + 1} of ${k}`));
    }
  });
}

// ---------- D. Calculate & Appraise ----------
function coinChip(c) { const { w, b } = coins(c); return `White ${w} · Black ${b}`; }
async function runCalc({ board, body, coinBar, L }) {
  const it = await tacticItem(L);
  const c = play(it.sans, it.sans.length);
  const me = c.turn();
  const start = new Chess(c.fen());
  const N = calcN(L);
  window.__calc = c; // used by the automated check
  board.flip(me); board.setFen(c.fen());
  return new Promise((resolve) => {
    const list = h("div", { class: "pv" }, "No moves yet.");
    const status = h("p", { class: "fine" }, "");
    const played = [];
    const upd = () => { list.textContent = played.length ? played.map((m, i) => (i === 0 || m.color === "w" ? moveText(m, plyOf(start) + i) : m.san)).join(" ") : "No moves yet."; };
    body.replaceChildren(h("p", { class: "fine" }, `From ${it.from}. You are ${side(me)}, and there is something good here.`),
      h("p", { class: "lead q" }, `Play your best ${N} moves. The engine answers each one.`),
      h("p", { class: "fine" }, "Work out the line before you start, then play it. Tap the piece, then the square."),
      list, status);
    let mine = 0;
    const listen = () => tapMover(board, c, me, async (mv) => {
      board.onTap = null;
      const m = c.move(mv);
      played.push(m);
      mine++;
      board.setFen(c.fen()); board.lastMove(m.from, m.to); upd();
      if (c.isGameOver()) return appraise();
      status.textContent = "The engine is thinking…";
      const r = await analyze(c.fen(), { depth: 12 });
      const reply = uciMove(c, r.lines[0].pv[0]);
      played.push(reply);
      board.setFen(c.fen()); board.lastMove(reply.from, reply.to); upd();
      status.textContent = "";
      if (c.isGameOver() || mine >= N) appraise(); else listen();
    });
    listen();
    function appraise() {
      const real = coins(c);
      let diff = 0;
      const val = h("span", { class: "num" }, "0");
      const pm = (d) => h("button", { class: "pm", onclick: () => { diff += d; val.textContent = (diff > 0 ? "+" : "") + diff; } }, d > 0 ? "+" : "−");
      const verdicts = [["w2", "White clearly better"], ["w1", "White a bit better"], ["eq", "Equal"], ["b1", "Black a bit better"], ["b2", "Black clearly better"]];
      body.replaceChildren(list,
        h("p", { class: "lead q" }, "Appraise the position on the board."),
        h("div", { class: "stepper" }, h("span", { class: "lbl" }, "Coins: White minus Black"), pm(-1), val, pm(1)),
        h("p", { class: "fine" }, "Then pick who is better:"),
        h("div", { class: "vgrid" }, verdicts.map(([k, t]) => h("button", { class: "btn ghost sm", onclick: () => grade(k) }, t))));
      async function grade(k) {
        const chk = h("p", { class: "fine" }, "Checking with the engine…");
        body.replaceChildren(list, chk);
        let ev; // White's point of view
        if (c.isCheckmate()) ev = c.turn() === "w" ? -10000 : 10000;
        else if (c.isDraw()) ev = 0;
        else { const r = await analyze(c.fen(), { depth: 14 }); ev = c.turn() === "w" ? r.lines[0].score : -r.lines[0].score; }
        const endMine = me === "w" ? ev : -ev;
        const lineOk = winP(endMine) >= winP(it.score) - 0.1;
        const bucket = ev > 200 ? "w2" : ev > 60 ? "w1" : ev >= -60 ? "eq" : ev >= -200 ? "b1" : "b2";
        const order = verdicts.map((v) => v[0]);
        const close = Math.abs(order.indexOf(bucket) - order.indexOf(k)) <= 1;
        const coinsOk = diff === real.w - real.b;
        const first = played[0];
        const sgn = (n) => (n > 0 ? "+" : "") + n;
        const detail = [
          lineOk ? `Your line kept the advantage: the engine had ${fmtScore(it.score)} for you at the start and ${fmtScore(endMine)} now.` : `Your line let it slip: the engine had ${fmtScore(it.score)} for you at the start and ${fmtScore(endMine)} now.`,
          first && !it.ok.includes(uciOf(first)) ? `The strongest first move was ${it.bestSan}. You started with ${first.san}.` : `You started with the strongest move, ${it.bestSan}.`,
          coinsOk ? `Coins right: ${sgn(real.w - real.b)}.` : `Coins: White ${real.w}, Black ${real.b}, so ${sgn(real.w - real.b)}. You said ${sgn(diff)}.`,
          `Engine says ${fmtScore(ev)} for White: ${verdicts.find((v) => v[0] === bucket)[1].toLowerCase()}. You said ${verdicts.find((v) => v[0] === k)[1].toLowerCase()}.`,
          h("div", { class: "pv" }, h("span", { class: "eyebrow" }, "Engine's line from the start "), pvText(start.fen(), it.pv)),
        ];
        chk.remove();
        resolve({ ok: lineOk && coinsOk && close, detail });
      }
    }
  });
}

// ---------- E. Count the Exchange ----------
// Bank item: { fen, sq, net, line: [SAN...], att: [squares], def: [squares], len }
// Only positions where nothing else is loose, nobody is in check, and Stockfish agrees with the count.
async function runCount({ board, body, coinBar, L }) {
  const items = await bank("count");
  if (!items.length) return { ok: false, skip: true, msg: "Count the Exchange is still loading. Skipping." };
  const fit = items.filter((x) => (L < 3 ? x.len <= 3 : x.len >= 3));
  const x = pick(fit.length ? fit : items);
  const c = new Chess(x.fen);
  const me = c.turn();
  const sq = x.sq;
  board.flip(me); board.setFen(x.fen); board.mark([sq], "mk-pick");
  coinBar.textContent = "Coin values: pawn 1, knight 3, bishop 3, rook 5, queen 9.";
  return new Promise((resolve) => {
    let net = 0;
    const v = h("span", { class: "num" }, "0");
    const fmt = (n) => (n > 0 ? "+" + n : String(n));
    body.replaceChildren(
      h("p", { class: "fine" }, `You are ${side(me)}, and it's your move. The square ${sq} holds ${pieceName(c, sq)}.`),
      h("p", { class: "lead q" }, `If you start trading on ${sq}, how many coins do you end up with?`),
      h("div", { class: "stepper" }, h("span", { class: "lbl" }, "Coins (negative means you lose)"),
        h("button", { class: "pm", onclick: () => { net--; v.textContent = fmt(net); } }, "−"), v,
        h("button", { class: "pm", onclick: () => { net++; v.textContent = fmt(net); } }, "+")),
      h("p", { class: "fine" }, "Count every piece that can join, including ones lined up behind. Either side can stop trading when the next capture would cost it. If taking loses coins, the answer is negative: don't take."),
      h("button", { class: "btn", onclick: grade }, "Lock it in"));
    function grade() {
      const ok = net === x.net;
      board.clearMarks(); board.mark([sq], "mk-pick");
      board.arrows([...x.att.map((s) => ({ from: s, to: sq, cls: "a-best" })), ...x.def.map((s) => ({ from: s, to: sq, cls: "a-threat" }))]);
      const verdict = x.net > 0 ? `Taking wins ${x.net} coin${x.net === 1 ? "" : "s"}.` : x.net === 0 ? "Taking is an even trade." : `Taking loses ${-x.net} coin${x.net === -1 ? "" : "s"}. Don't.`;
      resolve({ ok, detail: [
        `${ok ? "✓" : "✗"} ${verdict}${ok ? "" : ` You said ${fmt(net)}.`}`,
        h("p", {}, x.net >= 0 ? `Best trade: ${x.line.join(", ")}.` : `If you take anyway: ${x.line.join(", ")}.`),
        h("p", { class: "fine" }, "Teal arrows are your pieces, red are theirs, including pieces that join from behind. Stockfish agrees with this count."),
      ] });
    }
  });
}

const RUN = { sweep: runSweep, hidden: runHidden, eyes: runEyes, calc: runCalc, count: runCount };
