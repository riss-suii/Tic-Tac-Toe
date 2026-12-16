import { Title } from "../components/title.js";
import { Helpers } from "../utils/helpers.js";

export class LobbyPage {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
    this.setMode("two-player");
  }

  initializeElements() {
    this.title = new Title();

    this.shell = document.createElement("main");
    this.card = document.createElement("section");

    this.modeLabel = document.createElement("span");
    this.modeRow = document.createElement("div");
    this.twoPlayerButton = document.createElement("button");
    this.botModeButton = document.createElement("button");

    this.twoPlayerGroup = document.createElement("div");
    this.keyLabel = document.createElement("label");
    this.keyRow = document.createElement("div");
    this.keyInput = document.createElement("input");
    this.autoButton = document.createElement("button");
    this.hint = document.createElement("p");
    this.actions = document.createElement("div");
    this.createButton = document.createElement("button");
    this.joinButton = document.createElement("button");
    this.watchButton = document.createElement("button");
    this.message = document.createElement("p");

    this.botGroup = document.createElement("div");
    this.botHint = document.createElement("p");
    this.startBotButton = document.createElement("button");
    this.historyButton = document.createElement("button");
  }

  setAttributes() {
    this.shell.id = "lobby-page";
    this.shell.classList.add("shell");
    this.card.classList.add("lobby-card");

    this.modeLabel.textContent = "CHOOSE A MODE";
    this.modeRow.classList.add("mode-row");

    this.twoPlayerButton.type = "button";
    this.twoPlayerButton.classList.add("btn", "green");
    this.twoPlayerButton.textContent = "2 PLAYER";
    this.twoPlayerButton.addEventListener("click", () => this.setMode("two-player"));

    this.botModeButton.type = "button";
    this.botModeButton.classList.add("btn", "green");
    this.botModeButton.textContent = "VS BOWSER";
    this.botModeButton.addEventListener("click", () => this.setMode("bot"));

    this.twoPlayerGroup.classList.add("group");
    this.botGroup.classList.add("group");

    this.keyLabel.htmlFor = "key-input";
    this.keyLabel.textContent = "GAME KEY";

    this.keyRow.classList.add("key-row");
    this.keyInput.id = "key-input";
    this.keyInput.type = "text";
    this.keyInput.maxLength = 16;
    this.keyInput.placeholder = "E.G. MARIO1";
    this.keyInput.autocomplete = "off";
    this.keyInput.spellcheck = false;
    this.keyInput.addEventListener("input", () => {
      this.keyInput.value = this.keyInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    });

    this.autoButton.type = "button";
    this.autoButton.classList.add("btn", "gold");
    this.autoButton.textContent = "AUTO";
    this.autoButton.title = "Generate a key";
    this.autoButton.addEventListener("click", () => this.setKey(Helpers.generateKey()));

    this.hint.classList.add("hint");
    this.hint.textContent = "CREATE A GAME AND SHARE ITS KEY, OR TYPE THE KEY TO JOIN. USE A SECOND TAB OR WINDOW OF THIS BROWSER FOR PLAYER 2.";

    this.actions.classList.add("controls");
    this.createButton.type = "button";
    this.createButton.classList.add("btn", "green");
    this.createButton.textContent = "CREATE GAME";
    this.joinButton.type = "button";
    this.joinButton.classList.add("btn", "gold");
    this.joinButton.textContent = "JOIN GAME";
    this.watchButton.type = "button";
    this.watchButton.classList.add("btn", "red");
    this.watchButton.textContent = "WATCH GAME";

    this.message.classList.add("lobby-message");
    this.message.setAttribute("role", "alert");

    this.botHint.classList.add("hint");
    this.botHint.textContent = "PRACTICE AGAINST BOWSER, NO KEY NEEDED.";
    this.startBotButton.id = "start-bot-button";
    this.startBotButton.type = "button";
    this.startBotButton.classList.add("btn", "green");
    this.startBotButton.textContent = "START GAME";

    this.historyButton.type = "button";
    this.historyButton.classList.add("btn", "gold");
    this.historyButton.textContent = "HISTORY";
  }

  appendElements() {
    this.shell.append(this.title.container, this.card);
    this.card.append(this.modeLabel, this.modeRow, this.twoPlayerGroup, this.botGroup, this.historyButton);

    this.modeRow.append(this.twoPlayerButton, this.botModeButton);

    this.twoPlayerGroup.append(this.keyLabel, this.keyRow, this.hint, this.actions, this.message);
    this.keyRow.append(this.keyInput, this.autoButton);
    this.actions.append(this.createButton, this.joinButton, this.watchButton);

    this.botGroup.append(this.botHint, this.startBotButton);
  }

  setMode(mode) {
    const isTwoPlayer = mode === "two-player";
    this.twoPlayerGroup.hidden = !isTwoPlayer;
    this.botGroup.hidden = isTwoPlayer;
    this.twoPlayerButton.setAttribute("aria-pressed", String(isTwoPlayer));
    this.botModeButton.setAttribute("aria-pressed", String(!isTwoPlayer));
  }

  getKey() {
    return this.keyInput.value;
 }

  setKey(key) {
    this.keyInput.value = key;
  }

  onCreate(handler) {
    this.createButton.addEventListener("click", () => handler(this.getKey()));
    this.keyInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") handler(this.getKey());
    });
  }

  onJoin(handler) {
    this.joinButton.addEventListener("click", () => handler(this.getKey()));
  }

  onWatch(handler) {
    this.watchButton.addEventListener("click", () => handler(this.getKey()));
  }

  onHistory(handler) {
    this.historyButton.addEventListener("click", handler);
  }

  onStartBot(handler){
    this.startBotButton.addEventListener("click", handler);
  }

  setBusy(busy) {
    [this.createButton, this.joinButton, this.watchButton, this.autoButton].forEach((button) => {
        button.disabled = busy;
    });
  }

  showMessage(text) {
    this.message.textContent = text;
    if (!text) return;
    this.keyInput.classList.remove("nope");
    // Reading offsetWidth forces the browser to restart the shake animation
    void this.keyInput.offsetWidth;
    this.keyInput.classList.add("nope");
  }

  render(target) {
    const parent = document.getElementById(target);
    if (parent) {
        parent.append(this.shell);
    } else {
        console.error("Target element not found");
    }
  }
}
