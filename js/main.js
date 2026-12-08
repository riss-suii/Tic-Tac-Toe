class App {
  constructor() {
    this.backdrop = new Backdrop();
    this.lobby = new LobbyPage();

    this.initialize();
  }

  initialize() {
    this.backdrop.render("app");
    this.lobby.render("app");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new App();
});
