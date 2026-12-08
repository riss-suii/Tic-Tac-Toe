const ASSET_DIR = "assets/images/";

const Assets = {
  files: {
    mushroom: "mushroom.png",
    plant: "piranha-plant.png",
    coin: "coin.png",
    question: "question-block.png"
  },

  createImage(name, className = "") {
    const fileName = this.files[name];

    if (!fileName) {
      console.error("Asset not found:", name);
      return null;
    }

    const image = document.createElement("img");

    image.classList.add("px");

    if (className) {
      image.classList.add(...className.split(" "));
    }

    image.src = ASSET_DIR + fileName;
    image.alt = "";
    image.draggable = false;
    image.decoding = "async";

    return image;
  },
}

export { Assets };