import { Assets } from "../utils/assets.js";

export class HelpBlock {
  constructor(audio) {
    this.audio = audio;
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
    this.bindEvents();
  }

  static get STEPS() {
    return [
      {
        title: "START A GAME",
        lines: [
          { term: "2 PLAYER", text: "Create a game and share the key. The other player joins with it, in a second tab or window." },
          { term: "VS BOWSER", text: "Tap START GAME." },
          { term: "WATCH", text: "Spectate a game with its key." }
        ]
      },
      {
        title: "GOAL",
        lines: [
          { text: "Hit the ? blocks to claim them." },
          { text: "Get 3 in a row, across, down or diagonal, to clear the stage." }
        ]
      },
      {
        title: "WHO GOES FIRST",
        lines: [
          { text: "Both players press ROLL. When both are ready, the dice tumble." },
          { text: "The higher number goes first. A tie rolls again." },
        ]
      },
      {
        title: "TAKE TURNS",
        lines: [
          { text: "On your turn, tap an empty ? block." },
          { text: "A block that was hit can't be used again." }
        ]
      },
      {
        title: "FINISHING",
        lines: [
          { term: "DRAW", text: "All 9 blocks are full and nobody has a line." },
          { term: "PLAY AGAIN", text: "Starts a rematch." },
          { term: "EXIT GAME", text: "Ends the game for both players." }
        ]
      }
    ];
  }

  initializeElements() {
    this.opener = null;

    this.button = document.createElement("button");
    this.blockImage = document.createElement("span");
    this.caption = document.createElement("span");

    this.overlay = document.createElement("div");
    this.card = document.createElement("div");
    this.title = document.createElement("h2");
    this.list = document.createElement("ol");
    this.actions = document.createElement("div");
    this.closeButton = document.createElement("button");
  }

  setAttributes() {
    this.button.id = "help-block";
    this.button.type = "button";
    this.button.classList.add("help-block");
    this.button.setAttribute("aria-label", "How to play");
    this.button.setAttribute("aria-haspopup", "dialog");
    this.button.title = "How to play";
    this.blockImage.classList.add("help-img");
    this.blockImage.replaceChildren(Assets.question);
    this.caption.classList.add("help-caption");
    this.caption.textContent = "HOW TO PLAY";

    this.overlay.id = "howto-popup";
    this.overlay.classList.add("modal", "howto-modal");
    this.overlay.setAttribute("role", "dialog");
    this.overlay.setAttribute("aria-modal", "true");
    this.overlay.setAttribute("aria-labelledby", "howto-title");

    this.card.classList.add("card", "howto");
    this.title.id = "howto-title";
    this.title.textContent = "HOW TO PLAY";
    this.list.classList.add("howto-list");
    this.actions.classList.add("actions");

    this.closeButton.type = "button";
    this.closeButton.classList.add("btn", "green");
    this.closeButton.textContent = "GOT IT!";

    HelpBlock.STEPS.forEach((step, i) => this.list.append(this.buildStep(step, i)));
  }

  buildStep({ title, lines, chips }, index) {
    const item = document.createElement("li");
    const head = document.createElement("div");
    const number = document.createElement("span");
    const heading = document.createElement("strong");

    item.classList.add("howto-step");
    head.classList.add("howto-head");
    number.classList.add("howto-num");
    number.textContent = index + 1;
    heading.textContent = title;
    head.append(number, heading);
    item.append(head);

    if (lines) {
      const list = document.createElement("ul");
      list.classList.add("howto-lines");
      lines.forEach(({ term, text }) => {
        const line = document.createElement("li");
        if (term) {
          const label = document.createElement("b");
          label.textContent = term;
          line.append(label, " ");
        }
        line.append(text);
        list.append(line);
      });
      item.append(list);
    }

    if (chips) {
      const row = document.createElement("div");
      row.classList.add("howto-chips");
      chips.forEach(({ icon, label }) => {
        const chip = document.createElement("span");
        const picture = document.createElement("span");
        picture.classList.add("chip-icon");
        picture.replaceChildren(Assets[icon]);
        chip.classList.add("howto-chip");
        chip.append(picture, label);
        row.append(chip);
      });
      item.append(row);
    }
    return item;
  }

  appendElements() {
    this.button.append(this.blockImage, this.caption);
    this.overlay.append(this.card);
    this.card.append(this.title, this.list, this.actions);
    this.actions.append(this.closeButton);
  }

  bindEvents() {
    this.button.addEventListener("click", () => this.hit());
    this.closeButton.addEventListener("click", () => this.close());
    this.overlay.addEventListener("click", (event) => {
      if (event.target === this.overlay) this.close();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.isOpen()) this.close();
    });
  }

  isOpen() {
    return this.overlay.classList.contains("show");
  }

  hit() {
    if (this.isOpen()) return;
    if (this.audio) {
      this.audio.unlock();
      this.audio.bump();
      setTimeout(() => this.audio.coin(), 90);
    }

    const coin = document.createElement("span");
    coin.classList.add("coin");
    coin.replaceChildren(Assets.coin);
    this.button.append(coin);
    setTimeout(() => coin.remove(), 800);

    this.button.classList.remove("hit");
    void this.button.offsetWidth;
    this.button.classList.add("hit");

    setTimeout(() => this.open(), 260);
  }

  open() {
    this.opener = document.activeElement;
    this.overlay.classList.add("show");
    this.list.scrollTop = 0;
    this.closeButton.focus();
  }

  close() {
    this.overlay.classList.remove("show");
    this.button.classList.remove("hit");
    if (this.opener && this.opener.focus) this.opener.focus();
  }

  render(target) {
    const parent = document.getElementById(target);
    if (parent) {
      parent.append(this.button, this.overlay);
    } else {
      console.error("Target element not found");
    }
  }
}
