import { Assets } from "../utils/assets.js";
import { Helpers } from "../utils/helpers.js";

export class GameBoard {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.cellHandler = null;
    this.shown = Array(9).fill(null);

    this.stage = document.createElement("section");

    this.pipeLeft = document.createElement("div");
    this.pipeLeftLip = document.createElement("div");
    this.pipeLeftBody = document.createElement("div");
    this.pipeRight = document.createElement("div");
    this.pipeRightLip = document.createElement("div");
    this.pipeRightBody = document.createElement("div");

    this.frame = document.createElement("div");
    this.grid = document.createElement("div");

    this.cells = [];
    this.blocks = [];
    this.tokens = [];
    for (let i = 0; i < 9; i++) {
      this.cells.push(document.createElement("button"));
      this.blocks.push(document.createElement("span"));
      this.tokens.push(document.createElement("span"));
    }
  }

  setAttributes() {
    this.stage.id = "gameboard-stage";
    this.stage.classList.add("stage");
    this.stage.setAttribute("aria-label", "Game board");

    [this.pipeLeft, this.pipeRight].forEach((pipe) => {
      pipe.classList.add("pipe");
      pipe.setAttribute("aria-hidden", "true");
    });
    [this.pipeLeftLip, this.pipeRightLip].forEach((lip) => lip.classList.add("lip"));
    [this.pipeLeftBody, this.pipeRightBody].forEach((body) => body.classList.add("body"));

    this.frame.classList.add("frame");
    this.grid.id = "gameboard-grid";
    this.grid.classList.add("gameboard");
    this.grid.setAttribute("role", "grid");

    this.cells.forEach((cell, i) => {
      cell.classList.add("cell");
      cell.type = "button";
      cell.dataset.index = i;
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", "Block " + (i + 1) + ", empty");
      cell.addEventListener("click", () => {
        if (this.cellHandler) this.cellHandler(i);
      });

      this.blocks[i].classList.add("blk");
      this.blocks[i].replaceChildren(Assets.question);
      this.tokens[i].classList.add("tok");
    });
  }

  appendElements() {
    this.stage.append(this.pipeLeft, this.frame, this.pipeRight);

    this.pipeLeft.append(this.pipeLeftLip, this.pipeLeftBody);
    this.pipeRight.append(this.pipeRightLip, this.pipeRightBody);

    this.frame.append(this.grid);
    this.cells.forEach((cell, i) => {
      this.grid.append(cell);
      cell.append(this.blocks[i], this.tokens[i]);
    });
  }

  onCellClick(handler) {
    this.cellHandler = handler;
  }

  // Only update cells that changed, so existing tokens don't replay their animation
  sync(gameboard, vsBot = false) {
    gameboard.forEach((tile, i) => {
      if (this.shown[i] === tile) return;
      this.shown[i] = tile;
      if (tile) this.placeToken(i, tile, vsBot);
      else this.clearCell(i);
    });
  }

  placeToken(index, tile, vsBot) {
    const cell = this.cells[index];
    cell.classList.add("bump");
    this.popCoin(index);

    setTimeout(() => {
      // Skip if the cell changed again (e.g. a new round) during the bump animation
      if (this.shown[index] !== tile) return;
      cell.classList.add("used");
      this.blocks[index].replaceChildren(Assets.usedBlock);
      this.tokens[index].replaceChildren(Helpers.tokenFor(tile, vsBot));
      cell.setAttribute("aria-label", "Block " + (index + 1) + ", " + Helpers.playerName(tile, vsBot));
    }, 160);
  }

  clearCell(index) {
    const cell = this.cells[index];
    cell.classList.remove("used", "bump", "win");
    cell.setAttribute("aria-label", "Block " + (index + 1) + ", empty");
    this.blocks[index].replaceChildren(Assets.question);
    this.tokens[index].replaceChildren();
    cell.querySelectorAll(".coin").forEach((coin) => coin.remove());
  }

  popCoin(index) {
    const coin = document.createElement("span");
    coin.classList.add("coin");
    coin.replaceChildren(Assets.coin);
    this.cells[index].append(coin);
    setTimeout(() => coin.remove(), 800);
  }

  highlightWin(line) {
    line.forEach((i) => this.cells[i].classList.add("win"));
  }

  clearHighlights() {
    this.cells.forEach((cell) => cell.classList.remove("win"));
  }

  setLocked(locked) {
    this.stage.classList.toggle("locked", locked);
    this.cells.forEach((cell) => cell.setAttribute("aria-disabled", String(locked)));
  }

  shake(index) {
    const cell = this.cells[index];
    cell.classList.remove("nope");
    // Reading offsetWidth forces the browser to restart the shake animation
    void cell.offsetWidth;
    cell.classList.add("nope");
    setTimeout(() => cell.classList.remove("nope"), 400);
  }

  render(target) {
    const parent = document.getElementById(target);
    if (parent) {
      parent.append(this.stage);
    } else {
      console.error("Target element not found");
    }
  }
}
