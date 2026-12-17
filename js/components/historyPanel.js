import { CONFIG } from "../utils/config.js";
import { Helpers } from "../utils/helpers.js";
import { GameBoard } from "./gameboard.js";

const MAX_GAMES = 10;
const REPLAY_MS = 700;

export class HistoryPanel {
  constructor(api) {
    this.api = api;
    this.timer = null;
    this.request = 0;
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.overlay = document.createElement("div");
    this.card = document.createElement("div");
    this.title = document.createElement("h2");
    this.body = document.createElement("div");
    this.actions = document.createElement("div");
    this.backButton = document.createElement("button");
    this.closeButton = document.createElement("button");
  }

  setAttributes() {
    this.overlay.classList.add("modal");
    this.overlay.setAttribute("role", "dialog");
    this.overlay.setAttribute("aria-modal", "true");
    this.card.classList.add("card", "howto");
    this.body.classList.add("history-body");
    this.actions.classList.add("actions");

    this.backButton.type = "button";
    this.backButton.classList.add("btn", "gold");
    this.backButton.textContent = "BACK";
    this.backButton.addEventListener("click", () => this.showList());

    this.closeButton.type = "button";
    this.closeButton.classList.add("btn");
    this.closeButton.textContent = "CLOSE";
    this.closeButton.addEventListener("click", () => this.hide());
  }

  appendElements() {
    this.overlay.append(this.card);
    this.card.append(this.title, this.body, this.actions);
    this.actions.append(this.backButton, this.closeButton);
  }

  render(target) {
    document.getElementById(target).append(this.overlay);
  }

  span(className, text) {
    const el = document.createElement("span");
    el.classList.add(className);
    el.textContent = text;
    return el;
  }

  // A date always gets a line of its own, so it is never split across lines.
  dateLine(label, date) {
    if (!date) return null;
    return this.span("history-date", label + date);
  }

  show() {
    this.overlay.classList.add("show");
    this.showList();
  }

  hide() {
    this.reset();
    this.overlay.classList.remove("show");
  }

  reset() {
    clearInterval(this.timer);
    return ++this.request;
  }

  message(text) {
    const line = document.createElement("p");
    line.textContent = text;
    this.body.replaceChildren(line);
  }

  async showList() {
    const request = this.reset();
    this.title.textContent = "HISTORY";
    this.backButton.hidden = true;
    this.message("LOADING...");

    try {
      const summaries = await this.api.playerGames(CONFIG.PLAYER_IDS.MARIO);
      if (request !== this.request) return;
      if (!summaries.length) return this.message("NO SAVED GAMES YET.");
      const buttons = summaries.slice(-MAX_GAMES).reverse().map((summary) => this.gameButton(summary));
      this.body.replaceChildren(...buttons);
    } catch (error) {
      if (request === this.request) this.message("CANNOT LOAD HISTORY. IS THE WEB SERVICE RUNNING?");
    }
  }

  outcomeText(summary) {
    if (summary.outcome === "X") return (summary.nameX || "X") + " WON THE GAME";
    if (summary.outcome === "O") return (summary.nameO || "O") + " WON THE GAME";
    if (summary.outcome === "DRAW") return "GAME DRAWN";
    return "UNFINISHED";
  }

  stripeClass(summary) {
    if (summary.outcome === "X") return "result-" + (summary.nameX || "").toLowerCase().replace(/[^a-z0-9-]/g, "");
    if (summary.outcome === "O") return "result-" + (summary.nameO || "").toLowerCase().replace(/[^a-z0-9-]/g, "");
    if (summary.outcome === "DRAW") return "result-draw";
    return "";
  }

  gameButton(summary) {
    const nameX = summary.nameX || "X";
    const nameO = summary.nameO || "O";
    const button = document.createElement("button");
    button.type = "button";
    button.classList.add("btn", "history-game");
    const stripe = this.stripeClass(summary);
    if (stripe) button.classList.add(stripe);

    button.append(this.span("history-line", nameX + " VS " + nameO));
    button.append(this.span("history-line", this.outcomeText(summary)));

    const rounds = summary.roundCount || 0;
    if (rounds) {
      button.append(this.span("history-line",
        rounds + (rounds === 1 ? " ROUND" : " ROUNDS") + " · " + nameX + " " + (summary.xWins || 0) +
        " - " + (summary.oWins || 0) + " " + nameO + (summary.draws ? " · " + summary.draws + " DRAW" + (summary.draws === 1 ? "" : "S") : "")));
    }

    const started = this.dateLine("STARTED ", summary.startedAt);
    if (started) button.append(started);
    if (summary.endedAt && summary.endedAt !== summary.startedAt) {
      const ended = this.dateLine("ENDED ", summary.endedAt);
      if (ended) button.append(ended);
    }

    button.addEventListener("click", () => this.openGame(summary.gameid, nameX + " VS " + nameO));
    return button;
  }

