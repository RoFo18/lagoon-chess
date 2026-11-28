// Endgame Dojo: play basic endgames against perfect defense. Master = 3 wins on 3 different days.
import { Chess } from "../vendor/chess.js";
import { analyze, fmtScore } from "./engine.js";
import { Board, sqName, sqFR } from "./board.js";
import { S, save, today, bump } from "./store.js";
import { h, pick, QUIPS, maybeSeal } from "./ui.js";
import { BELTS } from "./data.js";

export function beltState(id) {
  const b = (S.belts[id] = S.belts[id] || { wins: [], attempts: 0 });
  const days = [...new Set(b.wins)];
  return { days: days.length, mastered: days.length >= 3, wonToday: days.includes(today()), attempts: b.attempts };
}

export function beltSession(host, beltId, onExit) {
  const belt = BELTS.find((b) => b.id === beltId);
  const boardHost = h("div", { class: "board-wrap" });
  const side = h("div", { class: "side" });
  host.replaceChildren(h("div", { class: "trainer" }, boardHost, side));
  const board = new Board(boardHost, { orientation: belt.you });
  let c, myMoves, over;
  const counter = h("div", { class: "counter" });
  const status = h("div", { class: "step" });
  const ideaBox = h("ol", { class: "idea hidden" }, belt.idea.map((t) => h("li", {}, t)));
  const goalTxt = belt.goal === "mate" ? `Checkmate within ${belt.limit} moves.` : belt.goal === "promote" ? `Make a queen and keep it, within ${belt.limit} moves.` : `Survive ${belt.limit} moves without letting them get a queen.`;
  side.replaceChildren(
    h("div", { class: "eyebrow" }, `Endgame Dojo · ${belt.nick}`),
    h("h2", {}, belt.title),
    h("p", {}, belt.blurb),
    h("p", { class: "goal" }, goalTxt),
    counter, status,
    h("div", { class: "row" },
      h("button", { class: "btn ghost sm", onclick: () => ideaBox.classList.toggle("hidden") }, "Show the idea"),
      h("button", { class: "btn ghost sm", onclick: start }, "Restart"),
      h("button", { class: "btn ghost sm", onclick: onExit }, "Back")),
    ideaBox);

  function start() {
    c = new Chess(belt.fen); myMoves = 0; over = false;
    S.belts[belt.id] = S.belts[belt.id] || { wins: [], attempts: 0 };
    board.clearMarks(); board.lastMove(null);
    status.replaceChildren(h("p", { class: "fine" }, c.turn() === belt.you ? "Your move." : "They move first…"));
    updCounter();
    if (c.turn() !== belt.you) engineMove(); else listen();
  }
  function updCounter() { counter.textContent = `Your moves: ${myMoves} / ${belt.limit}`; }
  function listen() { board.bind(c, belt.you, onMine); }

  async function onMine(mv) {
    c.move(mv);
    myMoves++;
    if (myMoves === 1) { S.belts[belt.id].attempts++; save(); bump("eTry"); }
    board.setFen(c.fen()); board.lastMove(mv.from, mv.to); updCounter();
    board.unbind(); board.setFen(c.fen());
    if (await check(true, mv)) return;
    engineMove();
  }
  async function engineMove() {
    status.replaceChildren(h("p", { class: "fine" }, "Thinking of a way to annoy you…"));
    const r = await analyze(c.fen(), { depth: belt.goal === "hold" ? 16 : 14 });
    if (over) return;
    const u = r.best;
    await new Promise((res) => setTimeout(res, 250));
    const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" });
    board.setFen(c.fen()); board.lastMove(m.from, m.to);
    if (await check(false, m)) return;
    status.replaceChildren(h("p", { class: "fine" }, `They played ${m.san}. Your move.`));
    listen();
  }
  async function myScore() {
    const r = await analyze(c.fen(), { depth: 12 });
    const s = r.lines[0].score;
    return c.turn() === belt.you ? s : -s;
  }
  async function check(mine, mv) {
    const win = (msg) => end(true, msg), lose = (msg) => end(false, msg);
    if (c.isCheckmate()) return mine ? win("Checkmate. Clean.") : lose("They mated you. In a drill designed for you to win. Respect.");
    if (c.isStalemate()) return belt.goal === "hold" ? win("Stalemate. That's a draw, which is exactly what you needed.") : lose("Stalemate. Their king had no moves and wasn't in check. That's a draw. Check for escape squares every move.");
    if (c.isInsufficientMaterial()) return belt.goal === "hold" ? win("The pawn's gone. Draw secured.") : lose("Nothing left to mate with. Draw.");
    if (c.isThreefoldRepetition()) return belt.goal === "hold" ? win("Threefold repetition. Draw. You held.") : lose("Same position three times. That's a draw. Make progress.");
    if (belt.goal === "promote" && mine && mv.promotion) {
      const s = await myScore();
      return s >= 500 ? win(`Queen made and safe (${fmtScore(s)}). That's the belt.`) : lose("You queened, but the new queen isn't safe. Promote only when she survives.");
    }
    if (belt.goal === "hold" && !mine && mv.promotion) {
      const s = await myScore();
      if (s <= -500) return lose("They got a queen. Get in front of the pawn next time and stay there.");
    }
    if (belt.goal === "hold" && mine && myMoves >= belt.limit) return win(`${belt.limit} moves survived. Draw held.`);
    if (belt.goal !== "hold" && mine && myMoves >= belt.limit) return lose(`Out of moves. ${belt.limit} was the limit. The plan is in "Show the idea."`);
    return false;
  }
  function end(ok, msg) {
    over = true; board.unbind();
    if (ok) { S.belts[belt.id].wins.push(today()); bump("eWin"); save(); }
    const st = beltState(belt.id);
    const stamp = ok ? (st.mastered ? "Belt mastered. Stamped and framed." : `Stamp ${st.days} of 3. Wins only count once per day, so come back tomorrow for the next one.`) : "";
    status.replaceChildren(h("p", { class: ok ? "good big" : "bad big" }, ok ? pick(QUIPS.right) : pick(QUIPS.wrong)), h("p", {}, msg), stamp ? h("p", { class: "fine" }, stamp) : null,
      h("div", { class: "row" }, h("button", { class: "btn", onclick: start }, "Again"), h("button", { class: "btn ghost", onclick: onExit }, "Back to the dojo")));
    if (ok) maybeSeal(status);
    return true;
  }
  start();
}

