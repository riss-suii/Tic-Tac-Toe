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

  // Minimax: plays out every possible game from here and scores it for Bowser.
  // Win = positive, loss = negative. depth makes faster wins (and slower losses) score better.
  score(board, turn, depth, alpha, beta) {
    const win = Helpers.checkWin(board);
    if (win) return win.tile === this.me ? 10 - depth : depth - 10;
    const free = this.freeCells(board);
    if (!free.length) return 0;

    // Bowser picks the highest score; the player is assumed to pick the lowest
    const maximizing = turn === this.me;
    let best = maximizing ? -Infinity : Infinity;
    for (const i of free) {
      // Try the move, look ahead, then undo it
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
      // Alpha-beta pruning: the remaining moves can't change the result, so skip them
      if (beta <= alpha) break;
    }
    return best;
  }

  pickMove(board) {
    const free = this.freeCells(board);
    if (!free.length) return -1;

    // Sometimes play a random move on purpose (BOT_MISTAKE_RATE) so Bowser can be beaten
    if (Math.random() < (CONFIG.BOT_MISTAKE_RATE || 0)) return this.randomOf(free);
    // Empty board: a corner or the center is as good as any move, and this skips the slowest search
    if (free.length === 9) return this.randomOf([0, 2, 4, 6, 8]); 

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
    // Several moves can be equally good; pick one at random so games don't repeat
    return this.randomOf(bestMoves);
  }
}
