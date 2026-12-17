import { CONFIG } from "../utils/config.js";
import { Helpers } from "../utils/helpers.js";

const MAX_GAMES = 10;

function toHistory(gameid, moves) {
  const board = Helpers.emptyBoard();
  moves.forEach((move) => (board[move.location] = move.symbol));
  const win = Helpers.checkWin(board);
  const draw = !win && Helpers.isFull(board);
  const nameOf = (symbol) => moves.find((move) => move.symbol === symbol)?.playerName;
  const players = ["X", "O"]
    .filter(nameOf)
    .map((symbol) => ({ symbol, playerName: nameOf(symbol), wins: win?.tile === symbol ? 1 : 0 }));
  const startedAt = moves[0].datesave;
  const endedAt = moves[moves.length - 1].datesave;
  const round = { round: 1, moves, startedAt, endedAt, draw, winnerName: win && nameOf(win.tile), winLine: win?.line };
  return { gameid, players, rounds: [round], roundCount: 1, draws: draw ? 1 : 0, startedAt, endedAt };
}

function toSummary(history) {
  const [x, o] = ["X", "O"].map((symbol) => history.players.find((player) => player.symbol === symbol));
  const winner = history.players.find((player) => player.wins);
  return {
    gameid: history.gameid,
    nameX: x?.playerName,
    nameO: o?.playerName,
    outcome: winner ? winner.symbol : history.draws ? "DRAW" : null,
    roundCount: history.roundCount,
    xWins: x?.wins,
    oWins: o?.wins,
    draws: history.draws,
    startedAt: history.startedAt,
    endedAt: history.endedAt
  };
}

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

  async playerGames(playerid) {
    const games = await this.list("/players/" + playerid + "/games");
    const histories = await Promise.all(games.slice(-MAX_GAMES).map((game) => this.gameHistory(game.gameid)));
    return histories.filter(Boolean).map(toSummary);
  }

  async gameHistory(gameid) {
    const moves = await this.list("/games/" + gameid);
    return moves.length ? toHistory(gameid, moves) : null;
  }
}
