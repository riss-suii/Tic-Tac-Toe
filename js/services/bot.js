import { CONFIG } from "../utils/config.js";
import { Helpers } from "../utils/helpers.js";

const OPENING_CELLS = [0, 2, 4, 6, 8]; // the four corners and the center

export class BowserBot {
  constructor(botTile = "O") {
    this.botTile = botTile;
    this.humanTile = Helpers.otherTile(botTile);
  }

  pickMove(board) {
    const emptyCells = this.getEmptyCells(board);
    if (emptyCells.length === 0) return -1;

    // Sometimes play a random move on purpose, so Bowser can be beaten
    if (Math.random() < CONFIG.BOT_MISTAKE_RATE) return this.pickRandom(emptyCells);

    // On an empty board every opening is fine, and skipping the search saves time
    if (emptyCells.length === 9) return this.pickRandom(OPENING_CELLS);

    // Score every possible move, then choose among the best ones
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

    // Several moves can be equally good, so pick one at random to keep games different
    return this.pickRandom(bestCells);
  }

  // Plays out every possible game from this board and scores it from Bowser's side:
  // a win is positive, a loss is negative, a draw is 0. A higher depth means a later
  // result, so quicker wins (and slower losses) score better.
  minimax(board, tileToPlay, depth) {
    const winner = Helpers.checkWin(board);
    if (winner) return winner.tile === this.botTile ? 10 - depth : depth - 10;

    const emptyCells = this.getEmptyCells(board);
    if (emptyCells.length === 0) return 0;

    const scores = emptyCells.map((cell) => {
      board[cell] = tileToPlay; // try the move...
      const score = this.minimax(board, Helpers.otherTile(tileToPlay), depth + 1);
      board[cell] = null; // ...then undo it
      return score;
    });

    // Bowser picks the highest score, and the human is assumed to pick the lowest
    return tileToPlay === this.botTile ? Math.max(...scores) : Math.min(...scores);
  }

  getEmptyCells(board) {
    return board.map((tile, cell) => (tile ? -1 : cell)).filter((cell) => cell !== -1);
  }

  pickRandom(items) {
    return items[Math.floor(Math.random() * items.length)];
  }
}
