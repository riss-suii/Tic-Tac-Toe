import { CONFIG } from "../utils/config.js";

const REPLY = {
  NOT_STARTED: "[GAME NOT YET STARTED]",
  ALREADY_STARTED: "[GAME ALREADY STARTED]",
  TAKEN: "[TAKEN]"
};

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

  async call(action, params, ignoreStatus = false) {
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
      if (ignoreStatus) return "";
      throw new Error("SERVER ERROR " + response.status + " ON " + action.toUpperCase());
    }
    return (await response.text()).trim();
  }

  async createGame(key) {
    const reply = await this.call("createGame", { key });
    if (reply === "X" || reply === "O") return { ok: true, tile: reply };
    if (reply === REPLY.ALREADY_STARTED) return { ok: false, full: true };
    throw new Error("UNEXPECTED SERVER REPLY: " + reply);
  }

  async check(key) {
    return (await this.call("check", { key })) === "true";
  }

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

  async move(key, tile, y, x) {
    const reply = await this.call("move", { key, tile, y, x });
    if (reply === REPLY.TAKEN) throw new Error("BLOCK ALREADY TAKEN");
  }

  async roll(key, tile) {
    const reply = await this.call("roll", { key, tile });
    if (reply === "WAIT") return { go: false };
    if (reply.startsWith("GO:")) {
      const delayMs = parseInt(reply.slice(3), 10);
      if (Number.isFinite(delayMs)) return { go: true, delayMs: Math.max(0, delayMs) };
    }
    throw new Error("UNEXPECTED SERVER REPLY: " + reply);
  }

  async reset(key) {
    await this.call("reset", { key }, true);
  }
}