  async openGame(gameid, fallbackTitle) {
    const request = this.reset();
    this.title.textContent = fallbackTitle;
    this.backButton.hidden = false;
    this.message("LOADING...");

    try {
      const history = await this.api.gameHistory(gameid);
      if (request !== this.request) return;
      if (!history || !history.rounds || !history.rounds.length) return this.message("NO SAVED MOVES FOR THIS GAME.");
      this.showGame(history);
    } catch (error) {
      if (request === this.request) this.message("CANNOT LOAD THIS GAME. IS THE WEB SERVICE RUNNING?");
    }
  }

  playerName(history, symbol) {
    const player = (history.players || []).find((p) => p.symbol === symbol);
    return player ? player.playerName : symbol;
  }

  roundResult(round) {
    if (round.winnerName) return round.winnerName + " WON";
    if (round.draw) return "DRAW";
    return "UNFINISHED";
  }

  showGame(history) {
    const nameX = this.playerName(history, "X");
    const nameO = this.playerName(history, "O");
    this.title.textContent = nameX + " VS " + nameO;

    const meta = document.createElement("div");
    meta.classList.add("history-meta");
    const started = this.dateLine("STARTED ", history.startedAt);
    if (started) meta.append(started);
    if (history.endedAt && history.endedAt !== history.startedAt) {
      const ended = this.dateLine("ENDED ", history.endedAt);
      if (ended) meta.append(ended);
    }
    const winsOf = (symbol) => {
      const player = (history.players || []).find((p) => p.symbol === symbol);
      return player ? player.wins || 0 : 0;
    };
    meta.append(this.span("history-line",
      history.roundCount + (history.roundCount === 1 ? " ROUND" : " ROUNDS") + " · " + nameX + " " + winsOf("X") +
      " - " + winsOf("O") + " " + nameO + (history.draws ? " · " + history.draws + " DRAW" + (history.draws === 1 ? "" : "S") : "")));
    this.body.replaceChildren(meta, ...history.rounds.map((round) => this.roundSection(history, round)));
  }

  roundSection(history, round) {
    const section = document.createElement("div");
    section.classList.add("history-round");

    const heading = document.createElement("p");
    heading.classList.add("history-round-title");
    heading.textContent = "ROUND " + round.round;
    section.append(heading);

    const started = this.dateLine("STARTED ", round.startedAt);
    if (started) section.append(started);
    if (round.endedAt && round.endedAt !== round.startedAt) {
      const ended = this.dateLine("ENDED ", round.endedAt);
      if (ended) section.append(ended);
    }
    section.append(this.span("history-line", this.roundResult(round)));

    const moves = document.createElement("div");
    moves.classList.add("history-moves");
    (round.moves || []).forEach((move, i) => {
      const row = document.createElement("div");
      row.classList.add("history-move");
      row.append(this.span("history-move-line",
        (i + 1) + ". " + move.playerName + " (" + move.symbol + ") - BLOCK " + (move.location + 1)));
      const date = this.dateLine("", move.datesave);
      if (date) {
        date.classList.add("history-move-date");
        row.append(date);
      }
      moves.append(row);
    });
    section.append(moves);

    const replay = document.createElement("button");
    replay.type = "button";
    replay.classList.add("btn", "gold", "history-replay");
    replay.textContent = "REPLAY ROUND " + round.round;
    replay.addEventListener("click", () => this.replayRound(history, round));
    section.append(replay);

    return section;
  }

  replayRound(history, round) {
    this.reset();
    const nameO = this.playerName(history, "O");
    const vsBot = nameO === Helpers.playerName("O", true);
    this.title.textContent = "ROUND " + round.round;
    this.backButton.hidden = false;

    const replayBoard = new GameBoard("history");
    replayBoard.stage.classList.add("history-stage");
    replayBoard.cells.forEach((cell) => (cell.disabled = true));
    const status = document.createElement("p");
    const date = document.createElement("p");
    date.classList.add("history-date");
    this.body.replaceChildren(replayBoard.stage, status, date);

    const moves = round.moves || [];
    const board = Helpers.emptyBoard();
    let step = 0;
    const next = () => {
      const move = moves[step++];
      board[move.location] = move.symbol;
      replayBoard.sync(board, vsBot);
      status.textContent = "MOVE " + step + "/" + moves.length + ": " + move.playerName;
      date.textContent = move.datesave || "";
      if (step === moves.length) {
        clearInterval(this.timer);
        status.textContent = this.roundResult(round);
        if (round.winLine && round.winLine.length) replayBoard.highlightWin(round.winLine);
      }
    };
    this.timer = setInterval(next, REPLAY_MS);
    if (!moves.length) status.textContent = "NO MOVES IN THIS ROUND.";
  }
}
