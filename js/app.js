// Router and pages.
import { S, save, today, day } from "./store.js";
import { h, $, pick, flamingoSVG, toast } from "./ui.js";
import { warm } from "./engine.js";
import { loadSprite, Board } from "./board.js";
import { DRILLS, flamingoSession } from "./flamingo.js";
import { fetchGames, runAnalysis, pending, dueCards, reviewSession, addOtbGame, TAGS } from "./museum.js";
import { BELTS, HANZI } from "./data.js";
import { beltState, beltSession, squareSession } from "./dojo.js";
import { deskPage, maybeSendReport } from "./desk.js";
import { Chess } from "../vendor/chess.js";

const main = $("#main");
const LINES = [
  "Chess training for people who hate chess training.",
  "No puzzles were harmed in the making of this app. Okay, a few.",
  "JJ says chess is 99% tactics. The other 1% is not hanging your queen.",
  "Flamingos stand on one leg for hours. You can sit for ten minutes.",
  "Every grandmaster was once 1037. Most of them were annoying about it too.",
  "Today's forecast: zero hung pieces. Let's see.",
];

// ---- time tracking: counts minutes while the page is visible and he's touched it in the last 90s
let lastInput = Date.now();
["pointerdown", "keydown"].forEach((e) => addEventListener(e, () => (lastInput = Date.now()), { passive: true }));
setInterval(() => { if (document.visibilityState === "visible" && Date.now() - lastInput < 90000) { day().ms += 5000; save(); } }, 5000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") maybeSendReport(); });

// ---- background: fetch + analyze his games
const bg = { msg: "", done: 0, total: 0 };
async function background() {
  try {
    if (Date.now() - S.lastFetch > 4 * 3600 * 1000 || !Object.keys(S.games).length) {
      bg.msg = "Checking chess.com for new games…"; paintBg();
      const n = await fetchGames((m) => { bg.msg = m; paintBg(); });
      bg.msg = n ? `${n} new game${n === 1 ? "" : "s"} found.` : "No new games.";
      paintBg();
    }
  } catch (e) { bg.msg = "Couldn't reach chess.com right now. Your saved exhibits still work."; paintBg(); }
  if (pending().length) {
    await runAnalysis((p) => {
      bg.total = p.total; bg.done = p.done;
      bg.msg = p.finished ? "Museum is up to date." : `Curating exhibits from ${p.game.tc} game vs. ${p.game.opp}…`;
      paintBg();
    });
  }
}
function paintBg() {
  const n = document.getElementById("bg-status"); if (!n) return;
  const pct = bg.total ? Math.round((bg.done / bg.total) * 100) : 0;
  n.replaceChildren(h("span", {}, bg.msg), bg.total && bg.done < bg.total ? h("span", { class: "pbar" }, h("i", { style: `width:${pct}%` })) : null);
}

// ---- pages
function todayPage() {
  const d = day();
  const due = dueCards().length;
  const fDone = d.fq >= 10;
  const tasks = [
    { title: "Flamingo", what: "10 drills, mixed. Starts with the hardest one.", done: fDone, prog: `${Math.min(d.fq, 10)}/10`, go: () => { location.hash = "#/flamingo/mix?q=10"; } },
    { title: "Blunder Museum", what: due ? `${Math.min(due, 5)} exhibits from your own games` : "Nothing due. Play a rapid game on chess.com and it shows up here.", done: due === 0 || d.mSeen >= Math.min(5, due + d.mSeen), prog: `${d.mSeen} seen`, go: () => { location.hash = "#/museum/tour"; } },
    { title: "Endgame Dojo", what: "Win 1 endgame, or do 5 Count the Exchange.", done: d.eWin >= 1 || ((d.drills || {}).count || { n: 0 }).n >= 5, prog: d.eWin ? "won one" : `${((d.drills || {}).count || { n: 0 }).n}/5 counts`, go: () => { location.hash = "#/dojo"; } },
  ];
  const all = tasks.every((t) => t.done);
  main.replaceChildren(
    h("div", { class: "page-head" }, h("div", { class: "eyebrow" }, new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })),
      h("h1", {}, all ? "Done. Go outside." : "Today's set"), h("p", { class: "sub" }, all ? "All three done. The flamingo is proud and slightly confused." : "About ten minutes. Same three every day. Pick the order.")),
    h("div", { class: "tasks" }, tasks.map((t, i) => h("button", { class: "task" + (t.done ? " done" : ""), onclick: t.go },
      h("span", { class: "tnum" }, t.done ? "✓" : String(i + 1)), h("span", { class: "tbody" }, h("b", {}, t.title), h("span", {}, t.what)), h("span", { class: "tprog" }, t.prog)))),
    h("p", { class: "quip" }, pick(LINES)),
    h("div", { id: "bg-status", class: "bg-status" }));
  paintBg();
}

