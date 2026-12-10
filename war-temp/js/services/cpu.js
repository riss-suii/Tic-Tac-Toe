import { CONFIG } from "../utils/config.js";
import { Helpers } from "../utils/helpers.js";

export class BowserBot {
  constructor(tile = "O") {
    this.me = tile;
    this.opponent = Helpers.otherTile(tile);
  }

  randomOf(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  freeCells(board) {
    const free = [];
    board.forEach((tile, i) => {
      if (!tile) free.push(i);
    });
    return free;
  }

  score(board, turn, depth, alpha, beta) {
    const win = Helpers.checkWin(board);
    if (win) return win.tile === this.me ? 10 - depth : depth - 10;
    const free = this.freeCells(board);
    if (!free.length) return 0;

    const maximizing = turn === this.me;
    let best = maximizing ? -Infinity : Infinity;
    for (const i of free) {
      board[i] = turn;
      const value = this.score(board, Helpers.otherTile(turn), depth + 1, alpha, beta);
      board[i] = null;

      if (maximizing) {
        best = Math.max(best, value);
        alpha = Math.max(alpha, best);
      } else {
        best = Math.min(best, value);
        beta = Math.min(beta, best);
      }
      if (beta <= alpha) break;
    }
    return best;
  }

  pickMove(board) {
    const free = this.freeCells(board);
    if (!free.length) return -1;

    if (Math.random() < (CONFIG.BOT_MISTAKE_RATE || 0)) return this.randomOf(free);
    if (free.length === 9) return this.randomOf([0, 2, 4, 6, 8]); // all opening moves are equal; vary them

    const work = [...board];
    let bestScore = -Infinity;
    let bestMoves = [];
    for (const i of free) {
      work[i] = this.me;
      const value = this.score(work, this.opponent, 1, -Infinity, Infinity);
      work[i] = null;

      if (value > bestScore) {
        bestScore = value;
        bestMoves = [i];
      } else if (value === bestScore) {
        bestMoves.push(i);
      }
    }
    return this.randomOf(bestMoves);
  }
}
