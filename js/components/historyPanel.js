import { CONFIG } from "../utils/config.js";
import { Helpers } from "../utils/helpers.js";

const MAX_GAMES = 10;
const REPLAY_MS = 700;

// Popup listing the saved games. Choosing one replays it move by move.
export class HistoryPanel {
  constructor(api) {
    this.api = api;
    this.timer = null;
    this.request = 0; // ignores replies that arrive after the view changed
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
      // Mario plays in every game, so his games are all the games
      const ids = await this.api.playerGames(CONFIG.PLAYER_IDS.MARIO);
      const games = await Promise.all(
        ids.slice(-MAX_GAMES).reverse().map(({ gameid }) => this.api.gameMoves(gameid))
      );
      if (request !== this.request) return;
      if (!games.length) return this.message("NO SAVED GAMES YET.");
      this.body.replaceChildren(...games.filter((moves) => moves.length).map((moves) => this.gameButton(moves)));
    } catch (error) {
      if (request === this.request) this.message("CANNOT LOAD HISTORY. IS THE WEB SERVICE RUNNING?");
    }
  }

  describe(moves) {
    const board = Helpers.emptyBoard();
    const names = { X: "MARIO", O: "LUIGI" };
    moves.forEach((move) => {
      board[move.location] = move.symbol;
      names[move.symbol] = move.playerName;
    });
    const win = Helpers.checkWin(board);
    let result = "UNFINISHED";
    if (win) result = names[win.tile] + " WON";
    else if (Helpers.isFull(board)) result = "DRAW";
    return { title: names.X + " VS " + names.O, result };
  }

  gameButton(moves) {
    const { title, result } = this.describe(moves);
    const button = document.createElement("button");
    button.type = "button";
    button.classList.add("btn", "green", "history-game");
    button.textContent = title + " - " + result + " - " + moves[0].datesave.slice(0, 16);
    button.addEventListener("click", () => this.replay(moves));
    return button;
  }

  replay(moves) {
    this.reset();
    const { title, result } = this.describe(moves);
    this.title.textContent = title;
    this.backButton.hidden = false;

    const grid = document.createElement("div");
    grid.classList.add("history-board");
    const cells = Array.from({ length: 9 }, () => document.createElement("span"));
    grid.append(...cells);
    const status = document.createElement("p");
    this.body.replaceChildren(grid, status);

    let step = 0;
    const next = () => {
      const move = moves[step++];
      cells[move.location].textContent = move.symbol;
      status.textContent = "MOVE " + step + "/" + moves.length + ": " + move.playerName;
      if (step === moves.length) {
        clearInterval(this.timer);
        status.textContent = result;
      }
    };
    this.timer = setInterval(next, REPLAY_MS);
  }
}