function flamingoPage(sub, quota) {
  if (sub === "mix" || (sub && DRILLS[sub])) {
    return flamingoSession(main, { start: sub === "mix" ? "hidden" : sub, quota,
      onDone: () => { toast("Flamingo done for today."); location.hash = "#/today"; },
      onExit: () => (location.hash = "#/flamingo") });
  }
  main.replaceChildren(
    h("div", { class: "page-head flam" }, h("div", { class: "bird big", html: flamingoSVG() }),
      h("div", {}, h("div", { class: "eyebrow" }, "Flamingo"), h("h1", {}, "See everything. Then judge it."),
        h("p", { class: "sub" }, "You can already hold a whole game in your head. These drills use that to train what costs you games: missing pieces on the board, missing their threats, and misjudging trades."))),
    h("button", { class: "mode wide", onclick: () => (location.hash = "#/flamingo/mix") }, h("div", { class: "eyebrow" }, "Recommended"), h("h3", {}, "Mixed set"), h("p", {}, "All five drills, rotating. Hardest first.")),
    h("p", { class: "fine" }, "Or pick where to start. The set rotates through all five after that."),
    h("div", { class: "cards3" }, Object.entries(DRILLS).map(([k, m]) => h("button", { class: "mode", onclick: () => (location.hash = "#/flamingo/" + k) },
      h("div", { class: "eyebrow" }, `Level ${S.flamingo[k] || 1} · best ${S.flamingo.best[k] || S.flamingo[k] || 1}`), h("h3", {}, m.name), h("p", {}, m.sub), h("p", { class: "fine" }, m.lvl(S.flamingo[k] || 1))))),
    h("p", { class: "fine center" }, "Three right in a row on a drill moves it up a level. A miss moves it down one. No clocks."));
}

function museumPage(sub) {
  if (sub === "tour") return reviewSession(main, dueCards().slice(0, 6), () => (location.hash = "#/museum"));
  if (sub === "all") return reviewSession(main, Object.values(S.cards).sort(() => Math.random() - 0.5).slice(0, 6), () => (location.hash = "#/museum"));
  if (sub === "otb") return otbPage();
  const cards = Object.values(S.cards);
  const due = dueCards();
  const games = Object.values(S.games);
  const tags = {};
  for (const c of cards) tags[c.tag] = (tags[c.tag] || 0) + 1;
  main.replaceChildren(
    h("div", { class: "page-head" }, h("div", { class: "eyebrow" }, "The Blunder Museum"), h("h1", {}, "Every exhibit donated by you"),
      h("p", { class: "sub" }, "Your chess.com games get scanned by Stockfish. Your worst moves become exhibits. You revisit each one until you'd never play it again: tomorrow, then in 3 days, a week, two weeks, a month.")),
    h("div", { class: "stats" },
      h("div", {}, h("b", {}, cards.length), h("span", {}, "exhibits")),
      h("div", {}, h("b", {}, due.length), h("span", {}, "due today")),
      h("div", {}, h("b", {}, games.filter((g) => g.analyzed).length + "/" + games.length), h("span", {}, "games scanned"))),
    h("div", { class: "row" },
      h("button", { class: "btn", onclick: () => (location.hash = "#/museum/tour"), disabled: !due.length }, due.length ? `Start the tour (${Math.min(6, due.length)})` : "Nothing due"),
      h("button", { class: "btn ghost", onclick: () => (location.hash = "#/museum/all"), disabled: !cards.length }, "Random 6 anyway"),
      h("button", { class: "btn ghost", onclick: () => (location.hash = "#/museum/otb") }, "Add a tournament game")),
    h("div", { id: "bg-status", class: "bg-status" }),
    Object.keys(tags).length ? h("div", { class: "panel" }, h("h2", {}, "The collection, by wing"),
      h("ul", { class: "plain" }, Object.entries(tags).sort((a, b) => b[1] - a[1]).map(([k, v]) => h("li", {}, h("b", {}, `${k} wing: ${v}`), h("div", { class: "fine" }, TAGS[k]))))) : null,
    h("p", { class: "fine" }, "Rapid games count most. Blitz mistakes are half thinking, half panic. Bullet is ignored entirely."));
  paintBg();
}

