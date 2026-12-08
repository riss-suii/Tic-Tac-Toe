class Controls {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.container = document.createElement("div");
    this.exitButton = document.createElement("button");
    this.muteButton = document.createElement("button");
  }

  setAttributes() {
    this.container.id = "controls-bar";
    this.container.classList.add("controls");

    this.exitButton.id = "exit-button";
    this.exitButton.type = "button";
    this.exitButton.classList.add("btn");
    this.exitButton.textContent = "EXIT GAME";

    this.muteButton.id = "mute-button";
    this.muteButton.type = "button";
    this.muteButton.classList.add("btn", "gold");
    this.muteButton.setAttribute("aria-pressed", "false");
    this.muteButton.textContent = "SOUND: ON";
  }

  appendElements() {
    this.container.append(this.exitButton, this.muteButton);
  }

  onExit(handler) {
    this.exitButton.addEventListener("click", handler);
  }

  onMute(handler) {
    this.muteButton.addEventListener("click", handler);
  }

  // Spectators "leave", players "exit"
  setRole(role) {
    this.exitButton.textContent = role === "spectator" ? "LEAVE" : "EXIT GAME";
  }

  setMuted(muted) {
    this.muteButton.textContent = muted ? "SOUND: OFF" : "SOUND: ON";
    this.muteButton.setAttribute("aria-pressed", String(muted));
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
