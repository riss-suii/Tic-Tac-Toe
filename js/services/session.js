import { CONFIG } from "../utils/config.js";
import { Dice } from "../utils/dice.js";
import { Helpers } from "../utils/helpers.js";
import { BowserBot } from "./bot.js";

const SESSION_KEY = "mario-ttt-session";
// A saved session older than this is ignored after a reload
const SESSION_MAX_AGE_MS = 30 * 60 * 1000;

export class GameSession {
  constructor(api) {
    this.api = api;
    this.listeners = {};
    this.timer = null;
    this.botTimer = null;
    this.rollTimer = null;
    this.bot = new BowserBot();
    this.clear();
  }

  clear() {
    this.stopPolling();
    clearTimeout(this.botTimer);
    clearTimeout(this.rollTimer);
    this.vsBot = false;
    this.first = "X";
    this.dice = null;
    this.rollPressed = false;
    this.oppReady = false;
    this.rollStarted = false;
    this.key = "";
    this.role = null;
    this.myTile = null;
    this.phase = "lobby";
    this.board = Helpers.emptyBoard();
    this.result = null;
    this.scores = { X: 0, O: 0, D: 0 };
    this.round = 0;
    this.counted = false;
    this.rematchRequested = false;
    this.rematchInvite = false;
    this.endReason = "";
    this.missCount = 0;
    this.netErrors = 0;
    this.oppAway = false;
    this.awaySince = 0;
    this.locked = false;
    this.busy = false;
  }

