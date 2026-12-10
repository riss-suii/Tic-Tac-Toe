import { CONFIG } from "../utils/config.js";
import { Helpers } from "../utils/helpers.js";

export class DiceRoll {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.timers = [];
    this.spinTimer = null;

    this.overlay = document.createElement("div");
    this.card = document.createElement("div");
    this.title = document.createElement("h2");
    this.row = document.createElement("div");
    this.message = document.createElement("p");
    this.actions = document.createElement("div");
    this.rollButton = document.createElement("button");

    this.players = {};
    ["X", "O"].forEach((tile) => {
      const box = document.createElement("div");
      const icon = document.createElement("span");
      const name = document.createElement("span");
      const die = document.createElement("div");
      const ready = document.createElement("span");
      const pips = [];
      for (let i = 0; i < 9; i++) pips.push(document.createElement("i"));
      this.players[tile] = { box, icon, name, die, ready, pips };
    });
  }

  setAttributes() {
    this.overlay.id = "dice-roll";
    this.overlay.classList.add("modal");
    this.overlay.setAttribute("role", "dialog");
    this.overlay.setAttribute("aria-modal", "true");
    this.overlay.setAttribute("aria-labelledby", "dice-title");

    this.card.classList.add("card");
    this.title.id = "dice-title";
    this.title.textContent = "ROLL FOR FIRST MOVE";
    this.row.classList.add("dice-row");
    this.message.classList.add("dice-message");
    this.message.setAttribute("aria-live", "polite");
    this.actions.classList.add("actions");
    this.rollButton.type = "button";
    this.rollButton.classList.add("btn", "green");
    this.rollButton.textContent = "ROLL!";

    Object.values(this.players).forEach((player) => {
      player.box.classList.add("dice-player");
      player.icon.classList.add("dice-icon");
      player.die.classList.add("die");
      player.ready.classList.add("dice-ready");
    });
  }

  appendElements() {
    this.overlay.append(this.card);
    this.card.append(this.title, this.row, this.message, this.actions);
    this.actions.append(this.rollButton);

    Object.values(this.players).forEach((player) => {
      this.row.append(player.box);
      player.box.append(player.icon, player.name, player.die, player.ready);
      player.die.append(...player.pips);
    });
  }

  // Which pips to light for each face, on a 3x3 grid (0-8, left to right, top to bottom)
  static get FACES() {
    return {
      1: [4],
      2: [0, 8],
      3: [0, 4, 8],
      4: [0, 2, 6, 8],
      5: [0, 2, 4, 6, 8],
      6: [0, 2, 3, 5, 6, 8]
    };
  }

  setFace(tile, face) {
    const on = DiceRoll.FACES[face];
    this.players[tile].pips.forEach((pip, i) => pip.classList.toggle("on", on.includes(i)));
    this.players[tile].die.setAttribute("aria-label", "Rolled " + face);
  }

  setSpinning(spinning) {
    Object.values(this.players).forEach((player) => player.die.classList.toggle("spinning", spinning));
    clearInterval(this.spinTimer);
    if (spinning) {
      // While spinning, flash random faces; the real result appears when it settles
      this.spinTimer = setInterval(() => {
        this.setFace("X", 1 + Math.floor(Math.random() * 6));
        this.setFace("O", 1 + Math.floor(Math.random() * 6));
      }, 90);
    }
  }

  // Keep every timer so hide() can cancel the whole animation
  later(ms, action) {
    this.timers.push(setTimeout(action, ms));
  }

  labelPlayers(vsBot, me) {
    ["X", "O"].forEach((tile) => {
      const player = this.players[tile];
      const name = Helpers.playerName(tile, vsBot) + (tile === me ? " (YOU)" : "");
      player.icon.replaceChildren(Helpers.tokenFor(tile, vsBot));
      player.name.textContent = name;
      player.die.classList.remove("winner");
    });
  }

  prepare({ vsBot, me, onPress }) {
    this.hide();
    this.overlay.classList.add("show");
    this.labelPlayers(vsBot, me);

    Object.values(this.players).forEach((player) => {
      player.pips.forEach((pip) => pip.classList.remove("on"));
      player.die.classList.add("blank");
      player.die.setAttribute("aria-label", "Not rolled yet");
    });
    this.setReady("X", false);
    this.setReady("O", false);
    this.message.textContent = "BOTH PLAYERS PRESS ROLL TO START!";
    this.rollButton.hidden = false;
    this.rollButton.disabled = false;
    this.rollButton.onclick = () => {
      if (this.rollButton.disabled) return;
      this.rollButton.disabled = true;
      if (onPress) onPress();
    };
    this.rollButton.focus();
  }

  setMessage(text) {
    this.message.textContent = text;
  }

  setReady(tile, isReady) {
    const badge = this.players[tile].ready;
    badge.hidden = false;
    badge.textContent = isReady ? "READY!" : "WAITING...";
    badge.classList.toggle("on", Boolean(isReady));
  }

  setButtonEnabled(enabled) {
    this.rollButton.disabled = !enabled;
  }

  play({ dice, vsBot, me, onSpin, onSettle, onDone }) {
    this.hide();
    this.overlay.classList.add("show");
    this.labelPlayers(vsBot, me);
    this.rollButton.hidden = true;
    Object.values(this.players).forEach((player) => {
      player.die.classList.remove("blank");
      player.ready.hidden = true;
    });

    // Schedule every roll: each one spins, then settles on its faces.
    // Ties roll again; the last roll shows who goes first.
    dice.attempts.forEach((attempt, i) => {
      const start = i * CONFIG.DICE_STEP_MS;
      const last = i === dice.attempts.length - 1;

      this.later(start, () => {
        this.message.textContent = i === 0 ? "ROLLING..." : "TIE! ROLLING AGAIN...";
        this.players.X.die.classList.remove("winner");
        this.players.O.die.classList.remove("winner");
        this.setSpinning(true);
        if (onSpin) onSpin();
      });

      this.later(start + CONFIG.DICE_SPIN_MS, () => {
        this.setSpinning(false);
        this.setFace("X", attempt.x);
        this.setFace("O", attempt.o);
        if (onSettle) onSettle();

        if (last) {
          this.players[dice.first].die.classList.add("winner");
          this.message.textContent = Helpers.playerName(dice.first, vsBot) + " GOES FIRST!";
          if (onDone) onDone();
        } else {
          this.message.textContent = "IT'S A TIE!";
        }
      });
    });
  }

  hide() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    clearInterval(this.spinTimer);
    this.overlay.classList.remove("show");
  }

  render(target) {
    const parent = document.getElementById(target);
    if (parent) {
      parent.append(this.overlay);
    } else {
      console.error("Target element not found");
    }
  }
}
