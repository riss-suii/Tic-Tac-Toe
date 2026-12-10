import { Helpers } from "../utils/helpers.js";

export class LocalApi {
  constructor() {
    this.storeKey = "marioTicTacToeLocalGames";
    this.maxAgeMs = 30 * 60 * 1000;
    this.supportsReady = true; 
  }

  read() {
    let games = {};
    try {
      games = JSON.parse(localStorage.getItem(this.storeKey)) || {};
    } catch (e) {
      games = {};
    }
    const now = Date.now();
    Object.keys(games).forEach((key) => {
      if (now - games[key].updatedAt > this.maxAgeMs) delete games[key];
    });
    return games;
  }

  write(games) {
    try {
      localStorage.setItem(this.storeKey, JSON.stringify(games));
    } catch (e) {
      throw new Error("Browser storage is not available");
    }
  }

  setLeft(key, tile, value) {
    const games = this.read();
    const game = games[key];
    if (!game) return;
    game.left = { ...(game.left || {}), [tile]: value };
    this.write(games);
  }

  async armLeft(key, tile) {
    this.setLeft(key, tile, false);
  }

  markLeft(key, tile) {
    this.setLeft(key, tile, true);
  }

  async hasLeft(key, tile) {
    const game = this.read()[key];
    return Boolean(game && game.left && game.left[tile]);
  }

  async createGame(key) {
    const games = this.read();
    const game = games[key];
    let tile;
    if (!game) {
      games[key] = { players: 1, started: false, board: Helpers.emptyBoard(), updatedAt: Date.now() };
      tile = "X";
    } else if (game.players === 1) {
      game.players = 2;
      game.started = true;
      game.updatedAt = Date.now();
      tile = "O";
    } else {
      return { ok: false, full: true };
    }
    this.write(games);
    return { ok: true, tile };
  }

  async ready(key, tile) {
    const games = this.read();
    const game = games[key];
    if (!game || !game.started) throw new Error("Game has not started");
    game.ready = Object.assign({}, game.ready, { [tile]: true });
    game.updatedAt = Date.now();
    this.write(games);
    return { ...game.ready };
  }

  async move(key, tile, y, x) {
    const games = this.read();
    const game = games[key];
    const index = y * 3 + x;
    if (!game || !game.started) throw new Error("Game has not started");
    if (game.board[index]) throw new Error("Block already taken");
    const mine = game.board.filter((t) => t === tile).length;
    const theirs = game.board.filter((t) => t && t !== tile).length;
    if (mine > theirs) throw new Error("Not your turn"); 
    game.board[index] = tile;
    game.updatedAt = Date.now();
    this.write(games);
    return { ok: true };
  }

  async reset(key) {
    const games = this.read();
    const existed = Boolean(games[key]);
    delete games[key];
    this.write(games);
    return { ok: true, existed };
  }

  async check(key) {
    const game = this.read()[key];
    return { exists: Boolean(game), started: Boolean(game && game.started), ready: { ...(game && game.ready) } };
  }

  async board(key) {
    const game = this.read()[key];
    if (!game) throw new Error("Game not found");
    return [...game.board];
  }
}
