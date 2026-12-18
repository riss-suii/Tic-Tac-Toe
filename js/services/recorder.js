import { Helpers } from "../utils/helpers.js";

const STORE_KEY = "mario-ttt-record";
const PLAYER_KEY = "mario-ttt-player-id";
const COUNTER_KEY = "mario-ttt-match-counters";
const GAMES_KEY = "mario-ttt-saved-games";
let fallbackPlayerId = "";

function formatId(bytes) {
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return formatId(bytes);
}

function idFromSeed(text) {
  const bytes = new Uint8Array(16);
  for (let part = 0; part < 4; part++) {
    let hash = (2166136261 ^ Math.imul(part + 1, 0x9e3779b9)) >>> 0;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i) + part * 97 + i;
      hash = Math.imul(hash, 16777619);
    }
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 2246822507);
    hash ^= hash >>> 13;
    bytes[part * 4] = hash & 0xff;
    bytes[part * 4 + 1] = (hash >>> 8) & 0xff;
    bytes[part * 4 + 2] = (hash >>> 16) & 0xff;
    bytes[part * 4 + 3] = (hash >>> 24) & 0xff;
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return formatId(bytes);
}

export function localPlayerId() {
  try {
    let id = sessionStorage.getItem(PLAYER_KEY);
    if (!id) {
      id = newId();
      sessionStorage.setItem(PLAYER_KEY, id);
    }
    return id;
  } catch (error) {
    if (!fallbackPlayerId) fallbackPlayerId = newId();
    return fallbackPlayerId;
  }
}

// The game key and match a saved round belongs to, remembered locally (the
// history service stores only the gameid), so the history page can group a
// match's rounds under one entry
export function gameInfoFor(gameid) {
  try {
    return (JSON.parse(sessionStorage.getItem(GAMES_KEY)) || {})[gameid] || null;
  } catch (error) {
    return null;
  }
}

function rememberGame(gameid, info) {
  try {
    const games = JSON.parse(sessionStorage.getItem(GAMES_KEY)) || {};
    games[gameid] = info;
    sessionStorage.setItem(GAMES_KEY, JSON.stringify(games));
  } catch (error) {
  }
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
    this.playerId = localPlayerId();
    this.game = this.load();
  }

  observe(snap) {
    if (snap.phase === "lobby") return this.store(null);
    if (snap.role !== "host" && snap.role !== "guest" && snap.role !== "solo") return;
    if (snap.pending || (snap.phase !== "playing" && snap.phase !== "finished")) return;

    const room = snap.vsBot ? "bot" : snap.key;
    let game = this.game;
    const diverged = game && game.round === snap.round &&
      game.board.some((tile, i) => tile && tile !== snap.board[i]);

    // A new match gets the next per-room match number (both frontends count
    // alike). Each ROUND is its own saved game: the history service refuses a
    // block used twice in one gameid and rounds reuse blocks, so the gameid is
    // key + match + round and the history page groups the rounds again.
    const fresh = !game || game.room !== room || diverged;
    if (fresh || game.round !== snap.round) {
      const match = fresh ? this.nextMatch(room) : game.match || 1;
      game = {
        room,
        match,
        gameid: idFromSeed(room + "|" + match + "|" + snap.round),
        round: snap.round,
        board: Helpers.emptyBoard(),
        botId: snap.vsBot ? (fresh ? newId() : game.botId || newId()) : ""
      };
      rememberGame(game.gameid, { room, match, round: snap.round });
    }

    snap.board.forEach((tile, location) => {
      if (!tile || game.board[location]) return;
      game.board[location] = tile;

      if (tile === snap.myTile || snap.vsBot) this.save(game, tile, location, snap);
    });
    this.store(game);
  }

  save(game, symbol, location, snap) {
    const playerName = Helpers.playerName(symbol, snap.vsBot);
    if (symbol !== snap.myTile && !game.botId) game.botId = newId();
    const move = {
      gameid: game.gameid,
      playerid: symbol === snap.myTile ? this.playerId : game.botId,
      playerName,
      symbol,
      location,
      datesave: timestamp()
    };
    this.queue = this.queue.then(() => this.api.saveMove(move)).catch(() => this.onError());
  }

  nextMatch(room) {
    let counters = {};
    try {
      counters = JSON.parse(sessionStorage.getItem(COUNTER_KEY)) || {};
    } catch (error) {
    }
    const match = (counters[room] || 0) + 1;
    counters[room] = match;
    try {
      sessionStorage.setItem(COUNTER_KEY, JSON.stringify(counters));
    } catch (error) {
    }
    return match;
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
