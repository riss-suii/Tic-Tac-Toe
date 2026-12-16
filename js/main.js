import { Backdrop } from "./components/backdrop.js";
import { HelpBlock } from "./components/helpBlock.js";
import { HistoryPanel } from "./components/historyPanel.js";
import { Toast } from "./components/toast.js";
import { GamePage } from "./pages/game-page.js";
import { LobbyPage } from "./pages/lobby-page.js";
import { GameAudio } from "./services/audio.js";
import { HistoryApi } from "./services/historyApi.js";
import { MoveRecorder } from "./services/recorder.js";
import { ServerApi } from "./services/serverApi.js";
import { GameSession } from "./services/session.js";
import { Assets } from "./utils/assets.js";
import { Helpers } from "./utils/helpers.js";

class App {
  constructor() {
    this.backdrop = new Backdrop();
    this.toast = new Toast();
    this.audio = new GameAudio();
    this.help = new HelpBlock(this.audio);
    this.entering = false; // a create / join / watch request is in progress
    this.session = new GameSession(new ServerApi());
    this.lobby = new LobbyPage();
    const historyApi = new HistoryApi();
    this.history = new HistoryPanel(historyApi);
    this.recorder = new MoveRecorder(historyApi, () => this.toast.show("MOVE NOT SAVED TO HISTORY"));
    this.game = new GamePage(this.session, this.toast, this.audio);

    this.messages = {
      KEY_IN_USE: "THAT KEY IS ALREADY IN USE. JOIN IT, OR PICK ANOTHER KEY.",
      NOT_FOUND: "NO GAME FOUND WITH THAT KEY. ASK THE HOST FOR THE KEY.",
      FULL: "THAT GAME ALREADY HAS 2 PLAYERS. TRY WATCH INSTEAD.",
      NOT_RUNNING: "THAT GAME HASN'T STARTED YET. WATCH IT ONCE BOTH PLAYERS ARE IN."
    };
  }

  start() {
    Assets.preload();
    this.backdrop.render("app");
    this.lobby.render("app");
    this.game.render("app");
    this.toast.render("app");
    this.help.render("app");
    this.history.render("app");
    this.showPage("lobby");

    this.lobby.onCreate((key) => this.enter("host", key));
    this.lobby.onJoin((key) => this.enter("join", key));
    this.lobby.onWatch((key) => this.enter("watch", key));
    this.lobby.onStartBot(() => this.startBot());
    this.lobby.onHistory(() => this.history.show());

    // Sound can only start after a user gesture, so unlock it on the first click, tap or key
    const unlock = () => this.audio.unlock();
    ["pointerdown", "keydown"].forEach((name) => document.addEventListener(name, unlock, { once: true }));

    this.session.on("state", (snap) => {
      this.showPage(snap.phase);
      this.recorder.observe(snap);
    });
    // pagehide runs on refresh and on close: save the session and warn the other tabs of this player
    window.addEventListener("pagehide", () => this.session.leaveSilently());
    // Back from the browser's back/forward cache: the page did not reload, so pick the game up again
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) this.session.resume();
    });
    // Coming back to a tab: check right away instead of waiting for the next tick
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) this.session.tick();
    });

    this.reconnect();
  }

  // After a refresh, go straight back into the saved game
  async reconnect() {
    this.lobby.setBusy(true);
    try {
      const reconnected = await this.session.tryReconnect();
      if (reconnected) this.lobby.setKey(this.session.key);
    } catch (error) {
    } finally {
      this.lobby.setBusy(false);
    }
  }

  showPage(phase) {
    const inLobby = phase === "lobby";
    this.lobby.shell.hidden = !inLobby;
    this.game.shell.hidden = inLobby;
  }

  startBot() {
    this.audio.unlock();
    this.audio.click();
    this.session.playBot();
  }

  async enter(kind, rawKey) {
    // The Enter key in the key field ignores the disabled buttons, so a second press would
    // send the same request twice (and the second one would say the key is already in use)
    if (this.entering) return;
    const key = Helpers.normalizeKey(rawKey);
    if (!key) {
      this.lobby.showMessage(kind === "host" ? "ENTER A GAME KEY, OR PRESS AUTO TO MAKE ONE." : "ENTER THE GAME KEY.");
      return;
    }

    if (!Helpers.isValidKey(key)) {
      this.lobby.showMessage("ENTER A KEY WITH 3-16 LETTERS OR NUMBERS.");
      return;
    }

    this.entering = true;
    this.lobby.setKey(key);
    this.lobby.showMessage("");
    this.lobby.setBusy(true);
    this.audio.unlock();
    this.audio.click();

    try {
      const result = await this.session[kind](key);
      if (!result.ok) this.lobby.showMessage(this.messages[result.reason]);
    } catch (error) {
      this.lobby.showMessage("SOMETHING WENT WRONG: " + error.message);
    } finally {
      this.entering = false;
      this.lobby.setBusy(false);
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new App().start();
});