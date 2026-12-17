import { CONFIG } from "../utils/config.js";

export class HistoryApi {
  constructor(base = HistoryApi.defaultBase()) {
    this.base = base.replace(/\/$/, "");
  }

  static defaultBase() {
    if (CONFIG.HISTORY_URL) return CONFIG.HISTORY_URL;
    if (window.location.pathname.split("/")[1] === "tictactoeserver") return CONFIG.HISTORY_PATH;
    const { protocol, hostname } = window.location;
    return protocol + "//" + (hostname || "localhost") + ":" + CONFIG.SERVER_PORT + CONFIG.HISTORY_PATH;
  }

  request(path, options = {}) {
    return fetch(this.base + path, {
      cache: "no-store",
      signal: AbortSignal.timeout(CONFIG.REQUEST_TIMEOUT_MS),
      ...options
    });
  }

  async saveMove(move) {
    const response = await this.request("/games/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(move)
    });
    if (!response.ok) throw new Error("Save failed: " + response.status);
  }

  async list(path) {
    const response = await this.request(path);
    if (response.status === 404) return [];
    if (!response.ok) throw new Error("History failed: " + response.status);
    return (await response.json()).list;
  }

  playerGames(playerid) {
    return this.list("/players/" + playerid + "/games");
  }

  async gameHistory(gameid) {
    const response = await this.request("/games/" + gameid);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("History failed: " + response.status);
    return response.json();
  }
}
