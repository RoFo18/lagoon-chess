// Shared UI helpers: element builder, flamingo art, seals, quips.
import { HANZI } from "./data.js";
import { S, save } from "./store.js";

// Let replaceChildren/append quietly skip null and false (we build conditional content a lot).
for (const fn of ["replaceChildren", "append"]) {
  const orig = Element.prototype[fn];
  Element.prototype[fn] = function (...kids) { return orig.apply(this, kids.flat().filter((k) => k != null && k !== false)); };
}
export function h(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "html") n.innerHTML = v;
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.appendChild(typeof kid === "string" || typeof kid === "number" ? document.createTextNode(String(kid)) : kid);
  return n;
}
export const $ = (s, r = document) => r.querySelector(s);
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Ink-line flamingo standing on one leg. No pink: budget cuts.
export function flamingoSVG(cls = "") {
  return `<svg class="flamingo ${cls}" viewBox="0 0 120 200" aria-hidden="true">
  <g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
    <path class="fl-body" d="M82 98 C 72 84, 42 84, 27 99 C 18 108, 22 119, 37 121 C 54 123, 75 118, 85 107 C 88 103, 86 100, 82 98 Z"/>
    <path class="fl-wing" d="M35 105 C 49 98, 65 100, 79 107"/>
    <path class="fl-tail" d="M27 99 L 15 96 M25 106 L 13 109"/>
    <path class="fl-neck" d="M83 99 C 95 88, 98 72, 88 60 C 78 48, 64 45, 66 31 C 67 22, 75 17, 83 21"/>
    <path class="fl-beak" d="M83 21 C 92 20, 98 26, 96 35 C 95 39, 91 39, 91 35 C 91 31, 89 28, 84 27"/>
    <circle cx="80" cy="24" r="1.7" fill="currentColor" stroke="none"/>
    <path class="fl-leg" d="M57 121 L 57 190 M57 190 L 46 194 M57 190 L 68 194"/>
    <path class="fl-tuck" d="M62 121 L 68 149 L 52 140"/>
  </g></svg>`;
}

let flock = 0;
export function setFlock(n) { flock = n; const f = document.getElementById("flock"); if (!f) return; f.innerHTML = ""; for (let i = 0; i < Math.min(n, 12); i++) f.insertAdjacentHTML("beforeend", flamingoSVG("mini")); }

// Rare hanzi seal. Roughly one in 16 correct answers.
export function maybeSeal(host) {
  if (Math.random() > 1 / 16) return;
  const notYet = HANZI.filter((x) => !S.seals.includes(x.c));
  const z = pick(notYet.length ? notYet : HANZI);
  if (!S.seals.includes(z.c)) { S.seals.push(z.c); save(); }
  const seal = h("button", { class: "seal pop", title: "?" }, z.c);
  const card = h("div", { class: "seal-card" }, h("div", { class: "seal-big" }, z.c), h("div", { class: "seal-py" }, z.p), h("div", { class: "seal-en" }, z.e), h("p", { class: "seal-note" }, z.note));
  seal.addEventListener("click", () => { seal.classList.toggle("open"); seal.replaceChildren(seal.classList.contains("open") ? card : document.createTextNode(z.c)); });
  host.appendChild(seal);
}

export const QUIPS = {
  right: ["Clean.", "That's the one.", "Correct. Suspiciously correct.", "Yes. Do that in a tournament.", "Nailed it.", "The flamingo nods.", "Textbook. Not that you read textbooks."],
  wrong: ["Nope.", "Not quite.", "Close. Still wrong.", "The flamingo wobbled.", "That one goes back in the pile.", "Bold. Incorrect, but bold."],
};
export function toast(msg) {
  let t = document.getElementById("toast");
  if (!t) { t = h("div", { id: "toast" }); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("show"), 2200);
}
