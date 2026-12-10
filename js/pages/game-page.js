import { Controls } from "../components/controls.js";
import { DiceRoll } from "../components/diceRoll.js";
import { GameBoard } from "../components/gameboard.js";
import { Modal } from "../components/modal.js";
import { RoomInfo } from "../components/roomInfo.js";
import { Scoreboard } from "../components/scoreboard.js";
import { StatusBar } from "../components/statusBar.js";
import { Title } from "../components/title.js";
import { Assets } from "../utils/assets.js";
import { CONFIG } from "../utils/config.js";
import { Helpers } from "../utils/helpers.js";

export class GamePage {
  constructor(session, toast, audio) {
    this.session = session;
    this.toast = toast;
    this.audio = audio;

    this.initializeElements();
    this.setAttributes();
    this.appendElements();
    this.bindEvents();
  }

  initializeElements() {
    this.title = new Title();
    this.room = new RoomInfo();
    this.scoreboard = new Scoreboard();
    this.status = new StatusBar();
    this.board = new GameBoard();
    this.controls = new Controls();
    this.modal = new Modal();
    this.diceRoll = new DiceRoll();

    this.shell = document.createElement("main");

    this.lastSnap = null;
    this.lastBoard = Helpers.emptyBoard();
    this.lastPhase = "lobby";
    this.lastTurn = null;
    this.lastDice = null;
    this.rollPlayed = false;
    this.modalKey = "";
    this.confirmingExit = false;
    this.finishedRound = -1;
    this.finishedReady = false;
  }

  setAttributes() {
    this.shell.id = "game-page";
    this.shell.classList.add("shell");
  }

  appendElements() {
    this.shell.append(
      this.title.heading,
      this.room.container,
      this.scoreboard.container,
      this.status.container,
      this.board.stage,
      this.controls.container
    );
  }

  bindEvents() {
    this.board.onCellClick((index) => this.handleCell(index));
    this.controls.onExit(() => this.requestExit());
    this.controls.setMuted(this.audio.muted);
    this.controls.onMute(() => {
      const muted = this.audio.toggleMuted();
      this.controls.setMuted(muted);
      if (!muted) this.audio.coin();
    });
    this.session.on("state", (snap) => this.update(snap));
    this.session.on("problem", (message) => this.toast.show(message, "error"));
  }

  async handleCell(index) {
    this.audio.unlock();
    const snap = this.session.snapshot();

    if (snap.role === "spectator") return this.reject(index, "SPECTATORS CAN'T PLAY - ENJOY THE SHOW!");
    if (snap.phase !== "playing") return this.reject(index, "THE GAME HASN'T STARTED YET.");
    if (snap.board[index]) return this.reject(index, "THAT BLOCK IS ALREADY HIT! PICK ANOTHER.");
    if (snap.turn !== snap.myTile) {
      const opponent = Helpers.playerName(Helpers.otherTile(snap.myTile), snap.vsBot);
      return this.reject(index, "NOT YOUR TURN - WAIT FOR " + opponent + ".");
    }

    const result = await this.session.move(index);
    if (!result.ok && result.reason === "NETWORK") this.toast.show("COULDN'T SEND YOUR MOVE. TRY AGAIN.", "error");
  }

  reject(index, message) {
    this.audio.enemyMark();
    this.board.shake(index);
    this.toast.show(message, "error");
  }

  requestExit() {
    if (this.session.role === "spectator") return this.leave();
    this.confirmingExit = true;
    this.renderModal(this.lastSnap);
  }

  async leave() {
    this.confirmingExit = false;
    await this.session.exit();
  }

  async playAgain() {
    const result = await this.session.playAgain();
    if (!result.ok) this.toast.show("COULDN'T START A REMATCH. TRY AGAIN.", "error");
  }

  async copyKey(key) {
    try {
      await navigator.clipboard.writeText(key);
      this.toast.show("KEY COPIED!");
    } catch (error) {
      this.toast.show("COPY BLOCKED - SELECT THE KEY AND COPY IT.", "error");
    }
  }

