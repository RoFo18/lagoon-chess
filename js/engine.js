// Stockfish 18 (lite, single-threaded WASM) in a Web Worker, with a serial job queue.
let worker = null;
let chain = Promise.resolve();
let listener = null;
let readyP = null;

function boot() {
  if (readyP) return readyP;
  readyP = new Promise((resolve, reject) => {
    try {
      worker = new Worker("vendor/sf.js");
    } catch (e) { reject(e); return; }
    worker.onmessage = (e) => { const line = typeof e.data === "string" ? e.data : ""; if (listener) listener(line); };
    worker.onerror = (e) => reject(e);
    listener = (line) => { if (line === "uciok") { worker.postMessage("isready"); } if (line === "readyok") { listener = null; resolve(); } };
    worker.postMessage("uci");
  });
  return readyP;
}

let currentMultiPV = 1;
/**
 * Analyze a FEN. Returns {lines:[{score, mate, cp, pv:[uci...]}], best}.
 * score is centipawns from the side to move (mate mapped to +/-10000 minus distance).
 */
export function analyze(fen, { depth = 12, multipv = 1, movetime = 0 } = {}) {
  const job = chain.then(() => boot()).then(() => new Promise((resolve) => {
    const lines = {};
    listener = (line) => {
      if (line.startsWith("info") && line.includes(" pv ")) {
        const mpv = +(line.match(/ multipv (\d+)/) || [0, 1])[1];
        const sc = line.match(/ score (cp|mate) (-?\d+)/);
        if (!sc) return;
        if (line.includes("lowerbound") || line.includes("upperbound")) return;
        const pv = line.split(" pv ")[1].trim().split(" ");
        const isMate = sc[1] === "mate";
        const v = +sc[2];
        lines[mpv] = { mate: isMate ? v : null, cp: isMate ? null : v, score: isMate ? (v > 0 ? 10000 - v * 10 : -10000 - v * 10) : v, pv };
      } else if (line.startsWith("bestmove")) {
        listener = null;
        const best = line.split(" ")[1];
        const out = Object.keys(lines).sort((a, b) => a - b).map((k) => lines[k]);
        if (!out.length) out.push({ mate: null, cp: 0, score: 0, pv: best && best !== "(none)" ? [best] : [] });
        resolve({ lines: out, best });
      }
    };
    if (multipv !== currentMultiPV) { worker.postMessage("setoption name MultiPV value " + multipv); currentMultiPV = multipv; }
    worker.postMessage("position fen " + fen);
    worker.postMessage(movetime ? "go movetime " + movetime : "go depth " + depth);
  }));
  chain = job.catch(() => {});
  return job;
}
export function warm() { return boot().catch(() => {}); }

export const winP = (cp) => 1 / (1 + Math.exp(-0.00368208 * Math.max(-2000, Math.min(2000, cp))));
export function fmtScore(score) {
  if (Math.abs(score) >= 9000) { const n = Math.round((10000 - Math.abs(score)) / 10); return (score > 0 ? "#" : "#-") + n; }
  const v = (score / 100).toFixed(1);
  return score > 0 ? "+" + v : v;
}
