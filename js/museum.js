// The Blunder Museum: pulls his chess.com games, finds his real mistakes with Stockfish,
// and turns them into spaced-repetition exhibits with JJ's pre-move checklist built in.
import { Chess } from "../vendor/chess.js";
import { analyze, winP, fmtScore } from "./engine.js";
import { Board } from "./board.js";
import { S, save, today, bump, day } from "./store.js";
import { h, toast, pick, QUIPS, maybeSeal } from "./ui.js";

const INTERVALS = [0, 1, 3, 7, 16, 35];
const addDays = (dstr, n) => { const d = new Date(dstr + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function material(fen, color) {
  let m = 0;
  for (const ch of fen.split(" ")[0]) { const l = ch.toLowerCase(); if (VALUES[l] == null) continue; const c = ch === l ? "b" : "w"; m += (c === color ? 1 : -1) * VALUES[l]; }
  return m;
}
const uciOf = (m) => m.from + m.to + (m.promotion || "");
function sanOf(fen, uci) { try { const c = new Chess(fen); return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || "q" }).san; } catch { return uci; } }
function pvSan(fen, pv, n = 6) {
  const c = new Chess(fen); const out = [];
  for (const u of pv.slice(0, n)) { try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }); out.push(m); } catch { break; } }
  return out;
}
function nullFen(fen) { const p = fen.split(" "); p[1] = p[1] === "w" ? "b" : "w"; p[3] = "-"; return p.join(" "); }

export const TAGS = {
  "Missed mate": "There was a checkmate on the board. Checks first, always.",
  "Walked into mate": "Your move allowed a mate. That's JJ's question: what does my opponent want?",
  "Hung material": "You left something hanging. Blunder check before you let go of the piece.",
  "Missed tactic": "A capture or check would have won something. Checks, captures, threats.",
  "Quiet blunder": "No fireworks, just a bad plan. Find your worst piece and improve it.",
};