function otbPage() {
  const c = new Chess();
  const boardHost = h("div", { class: "board-wrap" });
  const side = h("div", { class: "side" });
  main.replaceChildren(h("div", { class: "trainer" }, boardHost, side));
  const board = new Board(boardHost, { orientation: "w" });
  const list = h("div", { class: "pv" });
  const color = h("select", {}, h("option", { value: "w" }, "White"), h("option", { value: "b" }, "Black"));
  const opp = h("input", { placeholder: "Opponent's name" });
  const upd = () => { const hs = c.history(); list.textContent = hs.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ` : "") + m).join(" ") || "No moves yet."; board.setFen(c.fen()); const last = c.history({ verbose: true }).pop(); board.lastMove(last ? last.from : null, last ? last.to : null); board.bind(c, "both", (mv) => { c.move(mv); upd(); }); };
  side.replaceChildren(
    h("div", { class: "eyebrow" }, "Blunder Museum · new donation"),
    h("h2", {}, "Add a tournament game"),
    h("p", {}, "Grab your scoresheet. Play every move, both sides, on this board. Yes, all of them. Replaying your own game is the analysis JJ wanted you to do anyway."),
    h("label", {}, "I was", color), h("label", {}, "Against", opp),
    list,
    h("div", { class: "row" },
      h("button", { class: "btn ghost sm", onclick: () => { c.undo(); upd(); } }, "Undo"),
      h("button", { class: "btn ghost sm", onclick: () => board.flip(board.orientation === "w" ? "b" : "w") }, "Flip board"),
      h("button", { class: "btn", onclick: () => {
        if (c.history().length < 12) return toast("That's not a game, that's a warm-up. Enter at least 6 moves each.");
        addOtbGame({ moves: c.history(), color: color.value, opp: opp.value.trim() });
        toast("Donated. Stockfish is looking at it now."); location.hash = "#/museum"; background();
      } }, "Send it to the museum")),
    h("button", { class: "btn ghost sm", onclick: () => (location.hash = "#/museum") }, "Cancel"));
  upd();
}

function dojoPage(sub) {
  if (sub === "square") return squareSession(main, () => (location.hash = "#/dojo"));
  if (sub && BELTS.find((b) => b.id === sub)) return beltSession(main, sub, () => (location.hash = "#/dojo"));
  const lv = { 1: "Basic mates", 2: "King and pawn: winning", 3: "King and pawn: saving" };
  main.replaceChildren(
    h("div", { class: "page-head" }, h("div", { class: "eyebrow" }, "Endgame Dojo"), h("h1", {}, "Win the won ones. Save the lost ones."),
      h("p", { class: "sub" }, "These are the beginner endgames, the kind Silman's course opens with. Know them cold. You play them against Stockfish, which defends perfectly and never gets tired. A belt is mastered after three wins on three different days.")),
    h("button", { class: "mode wide", onclick: () => (location.hash = "#/dojo/square") }, h("div", { class: "eyebrow" }, "Warm-up · unlimited"), h("h3", {}, "The Square"), h("p", {}, "A pawn runs, a king chases. Who wins? Answer in two seconds without counting moves.")),
    ...[1, 2, 3].map((L) => h("section", {}, h("h2", { class: "sec" }, lv[L]),
      h("div", { class: "cards3" }, BELTS.filter((b) => b.level === L).map((b) => { const st = beltState(b.id); return h("button", { class: "mode" + (st.mastered ? " mastered" : ""), onclick: () => (location.hash = "#/dojo/" + b.id) },
        h("div", { class: "eyebrow" }, b.nick), h("h3", {}, b.title), h("p", {}, b.blurb),
        h("div", { class: "stamps" }, [0, 1, 2].map((i) => h("span", { class: "stamp" + (i < st.days ? " on" : "") }, i < st.days ? "✓" : ""))),
        st.wonToday ? h("p", { class: "fine" }, "Stamped today. Come back tomorrow.") : null); })))));
}

function aboutPage() {
  main.replaceChildren(h("div", { class: "page-head" }, h("div", { class: "eyebrow" }, "Colophon"), h("h1", {}, "What's under the water")),
    h("div", { class: "panel prose" },
      h("p", {}, "Lagoon is a beta, built for one player. It works off his coach's principles: before every move, know your checks, captures and threats, and know what your opponent wants. It drills the endgames Silman's course starts with, and it trains calculation by taking the board away."),
      h("p", {}, "Engine: Stockfish 18 (stockfish.js by Nathan Rugg and Chess.com), GPLv3, running entirely in your browser. Source: github.com/nmrugg/stockfish.js. Rules: chess.js (BSD). Pieces: Cburnett, via Wikimedia Commons, CC BY-SA 3.0, from cm-chessboard. Games: the chess.com public API."),
      h("p", {}, `There are ${HANZI.length} seals hidden in here. You have found ${S.seals.length}.`),
      S.seals.length ? h("div", { class: "seal-shelf" }, HANZI.filter((z) => S.seals.includes(z.c)).map((z) => h("div", { class: "shelf-item" }, h("span", { class: "seal static" }, z.c), h("span", {}, `${z.p} · ${z.e}`)))) : null));
}

function route() {
  const raw = location.hash.replace(/^#\/?/, "") || "today";
  const [path, qs] = raw.split("?");
  const [page, sub] = path.split("/");
  const q = new URLSearchParams(qs || "");
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#/" + page));
  window.scrollTo(0, 0);
  if (page === "flamingo") flamingoPage(sub, +q.get("q") || 0);
  else if (page === "museum") museumPage(sub);
  else if (page === "dojo") dojoPage(sub);
  else if (page === "desk") deskPage(main);
  else if (page === "about") aboutPage();
  else todayPage();
}
addEventListener("hashchange", route);
loadSprite().then(route);
warm().then(background);
