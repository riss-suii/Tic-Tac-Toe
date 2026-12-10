export class Modal {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.overlay = document.createElement("div");
    this.card = document.createElement("div");
    this.icon = document.createElement("div");
    this.title = document.createElement("h2");
    this.text = document.createElement("p");
    this.code = document.createElement("div");
    this.details = document.createElement("div");
    this.actions = document.createElement("div");
  }

  setAttributes() {
    this.overlay.id = "popup";
    this.overlay.classList.add("modal");
    this.overlay.setAttribute("role", "dialog");
    this.overlay.setAttribute("aria-modal", "true");
    this.overlay.setAttribute("aria-labelledby", "popup-title");

    this.card.classList.add("card");
    this.icon.classList.add("big");

    this.title.id = "popup-title";
    this.code.classList.add("code");
    this.details.classList.add("details");
    this.actions.classList.add("actions");
  }

  appendElements() {
    this.overlay.append(this.card);
    this.card.append(this.icon, this.title, this.text, this.code, this.details, this.actions);
  }

  show({ title, text = "", icon = null, code = "", details = [], tone = "", buttons = [] }) {
    this.title.textContent = title;
    this.title.className = tone;
    this.text.textContent = text;
    this.text.hidden = !text;
    if (icon) this.icon.replaceChildren(icon);
    else this.icon.replaceChildren();
    this.icon.hidden = !icon;
    this.code.textContent = code;
    this.code.hidden = !code;
    this.details.replaceChildren(
      ...details.map((line) => {
        const row = document.createElement("p");
        row.textContent = line;
        return row;
      })
    );
    this.details.hidden = !details.length;

    this.actions.replaceChildren();
    buttons.forEach((config) => {
      const button = document.createElement("button");
      button.type = "button";
      button.classList.add("btn");
      if (config.kind) button.classList.add(config.kind);
      button.textContent = config.label;
      button.addEventListener("click", () => config.handler(button));
      this.actions.append(button);
    });

    this.overlay.classList.add("show");
    const first = this.actions.querySelector("button");
    if (first) first.focus();
  }

  hide() {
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
