import { Assets } from "../utils/assets.js";
import { Helpers } from "../utils/helpers.js";

export class Scoreboard {
 constructor() {
   this.initializeElements();
   this.setAttributes();
   this.appendElements();
 }

 initializeElements() {
   this.container = document.createElement("section");

   this.panelX = document.createElement("div");
   this.panelD = document.createElement("div");
   this.panelO = document.createElement("div");

   this.iconX = document.createElement("span");
   this.iconD = document.createElement("span");
   this.iconO = document.createElement("span");

   this.labelX = document.createElement("span");
   this.labelD = document.createElement("span");
   this.labelO = document.createElement("span");

   this.tagX = document.createElement("span");
   this.tagO = document.createElement("span");

   this.scoreX = document.createElement("b");
   this.scoreD = document.createElement("b");
   this.scoreO = document.createElement("b");

   this.lossX = document.createElement("small");
   this.lossO = document.createElement("small");
 }

 setAttributes() {
   this.container.id = "hud-scoreboard";
   this.container.classList.add("hud");
   this.container.setAttribute("aria-label", "Scoreboard");

   this.panelX.id = "panel-mario";
   this.panelD.id = "panel-draws";
   this.panelO.id = "panel-luigi";
   [this.panelX, this.panelD, this.panelO].forEach((panel) => panel.classList.add("panel"));

   this.iconX.classList.add("icon");
   this.iconX.replaceChildren(Assets.mario);
   this.iconD.classList.add("icon", "coin-icon");
   this.iconD.replaceChildren(Assets.mushroom);
   this.iconO.classList.add("icon");
   this.iconO.replaceChildren(Assets.luigi);

   this.labelX.textContent = "MARIO";
   this.labelD.textContent = "DRAWS";
   this.labelO.textContent = "LUIGI";

   this.tagX.classList.add("tag");
   this.tagO.classList.add("tag");
  }

  appendElements() {
    this.container.append(this.panelX, this.panelD, this.panelO);

    this.panelX.append(this.tagX, this.iconX, this.labelX, this.scoreX, this.lossX);
    this.panelD.append(this.iconD, this.labelD, this.scoreD);
    this.panelO.append(this.tagO, this.iconO, this.labelO, this.scoreO, this.lossO);
  }

  update({ scores, turn, me, vsBot = false }) {
    this.iconO.replaceChildren(Helpers.tokenFor("O", vsBot));
    this.labelO.textContent = Helpers.playerName("O", vsBot);
    this.scoreX.textContent = scores.X;
    this.scoreD.textContent = scores.D;
    this.scoreO.textContent = scores.O;
    this.lossX.textContent = "LOSSES " + scores.O;
    this.lossO.textContent = "LOSSES " + scores.X;

    this.tagX.textContent = me === "X" ? "YOU" : "";
    this.tagO.textContent = me === "O" ? "YOU" : "";

    this.panelX.classList.toggle("active", turn === "X");
    this.panelO.classList.toggle("active", turn === "O");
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
