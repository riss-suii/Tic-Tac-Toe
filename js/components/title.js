export class Title {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.container = document.createElement("header");
    this.heading = document.createElement("h1");
    this.superText = document.createElement("span");
    this.marioText = document.createElement("span");
    this.lineBreak = document.createElement("br");
    this.gameText = document.createElement("span");
  }

  setAttributes() {
    this.container.classList.add("masthead");
    this.superText.classList.add("r");
    this.superText.textContent = "Super";
    this.marioText.classList.add("g");
    this.marioText.textContent = "Mario";
    this.gameText.classList.add("p");
    this.gameText.textContent = "Tic-Tac-Toe";
  }

  appendElements() {
    this.heading.append(this.superText, " ", this.marioText, this.lineBreak, this.gameText);
    this.container.append(this.heading);
  }
}
