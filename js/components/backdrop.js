import { Assets } from "../utils/assets.js";

export class Backdrop {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.world = document.createElement("div");
    this.clouds = [
      document.createElement("div"),
      document.createElement("div"),
      document.createElement("div")
    ];
    this.hills = [
      document.createElement("div"),
      document.createElement("div"),
      document.createElement("div")
    ];
    this.bushes = [
      document.createElement("div"),
      document.createElement("div")
    ];
    this.ground = document.createElement("div");
    // A few pipes standing in the scenery (decoration only)
    this.pipes = [0, 1, 2].map(() => {
      const pipe = document.createElement("span");
      pipe.append(document.createElement("span"), document.createElement("span"));
      return pipe;
    });

    this.plants = [document.createElement("span"), document.createElement("span")];
    this.mushrooms = [document.createElement("span"), document.createElement("span")];
  }

  setAttributes() {
    this.world.id = "world-backdrop";
    this.world.classList.add("world");
    this.world.setAttribute("aria-hidden", "true");

    this.clouds.forEach((cloud, i) => cloud.classList.add("cloud", "c" + (i + 1)));
    this.hills.forEach((hill, i) => hill.classList.add("hill", "h" + (i + 1)));
    this.bushes.forEach((bush, i) => bush.classList.add("bush", "b" + (i + 1)));
    this.ground.classList.add("ground");
    this.pipes.forEach((pipe, i) => {
      pipe.classList.add("bd-pipe", "q" + (i + 1));
      pipe.children[0].classList.add("lip");
      pipe.children[1].classList.add("body");
    });

    this.plants.forEach((plant, i) => {
      plant.classList.add("prop", "plant", "p" + (i + 1));
      plant.replaceChildren(Assets.plant);
    });
    this.mushrooms.forEach((mushroom, i) => {
      mushroom.classList.add("prop", "shroom", "m" + (i + 1));
      mushroom.replaceChildren(Assets.mushroom);
    });
  }

  appendElements() {
    this.world.append(...this.clouds, ...this.hills, ...this.bushes, ...this.pipes, ...this.plants, ...this.mushrooms, this.ground);
  }

  render(target) {
    const parent = document.getElementById(target);
    if (parent) {
      parent.append(this.world);
    } else {
      console.error("Target element not found");
    }
  }
}
