import { Assets } from "./assets.js";
import { CONFIG } from "./config.js";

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

  nextTurn(board, first = "X") {
    const x = board.filter((tile) => tile === "X").length;
    const o = board.filter((tile) => tile === "O").length;
    if (x > o) return "O";
    if (o > x) return "X";
    return first;
  },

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

  // Auto-generated key, skipping look-alike characters (0/O, 1/I)
  generateKey() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let key = "";
    for (let i = 0; i < CONFIG.KEY_LENGTH; i++) {
      key += chars[Math.floor(Math.random() * chars.length)];
    }
    return key;
  }
};
