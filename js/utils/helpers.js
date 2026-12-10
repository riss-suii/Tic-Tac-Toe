import { Assets } from "./assets.js";
import { CONFIG } from "./config.js";

// The 8 ways to win, as board indexes (0-8, left to right, top to bottom):
// 3 rows, 3 columns and 2 diagonals
const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

export const Helpers = {
  emptyBoard() {
    return Array(9).fill(null);
  },

  isBoardEmpty(board) {
    return board.every((tile) => !tile);
  },

  isFull(board) {
    return board.every(Boolean);
  },

  sameBoard(a, b) {
    return a.length === b.length && a.every((tile, i) => tile === b[i]);
  },

  checkWin(board) {
    for (const line of LINES) {
      const [a, b, c] = line;
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return { tile: board[a], line };
      }
    }
    return null;
  },

  // The turn comes from the board itself: whoever has fewer marks plays next.
  // With equal marks, it is the turn of whoever went first.
  nextTurn(board, first = "X") {
    const x = board.filter((tile) => tile === "X").length;
    const o = board.filter((tile) => tile === "O").length;
    if (x > o) return "O";
    if (o > x) return "X";
    return first;
  },

  // Board index (0-8) -> column x and row y, the format the servlet's move expects
  toXY(index) {
    return { x: index % 3, y: Math.floor(index / 3) };
  },

  playerName(tile, vsBot = false) {
    if (tile === "X") return "MARIO";
    return vsBot ? "BOWSER" : "LUIGI";
  },

  otherTile(tile) {
    return tile === "X" ? "O" : "X";
  },

  tokenFor(tile, vsBot = false) {
    if (tile === "X") return Assets.mario;
    return vsBot ? Assets.bowser : Assets.luigi;
  },

  normalizeKey(raw) {
    return String(raw || "").trim().toUpperCase();
  },

  isValidKey(key) {
    return CONFIG.KEY_PATTERN.test(key);
  },

  generateKey() {
    // No I, O, 0 or 1, so a key can't be misread
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let key = "";
    for (let i = 0; i < CONFIG.KEY_LENGTH; i++) {
      key += chars[Math.floor(Math.random() * chars.length)];
    }
    return key;
  }
};
