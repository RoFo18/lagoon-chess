// Minimal SVG chessboard: tap-to-move, tap-to-select squares, marks, arrows, hidden ("blindfold") mode.
const NS = "http://www.w3.org/2000/svg";
const FILES = "abcdefgh";
let spriteP = null;
export function loadSprite() {
  if (spriteP) return spriteP;
  spriteP = fetch("vendor/pieces.svg").then((r) => r.text()).then((txt) => {
    const holder = document.createElement("div");
    holder.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    holder.setAttribute("aria-hidden", "true");
    holder.innerHTML = txt.replace(/<\?xml[^>]*>/, "");
    // prefix ids to avoid collisions
    holder.querySelectorAll("[id]").forEach((n) => { if (/^[wb][kqrbnp]$/.test(n.id)) n.id = "pc-" + n.id; });
    document.body.appendChild(holder);
  });
  return spriteP;
}
const el = (tag, attrs = {}, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };
export const sqName = (f, r) => FILES[f] + (r + 1);
export const sqFR = (s) => [FILES.indexOf(s[0]), +s[1] - 1];

export class Board {
  constructor(host, { orientation = "w", coords = true } = {}) {
    this.host = host;
    this.orientation = orientation;
    this.coords = coords;
    this.placement = {};
    this.hidden = false;
    this.marks = []; // {sq, cls}
    this.arrowList = [];
    this.last = null;
    this.selected = null;
    this.targets = [];
    this.chess = null; // when interactive: Chess instance
    this.onMove = null; // (moveObj) => void
    this.onTap = null;  // (sq) => void  (selection mode)
    this.canMoveColor = null; // 'w' | 'b' | 'both'
    this.svg = el("svg", { viewBox: "0 0 8 8", class: "board", role: "img" });
    host.innerHTML = "";
    host.appendChild(this.svg);
    this.svg.addEventListener("pointerdown", (e) => this._tap(e));
    loadSprite().then(() => this.render());
  }
  setFen(fen) {
    this.placement = {};
    const rows = fen.split(" ")[0].split("/");
    rows.forEach((row, i) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) f += +ch;
        else { const color = ch === ch.toUpperCase() ? "w" : "b"; this.placement[sqName(f, 7 - i)] = color + ch.toLowerCase(); f++; }
      }
    });
    this.render();
  }
  flip(o) { this.orientation = o; this.render(); }
  setHidden(h) { this.hidden = h; this.render(); }
  mark(squares, cls) { for (const s of squares) this.marks.push({ sq: s, cls }); this.render(); }
  clearMarks() { this.marks = []; this.arrowList = []; this.render(); }
  arrows(list) { this.arrowList = list; this.render(); }
  lastMove(from, to) { this.last = from ? [from, to] : null; this.render(); }
  bind(chess, color, onMove) { this.chess = chess; this.canMoveColor = color; this.onMove = onMove; this.selected = null; this.targets = []; this.setFen(chess.fen()); }
  unbind() { this.chess = null; this.onMove = null; this.selected = null; this.targets = []; this.render(); }

  _xy(sq) { const [f, r] = sqFR(sq); return this.orientation === "w" ? [f, 7 - r] : [7 - f, r]; }
  _sqAt(x, y) { const f = this.orientation === "w" ? x : 7 - x; const r = this.orientation === "w" ? 7 - y : y; return sqName(f, r); }
  _tap(e) {
    const rect = this.svg.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * 8);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return;
    const sq = this._sqAt(x, y);
    e.preventDefault();
    if (this.onTap) { this.onTap(sq); return; }
    if (!this.chess || !this.onMove) return;
    const turn = this.chess.turn();
    if (this.canMoveColor !== "both" && turn !== this.canMoveColor) return;
    if (this.selected && this.targets.includes(sq)) {
      const moves = this.chess.moves({ square: this.selected, verbose: true }).filter((m) => m.to === sq);
      const mv = moves.find((m) => !m.promotion || m.promotion === "q") || moves[0];
      this.selected = null; this.targets = [];
      this.onMove(mv);
      return;
    }
    const p = this.placement[sq];
    if (p && p[0] === turn) {
      this.selected = sq;
      this.targets = this.chess.moves({ square: sq, verbose: true }).map((m) => m.to);
    } else { this.selected = null; this.targets = []; }
    this.render();
  }
  render() {
    const svg = this.svg;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const light = (x + y) % 2 === 0;
      el("rect", { x, y, width: 1, height: 1, class: light ? "sq-l" : "sq-d" }, svg);
    }
    if (this.last) for (const s of this.last) { const [x, y] = this._xy(s); el("rect", { x, y, width: 1, height: 1, class: "hl-last" }, svg); }
    if (this.selected) { const [x, y] = this._xy(this.selected); el("rect", { x, y, width: 1, height: 1, class: "hl-sel" }, svg); }
    if (this.coords) {
      for (let i = 0; i < 8; i++) {
        const file = this.orientation === "w" ? FILES[i] : FILES[7 - i];
        const rank = this.orientation === "w" ? 8 - i : i + 1;
        el("text", { x: i + 0.94, y: 7.93, class: "coord " + ((i + 7) % 2 === 0 ? "on-l" : "on-d"), "text-anchor": "end" }, svg).textContent = file;
        el("text", { x: 0.05, y: i + 0.2, class: "coord " + (i % 2 === 0 ? "on-l" : "on-d") }, svg).textContent = rank;
      }
    }
    if (!this.hidden) {
      for (const sq in this.placement) {
        const [x, y] = this._xy(sq);
        const g = el("svg", { x, y, width: 1, height: 1, viewBox: "0 0 40 40", class: "pc" }, svg);
        el("use", { href: "#pc-" + this.placement[sq] }, g);
      }
    }
    svg.classList.toggle("blind", this.hidden);
    for (const m of this.marks) { const [x, y] = this._xy(m.sq); el("rect", { x: x + 0.04, y: y + 0.04, width: 0.92, height: 0.92, rx: 0.08, class: "mk " + m.cls }, svg); }
    for (const t of this.targets) {
      const [x, y] = this._xy(t);
      if (this.placement[t]) el("circle", { cx: x + 0.5, cy: y + 0.5, r: 0.44, class: "tgt-cap" }, svg);
      else el("circle", { cx: x + 0.5, cy: y + 0.5, r: 0.14, class: "tgt" }, svg);
    }
    if (this.arrowList.length) {
      let defs = el("defs", {}, svg);
      const classes = [...new Set(this.arrowList.map((a) => a.cls || "a1"))];
      for (const c of classes) {
        const mk = el("marker", { id: "ah-" + c, viewBox: "0 0 10 10", refX: 5, refY: 5, markerWidth: 3, markerHeight: 3, orient: "auto-start-reverse" }, defs);
        el("path", { d: "M0,0 L10,5 L0,10 z", class: "ahead " + c }, mk);
      }
      for (const a of this.arrowList) {
        const [x1, y1] = this._xy(a.from), [x2, y2] = this._xy(a.to);
        const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
        const ex = x2 + 0.5 - (dx / len) * 0.32, ey = y2 + 0.5 - (dy / len) * 0.32;
        el("line", { x1: x1 + 0.5, y1: y1 + 0.5, x2: ex, y2: ey, class: "arrow " + (a.cls || "a1"), "marker-end": "url(#ah-" + (a.cls || "a1") + ")" }, svg);
      }
    }
  }
}
