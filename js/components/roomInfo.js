class RoomInfo {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }
  initializeElements () {
    this.container = document.createElement("div");
    this.keyLabel = document.createElement("span");
    this.roleLabel = document.createElement("span");
  }

  setAttributes() {
    this.container.id = "room-info";
    this.container.classList.add("room");

    this.keyLabel.classList.add("room-item", "room-key");
    this.roleLabel.classList.add("room-item");
  }

  appendElements() {
    this.container.append(this.keyLabel, this.roleLabel);
  }

  update({key, role, vsBot}) {
    const roles = {
      host: "YOU: MARIO (P1)",
      guest: "YOU: LUIGI (P2)",
      spectator: "SPECTATING",
      solo: "YOU: MARIO"
    };
    this.keyLabel.textContent = vsBot ? "PRACTICE" : "KEY: " + key;
    this.roleLabel.textContent = roles[role] || "";
  }

  render(target) {
    const parent = document.getElementById(target);
    if(parent) {
        parent.append(this.container);
    } else {
        console.error("Target element not found");
    }
  }
}