  // Redraw everything from the latest snapshot (runs on every session change)
  update(snap) {
    // The opponent was disconnected and is back now
    if (this.lastSnap && this.lastSnap.oppAway && !snap.oppAway && snap.phase !== "ended" && snap.phase !== "lobby") {
      this.toast.show(Helpers.playerName(Helpers.otherTile(snap.myTile)) + " IS BACK!");
    }
    this.lastSnap = snap;

    this.room.update(snap);
    this.controls.setRole(snap.role);
    this.scoreboard.update({ scores: snap.scores, turn: snap.turn, me: snap.myTile, vsBot: snap.vsBot });
    this.status.setMessage(this.statusText(snap));
    this.playSounds(snap);
    this.renderBoard(snap);
    this.renderDice(snap);
    this.renderModal(snap);

    this.lastPhase = snap.phase;
    this.lastTurn = snap.turn;
    this.lastBoard = [...snap.board];
  }

  // Compare with the previous board so a sound plays only for new marks
  playSounds(snap) {
    snap.board.forEach((tile, i) => {
      if (!tile || this.lastBoard[i]) return;
      if (snap.role === "spectator" || tile === snap.myTile) this.audio.mark();
      else this.audio.enemyMark();
    });

    if (snap.phase === "finished" && this.lastPhase !== "finished" && snap.result) {
      if (snap.result.draw) this.audio.draw();
      else if (snap.role === "spectator" || snap.result.winner === snap.myTile) this.audio.win();
      else this.audio.lose();
    }
  }

  renderDice(snap) {
    if (snap.phase !== "rolling") {
      this.diceRoll.hide();
      return;
    }
    // New dice = new round: reset the dice screen and wait for ROLL
    if (snap.dice !== this.lastDice) {
      this.lastDice = snap.dice;
      this.rollPlayed = false;
      this.diceRoll.prepare({
        vsBot: snap.vsBot,
        me: snap.myTile,
        onPress: () => {
          this.audio.unlock();
          this.audio.click();
          this.session.rollDice();
        }
      });
    }
    if (!snap.rollStarted) {
      const opponent = Helpers.playerName(Helpers.otherTile(snap.myTile), snap.vsBot);
      this.diceRoll.setMessage(this.rollPrompt(snap, opponent));
      this.diceRoll.setReady(snap.myTile, snap.rollPressed);
      this.diceRoll.setReady(Helpers.otherTile(snap.myTile), snap.oppReady);
      this.diceRoll.setButtonEnabled(!snap.rollPressed);
    }
    // Play the animation once per round, even though update runs many times
    if (snap.rollStarted && !this.rollPlayed) {
      this.rollPlayed = true;
      this.diceRoll.play({
        dice: snap.dice,
        vsBot: snap.vsBot,
        me: snap.myTile,
        onSpin: () => this.audio.roll(),
        onSettle: () => this.audio.coin(),
        onDone: () => this.audio.start()
      });
    }
  }

  rollPrompt(snap, opponent) {
    if (snap.rollPressed) return "WAITING FOR " + opponent + " TO PRESS ROLL...";
    if (snap.oppReady) return opponent + " IS READY! PRESS ROLL!";
    return "BOTH PLAYERS PRESS ROLL TO START!";
  }

  renderBoard(snap) {
    this.board.sync(snap.board, snap.vsBot);
    this.board.setLocked(!(snap.phase === "playing" && snap.turn === snap.myTile));

    if (snap.result && snap.result.line) this.board.highlightWin(snap.result.line);
    else this.board.clearHighlights();
  }

