import { CONFIG } from "../utils/config.js";
import { Helpers } from "../utils/helpers.js";

const STORE_KEY = "mario-ttt-record";

function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

function timestamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return date.getFullYear() + "-" + p(date.getMonth() + 1) + "-" + p(date.getDate()) + " " +
    p(date.getHours()) + ":" + p(date.getMinutes()) + ":" + p(date.getSeconds());
}

export class MoveRecorder {
  constructor(api, onError = () => {}) {
    this.api = api;
    this.onError = onError;
    this.queue = Promise.resolve();
    this.game = this.load();
  }

  observe(snap) {
    if (snap.phase === "lobby") return this.store(null);
    if (snap.role !== "host" && snap.role !== "solo") return;
    // Between rounds ("rolling") there is nothing to save, but the room's
    // game continues into the next round.
    if (snap.pending || (snap.phase !== "playing" && snap.phase !== "finished")) return;

    const room = snap.vsBot ? "bot" : snap.key;
    let game = this.game;
    const diverged = game && game.round === snap.round &&
      game.board.some((tile, i) => tile && tile !== snap.board[i]);
    if (!game || game.room !== room || snap.round < (game.round || 1) || diverged) {
      game = { room, gameid: newId(), round: snap.round, board: Helpers.emptyBoard() };
    } else if (snap.round > game.round) {
      game = { ...game, round: snap.round, board: Helpers.emptyBoard() };
    }

    snap.board.forEach((tile, location) => {
      if (!tile || game.board[location]) return;
      game.board[location] = tile;
      this.save(game.gameid, tile, location, snap.vsBot, snap.round);
    });
    this.store(game);
  }

  save(gameid, symbol, location, vsBot, round) {
    const playerName = Helpers.playerName(symbol, vsBot);
    const move = {
      gameid,
      playerid: CONFIG.PLAYER_IDS[playerName],
      playerName,
      symbol,
      location,
      round,
      datesave: timestamp()
    };
    this.queue = this.queue.then(() => this.api.saveMove(move)).catch(() => this.onError());
  }

  store(game) {
    this.game = game;
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(game));
    } catch (error) {
    }
  }

  load() {
    try {
      return JSON.parse(sessionStorage.getItem(STORE_KEY));
    } catch (error) {
      return null;
    }
  }
}