// ---------- The Square: generated pawn-race drill ----------
function genSquare() {
  for (let tries = 0; tries < 200; tries++) {
    const pf = Math.floor(Math.random() * 8);
    const pr = 1 + Math.floor(Math.random() * 5); // rank index 1..5 => ranks 2..6
    const d = pr === 1 ? 5 : 7 - pr;
    const btm = Math.random() < 0.5;
    const promo = sqName(pf, 7);
    const bkf = Math.floor(Math.random() * 8), bkr = 2 + Math.floor(Math.random() * 6);
    const bk = sqName(bkf, bkr);
    const dist = Math.max(Math.abs(bkf - pf), Math.abs(bkr - 7));
    // exclude: king on pawn square, attacked by pawn, or trivially adjacent-behind cases are fine
    if (bkf === pf && bkr === pr) continue;
    if (bkr === pr + 1 && Math.abs(bkf - pf) === 1) continue;
    const wk = pf <= 3 ? sqName(7, Math.random() < 0.5 ? 0 : 1) : sqName(0, Math.random() < 0.5 ? 0 : 1);
    const [wkf, wkr] = sqFR(wk);
    if (Math.max(Math.abs(wkf - bkf), Math.abs(wkr - bkr)) <= 1) continue;
    const catches = dist <= d + (btm ? 1 : 0);
    // keep it honest: close calls only (within one of the edge) half the time
    const margin = dist - (d + (btm ? 1 : 0));
    if (Math.abs(margin) > 2 && Math.random() < 0.6) continue;
    const c = new Chess();
    c.clear();
    c.put({ type: "p", color: "w" }, sqName(pf, pr));
    c.put({ type: "k", color: "b" }, bk);
    c.put({ type: "k", color: "w" }, wk);
    const fen = c.fen().split(" ").slice(0, 1).join(" ") + (btm ? " b" : " w") + " - - 0 1";
    try { new Chess(fen); } catch { continue; }
    return { fen, catches, d, btm, pf, pr, bk, promo };
  }
}

export function squareSession(host, onExit, { quota = 0, onQuota } = {}) {
  let n = 0;
  const boardHost = h("div", { class: "board-wrap" });
  const side = h("div", { class: "side" });
  host.replaceChildren(h("div", { class: "trainer" }, boardHost, side));
  const board = new Board(boardHost, { orientation: "w" });
  function round() {
    const q = genSquare();
    board.clearMarks(); board.setFen(q.fen);
    const body = h("div", { class: "step" });
    side.replaceChildren(h("div", { class: "eyebrow" }, "Endgame Dojo · The Square"),
      h("h2", {}, "Does the king catch the pawn?"),
      h("p", {}, `Only the pawn and the kings are left. The white king is too far away to help. ${q.btm ? "Black" : "White"} to move.`),
      body, h("div", { class: "row end" }, h("button", { class: "btn ghost sm", onclick: onExit }, "Back")));
    body.replaceChildren(h("div", { class: "row" },
      h("button", { class: "btn", onclick: () => answer(true) }, "King catches it"),
      h("button", { class: "btn", onclick: () => answer(false) }, "Pawn queens")));
    function answer(said) {
      const ok = said === q.catches;
      n++; bump("sq"); if (ok) bump("sqOk");
      // draw the square: from the pawn's (effective) rank up to the 8th, d+1 wide, toward the king
      const startR = q.pr === 1 ? 2 : q.pr;
      const size = 8 - startR;
      const [bkf] = sqFR(q.bk);
      const dir = bkf >= q.pf ? 1 : -1;
      const sqs = [];
      for (let r = startR; r < 8; r++) for (let k = 0; k < size; k++) { const f = q.pf + dir * k; if (f >= 0 && f < 8) sqs.push(sqName(f, r)); }
      board.mark(sqs, "mk-square");
      const rule = q.btm ? "Black is to move, so the king gets one free step: if it can step INTO the square, it catches the pawn." : "White is to move. The king has to already be standing in the square to catch the pawn.";
      body.replaceChildren(h("p", { class: ok ? "good big" : "bad big" }, ok ? pick(QUIPS.right) : pick(QUIPS.wrong)),
        h("p", {}, q.catches ? "The king catches it." : "The pawn queens."),
        h("p", { class: "fine" }, `Draw a square from the pawn up to its queening square${q.pr === 1 ? " (a pawn on its first move can jump two, so start the square one rank up)" : ""}. ${rule}`),
        h("button", { class: "btn", onclick: () => { if (quota && n >= quota && onQuota) return onQuota(); round(); } }, quota && n >= quota ? "Done for today" : "Next"));
      if (ok) maybeSeal(body);
    }
  }
  round();
}
