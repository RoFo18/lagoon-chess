// The Front Desk (for the parent) + the Complaint Box (feedback) + daily report to Netlify Forms.
import { S, save, today, day } from "./store.js";
import { h, toast } from "./ui.js";
import { BELTS } from "./data.js";
import { beltState } from "./dojo.js";
import { TAGS } from "./museum.js";
import { HANZI } from "./data.js";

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
    `Flamingo (blindfold): ${d.fok}/${d.fq} right. Levels now: Glance ${S.flamingo.glance}, Wade ${S.flamingo.wade}, Deep Water ${S.flamingo.deep}`,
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
        h("p", { class: "fine" }, `Blindfold levels: Glance ${S.flamingo.glance}, Wade ${S.flamingo.wade}, Deep Water ${S.flamingo.deep}.`),
        h("p", { class: "fine" }, `Seals found: ${S.seals.length} of ${HANZI.length}.`))),
    fb,
    h("div", { class: "panel" }, h("h2", {}, "Settings"),
      h("label", {}, "chess.com username", h("input", { value: S.username, onchange: (e) => { S.username = e.target.value.trim(); save(); toast("Saved."); } })),
      h("div", { class: "row" }, h("button", { class: "btn ghost sm", onclick: () => { maybeSendReport(true); toast("Report sent."); } }, "Send today's report now"))));
}
