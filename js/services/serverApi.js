import { CONFIG } from "../utils/config.js";

const REPLY = {
  NOT_STARTED: "[GAME NOT YET STARTED]",
  ALREADY_STARTED: "[GAME ALREADY STARTED]",
  TAKEN: "[TAKEN]"
};

// The servlet only has createGame, check, board, move and reset, and check only says
// "true" once a room has 2 players. To know more, we use small "marker" rooms:
// createGame twice fills a marker, and then check on it answers "true".
//   KEY_owner            a game with this key exists (blocks CREATE, allows JOIN/WATCH)
//   KEY_ready_<round>_x  player X pressed ROLL in that round (same for _o)
//   KEY_left_x           player X closed the page (same for _o)
// The suffixes are lowercase and game keys are always uppercase, so they never clash.
export class ServerApi {
  constructor(base = ServerApi.defaultBase()) {
    this.base = base.replace(/\/$/, "");
    this.supportsReady = true;
  }

  // Find the servlet on the same host as the page, so other devices that open
  // the game by the PC's IP also reach the servlet on that IP
  static defaultBase() {
    if (CONFIG.SERVER_URL) return CONFIG.SERVER_URL;
    const path = "/" + CONFIG.SERVER_APP + "/tictactoeserver";
    const { protocol, hostname, port } = window.location;
    if (port === String(CONFIG.SERVER_PORT)) return path; 
    return protocol + "//" + (hostname || "localhost") + ":" + CONFIG.SERVER_PORT + path;
  }

  async call(action, params) {
    let response;
    try {
      response = await fetch(this.base + "/" + action + "?" + new URLSearchParams(params), { cache: "no-store" });
    } catch (error) {
      throw new Error("CANNOT REACH THE GAME SERVER. IS PAYARA RUNNING?");
    }
    if (!response.ok) throw new Error("SERVER ERROR " + response.status + " ON " + action.toUpperCase());
    return (await response.text()).trim();
  }

  ownerKey(key) {
    return key + "_owner";
  }

  readyKey(key, round, tile) {
    return key + "_ready_" + round + "_" + tile.toLowerCase();
  }

  leftKey(key, tile) {
    return key + "_left_" + tile.toLowerCase();
  }

  async isFull(key) {
    return (await this.call("check", { key })) === "true";
  }

  // Two createGame calls fill a marker room, so check on it says "true"
  async setMarker(key) {
    await this.call("createGame", { key });
    await this.call("createGame", { key });
  }

  async createGame(key) {
    const reply = await this.call("createGame", { key });
    if (reply === "X") await this.setMarker(this.ownerKey(key));
    if (reply === "X" || reply === "O") return { ok: true, tile: reply };
    if (reply === REPLY.ALREADY_STARTED) return { ok: false, full: true };
    throw new Error("UNEXPECTED SERVER REPLY: " + reply);
  }

  // A waiting room and no room both answer "false", so the owner marker tells them apart
  async check(key) {
    const started = await this.isFull(key);
    const exists = started || (await this.isFull(this.ownerKey(key)));
    return { exists, started, ready: {} };
  }

  async ready(key, tile, round) {
    await this.setMarker(this.readyKey(key, round, tile));
    return this.readyState(key, round);
  }

  async readyState(key, round) {
    const [x, o] = await Promise.all([
      this.isFull(this.readyKey(key, round, "X")),
      this.isFull(this.readyKey(key, round, "O"))
    ]);
    return { X: x, O: o };
  }

  async clearReady(key, round, tile) {
    await this.call("reset", { key: this.readyKey(key, round, tile) });
  }

  async move(key, tile, y, x) {
    const reply = await this.call("move", { key, tile, y, x });
    if (reply === REPLY.TAKEN) throw new Error("BLOCK ALREADY TAKEN");
    return { ok: true };
  }

  async reset(key) {
    await this.call("reset", { key });
    await Promise.all(
      [this.ownerKey(key), this.leftKey(key, "X"), this.leftKey(key, "O")].map((marker) => this.call("reset", { key: marker }))
    );
    return { ok: true };
  }

  // "Left" marker: half-filled (1 player) while this player is in the game.
  // Closing the page adds the 2nd player, so check on it turns "true".
  async armLeft(key, tile) {
    const marker = this.leftKey(key, tile);
    await this.call("reset", { key: marker });
    await this.call("createGame", { key: marker });
  }

  // Runs while the page is closing: one request, sent with keepalive so the browser still delivers it
  markLeft(key, tile) {
    const params = new URLSearchParams({ key: this.leftKey(key, tile) });
    try {
      fetch(this.base + "/createGame?" + params, { cache: "no-store", keepalive: true }).catch(() => {});
    } catch (error) {
    }
  }

  async hasLeft(key, tile) {
    return this.isFull(this.leftKey(key, tile));
  }

  // The board comes as "X::O::::::": each tile followed by ":", row by row
  async board(key) {
    const reply = await this.call("board", { key });
    if (reply === REPLY.NOT_STARTED) throw new Error("GAME NOT YET STARTED");
    const cells = reply.split(":").slice(0, 9);
    if (cells.length !== 9) throw new Error("UNEXPECTED BOARD FROM SERVER: " + reply);
    return cells.map((cell) => {
      const tile = cell.trim().toUpperCase();
      return tile === "X" || tile === "O" ? tile : null;
    });
  }
}
