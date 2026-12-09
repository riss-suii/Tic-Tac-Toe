import { CONFIG } from "../utils/config.js";

export class ServerApi {
  constructor(base = CONFIG.API_BASE) {
    this.base = base.replace(/\/$/, "");
    this.supportsReady = false; // the servlets have no "ready" action yet
  }

  async call(action, params) {
    const query = new URLSearchParams(params).toString();
    const response = await fetch(this.base + "/" + action + "?" + query, { cache: "no-store" });
    const text = (await response.text()).trim();
    return { status: response.status, ok: response.ok, text, json: this.parse(text) };
  }

  parse(text) {
    try {
      return JSON.parse(text);
    } catch (e) {
      return undefined;
    }
  }

  // Reads a yes/no from JSON ({"exists":true}), a bare true/false, or plain text.
  flag(reply, name) {
    const data = reply.json;
    if (data && typeof data === "object" && !Array.isArray(data)) {
      if (name in data) return this.truthy(data[name]);
    }
    if (typeof data === "boolean") return data;
    const text = reply.text.toLowerCase();
    if (/\b(not|no|false|doesn'?t|does not|n\/a)\b/.test(text)) return false;
    return /\b(true|yes|exists?|started|ok)\b/.test(text);
  }

  truthy(value) {
    return value === true || String(value).toLowerCase() === "true";
  }

  async createGame(key) {
    const reply = await this.call("createGame", { key });
    if (!reply.ok) throw new Error("createGame failed (" + reply.status + ")");
    return { ok: true };
  }

  async ready() {
    return {};
  }

  async move(key, tile, y, x) {
    const reply = await this.call("move", { key, tile, y, x });
    if (!reply.ok) throw new Error("move failed (" + reply.status + ")");
    return { ok: true };
  }

  async reset(key) {
    const reply = await this.call("reset", { key });
    if (!reply.ok && reply.status !== 404) throw new Error("reset failed (" + reply.status + ")");
    return { ok: true };
  }

  async check(key) {
    const reply = await this.call("check", { key });
    if (reply.status === 404) return { exists: false, started: false, ready: {} };
    if (!reply.ok) throw new Error("check failed (" + reply.status + ")");

    const data = reply.json;
    if (data && typeof data === "object" && !Array.isArray(data) && ("exists" in data || "started" in data)) {
      const started = this.truthy(data.started);
      return { exists: "exists" in data ? this.truthy(data.exists) : true, started, ready: data.ready || {} };
    }
    // Plain text such as "started", "waiting", "not found"
    const text = reply.text.toLowerCase();
    if (/not\s*(found|exist)|no game|doesn'?t exist|false/.test(text) && !/started/.test(text)) {
      return { exists: false, started: false, ready: {} };
    }
    const started = /\bstarted\b|\bfull\b|\bready\b|2 players/.test(text) && !/not\s*started|waiting/.test(text);
    return { exists: true, started, ready: {} };
  }

  async board(key) {
    const reply = await this.call("board", { key });
    if (!reply.ok) throw new Error("board failed (" + reply.status + ")");

    let data = reply.json;
    if (data && !Array.isArray(data) && Array.isArray(data.board)) data = data.board;
    if (typeof data === "string") data = data.split("");
    if (data === undefined) data = reply.text.replace(/[\s,\[\]"']/g, "").split("");
    if (Array.isArray(data) && data.length === 3 && Array.isArray(data[0])) data = data.flat();

    if (!Array.isArray(data) || data.length !== 9) throw new Error("Unexpected board format: " + reply.text);
    return data.map((cell) => this.tile(cell));
  }

  tile(cell) {
    const value = String(cell == null ? "" : cell).trim().toUpperCase();
    return value === "X" || value === "O" ? value : null;
  }
}
