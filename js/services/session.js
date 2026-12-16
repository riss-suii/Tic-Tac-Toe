import { CONFIG } from "../utils/config.js";
import { Dice } from "../utils/dice.js";
import { Helpers } from "../utils/helpers.js";
import { Ticker } from "../utils/ticker.js";
import { BowserBot } from "./bot.js";
import { TabLink } from "./tabs.js";

const SESSION_KEY = "mario-ttt-session";
// A saved session older than this is ignored after a reload
const SESSION_MAX_AGE_MS = 30 * 60 * 1000;
// When another tab ends the game, a player ends it for the same reason, except for the
// reasons that only make sense for the tab that did it
const SHARED_REASONS = ["OPPONENT_LEFT", "GAME_ENDED"];

export class GameSession {
  constructor(api, tabs = new TabLink()) {
    this.api = api;
    this.tabs = tabs;
    this.listeners = {};
    this.ticker = new Ticker(CONFIG.POLL_MS, () => this.tick());
    this.botTimer = null;
    this.rollTimer = null; // finishes the roll animation phase
    this.rollStartTimer = null; // starts it (after the synced GO delay)
    this.bot = new BowserBot();
    this.clear();
    this.listenToTabs();
  }

  clear() {
    this.stopPolling();
    this.tab = null; // this tab's token in the saved session; a duplicated tab gets its own
    this.siblings = new Map(); // other tabs playing the same seat: token -> { seen, byeAt }
    this.ticketWritten = false;
    this.abandoning = false;
    this.lastTick = 0;
    clearTimeout(this.botTimer);
    clearTimeout(this.rollTimer);
    clearTimeout(this.rollStartTimer);
    this.vsBot = false;
    this.first = "X";
    this.dice = null;
    this.rollPressed = false;
    this.rollStarted = false; // true once the animation may start (synced in 2-player games)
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
      rollStarted: this.rollStarted,
      result: this.result,
      scores: { ...this.scores },
      round: this.round,
      rematchRequested: this.rematchRequested,
      rematchInvite: this.rematchInvite,
      endReason: this.endReason,
      vsBot: this.vsBot,
      pending: this.locked // true while a move is on its way to the server
    };
  }

  // Every change goes through here: save it for reconnecting, then tell the pages to redraw
  publish() {
    this.saveSession();
    this.emit("state", this.snapshot());
  }

  // CREATE: the first player to take a seat is X. If the key already has a waiting game we
  // would be handed O instead, so we undo that and report the key as taken.
  async host(key) {
    if (await this.api.check(key)) return { ok: false, reason: "KEY_IN_USE" };
    const created = await this.api.createGame(key);
    if (!created.ok) return { ok: false, reason: "KEY_IN_USE" };
    if (created.tile !== "X") {
      // Remove the game and make it again, so the player who was waiting is waiting again
      await this.api.reset(key);
      await this.api.createGame(key);
      return { ok: false, reason: "KEY_IN_USE" };
    }
    this.begin(key, "host", "X");
    return { ok: true };
  }

  // JOIN: taking the second seat is what starts the game
  async join(key) {
    const created = await this.api.createGame(key);
    if (!created.ok) return { ok: false, reason: "FULL" };
    // We got X, so nobody was waiting and we just made an empty game: remove it
    if (created.tile === "X") {
      await this.api.reset(key).catch(() => {});
      return { ok: false, reason: "NOT_FOUND" };
    }
    this.begin(key, "guest", "O");
    return { ok: true };
  }

  // The server only says "started" or "not started", so a game can be watched once it has both players
  async watch(key) {
    if (!(await this.api.check(key))) return { ok: false, reason: "NOT_RUNNING" };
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
    this.tab = TabLink.newToken();
    this.phase = "waiting";
    this.publish();
    this.startPresence();
    this.startPolling();
  }

  isPlayer() {
    return this.role === "host" || this.role === "guest";
  }

  isActive() {
    return Boolean(this.key) && this.phase !== "lobby" && this.phase !== "ended";
  }

  seat() {
    return this.key + "|" + this.myTile;
  }

  // Tell the other tabs of this browser that this player is here
  startPresence() {
    if (!this.isPlayer() || !this.key) return;
    this.tabs.send({ type: "hello", seat: this.seat(), token: this.tab });
  }

  // The computer slept or the tab was frozen: what we saw before the gap proves nothing
  forgetObservations(now) {
    this.siblings.forEach((sibling) => {
      sibling.seen = now;
      if (sibling.byeAt) sibling.byeAt = now;
    });
  }

  // Everything that must happen every second while a game is open
  tick() {
    if (!this.isActive()) return;
    const now = Date.now();
    if (this.lastTick && now - this.lastTick > CONFIG.SLEEP_GAP_MS) this.forgetObservations(now);
    this.lastTick = now;

    if (this.ticketCleared()) {
      this.sessionLost();
      return;
    }
    if (this.isPlayer()) {
      if (this.siblingLost(now)) return;
      this.tabs.send({ type: "alive", seat: this.seat(), token: this.tab });
    }
    this.poll();
  }

  // The saved session is this tab's ticket to the game. If someone clears it (for example
  // Clear storage in the browser's developer tools), the tab no longer belongs to the game.
  ticketCleared() {
    if (!this.ticketWritten) return false;
    return !this.ticketIntact();
  }

  ticketIntact() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY));
      return Boolean(saved) && saved.key === this.key && saved.tab === this.tab;
    } catch (error) {
      return false;
    }
  }

  sessionLost() {
    if (this.role === "spectator") this.end("SESSION_CLEARED", false);
    else this.abandon("SESSION_CLEARED");
  }

  // A tab playing the same seat (a duplicated tab) closed or went silent
  siblingLost(now) {
    for (const [token, sibling] of this.siblings) {
      const closed = sibling.byeAt && now - sibling.byeAt >= CONFIG.SIBLING_GRACE_MS;
      const silent = !sibling.byeAt && now - sibling.seen >= CONFIG.SIBLING_TIMEOUT_MS;
      if (closed || silent) {
        this.siblings.delete(token);
        this.abandon("TAB_CLOSED");
        return true;
      }
    }
    return false;
  }

  // End the game for everyone: the opponent sees the room disappear, the other tab of this
  // player is told directly, and this tab shows the final popup.
  async abandon(reason) {
    if (this.abandoning || !this.isActive()) return;
    this.abandoning = true;
    const key = this.key;
    this.ticker.stop();
    clearTimeout(this.rollTimer);
    clearTimeout(this.rollStartTimer);
    this.tabs.send({ type: "ended", seat: this.seat(), reason });
    try {
      await this.api.reset(key);
    } catch {
      // ignore
    }
    this.end(reason, false);
  }

  listenToTabs() {
    const mine = (message) => this.isPlayer() && this.isActive() && message.seat === this.seat();
    const known = (token) => {
      if (!this.siblings.has(token)) this.siblings.set(token, { seen: 0, byeAt: 0 });
      return this.siblings.get(token);
    };

    this.tabs.on("who", (message) => {
      if (this.isActive() && this.tab === message.token) this.tabs.send({ type: "here", token: message.token });
    });
    this.tabs.on("hello", (message) => {
      if (!mine(message)) return;
      Object.assign(known(message.token), { seen: Date.now(), byeAt: 0 });
      this.tabs.send({ type: "alive", seat: this.seat(), token: this.tab });
    });
    this.tabs.on("alive", (message) => {
      if (mine(message)) Object.assign(known(message.token), { seen: Date.now(), byeAt: 0 });
    });
    this.tabs.on("bye", (message) => {
      if (mine(message)) known(message.token).byeAt = Date.now();
    });
    this.tabs.on("ended", (message) => {
      if (!mine(message)) return;
      this.ticker.stop();
      this.end(SHARED_REASONS.includes(message.reason) ? message.reason : "OTHER_TAB_ENDED", false);
    });
    this.tabs.on("rematch", (message) => {
      if (!mine(message) || this.phase !== "finished") return;
      this.rematchRequested = true;
      this.rematchInvite = false;
      this.phase = "waiting";
      this.publish();
    });
  }

  // The servlet can't push updates, so we ask it every POLL_MS
  startPolling() {
    this.ticker.start();
    this.tick();
  }

  stopPolling() {
    this.ticker.stop();
  }

  // One check of the server. busy stops polls from overlapping, and locked pauses
  // polling while a move is being sent, so an older board can't undo it.
  async poll() {
    if (this.busy || this.locked || this.phase === "lobby" || this.phase === "ended") return;
    this.busy = true;
    const key = this.key;

    try {
      const started = await this.api.check(key);
      // The player may have left or changed games while we waited for the reply
      if (key !== this.key || this.locked) return;
      this.netErrors = 0;

      if (!started) {
        this.handleNotStarted();
        return;
      }
      this.missCount = 0;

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

  // The game is no longer full. While a round is on, that means the opponent removed the game
  // (they left); allow a few failed checks in a row first, in case of a network hiccup.
  // While waiting for the first opponent nothing is wrong. After a round the server cannot tell
  // "left" from "asked for a rematch" (the rematch resets the game and makes it again), so we
  // show a rematch invitation and the player can still leave with EXIT GAME.
  handleNotStarted() {
    if (this.phase === "playing" || this.phase === "rolling") {
      this.missCount++;
      if (this.missCount >= CONFIG.MISS_LIMIT) this.end(this.role === "spectator" ? "GAME_ENDED" : "OPPONENT_LEFT");
      return;
    }
    this.missCount = 0;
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
    this.rollStarted = false;
    clearTimeout(this.rollTimer);
    clearTimeout(this.rollStartTimer);
    this.publish();
  }

  // Press ROLL. The dice faces are the same for both players (shared seed), and in a
  // 2-player game the animation is synced too: this player tells the server, waits
  // until the opponent has pressed as well, then both screens start the animation
  // together after the server's short delay. Against Bowser there is nobody to sync
  // with, and a server without the roll endpoint (the course servlet) just rolls
  // locally right away, as before.
  async rollDice() {
    if (this.phase !== "rolling" || this.rollPressed) return;
    this.rollPressed = true;
    this.publish();

    if (this.vsBot || this.role === "spectator") return this.playRoll(0);

    const key = this.key;
    const dice = this.dice;
    const deadline = Date.now() + CONFIG.ROLL_SYNC_TIMEOUT_MS;
    try {
      for (;;) {
        const reply = await this.api.roll(key, this.myTile);
        if (!this.stillRolling(key, dice)) return;
        if (reply.go) return this.playRoll(reply.delayMs);
        if (Date.now() >= deadline) return this.playRoll(0); // opponent never pressed: roll anyway
        await new Promise((resolve) => setTimeout(resolve, CONFIG.ROLL_SYNC_POLL_MS));
      }
    } catch (error) {
      if (this.stillRolling(key, dice)) this.playRoll(0);
    }
  }

  stillRolling(key, dice) {
    return this.phase === "rolling" && this.key === key && this.dice === dice;
  }

  // Start the animation after the delay (0 = right away) and move to "playing"
  // once it has run its course. Both players share the dice, hence the duration.
  playRoll(delayMs) {
    clearTimeout(this.rollTimer);
    clearTimeout(this.rollStartTimer);
    const begin = () => {
      if (this.phase !== "rolling") return;
      this.rollStarted = true;
      this.publish();
    };
    if (delayMs > 0) this.rollStartTimer = setTimeout(begin, delayMs);
    else begin();
    this.rollTimer = setTimeout(() => this.finishRolling(), delayMs + Dice.durationMs(this.dice));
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
    this.result = { winner, line, draw: !winner };
    if (!this.counted) {
      this.counted = true;
      if (winner) this.scores[winner]++;
      else this.scores.D++;
    }
  }

  // tellOthers: also tell the other tabs of this player (not needed when they told us)
  end(reason, tellOthers = true) {
    const wasPlayer = this.isPlayer() && this.isActive();
    if (wasPlayer && tellOthers) this.tabs.send({ type: "ended", seat: this.seat(), reason });
    this.stopPolling();
    clearTimeout(this.rollTimer);
    clearTimeout(this.rollStartTimer);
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
      this.locked = false; // confirmed, so it can be recorded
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
      if (await this.api.check(this.key)) {
        await this.api.reset(this.key);
        await this.api.createGame(this.key).catch(() => {});
      } else {
        await this.api.createGame(this.key);
      }
      this.tabs.send({ type: "rematch", seat: this.seat() });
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
        this.tabs.send({ type: "ended", seat: this.seat(), reason: "YOU_LEFT" });
        await this.api.reset(key);
      }
    } catch {
      // ignore
    }

    this.clearSession();
    if (showScore) {
      this.locked = false;
      this.end("YOU_LEFT", false);
      return;
    }
    this.backToLobby();
  }

  backToLobby() {
    this.clearSession();
    this.clear();
    this.publish();
  }

  // Page is closing or reloading: keep the session so a reload can reconnect, and tell the
  // other tabs of this player. The server has no way to be told, so the opponent is not notified.
  leaveSilently() {
    if (!this.isActive()) return;
    this.saveSession();
    if (this.isPlayer()) this.tabs.send({ type: "bye", seat: this.seat(), token: this.tab });
  }

  // The page came back from the browser's back/forward cache: it never reloaded, so undo what
  // leaveSilently did and start the timers again
  resume() {
    if (!this.isActive() || this.role === "solo" || this.vsBot) return;
    this.saveSession();
    this.startPresence();
    this.startPolling();
  }

  // Save just enough to rejoin after a refresh (sessionStorage is separate for each tab)
  saveSession() {
    const online = ["host", "guest", "spectator"].includes(this.role);
    if (!online || !this.key || this.phase === "lobby" || this.phase === "ended") return;
    // Once the ticket was written, only update it while it is still there. If it was cleared,
    // writing it back would hide that from ticketCleared() and the game would carry on.
    if (this.ticketWritten && !this.ticketIntact()) return;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({
        key: this.key,
        role: this.role,
        myTile: this.myTile,
        phase: this.phase,
        round: this.round,
        scores: this.scores,
        tab: this.tab,
        savedAt: Date.now()
      }));
      this.ticketWritten = true;
    } catch {
      // ignore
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
    } catch {
      // ignore
    }
  }

  // After a refresh: rejoin the saved game if it still exists on the server
  async tryReconnect() {
    const saved = this.loadSession();
    if (!saved) return false;
    const player = saved.role === "host" || saved.role === "guest";

    try {
      // A duplicated tab starts with a copy of this tab's saved session while the original is still
      // open. It joins the same game as a second view of the same player.
      const duplicate = player && (await this.tabs.isTokenLive(saved.tab));
      const started = await this.api.check(saved.key);
      // The game is gone, or the opponent left while we were away (it is no longer full)
      if (!started && saved.phase !== "waiting") {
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
      this.tab = duplicate || !saved.tab ? TabLink.newToken() : saved.tab;
      this.ticketWritten = false; // the next save writes this tab's own token
      this.startPresence();

      if (!started || saved.phase === "waiting") {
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
