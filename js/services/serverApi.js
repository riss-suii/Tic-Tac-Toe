import { CONFIG } from "../utils/config.js";

const REPLY = {
  NOT_STARTED: "[GAME NOT YET STARTED]",
  ALREADY_STARTED: "[GAME ALREADY STARTED]",
  ENDED: "[GAME ENDED]",
  TAKEN: "[TAKEN]"
};

// Replies that mean the server has ended the game. They are thrown as errors
// carrying the reply in `gameState`, so the session can end the game with the
// server's reason instead of guessing.
const ENDED_REPLIES = new Set([
  "[DISCONNECTED]",
  "[OPPONENT DISCONNECTED]",
  "[OPPONENT LEFT]",
  REPLY.ENDED,
  "[INVALID SEAT]"
]);

function endedError(reply) {
  const error = new Error("GAME ENDED ON THE SERVER");
  error.gameState = reply;
  return error;
}

function seatParams(seat) {
  if (!seat || !seat.tile) return {};
  const params = { tile: seat.tile };
  if (seat.token) params.token = seat.token;
  return params;
}

export class ServerApi {
  constructor(base = ServerApi.defaultBase()) {
    this.base = base.replace(/\/$/, "");
  }

  static defaultBase() {
    if (CONFIG.SERVER_URL) return CONFIG.SERVER_URL;
    if (window.location.pathname.split("/")[1] === "tictactoeserver") return CONFIG.MULTIPLAYER_PATH;
    const { protocol, hostname, port } = window.location;
    if (port === String(CONFIG.SERVER_PORT)) return CONFIG.MULTIPLAYER_PATH;
    return protocol + "//" + (hostname || "localhost") + ":" + CONFIG.SERVER_PORT + CONFIG.MULTIPLAYER_PATH;
  }

  async callRaw(action, params, ignoreStatus = false) {
    let response;
    try {
      response = await fetch(this.base + "/" + action + "?" + new URLSearchParams(params), {
        cache: "no-store",
        signal: AbortSignal.timeout(CONFIG.REQUEST_TIMEOUT_MS)
      });
    } catch {
      throw new Error("CANNOT REACH THE GAME SERVER. IS PAYARA RUNNING?");
    }
    if (!response.ok) {
      if (ignoreStatus) return { text: "", headers: response.headers };
      throw new Error("SERVER ERROR " + response.status + " ON " + action.toUpperCase());
    }
    return { text: (await response.text()).trim(), headers: response.headers };
  }

  async call(action, params, ignoreStatus = false) {
    return (await this.callRaw(action, params, ignoreStatus)).text;
  }

  async createGame(key) {
    const { text: reply, headers } = await this.callRaw("createGame", { key });
    if (reply === "X" || reply === "O") {
      return { ok: true, tile: reply, token: headers.get("X-Seat-Token") || "" };
    }
    if (reply === REPLY.ALREADY_STARTED) return { ok: false, full: true };
    if (reply === REPLY.ENDED) return { ok: false, ended: true };
    throw new Error("UNEXPECTED SERVER REPLY: " + reply);
  }

  async check(key) {
    return (await this.call("check", { key })) === "true";
  }

  // The server's word on this game, for this seat. Calling it with the seat
  // is also the heartbeat that keeps the seat alive on the server.
  async status(key, seat) {
    return this.call("status", { key, ...seatParams(seat) });
  }

  async board(key, seat) {
    const reply = await this.call("board", { key, ...seatParams(seat) });
    if (reply === REPLY.NOT_STARTED) throw new Error("GAME NOT YET STARTED");
    if (ENDED_REPLIES.has(reply)) throw endedError(reply);
    const cells = reply.split(":").slice(0, 9);
    if (cells.length !== 9) throw new Error("UNEXPECTED BOARD FROM SERVER: " + reply);
    return cells.map((cell) => {
      const tile = cell.trim().toUpperCase();
      return tile === "X" || tile === "O" ? tile : null;
    });
  }

  async move(key, tile, y, x, seat) {
    const reply = await this.call("move", { key, tile, y, x, ...seatParams(seat) });
    if (reply === REPLY.TAKEN) throw new Error("BLOCK ALREADY TAKEN");
    if (ENDED_REPLIES.has(reply)) throw endedError(reply);
  }

  async roll(key, tile, seat) {
    const reply = await this.call("roll", { key, tile, ...seatParams(seat) });
    if (reply === "WAIT") return { go: false };
    if (reply.startsWith("GO:")) {
      const delayMs = parseInt(reply.slice(3), 10);
      if (Number.isFinite(delayMs)) return { go: true, delayMs: Math.max(0, delayMs) };
    }
    if (ENDED_REPLIES.has(reply)) throw endedError(reply);
    throw new Error("UNEXPECTED SERVER REPLY: " + reply);
  }

  async rematch(key, seat) {
    const reply = await this.call("rematch", { key, ...seatParams(seat) });
    if (reply === "OK") return;
    if (ENDED_REPLIES.has(reply)) throw endedError(reply);
    throw new Error("REMATCH NOT ACCEPTED: " + reply);
  }

  // Tells the server this seat has left, so the opponent is informed and
  // this seat cannot come back into the game.
  async leave(key, seat) {
    await this.call("leave", { key, ...seatParams(seat) }, true);
  }

  async reset(key) {
    await this.call("reset", { key }, true);
  }
}
