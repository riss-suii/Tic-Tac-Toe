import { Backdrop } from "./components/backdrop.js";
import { HelpBlock } from "./components/helpBlock.js";
import { HistoryPanel } from "./components/historyPanel.js";
import { Toast } from "./components/toast.js";
import { GamePage } from "./pages/game-page.js";
import { LobbyPage } from "./pages/lobby-page.js";
import { GameAudio } from "./services/audio.js";
import { HistoryApi } from "./services/historyApi.js";
import { MoveRecorder, localPlayerId } from "./services/recorder.js";
import { ServerApi } from "./services/serverApi.js";
import { GameSession } from "./services/session.js";
import { TabLink } from "./services/tabs.js";
import { Assets } from "./utils/assets.js";
import { Helpers } from "./utils/helpers.js";

class App {
  constructor() {
    this.backdrop = new Backdrop();
    this.toast = new Toast();
    this.audio = new GameAudio();
    this.help = new HelpBlock(this.audio);
    this.entering = false;
    this.historyOpen = false;
    const historyApi = new HistoryApi();
    this.session = new GameSession(new ServerApi(), new TabLink(), historyApi, localPlayerId());
    this.lobby = new LobbyPage();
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
    this.lobby.onHistory(() => this.openHistory());
    this.history.onExit(() => {
      this.historyOpen = false;
      this.showPage(this.session.phase);
    });

    const unlock = () => this.audio.unlock();
    ["pointerdown", "keydown"].forEach((name) => document.addEventListener(name, unlock, { once: true }));

    this.session.on("state", (snap) => {
      this.showPage(snap.phase);
      this.recorder.observe(snap);
    });
    window.addEventListener("pagehide", () => this.session.onPageHide());
    window.addEventListener("pageshow", (event) => {
      // Cache restore: the frozen page already left its game on pagehide
      if (event.persisted) location.reload();
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) this.session.tick();
    });

    this.reconnect();
  }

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

  openHistory() {
    this.historyOpen = true;
    this.showPage(this.session.phase);
    this.history.show();
  }

  showPage(phase) {
    if (phase !== "lobby" && this.historyOpen) {
      this.historyOpen = false;
      this.history.hide();
    }
    const historyOpen = this.historyOpen;
    const inLobby = phase === "lobby" && !historyOpen;
    this.lobby.shell.hidden = !inLobby;
    this.game.shell.hidden = phase === "lobby" || historyOpen;
    this.history.setVisible(historyOpen);
  }

  startBot() {
    this.audio.unlock();
    this.audio.click();
    this.session.playBot();
  }

  async enter(kind, rawKey) {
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