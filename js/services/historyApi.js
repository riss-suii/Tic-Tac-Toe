import { CONFIG } from "../utils/config.js";
import { Helpers } from "../utils/helpers.js";


function toHistory(gameid, moves) {
  const ordered = [...moves].sort((a, b) => String(a.datesave).localeCompare(String(b.datesave)));
  const nameOf = (symbol) => ordered.find((move) => move.symbol === symbol)?.playerName;

  const rounds = [];
  let board = Helpers.emptyBoard();
  let roundMoves = [];
  let ended = false;
  const finishRound = () => {
    if (!roundMoves.length) return;
    const win = Helpers.checkWin(board);
    rounds.push({
      round: rounds.length + 1,
      moves: roundMoves,
      startedAt: roundMoves[0].datesave,
      endedAt: roundMoves[roundMoves.length - 1].datesave,
      draw: !win && Helpers.isFull(board),
      winner: win?.tile || null,
      winnerName: win && nameOf(win.tile),
      winLine: win?.line
    });
  };
  for (const move of ordered) {
    if (ended || board[move.location]) {
      finishRound();
      board = Helpers.emptyBoard();
      roundMoves = [];
      ended = false;
    }
    board[move.location] = move.symbol;
    roundMoves.push(move);
    ended = Boolean(Helpers.checkWin(board)) || Helpers.isFull(board);
  }
  finishRound();

  const players = ["X", "O"]
    .filter(nameOf)
    .map((symbol) => ({
      symbol,
      playerName: nameOf(symbol),
      wins: rounds.filter((round) => round.winner === symbol).length
    }));
  const draws = rounds.filter((round) => round.draw).length;
  return {
    gameid,
    players,
    rounds,
    roundCount: rounds.length,
    draws,
    startedAt: ordered[0].datesave,
    endedAt: ordered[ordered.length - 1].datesave
  };
}

function toSummary(history) {
  const [x, o] = ["X", "O"].map((symbol) => history.players.find((player) => player.symbol === symbol));
  const xWins = x?.wins || 0, oWins = o?.wins || 0;
  const everyRoundFinished = history.rounds.every((round) => round.winner || round.draw);
  const outcome = xWins > oWins ? "X"
    : oWins > xWins ? "O"
    : everyRoundFinished && history.roundCount ? "DRAW"
    : null;
  return {
    gameid: history.gameid,
    nameX: x?.playerName,
    nameO: o?.playerName,
    outcome,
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

  // Press ROLL for this key and round: WAIT until the other player has also
  // pressed, then GO with the shared delay/start time for both animations.
  async rollDice(key, tile, round) {
    const response = await this.request("/dice/roll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, tile, round })
    });
    if (!response.ok) throw new Error("Dice roll sync failed: " + response.status);
    return response.json();
  }

  async signals(key, round) {
    const response = await this.request("/signals/" + encodeURIComponent(key) + "?round=" + round);
    if (!response.ok) throw new Error("Signals failed: " + response.status);
    return response.json();
  }

  signalRematch(key, playerid, round) {
    return this.signal("rematch", key, playerid, round);
  }

  signalLeave(key, playerid, round) {
    return this.signal("leave", key, playerid, round);
  }

  async signal(type, key, playerid, round) {
    const response = await this.request("/signals/" + type + "/" + encodeURIComponent(key), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerid, round })
    });
    if (!response.ok) throw new Error("Signal failed: " + response.status);
    return response.json();
  }

  async list(path) {
    const response = await this.request(path);
    if (response.status === 404) return [];
    if (!response.ok) throw new Error("History failed: " + response.status);
    return (await response.json()).list;
  }

  async playerGames(playerid) {
    const games = await this.list("/players/" + playerid + "/games");
    const histories = await Promise.all(games.map((game) => this.gameHistory(game.gameid)));
    return histories.filter(Boolean).map(toSummary);
  }

  async gameHistory(gameid) {
    const moves = await this.list("/games/" + gameid);
    return moves.length ? toHistory(gameid, moves) : null;
  }
}
