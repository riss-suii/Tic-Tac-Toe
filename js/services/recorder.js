import { Helpers } from "../utils/helpers.js";

const STORE_KEY = "mario-ttt-record";
const PLAYER_KEY = "mario-ttt-player-id";
const COUNTER_KEY = "mario-ttt-match-counters";
const KEYS_KEY = "mario-ttt-game-keys";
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

// Deterministic UUID for a seed, so both players derive the same gameid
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

// This player's own UUID, generated once per tab and kept in sessionStorage:
// a reload or duplicated tab keeps it, another tab (the other player) gets
// a different one. It identifies the player, not their character.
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

// The game key a saved game was played under, remembered locally (the
// history service stores only the gameid)
export function gameKeyFor(gameid) {
  try {
    return (JSON.parse(sessionStorage.getItem(KEYS_KEY)) || {})[gameid] || "";
  } catch (error) {
    return "";
  }
}

function rememberGameKey(gameid, room) {
  if (!room || room === "bot") return;
  try {
    const keys = JSON.parse(sessionStorage.getItem(KEYS_KEY)) || {};
    keys[gameid] = room;
    sessionStorage.setItem(KEYS_KEY, JSON.stringify(keys));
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
    // alike); all its rounds share ONE gameid: key + match, never the round
    const fresh = !game || game.room !== room || diverged;
    if (fresh || game.round !== snap.round) {
      const match = fresh ? this.nextMatch(room) : game.match || 1;
      game = {
        room,
        match,
        gameid: idFromSeed(room + "|" + match),
        round: snap.round,
        board: Helpers.emptyBoard(),
        botId: snap.vsBot ? (fresh ? newId() : game.botId || newId()) : ""
      };
      rememberGameKey(game.gameid, room);
    }

    snap.board.forEach((tile, location) => {
      if (!tile || game.board[location]) return;
      game.board[location] = tile;
      // Each player records only their own moves (exactly once); a solo
      // player also records Bowser's, under the bot's own generated UUID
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
