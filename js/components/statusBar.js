// Black message bar under the scoreboard ("MARIO'S TURN", "STAGE CLEAR!", ...)
class StatusBar {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.container = document.createElement("div");
    this.icon = document.createElement("span");
    this.text = document.createElement("span");
  }

  setAttributes() {
    this.container.id = "status-bar";
    this.container.classList.add("status");
    this.container.setAttribute("role", "status");
    this.container.setAttribute("aria-live", "polite");

    this.icon.classList.add("coin-ico");
    this.icon.replaceChildren(Assets.coin);

    this.text.id = "status-text";
    this.text.textContent = "MARIO'S TURN";
  }

  appendElements() {
    this.container.append(this.icon, this.text);
  }

  setMessage(message) {
    this.text.textContent = message;
  }

  render(target) {
    const parent = document.getElementById(target);
    if (parent) {
      parent.append(this.container);
    } else {
      console.error("Target element not found");
    }
  }
}