  on(event, handler) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(handler);
  }

  emit(event, data) {
    (this.listeners[event] || []).forEach((handler) => handler(data));
  }

  snapshot() {
    return {
      phase: this.phase,
      role: this.role,
      key: this.key,
      myTile: this.myTile,
      board: [...this.board],
      turn: this.phase === "playing" ? Helpers.nextTurn(this.board, this.first) : null,
      first: this.first,
      dice: this.dice,
      rollPressed: this.rollPressed,
      oppReady: this.oppReady,
      rollStarted: this.rollStarted,
      result: this.result,
      scores: { ...this.scores },
      round: this.round,
      rematchRequested: this.rematchRequested,
      rematchInvite: this.rematchInvite,
      endReason: this.endReason,
      oppAway: this.oppAway,
      vsBot: this.vsBot
    };
  }

  // Every change goes through here: save it for reconnecting, then tell the pages to redraw
  publish() {
    this.saveSession();
    this.emit("state", this.snapshot());
  }

  // A key that already has a game can only be joined or watched, not created again
  async host(key) {
    const status = await this.api.check(key);
    if (status.exists) return { ok: false, reason: "KEY_IN_USE" };
    const created = await this.api.createGame(key);
    if (!created.ok) return { ok: false, reason: "KEY_IN_USE" };
    // Someone created the same key at the same moment: undo our join and give the room back
    if (created.tile !== "X") {
      await this.api.reset(key);
      await this.api.createGame(key);
      return { ok: false, reason: "KEY_IN_USE" };
    }
    this.begin(key, "host", "X");
    return { ok: true };
  }

  async join(key) {
    const status = await this.api.check(key);
    if (status.started) return { ok: false, reason: "FULL" };
    if (!status.exists) return { ok: false, reason: "NOT_FOUND" };
    const created = await this.api.createGame(key);
    if (!created.ok) return { ok: false, reason: "FULL" };
    // "X" means no one was waiting (the host left), so we just made an empty room: remove it
    if (created.tile === "X") {
      await this.api.reset(key).catch(() => {});
      return { ok: false, reason: "NOT_FOUND" };
    }
    this.begin(key, "guest", "O");
    return { ok: true };
  }

  async watch(key) {
    const status = await this.api.check(key);
    if (!status.exists) return { ok: false, reason: "NOT_FOUND" };
    this.begin(key, "spectator", null);
    return { ok: true };
  }

  playBot() {
    this.clear();
    this.vsBot = true;
    this.role = "solo";
    this.myTile = "X";
    this.round = 1;
    this.startRolling(Helpers.emptyBoard());
  }

  begin(key, role, tile) {
    this.clear();
    this.key = key;
    this.role = role;
    this.myTile = tile;
    this.phase = "waiting";
    this.publish();
    this.armLeft();
    this.startPolling();
  }

  isPlayer() {
    return this.role === "host" || this.role === "guest";
  }

  // Get this player's "left" marker ready (also clears it after a refresh)
  armLeft() {
    if (!this.isPlayer() || !this.key || !this.api.armLeft) return;
    this.api.armLeft(this.key, this.myTile).catch(() => {});
  }

  // Did the opponent close their page? Returns true when poll should stop here.
  async checkAway(key) {
    if (!this.isPlayer() || this.round < 1 || !this.api.hasLeft) return false;
    const away = await this.api.hasLeft(key, Helpers.otherTile(this.myTile));
    if (key !== this.key || this.phase === "lobby" || this.phase === "ended") return true;

    if (!away) {
      this.awaySince = 0;
      if (this.oppAway) {
        this.oppAway = false;
        this.publish();
      }
      return false;
    }

    // A refresh clears the marker within a second or two, so wait a bit before telling the player
    if (!this.awaySince) this.awaySince = Date.now();
    const gone = Date.now() - this.awaySince;
    if (gone >= CONFIG.AWAY_LIMIT_MS) {
      this.clearReady();
      this.api.reset(key).catch(() => {});
      this.end("OPPONENT_LEFT");
      return true;
    }
    if (gone >= CONFIG.AWAY_NOTICE_MS && !this.oppAway) {
      this.oppAway = true;
      this.publish();
    }
    return false;
  }

  // The servlet can't push updates, so we ask it every POLL_MS
  startPolling() {
    this.stopPolling();
    if (!this.storageListener) {
      this.storageListener = () => this.poll();
      window.addEventListener("storage", this.storageListener);
    }
    this.timer = setInterval(() => this.poll(), CONFIG.POLL_MS);
    this.poll();
  }

  stopPolling() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  // One check of the server. busy stops polls from overlapping, and locked pauses
  // polling while a move is being sent, so an older board can't undo it.
  async poll() {
    if (this.busy || this.locked || this.phase === "lobby" || this.phase === "ended") return;
    this.busy = true;
    const key = this.key;

    try {
      const status = await this.api.check(key);
      // The player may have left or changed games while we waited for the reply
      if (key !== this.key || this.locked) return;
      this.netErrors = 0;

      if (!status.exists) {
        this.handleMissing();
        return;
      }

      if (await this.checkAway(key)) return;
      if (!status.started) {
        this.handleNotStarted();
        return;
      }
      this.missCount = 0;

      if (this.phase === "rolling" && this.role !== "spectator") {
        const round = this.round;
        const ready = this.api.readyState ? await this.api.readyState(key, round) : status.ready;
        if (key !== this.key || round !== this.round || this.phase !== "rolling") return;
        this.applyReady(ready);
      }

      const board = await this.api.board(key);
      if (key !== this.key || this.locked || this.phase === "lobby" || this.phase === "ended") return;
      this.applyBoard(board);
    } catch (error) {
      this.netErrors++;
      if (this.netErrors === 3) this.emit("problem", "CONNECTION PROBLEM... RETRYING");
    } finally {
      this.busy = false;
    }
  }

  // Allow a few failed checks (a network hiccup) before deciding the game is gone
  handleMissing() {
    this.missCount++;
    if (this.missCount < CONFIG.MISS_LIMIT) return;
    this.end(this.role === "spectator" ? "GAME_ENDED" : "OPPONENT_LEFT");
  }

  // The room is no longer full. During a round that means the opponent left;
  // after a round it means the opponent asked for a rematch (reset and re-created the room).
  handleNotStarted() {
    if (this.phase === "playing" || this.phase === "rolling") {
      this.handleMissing();
      return;
    }
    if (this.phase === "finished" && !this.rematchRequested && !this.rematchInvite) {
      this.rematchInvite = true;
      this.publish();
    }
  }

  applyBoard(board) {
    if (this.phase === "rolling") {
      if (!Helpers.sameBoard(board, this.board)) {
        this.board = board;
        this.publish();
      }
      return;
    }

    // A new round starts when player 2 arrives, or when the board was cleared for a rematch
    const newRound = this.phase === "waiting" || (this.phase === "finished" && Helpers.isBoardEmpty(board));

    if (newRound) {
      this.round++;
      this.counted = false;
      this.result = null;
      this.rematchRequested = false;
      this.rematchInvite = false;

      if (this.role === "spectator") {
        this.first = null;
        this.dice = null;
        this.phase = "playing";
        this.board = board;
        this.inferFirst();
        this.checkResult();
        this.publish();
      } else {
        this.startRolling(board);
      }
      return;
    }

    if (this.phase === "playing" && !Helpers.sameBoard(board, this.board)) {
      this.board = board;
      this.inferFirst();
      this.checkResult();
      this.publish();
    }
  }

  // Spectators don't see the dice, so they work out who went first from the marks:
  // when one player has more marks, that player started
  inferFirst() {
    if (this.role !== "spectator" || this.first) return;
    const x = this.board.filter((tile) => tile === "X").length;
    const o = this.board.filter((tile) => tile === "O").length;
    if (x > o) this.first = "X";
    else if (o > x) this.first = "O";
  }

  startRolling(board) {
    // Online, both players use the same seed (key + round), so their dice give the same result.
    // Against Bowser any random seed works.
    const seed = this.vsBot ? "bot-" + Date.now() + "-" + Math.random() : this.key + "#" + this.round;
    this.dice = Dice.decide(seed);
    this.first = this.dice.first;
    this.board = board;
    this.phase = "rolling";
    this.rollPressed = false;
    this.oppReady = this.vsBot;
    this.rollStarted = false;
    clearTimeout(this.rollTimer);
    this.publish();
  }

  // Press ROLL: tell the server we're ready. The dice only roll once both players are ready.
  async rollDice() {
    if (this.phase !== "rolling" || this.rollPressed) return;
    this.rollPressed = true;
    if (this.vsBot || !this.api.supportsReady) return this.beginRoll();
    this.publish();

    try {
      this.applyReady(await this.api.ready(this.key, this.myTile, this.round));
    } catch (error) {
      this.rollPressed = false;
      this.publish();
      this.emit("problem", "COULD NOT ROLL - TRY AGAIN");
    }
  }

  // Show whether the opponent pressed ROLL, and start rolling once both have
  applyReady(ready) {
    const opponent = this.myTile === "X" ? "O" : "X";
    const oppReady = Boolean(ready && ready[opponent]);
    if (oppReady !== this.oppReady) {
      this.oppReady = oppReady;
      this.publish();
    }
    if (this.phase === "rolling" && this.rollPressed && this.oppReady && !this.rollStarted) this.beginRoll();
  }

  // Switch to playing when the dice animation ends (same length for both players)
  beginRoll() {
    this.rollStarted = true;
    this.publish();
    clearTimeout(this.rollTimer);
    this.rollTimer = setTimeout(() => this.finishRolling(), Dice.durationMs(this.dice));
  }

  finishRolling() {
    if (this.phase !== "rolling") return;
    this.phase = "playing";
    this.checkResult();
    this.publish();

    // If Bowser won the dice, he makes the first move
    const botFirst = this.vsBot && this.phase === "playing" && Helpers.nextTurn(this.board, this.first) === "O";
    if (botFirst) this.botTurn();
  }

  checkResult() {
    const win = Helpers.checkWin(this.board);
    if (win) return this.finishRound(win.tile, win.line);
    if (Helpers.isFull(this.board)) return this.finishRound(null, null);
  }

  // counted stops one round from being scored twice (for example after a reconnect)
  finishRound(winner, line) {
    this.phase = "finished";
    this.clearReady();
    this.result = { winner, line, draw: !winner };
    if (!this.counted) {
      this.counted = true;
      if (winner) this.scores[winner]++;
      else this.scores.D++;
    }
  }

  clearReady() {
    if (this.vsBot || !this.myTile || !this.key || !this.api.clearReady) return;
    this.api.clearReady(this.key, this.round, this.myTile).catch(() => {});
  }

  end(reason) {
    this.stopPolling();
    clearTimeout(this.rollTimer);
    this.phase = "ended";
    this.endReason = reason;
    this.clearSession();
    this.publish();
  }

  async move(index) {
    if (this.role === "spectator") return { ok: false, reason: "SPECTATOR" };
    if (this.phase !== "playing") return { ok: false, reason: "NOT_PLAYING" };
    if (this.board[index]) return { ok: false, reason: "TAKEN" };
    if (Helpers.nextTurn(this.board, this.first) !== this.myTile) return { ok: false, reason: "NOT_YOUR_TURN" };

    if (this.vsBot) {
      this.board[index] = this.myTile;
      this.checkResult();
      this.publish();
      if (this.phase === "playing") this.botTurn();
      return { ok: true };
    }

    // Show the move right away, then send it; if sending fails, take it back.
    // locked pauses polling meanwhile so an older board from the server can't undo the move.
    const { x, y } = Helpers.toXY(index);
    this.locked = true;
    this.board[index] = this.myTile;
    this.publish();

    try {
      await this.api.move(this.key, this.myTile, y, x);
      this.checkResult();
      this.publish();
      return { ok: true };
    } catch (error) {
      this.board[index] = null;
      this.publish();
      return { ok: false, reason: "NETWORK" };
    } finally {
      this.locked = false;
    }
  }

  // Bowser moves after a short delay; the round check skips it if a new round started meanwhile
  botTurn() {
    const round = this.round;
    clearTimeout(this.botTimer);
    this.botTimer = setTimeout(() => {
      if (!this.vsBot || this.phase !== "playing" || round !== this.round) return;
      this.board[this.bot.pickMove(this.board)] = "O";
      this.checkResult();
      this.publish();
    }, CONFIG.BOT_DELAY_MS);
  }

  async playAgain() {
    if (this.role === "spectator" || this.phase !== "finished") return { ok: false, reason: "NOT_FINISHED" };

    if (this.vsBot) {
      this.result = null;
      this.counted = false;
      this.round++;
      this.startRolling(Helpers.emptyBoard());
      return { ok: true };
    }
    this.locked = true;

    try {
      // Rematch: if the opponent already asked, their new room is waiting, so just join it.
      // Otherwise remove the finished game and create a new room for the opponent to join.
      const status = await this.api.check(this.key);
      if (!status.started) {
        await this.api.createGame(this.key);
      } else {
        await this.api.reset(this.key);
        await this.api.createGame(this.key).catch(() => {});
      }
      this.rematchRequested = true;
      this.rematchInvite = false;
      this.missCount = 0;
      this.phase = "waiting";
      this.publish();
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: "NETWORK" };
    } finally {
      this.locked = false;
    }
  }

  async exit() {
    const key = this.key;
    const alreadyOver = this.phase === "ended";
    // Players see the final score before going back to the lobby (not if no round was played yet)
    const showScore = !alreadyOver && this.role !== "spectator" && this.round > 0;
    this.locked = true;
    this.stopPolling();

    try {
      if (this.isPlayer() && key && !alreadyOver) {
        this.clearReady();
        await this.api.reset(key);
      }
    } catch (error) {
    }

    this.clearSession();
    if (showScore) {
      this.locked = false;
      this.end("YOU_LEFT");
      return;
    }
    this.backToLobby();
  }

  backToLobby() {
    this.clearSession();
    this.clear();
    this.publish();
  }

  // Page is closing or reloading: keep the session so a reload can reconnect,
  // and tell the opponent we're gone (a reload clears this again right away)
  leaveSilently() {
    this.saveSession();
    const active = this.phase !== "lobby" && this.phase !== "ended";
    if (this.isPlayer() && this.key && active && this.api.markLeft) this.api.markLeft(this.key, this.myTile);
  }


  // Save just enough to rejoin after a refresh (sessionStorage is separate for each tab)
  saveSession() {
    const online = ["host", "guest", "spectator"].includes(this.role);
    if (!online || !this.key || this.phase === "lobby" || this.phase === "ended") return;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({
        key: this.key,
        role: this.role,
        myTile: this.myTile,
        phase: this.phase,
        round: this.round,
        scores: this.scores,
        savedAt: Date.now()
      }));
    } catch (error) {
    }
  }

  loadSession() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY));
      if (!saved || Date.now() - saved.savedAt > SESSION_MAX_AGE_MS) {
        this.clearSession();
        return null;
      }
      return saved;
    } catch (error) {
      return null;
    }
  }

  clearSession() {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch (error) {
    }
  }

  // After a refresh: rejoin the saved game if it still exists on the server
  async tryReconnect() {
    const saved = this.loadSession();
    if (!saved) return false;

    try {
      const status = await this.api.check(saved.key);
      // The game is gone, or the opponent left while we were away (the room is no longer full)
      if (!status.exists || (!status.started && saved.phase !== "waiting")) {
        this.clearSession();
        return false;
      }

      if (saved.role === "spectator") {
        return (await this.watch(saved.key)).ok;
      }

      this.clear();
      this.key = saved.key;
      this.role = saved.role;
      this.myTile = saved.myTile;
      this.round = saved.round;
      this.scores = { ...saved.scores };
      this.armLeft(); // we're back: clear the "left" marker the reload set

      if (!status.started || saved.phase === "waiting") {
        this.phase = "waiting";
        this.rematchRequested = saved.phase === "waiting" && saved.round > 0;
        this.publish();
        this.startPolling();
        return true;
      }

      const board = await this.api.board(saved.key);

      // Still at the dice: show them again (same seed, same result).
      // Otherwise rebuild the round from the board on the server.
      if (Helpers.isBoardEmpty(board) && saved.phase === "rolling") {
        this.startRolling(board);
      } else {
        this.dice = Dice.decide(this.key + "#" + this.round);
        this.first = this.dice.first;
        this.board = board;
        this.phase = "playing";
        // The saved score already includes a finished round, so don't count it again
        this.counted = saved.phase === "finished"; 
        this.checkResult();
        this.publish();
      }

      this.startPolling();
      return true;
    } catch (error) {
      this.clearSession();
      this.clear();
      return false;
    }
  }
}