  statusText(snap) {
    const spectator = snap.role === "spectator";
    const opponent = snap.myTile ? Helpers.playerName(Helpers.otherTile(snap.myTile), snap.vsBot) : "";

    if (snap.phase === "waiting") {
      if (spectator) return "WAITING FOR PLAYERS...";
      if (snap.rematchRequested) return "WAITING FOR " + opponent + "...";
      return snap.role === "host" ? "WAITING FOR PLAYER 2..." : "JOINING GAME...";
    }

    if (snap.phase === "playing") {
      if (spectator) return snap.turn ? Helpers.playerName(snap.turn) + "'S TURN" : "WAITING FOR THE FIRST MOVE...";
      if (snap.turn === snap.myTile) return "YOUR TURN!";
      return snap.vsBot ? "BOWSER IS PLOTTING..." : "WAITING FOR " + opponent + "...";
    }

    if (snap.phase === "finished") {
      const { winner, draw } = snap.result;
      if (draw) return "IT'S A DRAW!";
      if (spectator) return Helpers.playerName(winner) + " WINS!";
      return winner === snap.myTile ? "YOU WIN!" : "YOU LOSE!";
    }

    if (snap.phase === "ended") return snap.endReason === "OPPONENT_LEFT" ? "OPPONENT LEFT THE GAME" : "GAME ENDED";
    return "";
  }

  // Only rebuild the popup when its key changes, so updates don't keep re-opening it
  renderModal(snap) {
    if (!snap) return;
    const popup = this.describeModal(snap);

    if (!popup) {
      if (this.modalKey) this.modal.hide();
      this.modalKey = "";
      return;
    }
    if (popup.key === this.modalKey) return;
    this.modalKey = popup.key;
    this.modal.show(popup.config);
  }

  // Which popup to show. The order matters: the first match wins.
  describeModal(snap) {
    if (snap.phase === "lobby") return null;
    if (snap.phase === "ended") return this.endedPopup(snap);
    if (this.confirmingExit) return this.confirmPopup(snap);
    if (snap.oppAway) return this.awayPopup(snap);
    if (snap.phase === "waiting") return this.waitingPopup(snap);
    if (snap.phase === "finished") return this.finishedPopup(snap);
    return null;
  }

  waitingPopup(snap) {
    if (snap.role === "spectator") return null;

    if (snap.rematchRequested) {
      const opponent = Helpers.playerName(Helpers.otherTile(snap.myTile));
      return {
        key: "wait-rematch",
        config: {
          title: "REMATCH SENT!",
          text: "WAITING FOR " + opponent + " TO ACCEPT...",
          icon: Assets.coin,
          buttons: [{ label: "CANCEL", handler: () => this.leave() }]
        }
      };
    }

    if (snap.role !== "host") return null;
    return {
      key: "wait-host",
      config: {
        title: "WAITING FOR PLAYER 2",
        text: "SHARE THIS GAME KEY:",
        code: snap.key,
        buttons: [
          { label: "COPY KEY", kind: "gold", handler: () => this.copyKey(snap.key) },
          { label: "CANCEL", handler: () => this.leave() }
        ]
      }
    };
  }

  finishedPopup(snap) {
    // Wait a moment so players can see the winning line before the popup covers the board
    if (this.finishedRound !== snap.round) {
      this.finishedRound = snap.round;
      this.finishedReady = false;
      setTimeout(() => {
        this.finishedReady = true;
        this.renderModal(this.lastSnap);
      }, 1100);
    }
    if (!this.finishedReady) return null;

    const { winner, draw } = snap.result;
    const spectator = snap.role === "spectator";
    const opponent = snap.myTile ? Helpers.playerName(Helpers.otherTile(snap.myTile), snap.vsBot) : "";
    let title, tone, icon;

    if (draw) {
      title = "IT'S A DRAW!";
      icon = Assets.coin;
    } else if (spectator) {
      title = Helpers.playerName(winner) + " WINS!";
      tone = "good";
      icon = Helpers.tokenFor(winner, snap.vsBot);
    } else if (winner === snap.myTile) {
      title = "STAGE CLEAR!";
      tone = "good";
      icon = Helpers.tokenFor(winner, snap.vsBot);
    } else {
      title = "GAME OVER";
      tone = "bad";
      icon = Helpers.tokenFor(winner, snap.vsBot);
    }

    let text;
    if (spectator) text = snap.rematchInvite ? "THE PLAYERS ARE SETTING UP A REMATCH..." : "WAITING FOR THE PLAYERS...";
    else if (snap.vsBot) text = !draw && winner !== snap.myTile ? "BOWSER BURNED YOU! TRY AGAIN?" : "PLAY AGAIN?";
    else text = snap.rematchInvite ? opponent + " WANTS A REMATCH!" : "PLAY AGAIN WITH THE SAME OPPONENT?";

    const buttons = spectator
      ? [{ label: "LEAVE", handler: () => this.leave() }]
      : [
          { label: "PLAY AGAIN", kind: "green", handler: () => this.playAgain() },
          { label: "EXIT GAME", handler: () => this.leave() }
        ];

    return {
      key: "finished-" + snap.round + "-" + snap.rematchInvite,
      config: { title, text, icon, tone, buttons }
    };
  }

