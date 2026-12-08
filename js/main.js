
import { Backdrop } from "./components/backdrop.js";
import { LobbyPage } from "./pages/lobby-page.js";

class App {
  constructor() {
    this.backdrop = new Backdrop();
    this.lobby = new LobbyPage();
  }

  start() {
    this.backdrop.render("app");
    this.lobby.render("app");
  }
}

// Start the application when the HTML is ready
document.addEventListener("DOMContentLoaded", () => {
  new App().start();
});