import { gameKeyFor, localPlayerId } from "../services/recorder.js";
import { Helpers } from "../utils/helpers.js";
import { GameBoard } from "./gameboard.js";

const REPLAY_MS = 2000;

export class HistoryPanel {
  constructor(api) {
    this.api = api;
    this.timer = null;
    this.request = 0;
    this.view = "list";
    this.exitHandler = null;
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.shell = document.createElement("main");
    this.card = document.createElement("section");
    this.title = document.createElement("h2");
    this.body = document.createElement("div");
    this.actions = document.createElement("div");
    this.backButton = document.createElement("button");
    this.closeButton = document.createElement("button");

    this.replayOverlay = document.createElement("div");
    this.replayCard = document.createElement("div");
    this.replayTitle = document.createElement("h2");
    this.replayBody = document.createElement("div");
    this.replayActions = document.createElement("div");
    this.replayBackButton = document.createElement("button");
  }

  setAttributes() {
    this.shell.id = "history-page";
    this.shell.classList.add("shell", "history-shell");
    this.shell.hidden = true;
    this.card.classList.add("card", "howto", "history-card");
    this.body.classList.add("history-body");
    this.actions.classList.add("actions");

    this.backButton.type = "button";
    this.backButton.classList.add("btn", "gold");
    this.backButton.textContent = "BACK";
    this.backButton.addEventListener("click", () => this.goBack());

    this.closeButton.type = "button";
    this.closeButton.classList.add("btn");
    this.closeButton.textContent = "CLOSE";
    this.closeButton.addEventListener("click", () => this.close());

    this.replayOverlay.classList.add("modal", "replay-modal");
    this.replayOverlay.setAttribute("role", "dialog");
    this.replayOverlay.setAttribute("aria-modal", "true");
    this.replayCard.classList.add("card", "howto", "replay-card");
    this.replayBody.classList.add("history-body", "replay-body");
    this.replayActions.classList.add("actions");

    this.replayBackButton.type = "button";
    this.replayBackButton.classList.add("btn", "gold");
    this.replayBackButton.textContent = "BACK";
    this.replayBackButton.addEventListener("click", () => this.closeReplay());
  }

  appendElements() {
    this.shell.append(this.card, this.replayOverlay);
    this.card.append(this.title, this.body, this.actions);
    this.actions.append(this.backButton, this.closeButton);
    this.replayOverlay.append(this.replayCard);
    this.replayCard.append(this.replayTitle, this.replayBody, this.replayActions);
    this.replayActions.append(this.replayBackButton);
  }

  render(target) {
    const parent = document.getElementById(target);
    if (parent) parent.append(this.shell);
  }

  onExit(handler) {
    this.exitHandler = handler;
  }

  span(className, text) {
    const el = document.createElement("span");
    el.classList.add(className);
    el.textContent = text;
    return el;
  }

  dateLine(label, date) {
    if (!date) return null;
    return this.span("history-date", label + date);
  }

  show() {
    this.shell.hidden = false;
    this.showList();
  }

  setVisible(visible) {
    if (visible) this.shell.hidden = false;
    else if (!this.shell.hidden) this.hide();
  }

  hide() {
    this.reset();
    this.closeReplay();
    this.shell.hidden = true;
    this.view = "list";
  }

  close() {
    this.hide();
    if (this.exitHandler) this.exitHandler();
  }

  goBack() {
    if (this.view === "game") return this.showList();
    this.close();
  }

  reset() {
    clearInterval(this.timer);
    this.timer = null;
    return ++this.request;
  }

  message(text) {
    const line = document.createElement("p");
    line.textContent = text;
    this.body.replaceChildren(line);
  }

  async showList() {
    const request = this.reset();
    this.view = "list";
    this.title.textContent = "HISTORY";
    this.backButton.hidden = true;
    this.message("LOADING...");

    try {
      const summaries = await this.api.playerGames(localPlayerId());
      if (request !== this.request) return;
      if (!summaries.length) return this.message("NO SAVED GAMES YET.");
      const buttons = summaries.reverse().map((summary) => this.gameButton(summary));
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
    const gameKey = gameKeyFor(summary.gameid);
    if (gameKey) button.append(this.span("history-line", "GAME KEY: " + gameKey));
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
    this.view = "game";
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
    const gameKey = gameKeyFor(history.gameid);
    if (gameKey) meta.append(this.span("history-line", "GAME KEY: " + gameKey));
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
    this.replayTitle.textContent = "ROUND " + round.round + " REPLAY";

    const replayBoard = new GameBoard("history");
    replayBoard.stage.classList.add("history-stage");
    replayBoard.cells.forEach((cell) => (cell.disabled = true));
    const status = document.createElement("p");
    status.classList.add("replay-status");
    status.setAttribute("aria-live", "polite");
    this.replayBody.replaceChildren(replayBoard.stage, status);
    this.replayOverlay.classList.add("show");

    const moves = round.moves || [];
    if (!moves.length) {
      status.textContent = "NO MOVES IN THIS ROUND.";
      return;
    }

    status.replaceChildren(this.span("history-line", "MOVE 0/" + moves.length));

    const board = Helpers.emptyBoard();
    let step = 0;
    this.timer = setInterval(() => {
      const move = moves[step++];
      board[move.location] = move.symbol;
      replayBoard.sync(board, vsBot);
      status.replaceChildren(...this.moveLines(move, step, moves.length));
      if (step === moves.length) {
        clearInterval(this.timer);
        this.timer = null;
        status.append(this.span("history-line", this.roundResult(round)));
        if (round.winLine && round.winLine.length) replayBoard.highlightWin(round.winLine);
      }
    }, REPLAY_MS);
  }

  moveLines(move, number, total) {
    const lines = [
      this.span("history-line", "MOVE " + number + "/" + total),
      this.span("history-line", move.playerName + " (" + move.symbol + ") - BLOCK " + (move.location + 1))
    ];
    const date = this.dateLine("", move.datesave);
    if (date) lines.push(date);
    return lines;
  }

  closeReplay() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.replayOverlay.classList.remove("show");
    this.replayBody.replaceChildren();
  }
}
