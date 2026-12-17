import { CONFIG } from "../utils/config.js";
import { Helpers } from "../utils/helpers.js";

const OPENING_CELLS = [0, 2, 4, 6, 8];

export class BowserBot {
  constructor(botTile = "O") {
    this.botTile = botTile;
    this.humanTile = Helpers.otherTile(botTile);
  }

  pickMove(board) {
    const emptyCells = this.getEmptyCells(board);
    if (emptyCells.length === 0) return -1;

    if (Math.random() < CONFIG.BOT_MISTAKE_RATE) return this.pickRandom(emptyCells);

    if (emptyCells.length === 9) return this.pickRandom(OPENING_CELLS);

    const boardCopy = [...board];
    let bestScore = -Infinity;
    let bestCells = [];

    for (const cell of emptyCells) {
      boardCopy[cell] = this.botTile;
      const score = this.minimax(boardCopy, this.humanTile, 1);
      boardCopy[cell] = null;

      if (score > bestScore) {
        bestScore = score;
        bestCells = [cell];
      } else if (score === bestScore) {
        bestCells.push(cell);
      }
    }

    return this.pickRandom(bestCells);
  }

  minimax(board, tileToPlay, depth) {
    const winner = Helpers.checkWin(board);
    if (winner) return winner.tile === this.botTile ? 10 - depth : depth - 10;

    const emptyCells = this.getEmptyCells(board);
    if (emptyCells.length === 0) return 0;

    const scores = emptyCells.map((cell) => {
      board[cell] = tileToPlay;
      const score = this.minimax(board, Helpers.otherTile(tileToPlay), depth + 1);
      board[cell] = null;
      return score;
    });

    return tileToPlay === this.botTile ? Math.max(...scores) : Math.min(...scores);
  }

  getEmptyCells(board) {
    return board.map((tile, cell) => (tile ? -1 : cell)).filter((cell) => cell !== -1);
  }

  pickRandom(items) {
    return items[Math.floor(Math.random() * items.length)];
  }
}