// ---------- fetching ----------
async function getJSON(path) {
  const tries = ["/cc/" + path, "https://api.chess.com/pub/" + path];
  let lastErr;
  for (const u of tries) {
    try { const r = await fetch(u); if (r.ok) return await r.json(); lastErr = new Error("HTTP " + r.status); } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
export async function fetchGames(onStatus = () => {}) {
  const user = S.username.toLowerCase();
  onStatus("Asking chess.com for your games…");
  const arch = await getJSON("player/" + user + "/games/archives");
  const months = (arch.archives || []).slice(-4).reverse();
  let added = 0;
  for (const m of months) {
    const path = m.split("/pub/")[1];
    const data = await getJSON(path);
    for (const g of data.games || []) {
      if (g.rules !== "chess" || !g.pgn) continue;
      if (g.time_class === "bullet") continue;
      const id = (g.url || "").split("/").pop() || String(g.end_time);
      if (S.games[id] || (S.excluded || []).includes(id)) continue;
      const color = (g.white.username || "").toLowerCase() === user ? "w" : "b";
      const opp = color === "w" ? g.black : g.white;
      const mine = color === "w" ? g.white : g.black;
      S.games[id] = { id, url: g.url, pgn: g.pgn, color, opp: opp.username, oppRating: opp.rating, myRating: mine.rating, result: mine.result, date: new Date(g.end_time * 1000).toISOString().slice(0, 10), tc: g.time_class, analyzed: false };
      added++;
    }
  }
  S.lastFetch = Date.now();
  save();
  return added;
}

export function purgeExcluded(ids) {
  S.excluded = [...new Set([...(S.excluded || []), ...ids])];
  for (const id of ids) {
    const g = S.games[id];
    if (g && g.cards) for (const cid of g.cards) delete S.cards[cid];
    for (const cid of Object.keys(S.cards)) if (S.cards[cid].gameId === id) { S.sweepFens = (S.sweepFens || []).filter((f) => f !== S.cards[cid].fen); delete S.cards[cid]; }
    S.mine = (S.mine || []).filter((m) => m.gid !== id);
    delete S.games[id];
  }
  save();
}

// ---------- analysis ----------
let running = false;
let paused = false;
export function pauseAnalysis(p) { paused = p; }
const prio = { otb: 0, daily: 1, rapid: 1, blitz: 2 };
// Order: tournament games, then the newest 40 rapid/daily games, then everything else newest first.
export function pending() {
  const all = Object.values(S.games);
  const newest = new Set(all.filter((g) => g.tc === "rapid" || g.tc === "daily").sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 40).map((g) => g.id));
  const rank = (g) => (g.tc === "otb" ? 0 : newest.has(g.id) ? 1 : 2);
  return all.filter((g) => !g.analyzed && g.pgn).sort((a, b) => rank(a) - rank(b) || (prio[a.tc] ?? 3) - (prio[b.tc] ?? 3) || (a.date < b.date ? 1 : -1));
}

export async function runAnalysis(onProgress = () => {}) {
  if (running) return; running = true;
  try {
    let list = pending();
    const total = list.length;
    let done = 0;
    while (list.length) {
      const g = list[0];
      onProgress({ done, total, game: g });
      await analyzeGame(g, (f) => onProgress({ done: done + f, total, game: g }));
      done++;
      list = pending();
    }
    onProgress({ done, total, finished: true });
  } finally { running = false; }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitIfPaused() { while (paused) await wait(300); }

async function evalPos(fen, depth) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { score: -10000, lines: [{ score: -10000, pv: [] }], over: true };
  if (c.isDraw() || c.isStalemate()) return { score: 0, lines: [{ score: 0, pv: [] }], over: true };
  const r = await analyze(fen, { depth });
  return { score: r.lines[0].score, lines: r.lines };
}

async function analyzeGame(g, onFrac) {
  const c = new Chess();
  try { c.loadPgn(g.pgn); } catch { g.analyzed = true; g.error = "bad pgn"; save(); return; }
  const hist = c.history({ verbose: true });
  g.sans = hist.map((m) => m.san);
  const fens = [hist.length ? hist[0].before : c.fen(), ...hist.map((m) => m.after)];
  const cache = {};
  const ev = async (i) => { if (!cache[i]) { await waitIfPaused(); cache[i] = await evalPos(fens[i], 10); } return cache[i]; };
  const cands = [];
  for (let i = 6; i < hist.length; i++) {
    if (hist[i].color !== g.color) continue;
    onFrac(i / hist.length);
    const b = await ev(i);
    const a = await ev(i + 1);
    const before = b.score;
    const after = -a.score;
    const drop = winP(before) - winP(after);
    if (drop >= 0.2 && winP(before) >= 0.25 && winP(after) <= 0.8) cands.push({ i, before, after, drop, afterLines: a.lines });
  }
  // Mine tactic positions for Flamingo: wherever a move dropped 200+ cp, the other side now has a shot.
  for (let j = 7; j < fens.length; j++) {
    const a = cache[j - 1], b = cache[j];
    if (!a || !b || !b.lines[0].pv.length) continue;
    const moverBefore = a.score, moverAfter = -b.score;
    if (moverBefore - moverAfter >= 200 && b.score >= 180 && b.score < 9000) {
      const bm = (() => { try { return new Chess(fens[j]).move({ from: b.lines[0].pv[0].slice(0, 2), to: b.lines[0].pv[0].slice(2, 4), promotion: b.lines[0].pv[0][4] || "q" }); } catch { return null; } })();
      if (bm) S.mine.push({ s: hist.slice(0, j).map((m) => m.san).join(" "), b: b.lines[0].pv[0], bs: bm.san, sc: b.score, pv: b.lines[0].pv.slice(0, 6).join(" "), g: g.opp, gid: g.id });
    }
  }
  if (S.mine.length > 200) S.mine = S.mine.slice(-200);
  cands.sort((x, y) => y.drop - x.drop);
  g.cards = [];
  for (const cd of cands.slice(0, 3)) {
    await waitIfPaused();
    const card = await buildCard(g, hist, fens, cd);
    if (card) {
      S.cards[card.id] = card; g.cards.push(card.id);
      if (card.kind === "scan") { S.sweepFens.push(card.fen); if (S.sweepFens.length > 80) S.sweepFens = S.sweepFens.slice(-80); }
    }
  }
  g.analyzed = true;
  delete g.pgn;
  save();
}

async function buildCard(g, hist, fens, cd) {
  const fen = fens[cd.i];
  const deep = await analyze(fen, { depth: 15, multipv: 3 });
  const best = deep.lines[0];
  if (!best || !best.pv.length) return null;
  const played = hist[cd.i];
  if (uciOf(played) === best.pv[0]) return null; // engine disagrees at depth: skip
  const accept = deep.lines.filter((l) => l.score >= best.score - 50 && winP(best.score) - winP(l.score) < 0.05).map((l) => l.pv[0]);
  // Threat: what would the opponent do if it were their move?
  let threat = null;
  const pos = new Chess(fen);
  if (!pos.inCheck()) {
    try {
      const nf = nullFen(fen);
      new Chess(nf);
      const nr = await analyze(nf, { depth: 11, multipv: 3 });
      const gain = nr.lines[0].score - -best.score;
      if (gain >= 150) threat = { moves: nr.lines.filter((l) => l.score >= nr.lines[0].score - 60).map((l) => l.pv[0]), san: sanOf(nf, nr.lines[0].pv[0]), gain };
    } catch {}
  }
  // Tag
  let tag = "Quiet blunder";
  const reply = cd.afterLines && cd.afterLines[0] && cd.afterLines[0].pv[0];
  const bestMove = pvSan(fen, best.pv, 1)[0];
  if (best.mate && best.mate > 0) tag = "Missed mate";
  else if (cd.after <= -9000) tag = "Walked into mate";
  else {
    let hung = false;
    if (reply) {
      const t = new Chess(fens[cd.i + 1]);
      try {
        const r = t.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] || "q" });
        if (r.captured) hung = material(fen, g.color) - material(t.fen(), g.color) >= 2;
      } catch {}
    }
    if (hung) tag = "Hung material";
    else if (bestMove && (bestMove.captured || /[+#]/.test(bestMove.san))) tag = "Missed tactic";
  }
  // Estimate: a scanning miss is one where the punishment, or the shot he missed, was a single capture or check
  // he could have seen on the board. Anything else is treated as judgment.
  let refuteVisible = false;
  if (reply) { try { const r = new Chess(fens[cd.i + 1]).move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] || "q" }); refuteVisible = !!r.captured || /[+#]/.test(r.san); } catch {} }
  const scanMiss = tag === "Missed mate" || tag === "Walked into mate" || tag === "Hung material" || refuteVisible || !!(bestMove && (bestMove.captured || /[+#]/.test(bestMove.san)));
  return {
    id: g.id + "-" + cd.i, gameId: g.id, url: g.url, fen, color: g.color, opp: g.opp, date: g.date, tc: g.tc,
    moveNo: Math.floor(cd.i / 2) + 1, played: played.san, playedUci: uciOf(played),
    best: best.pv[0], bestSan: bestMove ? bestMove.san : best.pv[0], pv: best.pv.slice(0, 8), bestScore: best.score,
    beforeScore: cd.before, afterScore: cd.after, drop: cd.drop, accept, threat, tag,
    kind: scanMiss ? "scan" : "judgment",
    box: 0, due: today(), seen: 0, ok: 0,
  };
}

// ---------- adding an over-the-board game ----------
export function addOtbGame({ moves, color, opp, date, id }) {
  const c = new Chess();
  for (const m of moves) c.move(m);
  id = id || "otb-" + Date.now();
  if (S.games[id]) return id;
  S.games[id] = { id, url: null, pgn: c.pgn(), color, opp: opp || "OTB opponent", date: date || today(), tc: "otb", analyzed: false };
  save();
  return id;
}

// ---------- review session ----------
export function dueCards() {
  const t = today();
  return Object.values(S.cards).filter((c) => c.due <= t).sort((a, b) => a.box - b.box || b.drop - a.drop);
}

function countForcing(fen) {
  const c = new Chess(fen);
  const ms = c.moves({ verbose: true });
  return { checks: ms.filter((m) => /[+#]/.test(m.san)), caps: ms.filter((m) => m.captured) };
}

export function reviewSession(host, queue, onExit) {
  pauseAnalysis(true);
  let idx = 0;
  const requeued = new Set();
  const attempted = new Set();
  const exit = () => { pauseAnalysis(false); onExit(); };
  const next = () => { if (idx >= queue.length) return finish(); showCard(queue[idx]); };
  const finish = () => {
    host.innerHTML = "";
    host.appendChild(h("div", { class: "panel center" },
      h("h2", {}, "Tour's over."),
      h("p", {}, queue.length ? "The museum is closed for today. Your exhibits will be back when they're due." : "Nothing is due. Either you've been working, or you haven't played. Go play a rapid game."),
      h("button", { class: "btn", onclick: exit }, "Back to the lobby")));
  };

  function showCard(card) {
    host.innerHTML = "";
    const boardHost = h("div", { class: "board-wrap" });
    const side = h("div", { class: "side" });
    host.appendChild(h("div", { class: "trainer" }, boardHost, side));
    const board = new Board(boardHost, { orientation: card.color });
    board.setFen(card.fen);
    const you = card.color === "w" ? "White" : "Black";
    const head = h("div", { class: "exhibit-head" },
      h("div", { class: "eyebrow" }, `Exhibit ${idx + 1} of ${queue.length}`),
      h("h2", {}, `vs. ${card.opp}`),
      h("div", { class: "meta" }, `${card.tc === "otb" ? "Over the board" : card.tc} · ${card.date} · move ${card.moveNo} · you're ${you}`),
      h("div", { class: "donated" }, "Donated by you."));
    side.appendChild(head);
    const step = h("div", { class: "step" });
    side.appendChild(step);
    side.appendChild(h("div", { class: "row end" },
      h("button", { class: "btn ghost sm", onclick: exit }, "Leave the museum"),
      card.gameId && !String(card.gameId).startsWith("otb") ? h("button", { class: "btn ghost sm", onclick: () => { purgeExcluded([card.gameId]); queue.splice(idx, 1); toast("Removed. That whole game is out of the museum."); next(); } }, "Not my game") : null));
    stepScan();

    // Step 1: JJ's checklist. Count your checks and captures before touching anything.
    function stepScan() {
      const { checks, caps } = countForcing(card.fen);
      let nc = 0, nx = 0;
      const out = h("div", {});
      const stepper = (label, get, set) => {
        const val = h("span", { class: "num" }, "0");
        const upd = () => (val.textContent = get());
        return h("div", { class: "stepper" }, h("span", { class: "lbl" }, label),
          h("button", { class: "pm", onclick: () => { set(Math.max(0, get() - 1)); upd(); } }, "−"), val,
          h("button", { class: "pm", onclick: () => { set(get() + 1); upd(); } }, "+"));
      };
      step.replaceChildren(
        h("div", { class: "eyebrow" }, "Step 1 · Scan"),
        h("p", { class: "lead" }, "Hands off the pieces. JJ's rule: before you move, know every check and every capture you have."),
        stepper("Checks you can give", () => nc, (v) => (nc = v)),
        stepper("Captures you can make", () => nx, (v) => (nx = v)),
        h("p", { class: "fine" }, "A move that's a capture AND a check counts in both."),
        h("button", { class: "btn", onclick: lock }, "Lock it in"), out);
      function lock() {
        const okC = nc === checks.length, okX = nx === caps.length;
        board.arrows([...checks.map((m) => ({ from: m.from, to: m.to, cls: "a-check" })), ...caps.filter((m) => !/[+#]/.test(m.san)).map((m) => ({ from: m.from, to: m.to, cls: "a-cap" }))]);
        out.replaceChildren(h("p", { class: okC && okX ? "good" : "bad" },
          okC && okX ? pick(QUIPS.right) + ` ${checks.length} check${checks.length === 1 ? "" : "s"}, ${caps.length} capture${caps.length === 1 ? "" : "s"}.`
            : `Actually: ${checks.length} check${checks.length === 1 ? "" : "s"} and ${caps.length} capture${caps.length === 1 ? "" : "s"}. They're drawn on the board now. Checks are the dark arrows.`),
          h("button", { class: "btn", onclick: () => { board.clearMarks(); card.threat ? stepThreat() : stepMove(); } }, "Next"));
        step.querySelector(".btn").remove();
      }
    }

    // Step 2: What does the opponent want? (Only when there's a real threat.)
    function stepThreat() {
      const nf = nullFen(card.fen);
      const c = new Chess(nf);
      const out = h("div", {});
      step.replaceChildren(
        h("div", { class: "eyebrow" }, "Step 2 · Their idea"),
        h("p", { class: "lead" }, "Pretend it's their move. What would they play? Move one of THEIR pieces."),
        out);
      board.bind(c, c.turn(), (mv) => {
        board.unbind();
        const ok = card.threat.moves.includes(uciOf(mv));
        board.setFen(card.fen);
        board.arrows([{ from: card.threat.moves[0].slice(0, 2), to: card.threat.moves[0].slice(2, 4), cls: "a-threat" }]);
        out.replaceChildren(h("p", { class: ok ? "good" : "bad" }, ok ? `Yes. They want ${card.threat.san}. Now you know what you're up against.` : `They want ${card.threat.san}. That's the arrow. Keep it in mind.`),
          h("button", { class: "btn", onclick: () => { board.clearMarks(); stepMove(); } }, "Now find your move"));
      });
    }

    // Step 3: Find the move. Engine-graded: any move nearly as good as the best counts.
    function stepMove() {
      const c = new Chess(card.fen);
      const out = h("div", {});
      step.replaceChildren(
        h("div", { class: "eyebrow" }, "Step 3 · Your move"),
        h("p", { class: "lead" }, "Find the move you should have played. Tap a piece, then a square."),
        out);
      board.bind(c, card.color, async (mv) => {
        board.unbind();
        const after = c.fen();
        board.setFen(after);
        board.lastMove(mv.from, mv.to);
        out.replaceChildren(h("p", { class: "fine" }, "Checking with the engine…"));
        const u = uciOf(mv);
        let ok = card.accept.includes(u), mine = card.bestScore;
        if (!ok) {
          const r = await evalPosSimple(after);
          mine = -r;
          ok = mine >= card.bestScore - 60 || winP(card.bestScore) - winP(mine) <= 0.05;
        }
        grade(ok, mv.san, mine);
      });
    }
    async function evalPosSimple(fen) {
      const c = new Chess(fen);
      if (c.isCheckmate()) return -10000;
      if (c.isDraw()) return 0;
      const r = await analyze(fen, { depth: 13 });
      return r.lines[0].score;
    }
    function grade(ok, san, mine) {
      const first = !attempted.has(card.id);
      attempted.add(card.id);
      card.seen++;
      bump("mSeen");
      const d = day(); d.tags[card.tag] = (d.tags[card.tag] || 0) + (ok ? 0 : 1);
      if (!ok) { if ((card.kind || "scan") === "scan") d.scan++; else d.judg++; }
      if (ok) { card.ok++; bump("mOk"); }
      if (first) {
        if (ok) { card.box = Math.min(card.box + 1, 5); card.due = addDays(today(), INTERVALS[card.box]); }
        else { card.box = 1; card.due = addDays(today(), 1); if (!requeued.has(card.id)) { requeued.add(card.id); queue.push(card); } }
      }
      save();
      const line = pvSan(card.fen, card.pv, 6);
      let num = card.moveNo;
      const lineTxt = line.map((m, k) => { const s = m.color === "w" ? `${num}. ${m.san}` : k === 0 ? `${num}… ${m.san}` : m.san; if (m.color === "b") num++; return s; }).join(" ");
      const p = [];
      if (ok) p.push(h("p", { class: "good big" }, pick(QUIPS.right)), h("p", {}, san === card.bestSan ? `${san} is the engine's top choice (${fmtScore(card.bestScore)}).` : `${san} works too. The engine's top choice was ${card.bestSan} (${fmtScore(card.bestScore)}).`));
      else p.push(h("p", { class: "bad big" }, pick(QUIPS.wrong)), h("p", {}, `${san} comes out ${fmtScore(mine)}. The move was ${card.bestSan} (${fmtScore(card.bestScore)}).`));
      p.push(h("p", { class: "fine" }, `In the real game you played ${card.played}, which made it ${fmtScore(card.afterScore)}.`));
      p.push(h("div", { class: "tag-chip" }, card.tag + ((card.kind || "scan") === "scan" ? " · scanning miss" : " · judgment miss")), h("p", { class: "fine" }, TAGS[card.tag]));
      p.push(h("div", { class: "pv" }, h("span", { class: "eyebrow" }, "Main line "), lineTxt));
      board.setFen(card.fen);
      board.arrows([{ from: card.best.slice(0, 2), to: card.best.slice(2, 4), cls: "a-best" }]);
      // Replay the line one move at a time.
      let k = 0;
      const rc = new Chess(card.fen);
      const stepBtn = h("button", { class: "btn ghost sm", onclick: () => {
        if (k >= line.length) { k = 0; rc.load(card.fen); board.setFen(card.fen); board.lastMove(null); board.arrows([{ from: card.best.slice(0, 2), to: card.best.slice(2, 4), cls: "a-best" }]); stepBtn.textContent = "Play the line ▸"; return; }
        const m = line[k++]; rc.move(m.san); board.clearMarks(); board.setFen(rc.fen()); board.lastMove(m.from, m.to);
        stepBtn.textContent = k >= line.length ? "Reset ↺" : `Next ▸ (${k}/${line.length})`;
      } }, "Play the line ▸");
      const links = card.url ? h("a", { href: card.url, target: "_blank", rel: "noopener", class: "fine link" }, "Open the full game on chess.com") : null;
      step.replaceChildren(h("div", { class: "eyebrow" }, ok ? "Solved" : "Back in the pile"), ...p,
        h("div", { class: "row" }, stepBtn, h("button", { class: "btn", onclick: () => { idx++; next(); } }, idx + 1 >= queue.length ? "Finish" : "Next exhibit")), links);
      if (ok) maybeSeal(step);
    }
  }
  next();
}
