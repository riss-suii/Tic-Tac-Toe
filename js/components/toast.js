export class Toast {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.container = document.createElement("div");
    this.hideTimer = null;
  }

  setAttributes() {
    this.container.id = "toast";
    this.container.classList.add("toast");
    this.container.setAttribute("role", "status");
    this.container.setAttribute("aria-live", "polite");
  }

  appendElements() {}

  show(message, type = "info") {
    this.container.textContent = message;
    this.container.className = "toast show " + type;
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.container.classList.remove("show"), 2200);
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
