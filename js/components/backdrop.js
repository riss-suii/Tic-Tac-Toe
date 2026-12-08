
import { Assets } from "../utils/assets.js";

class Backdrop {
  constructor() {
    this.initializeElements();
    this.setAttributes();
    this.appendElements();
  }

  initializeElements() {
    this.imagePath = "";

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

    this.plants = [
      document.createElement("span"),
      document.createElement("span")
    ];

    this.mushrooms = [
      document.createElement("span"),
      document.createElement("span")
    ];
  }

  setAttributes() {
    this.world.id = "world-backdrop";
    this.world.classList.add("world");
    this.world.setAttribute("aria-hidden", "true");

    this.clouds.forEach((cloud, i) => {
      cloud.classList.add("cloud", "c" + (i + 1));
    });

    this.hills.forEach((hill, i) => {
      hill.classList.add("hill", "h" + (i + 1));
    });

    this.bushes.forEach((bush, i) => {
      bush.classList.add("bush", "b" + (i + 1));
    });

    this.ground.classList.add("ground");

    this.plants.forEach((plant, i) => {
      plant.classList.add("prop", "plant", "p" + (i + 1));
      plant.appendChild(Assets.createImage("plant"));
    });

    this.mushrooms.forEach((mushroom, i) => {
      mushroom.classList.add("prop", "shroom", "m" + (i + 1));
      mushroom.appendChild(Assets.createImage("mushroom"));
    });

    if (this.imagePath) {
      this.world.classList.add("has-image");
      this.world.style.backgroundImage = `url('${this.imagePath}')`;
    }
  }

  appendElements() {
    this.world.append(
      ...this.clouds,
      ...this.hills,
      ...this.bushes,
      ...this.plants,
      ...this.mushrooms,
      this.ground
    );
  }

  render(target) {
    const parent = document.getElementById(target);

    if (parent) {
      parent.appendChild(this.world);
    } else {
      console.error("Target element not found:", target);
    }
  }
}

export { Backdrop };
