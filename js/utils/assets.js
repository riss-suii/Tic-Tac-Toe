const ASSET_DIR = "assets/images/";
const SVG_NS = "http://www.w3.org/2000/svg";

const Svg = {
  node(tag, attrs = {}, children = []) {
    const element = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach((name) => element.setAttribute(name, attrs[name]));
    children.forEach((child) => element.appendChild(child));
    return element;
  },

  root(viewBox, children, className = "") {
    const attrs = { viewBox, "shape-rendering": "crispEdges" };
    if (className) attrs.class = className;
    return this.node("svg", attrs, children);
  },

  path(d, fill) {
    return this.node("path", { d, fill });
  },

  rect(x, y, width, height, fill) {
    return this.node("rect", { x, y, width, height, fill });
  },

  circle(cx, cy, r, fill) {
    return this.node("circle", { cx, cy, r, fill });
  },

  group(fill, children) {
    return this.node("g", { fill }, children);
  }
};

const Assets = {
  files: {
    mushroom: "mushroom.png",
    plant: "piranha-plant.png",
    coin: "coin.png",
    question: "question-block.png"
  },

  image(name, className = "") {
    const picture = document.createElement("img");
    picture.classList.add("px");
    if (className) picture.classList.add(className);
    picture.src = ASSET_DIR + this.files[name];
    picture.alt = "";
    picture.draggable = false;
    picture.decoding = "async";
    return picture;
  },

  get mushroom() { return this.image("mushroom"); }, // scenery + draws counter
  get plant() { return this.image("plant"); }, // scenery
  get coin() { return this.image("coin"); },
  get question() { return this.image("question"); }, // fresh "?" block

  // Mario's cap (X)
  get mario() {
    return Svg.root("0 0 32 32", [
      Svg.path("M6 22V16C6 9 11 5 17 5S27 9 27 16V22Z", "#181818"),
      Svg.path("M8 21V16C8 10.5 12 7 17 7S25 10.5 25 16V21Z", "#E52521"),
      Svg.rect(4, 21, 26, 5, "#181818"),
      Svg.rect(6, 21, 22, 3, "#E52521"),
      Svg.rect(8, 9, 5, 3, "#FF7A70"),
      Svg.circle(16.5, 14.5, 5.5, "#181818"),
      Svg.circle(16.5, 14.5, 4.4, "#FFFFFF"),
      Svg.path("M13.6 17V12H14.8L16.5 14.4 18.2 12H19.4V17H18.2V14L16.5 16.2 14.8 14V17Z", "#E52521")
    ]);
  },

  // Luigi's cap (O online)
  get luigi() {
    return Svg.root("0 0 32 32", [
      Svg.path("M6 22V16C6 9 11 5 17 5S27 9 27 16V22Z", "#181818"),
      Svg.path("M8 21V16C8 10.5 12 7 17 7S25 10.5 25 16V21Z", "#00A800"),
      Svg.rect(4, 21, 26, 5, "#181818"),
      Svg.rect(6, 21, 22, 3, "#00A800"),
      Svg.rect(8, 9, 5, 3, "#80D010"),
      Svg.circle(16.5, 14.5, 5.5, "#181818"),
      Svg.circle(16.5, 14.5, 4.4, "#FFFFFF"),
      Svg.path("M14.2 12H15.6V15.7H18.8V17H14.2Z", "#00A800")
    ]);
  },

  // Bowser's spiked shell (O against the bot)
  get bowser() {
    return Svg.root("0 0 32 32", [
      Svg.path("M3 24C3 14 9 9 16 9S29 14 29 24Z", "#181818"),
      Svg.path("M5 23C5 15 10 11 16 11S27 15 27 23Z", "#00A800"),
      Svg.path("M7 14C9 12.5 11 12 13 12L9 18Z", "#80D010"),
      Svg.group("#181818", [
        Svg.path("M8 11 L10 3 L14 10Z"),
        Svg.path("M14 9 L16 1 L20 9Z"),
        Svg.path("M20 10 L24 3 L25 12Z")
      ]),
      Svg.group("#E52521", [
        Svg.path("M9.2 10.2 L10.2 5.5 L12.6 10Z"),
        Svg.path("M15 9 L16.2 4 L18.6 9Z"),
        Svg.path("M21.2 10 L23.2 5.6 L23.8 11Z")
      ]),
      Svg.group("#FFFFFF", [
        Svg.rect(9, 10, 3, 1),
        Svg.rect(15, 9, 3, 1),
        Svg.rect(21, 10, 3, 1)
      ]),
      Svg.rect(3, 23, 26, 4, "#181818"),
      Svg.rect(4, 23, 24, 2, "#F8D8B0"),
      Svg.group("#181818", [
        Svg.rect(11, 16, 1, 5),
        Svg.rect(16, 15, 1, 6),
        Svg.rect(21, 16, 1, 5)
      ])
    ]);
  },

  // Question block after it has been hit (empty brown block)
  get usedBlock() {
    return Svg.root("0 0 16 16", [
      Svg.node("rect", { width: 16, height: 16, fill: "#181818" }),
      Svg.rect(1, 1, 14, 14, "#E45C10"),
      Svg.rect(2, 2, 12, 12, "#F8D8B0"),
      Svg.group("#181818", [
        Svg.rect(2, 2, 1, 1),
        Svg.rect(13, 2, 1, 1),
        Svg.rect(2, 13, 1, 1),
        Svg.rect(13, 13, 1, 1)
      ])
    ], "px");
  },

  // Download every image once up front so blocks and tokens never pop in late
  preload() {
    Object.keys(this.files).forEach((name) => {
      const image = new Image();
      image.src = ASSET_DIR + this.files[name];
    });
  }
};
