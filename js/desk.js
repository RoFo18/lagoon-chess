// The Front Desk (for the parent) + the Complaint Box (feedback) + daily report to Netlify Forms.
import { S, save, today, day } from "./store.js";
import { h, toast } from "./ui.js";
import { BELTS } from "./data.js";
import { beltState } from "./dojo.js";
import { TAGS } from "./museum.js";
import { HANZI } from "./data.js";
import { DRILLS } from "./flamingo.js";

function post(form, fields) {
  const body = new URLSearchParams({ "form-name": form, ...fields }).toString();
  return fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
}

export function summaryText(dstr = today()) {
  const d = day(dstr);
  const mins = Math.round(d.ms / 60000);
  const lines = [
    `Day: ${dstr}`,
    `Time in app: about ${mins} min`,
    `Flamingo: ${d.fok}/${d.fq} right. ${Object.entries(d.drills || {}).map(([k, v]) => `${DRILLS[k] ? DRILLS[k].name : k} ${v.ok}/${v.n}`).join(", ") || "no drills"}`,
    `Flamingo levels: ${Object.keys(DRILLS).map((k) => `${DRILLS[k].name} ${S.flamingo[k] || 1}`).join(", ")}`,
    `Museum misses today: scanning ${d.scan || 0}, judgment ${d.judg || 0}`,
    `Blunder Museum: ${d.mOk}/${d.mSeen} exhibits solved. Exhibits on file: ${Object.keys(S.cards).length}`,
    `Endgames: ${d.eWin} wins in ${d.eTry} attempts. Square drill: ${d.sqOk}/${d.sq}`,
    `Missed today, by type: ${Object.entries(d.tags).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}`,
    `Belts mastered: ${BELTS.filter((b) => beltState(b.id).mastered).map((b) => b.nick).join(", ") || "none yet"}`,
  ];
  return lines.join("\n");
}

export function maybeSendReport(force = false) {
  const d = day();
  const active = d.fq + d.mSeen + d.eTry + d.sq > 0;
  if (!active) return;
  if (!force && Date.now() - S.lastReport < 3 * 3600 * 1000) return;
  S.lastReport = Date.now(); save();
  post("daily-report", { day: today(), summary: summaryText() }).catch(() => {});
}

export function deskPage(host) {
  const days = Object.keys(S.days).sort().reverse().slice(0, 7);
  const tagTotals = {};
  for (const c of Object.values(S.cards)) tagTotals[c.tag] = (tagTotals[c.tag] || 0) + 1;
  const rows = days.map((k) => { const d = S.days[k]; return h("tr", {}, h("td", {}, k.slice(5)), h("td", {}, Math.round(d.ms / 60000) + "m"), h("td", {}, `${d.fok}/${d.fq}`), h("td", {}, `${d.mOk}/${d.mSeen}`), h("td", {}, `${d.eWin}/${d.eTry}`), h("td", {}, `${d.sqOk}/${d.sq}`)); });
  const fb = h("form", { class: "panel", name: "feedback" },
    h("h2", {}, "The Complaint Box"),
    h("p", {}, "What's boring? What's broken? What's too easy? Say it plainly. It goes straight to Dad and to whoever builds the next version."),
    h("label", {}, "Who's writing", h("select", { name: "who" }, h("option", {}, "Akhil"), h("option", {}, "Dad"))),
    h("label", {}, "About", h("select", { name: "part" }, ["The whole thing", "Flamingo", "Blunder Museum", "Endgame Dojo", "The Square", "Today page", "Looks / design", "Bug"].map((o) => h("option", {}, o)))),
    h("label", {}, "How much do you like it (1 to 5)", h("input", { name: "score", type: "number", min: 1, max: 5, value: 3 })),
    h("label", {}, "The complaint", h("textarea", { name: "message", rows: 5, required: true, placeholder: "Be honest. The flamingo can take it." })),
    h("button", { class: "btn", type: "submit" }, "Send it"));
  fb.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(fb));
    try { const r = await post("feedback", { ...f, stats: summaryText() }); if (!r.ok) throw 0; toast("Sent. Thank you for your service."); fb.reset(); }
    catch { toast("Couldn't send. Try again when you're online."); }
  });
  host.replaceChildren(
    h("div", { class: "page-head" }, h("div", { class: "eyebrow" }, "Front Desk"), h("h1", {}, "For the parent"), h("p", { class: "sub" }, "Everything here lives on this device. A short daily summary is sent to Dad automatically when there's been activity.")),
    h("div", { class: "panel" }, h("h2", {}, "Last 7 days"),
      days.length ? h("table", { class: "tbl" }, h("tr", {}, ["Day", "Time", "Flamingo", "Museum", "Endgames", "Square"].map((x) => h("th", {}, x))), rows) : h("p", {}, "No activity yet.")),
    h("div", { class: "grid2" },
      h("div", { class: "panel" }, h("h2", {}, "Where his mistakes come from"),
        Object.keys(tagTotals).length ? h("ul", { class: "plain" }, Object.entries(tagTotals).sort((a, b) => b[1] - a[1]).map(([k, v]) => h("li", {}, h("b", {}, `${k}: ${v}`), h("div", { class: "fine" }, TAGS[k])))) : h("p", {}, "No games analyzed yet.")),
      h("div", { class: "panel" }, h("h2", {}, "Endgame belts"),
        h("ul", { class: "plain" }, BELTS.map((b) => { const st = beltState(b.id); return h("li", {}, `${b.title}: ${st.mastered ? "mastered" : `${st.days}/3 stamps`} (${st.attempts} tries)`); })),
        h("p", { class: "fine" }, `Seals found: ${S.seals.length} of ${HANZI.length}.`)),
      h("div", { class: "panel" }, h("h2", {}, "Flamingo drills, last 7 days"),
        h("table", { class: "tbl" }, h("tr", {}, ["Drill", "Level", "Right", "Accuracy"].map((x) => h("th", {}, x))),
          Object.entries(DRILLS).map(([k, m]) => { let n = 0, ok = 0; for (const dd of days) { const x = (S.days[dd].drills || {})[k]; if (x) { n += x.n; ok += x.ok; } } return h("tr", {}, h("td", {}, m.name), h("td", {}, S.flamingo[k] || 1), h("td", {}, `${ok}/${n}`), h("td", {}, n ? Math.round((ok / n) * 100) + "%" : "–")); })),
        h("p", { class: "fine" }, "Sweep and Their Eyes measure scanning and switching. Count the Exchange and Calculate & Appraise measure judgment.")),
      h("div", { class: "panel" }, h("h2", {}, "Scanning vs. judgment"),
        h("p", {}, `Exhibits from his games: ${Object.values(S.cards).filter((c) => (c.kind || "scan") === "scan").length} scanning misses, ${Object.values(S.cards).filter((c) => c.kind === "judgment").length} judgment misses.`),
        h("p", { class: "fine" }, "Scanning miss: the piece or line was on the board and he didn't see it. Judgment miss: he saw it and weighed it wrong."))),
    fb,
    h("div", { class: "panel" }, h("h2", {}, "Settings"),
      h("label", {}, "chess.com username", h("input", { value: S.username, onchange: (e) => { S.username = e.target.value.trim(); save(); toast("Saved."); } })),
      h("div", { class: "row" }, h("button", { class: "btn ghost sm", onclick: () => { maybeSendReport(true); toast("Report sent."); } }, "Send today's report now"))));
}
