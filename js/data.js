// Static content: opening lines for Flamingo drills, endgame belts, hanzi seals.

// Real opening lines (SAN). Used when his own games aren't loaded yet.
export const OPENING_LINES = [
  ["Italian", "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5"],
  ["Ruy Lopez", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O"],
  ["Scotch", "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6"],
  ["Sicilian Najdorf", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7"],
  ["Sicilian Dragon", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6"],
  ["French", "e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 f4 O-O Nf3 c5"],
  ["Caro-Kann", "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7"],
  ["Scandinavian", "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5 Bc4 e6 Bd2 c6 Qe2 Bb4"],
  ["Queen's Gambit Declined", "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1 c6 Bd3 dxc4"],
  ["Slav", "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O O-O"],
  ["London", "d4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3 b6"],
  ["King's Indian", "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7"],
  ["Nimzo-Indian", "d4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6 Bg5 Bb7 e3 d6"],
  ["English", "c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7 d3 O-O"],
  ["Pirc", "e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O Bd3 Na6 O-O c5 d5 Rb8"],
  ["Petroff", "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7 c4 Nb4"],
  ["Two Knights", "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Be2 h6"],
  ["Vienna", "e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d3 Nxc3 bxc3 O-O d4 c5"],
  ["Dutch", "d4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O c4 d6 Nc3 Qe8 b3 a5"],
  ["Fried Liver", "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Ncb4"],
  ["Evans Gambit", "e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d6 cxd4 Bb6"],
  ["Alekhine", "e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7 c4 Nb6 exd6 cxd6"],
];

// Endgame belts. Positions engine-verified (Stockfish 18): wins are wins, draws are draws.
// goal: "mate" | "promote" | "hold"
export const BELTS = [
  {
    id: "kq", level: 1, title: "Queen + King vs. King", nick: "The Box",
    fen: "8/8/8/4k3/8/8/8/3QK3 w - - 0 1", you: "w", goal: "mate", limit: 25,
    blurb: "You have a queen. They have a king and a bad attitude. Mate them in 25 moves or fewer.",
    idea: [
      "Put your queen a knight's jump away from their king. That builds a box.",
      "Shrink the box every move. Don't check for fun. Checks let the king out.",
      "When their king is stuck on the edge, walk your king up to help.",
      "Every move, ask: does their king have ANY legal move? Zero moves without check is stalemate. Stalemate is a draw. Draws are sad.",
    ],
  },
  {
    id: "rr", level: 1, title: "Two Rooks vs. King", nick: "The Lawnmower",
    fen: "8/8/3k4/8/8/8/8/R3K2R w - - 0 1", you: "w", goal: "mate", limit: 12,
    blurb: "Two rooks take turns cutting off rows until the king runs out of board.",
    idea: [
      "One rook guards a row. The other rook checks on the next row. Then they swap jobs.",
      "If the king walks up to attack a rook, slide that rook to the far side of the board.",
      "Your king can stay home and watch. This is a rooks-only job.",
    ],
  },
  {
    id: "kr", level: 1, title: "Rook + King vs. King", nick: "The Slow Squeeze",
    fen: "8/8/8/4k3/8/8/8/R3K3 w - - 0 1", you: "w", goal: "mate", limit: 40,
    blurb: "The hardest of the basic mates. One rook can't do it alone, so your king has to work.",
    idea: [
      "Use the rook to fence the king into part of the board.",
      "Bring your king close. Kings stand facing each other with one square between them.",
      "When kings face each other like that, a rook check along the edge pushes their king back a row.",
      "If you have nothing useful, make a waiting rook move along the same line. Make them move.",
    ],
  },
  {
    id: "k6", level: 2, title: "King on the Sixth", nick: "Bodyguard",
    fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1", you: "w", goal: "promote", limit: 20,
    blurb: "Your king is in front of your pawn on the sixth rank. That's a win no matter who moves. Prove it.",
    idea: [
      "The king goes first. The pawn follows. Never push the pawn into a spot where their king can just sit in front of it.",
      "Walk your king to a square beside or in front of the queening square.",
      "Promote only when the new queen is safe. Losing her right away doesn't count.",
    ],
  },
  {
    id: "opp", level: 2, title: "Win the Opposition", nick: "Staring Contest",
    fen: "8/8/4k3/8/4K3/4P3/8/8 b - - 0 1", you: "w", goal: "promote", limit: 30,
    blurb: "Black moves first, and that's their problem. Kings face off with one square between them, and whoever has to move gives ground.",
    idea: [
      "Opposition: kings on the same file with one square between, and it's THEIR move. They must step aside.",
      "When they step aside, your king walks forward the other way.",
      "Keep the pawn back as a spare move. A pawn push can hand the move back to them at the perfect time.",
    ],
  },
  {
    id: "hold1", level: 3, title: "Hold the Draw: Stand in Front", nick: "Brick Wall",
    fen: "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1", you: "b", goal: "hold", limit: 30,
    blurb: "You're down a pawn. Draws are wins for the losing side. Survive 30 moves without letting it queen.",
    idea: [
      "Get your king in front of the pawn and stay there.",
      "When their king comes up, face it: same file, one square between, their move.",
      "When the pawn reaches your back rank area, step straight back, not sideways.",
    ],
  },
  {
    id: "hold2", level: 3, title: "Hold the Draw: Take the Opposition", nick: "Mirror",
    fen: "8/8/8/4k3/4P3/4K3/8/8 b - - 0 1", you: "b", goal: "hold", limit: 30,
    blurb: "Same idea, less room for error. One sideways step at the wrong moment and it's over.",
    idea: [
      "Copy their king. They go left, you go left. Keep the face-off.",
      "If you must retreat, go straight back so you can face them again next move.",
      "Watch for the trap: if their king gets to the sixth rank in front of the pawn, it's lost.",
    ],
  },
  {
    id: "rook-pawn", level: 3, title: "The Rook Pawn Fortress", nick: "Corner Office",
    fen: "8/1k6/8/PK6/8/8/8/8 b - - 0 1", you: "b", goal: "hold", limit: 25,
    blurb: "An a-pawn or h-pawn is the worst pawn in chess. If your king reaches the corner, nobody can get you out.",
    idea: [
      "Run to the corner in front of the pawn.",
      "Once you're there, just shuffle. The worst that happens is stalemate, and stalemate is a draw.",
    ],
  },
];

// Rare seals. One appears every so often after a correct answer.
export const HANZI = [
  { c: "棋", p: "qí", e: "chess, any board game", note: "Chess in Chinese is 国际象棋 (guójì xiàngqí): \"international elephant chess.\"" },
  { c: "王", p: "wáng", e: "king", note: "The piece you never trade." },
  { c: "后", p: "hòu", e: "queen", note: "Same character as \"empress.\" Behave accordingly." },
  { c: "车", p: "chē", e: "rook (literally: chariot)", note: "A rook is a chariot. That explains a lot." },
  { c: "马", p: "mǎ", e: "knight (literally: horse)", note: "Horses jump. So do knights." },
  { c: "象", p: "xiàng", e: "bishop (literally: elephant)", note: "Your bishop is an elephant. Diagonal elephant." },
  { c: "兵", p: "bīng", e: "pawn (literally: soldier)", note: "Eight soldiers. Treat them like it." },
  { c: "将", p: "jiāng", e: "to check; general", note: "将军 (jiāngjūn) means \"check!\" 将死 (jiāngsǐ) means checkmate." },
  { c: "杀", p: "shā", e: "kill; mating attack", note: "绝杀 (juéshā) is a forced mate. You'll want those." },
  { c: "和", p: "hé", e: "draw; peace", note: "和棋 (héqí) is a drawn game. Sometimes a draw is a victory." },
  { c: "胜", p: "shèng", e: "win, victory", note: "The opposite of what happens when you hang your queen." },
  { c: "弃", p: "qì", e: "to give up, sacrifice", note: "弃子 (qìzǐ): sacrificing a piece. Only if you calculated it." },
  { c: "残", p: "cán", e: "leftover, remnant", note: "残局 (cánjú), the endgame, is literally \"the leftover game.\"" },
  { c: "局", p: "jú", e: "a game; a position", note: "开局 (kāijú) is the opening: \"opening the game.\"" },
];