  confirmPopup(snap) {
    const spectator = snap.role === "spectator";
    return {
      key: "confirm-exit",
      config: {
        title: "LEAVE THE GAME?",
        text: spectator ? "YOU CAN WATCH AGAIN WITH THE KEY." : snap.vsBot ? "YOUR SCORE WILL BE LOST." : "THIS ENDS THE GAME FOR BOTH PLAYERS.",
        buttons: [
          { label: "YES, LEAVE", handler: () => this.leave() },
          {
            label: "STAY",
            kind: "green",
            handler: () => {
              this.confirmingExit = false;
              this.renderModal(this.lastSnap);
            }
          }
        ]
      }
    };
  }

  awayPopup(snap) {
    const opponent = Helpers.playerName(Helpers.otherTile(snap.myTile));
    const seconds = Math.round(CONFIG.AWAY_LIMIT_MS / 1000);
    return {
      key: "away",
      config: {
        title: opponent + " DISCONNECTED",
        text: opponent + " CLOSED THE GAME.",
        icon: Assets.coin,
        tone: "bad",
        buttons: [{ label: "LEAVE GAME", handler: () => this.leave() }]
      }
    };
  }

  endedPopup(snap) {
    const reasons = {
      YOU_LEFT: ["FINAL SCORE", "YOU LEFT THE GAME."],
      OPPONENT_LEFT: ["OPPONENT LEFT", "YOUR OPPONENT LEFT, SO THE GAME HAS ENDED."],
      GAME_ENDED: ["GAME ENDED", "THE PLAYERS HAVE LEFT THIS GAME."]
    };
    const [title, text] = reasons[snap.endReason] || reasons.GAME_ENDED;
    return {
      key: "ended-" + snap.endReason,
      config: {
        title,
        text,
        icon: Assets.coin,
        tone: snap.endReason === "YOU_LEFT" ? "" : "bad",
        details: this.finalScore(snap),
        buttons: [{ label: "BACK TO LOBBY", kind: "green", handler: () => this.session.backToLobby() }]
      }
    };
  }

  // Score lines for the final popup, plus who won the whole match
  finalScore(snap) {
    const { X, O, D } = snap.scores;
    const name = (tile) => Helpers.playerName(tile, snap.vsBot);
    const wins = (count) => count + (count === 1 ? " WIN" : " WINS");

    let verdict;
    if (X === O) {
      verdict = "THE MATCH IS A TIE!";
    } else {
      const leader = X > O ? "X" : "O";
      if (!snap.myTile) verdict = name(leader) + " WON THE MATCH!";
      else verdict = leader === snap.myTile ? "YOU WON THE MATCH!" : "YOU LOST THE MATCH.";
    }

    return [name("X") + ": " + wins(X), name("O") + ": " + wins(O), "DRAWS: " + D, verdict];
  }


  render(target) {
    const parent = document.getElementById(target);
    if (parent) {
      parent.append(this.shell, this.modal.overlay, this.diceRoll.overlay);
    } else {
      console.error("Target element not found");
    }
  }
}
