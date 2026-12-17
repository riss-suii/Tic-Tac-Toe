import { CONFIG } from "../utils/config.js";
import { Dice } from "../utils/dice.js";
import { Helpers } from "../utils/helpers.js";
import { Ticker } from "../utils/ticker.js";
import { BowserBot } from "./bot.js";
import { TabLink } from "./tabs.js";

const SESSION_KEY = "mario-ttt-session";
const SESSION_MAX_AGE_MS = 30 * 60 * 1000;
const SHARED_REASONS = ["OPPONENT_LEFT", "GAME_ENDED"];

export class GameSession {
  constructor(api, tabs = new TabLink()) {
    this.api = api;
    this.tabs = tabs;
    this.listeners = {};
    this.ticker = new Ticker(CONFIG.POLL_MS, () => this.tick());
    this.botTimer = null;
    this.rollTimer = null;
    this.rollStartTimer = null;
    this.bot = new BowserBot();
    this.clear();
    this.listenToTabs();
  }

  clear() {
    this.stopPolling();
    this.tab = null;
    this.siblings = new Map();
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
    this.rollStarted = false;
    this.key = "";
    this.role = null;
    this.myTile = null;
    this.seatToken = "";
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
      pending: this.locked
    };
  }

  publish() {
    this.saveSession();
    this.emit("state", this.snapshot());
  }

  async host(key) {
    if (await this.api.check(key)) return { ok: false, reason: "KEY_IN_USE" };
    const created = await this.api.createGame(key);
    if (!created.ok && created.ended) return { ok: false, reason: "GAME_ENDED" };
    if (!created.ok) return { ok: false, reason: "KEY_IN_USE" };
    if (created.tile !== "X") {
      await this.api.reset(key);
      await this.api.createGame(key);
      return { ok: false, reason: "KEY_IN_USE" };
    }
    this.begin(key, "host", "X", created.token);
    return { ok: true };
  }

  async join(key) {
    const created = await this.api.createGame(key);
    if (!created.ok && created.ended) return { ok: false, reason: "GAME_ENDED" };
    if (!created.ok) return { ok: false, reason: "FULL" };
    if (created.tile === "X") {
      await this.api.reset(key).catch(() => {});
      return { ok: false, reason: "NOT_FOUND" };
    }
    this.begin(key, "guest", "O", created.token);
    return { ok: true };
  }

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

  begin(key, role, tile, seatToken = "") {
    this.clear();
    this.key = key;
    this.role = role;
    this.myTile = tile;
    this.seatToken = seatToken || "";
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

  // This player's server seat: the symbol they play with, plus the token the
  // server issued for their seat slot. Spectators have no seat.
  serverSeat() {
    if (!this.isPlayer()) return null;
    return { tile: this.myTile, token: this.seatToken };
  }

  startPresence() {
    if (!this.isPlayer() || !this.key) return;
    this.tabs.send({ type: "hello", seat: this.seat(), token: this.tab });
  }

  forgetObservations(now) {
    this.siblings.forEach((sibling) => {
      sibling.seen = now;
      if (sibling.byeAt) sibling.byeAt = now;
    });
  }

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

  async abandon(reason) {
    if (this.abandoning || !this.isActive()) return;
    this.abandoning = true;
    const key = this.key;
    this.ticker.stop();
    clearTimeout(this.rollTimer);
    clearTimeout(this.rollStartTimer);
    this.tabs.send({ type: "ended", seat: this.seat(), reason });
    try {
      await this.api.leave(key, this.serverSeat());
    } catch {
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

  startPolling() {
    this.ticker.start();
    this.tick();
  }

  stopPolling() {
    this.ticker.stop();
  }

  async poll() {
    if (this.busy || this.locked || this.phase === "lobby" || this.phase === "ended") return;
    this.busy = true;
    const key = this.key;

    try {
      const state = await this.api.status(key, this.serverSeat());
      if (key !== this.key || this.locked) return;
      this.netErrors = 0;

      if (this.handleServerState(state)) return;

      const board = await this.api.board(key, this.serverSeat());
      if (key !== this.key || this.locked || this.phase === "lobby" || this.phase === "ended") return;
      this.applyBoard(board);
    } catch (error) {
      if (error && error.gameState) {
        this.handleServerState(error.gameState);
        return;
      }
      this.netErrors++;
      if (this.netErrors === 3) this.emit("problem", "CONNECTION PROBLEM... RETRYING");
    } finally {
      this.busy = false;
    }
  }

  // Acts on the server's verdict for this game. Returns true when the state
  // was fully handled (waiting, gone, or ended) and no board follows.
  handleServerState(state) {
    const word = String(state || "").replace(/^\[|\]$/g, "").replace(/ /g, "_");
    switch (word) {
      case "PLAYING":
        this.missCount = 0;
        return false;
      case "WAITING":
        this.handleNotStarted(false);
        return true;
      case "REMATCH_REQUESTED":
        this.showRematchInvite();
        return true;
      case "NOT_FOUND":
        this.handleNotStarted(true);
        return true;
      case "OPPONENT_DISCONNECTED":
        this.end("OPPONENT_DISCONNECTED");
        return true;
      case "OPPONENT_LEFT":
        this.end("OPPONENT_LEFT");
        return true;
      case "DISCONNECTED":
      case "INVALID_SEAT":
        this.end("DISCONNECTED");
        return true;
      case "LEFT":
        this.end("OTHER_TAB_ENDED");
        return true;
      case "ENDED":
        this.end("GAME_ENDED");
        return true;
      case "GAME_ENDED":
        this.end("GAME_ENDED");
        return true;
      default:
        return true;
    }
  }

  showRematchInvite() {
    if (this.phase !== "finished" || this.rematchRequested || this.rematchInvite) return;
    this.rematchInvite = true;
    this.publish();
  }

  handleNotStarted(missing) {
    if (this.phase === "playing" || this.phase === "rolling") {
      this.missCount++;
      if (this.missCount >= CONFIG.MISS_LIMIT) this.end(this.role === "spectator" ? "GAME_ENDED" : "OPPONENT_LEFT");
      return;
    }
    this.missCount = 0;
    if (this.phase === "finished" && !this.rematchRequested && !this.rematchInvite) {
      this.showRematchInvite();
      return;
    }
    // The server dropped this game (its seat timed out while waiting, or it
    // was reset): there is no seat to come back to.
    if (missing && this.phase === "waiting") this.end("GAME_ENDED");
  }

  applyBoard(board) {
    if (this.phase === "rolling") {
      if (!Helpers.sameBoard(board, this.board)) {
        this.board = board;
        this.publish();
      }
      return;
    }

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

  inferFirst() {
    if (this.role !== "spectator" || this.first) return;
    const x = this.board.filter((tile) => tile === "X").length;
    const o = this.board.filter((tile) => tile === "O").length;
    if (x > o) this.first = "X";
    else if (o > x) this.first = "O";
  }

  startRolling(board) {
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
        const reply = await this.api.roll(key, this.myTile, this.serverSeat());
        if (!this.stillRolling(key, dice)) return;
        if (reply.go) return this.playRoll(reply.delayMs);
        if (Date.now() >= deadline) return this.playRoll(0);
        await new Promise((resolve) => setTimeout(resolve, CONFIG.ROLL_SYNC_POLL_MS));
      }
    } catch (error) {
      if (error && error.gameState) {
        this.handleServerState(error.gameState);
        return;
      }
      if (this.stillRolling(key, dice)) this.playRoll(0);
    }
  }

  stillRolling(key, dice) {
    return this.phase === "rolling" && this.key === key && this.dice === dice;
  }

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

    const botFirst = this.vsBot && this.phase === "playing" && Helpers.nextTurn(this.board, this.first) === "O";
    if (botFirst) this.botTurn();
  }

  checkResult() {
    const win = Helpers.checkWin(this.board);
    if (win) return this.finishRound(win.tile, win.line);
    if (Helpers.isFull(this.board)) return this.finishRound(null, null);
  }

  finishRound(winner, line) {
    this.phase = "finished";
    this.result = { winner, line, draw: !winner };
    if (!this.counted) {
      this.counted = true;
      if (winner) this.scores[winner]++;
      else this.scores.D++;
    }
  }

  end(reason, tellOthers = true) {
    const wasPlayer = this.isPlayer() && this.isActive();
    if (wasPlayer && tellOthers) this.tabs.send({ type: "ended", seat: this.seat(), reason });
    this.stopPolling();
    clearTimeout(this.rollTimer);
    clearTimeout(this.rollStartTimer);
    this.phase = "ended";
    this.endReason = reason;
    this.seatToken = "";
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

    const { x, y } = Helpers.toXY(index);
    this.locked = true;
    this.board[index] = this.myTile;
    this.publish();

    try {
      await this.api.move(this.key, this.myTile, y, x, this.serverSeat());
      this.locked = false;
      this.checkResult();
      this.publish();
      return { ok: true };
    } catch (error) {
      if (error && error.gameState) {
        this.board[index] = null;
        this.handleServerState(error.gameState);
        return { ok: false, reason: "ENDED" };
      }
      this.board[index] = null;
      this.publish();
      return { ok: false, reason: "NETWORK" };
    } finally {
      this.locked = false;
    }
  }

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
      await this.api.rematch(this.key, this.serverSeat());
      this.tabs.send({ type: "rematch", seat: this.seat() });
      this.rematchRequested = true;
      this.rematchInvite = false;
      this.missCount = 0;
      this.phase = "waiting";
      this.publish();
      return { ok: true };
    } catch (error) {
      if (error && error.gameState) {
        this.handleServerState(error.gameState);
        return { ok: false, reason: "ENDED" };
      }
      return { ok: false, reason: "NETWORK" };
    } finally {
      this.locked = false;
    }
  }

  async exit() {
    const key = this.key;
    const alreadyOver = this.phase === "ended";
    const showScore = !alreadyOver && this.role !== "spectator" && this.round > 0;
    this.locked = true;
    this.stopPolling();

    try {
      if (this.isPlayer() && key && !alreadyOver) {
        this.tabs.send({ type: "ended", seat: this.seat(), reason: "YOU_LEFT" });
        await this.api.leave(key, this.serverSeat());
      }
    } catch {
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

  leaveSilently() {
    if (!this.isActive()) return;
    // No server call here: a reload looks the same as a close at this point.
    // The server marks the seat disconnected only if no heartbeat follows.
    this.saveSession();
    if (this.isPlayer()) this.tabs.send({ type: "bye", seat: this.seat(), token: this.tab });
  }

  resume() {
    if (!this.isActive() || this.role === "solo" || this.vsBot) return;
    this.saveSession();
    this.startPresence();
    this.startPolling();
  }

  saveSession() {
    const online = ["host", "guest", "spectator"].includes(this.role);
    if (!online || !this.key || this.phase === "lobby" || this.phase === "ended") return;
    if (this.ticketWritten && !this.ticketIntact()) return;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({
        key: this.key,
        role: this.role,
        myTile: this.myTile,
        token: this.seatToken,
        phase: this.phase,
        round: this.round,
        scores: this.scores,
        tab: this.tab,
        savedAt: Date.now()
      }));
      this.ticketWritten = true;
    } catch {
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
    }
  }

  async tryReconnect() {
    const saved = this.loadSession();
    if (!saved) return false;
    const player = saved.role === "host" || saved.role === "guest";

    try {
      const duplicate = player && (await this.tabs.isTokenLive(saved.tab));

      // The server decides whether this seat is still alive. A seat it has
      // already marked disconnected or left cannot come back into the game.
      let started;
      if (player) {
        const state = await this.api.status(saved.key, { tile: saved.myTile, token: saved.token || "" });
        if (["DISCONNECTED", "LEFT", "OPPONENT_DISCONNECTED", "OPPONENT_LEFT", "ENDED", "INVALID_SEAT"].includes(state)) {
          this.clearSession();
          if (state === "DISCONNECTED" || state === "LEFT" || state === "INVALID_SEAT") {
            this.emit("problem", "YOU WERE DISCONNECTED FROM THAT GAME AND CANNOT REJOIN IT.");
          }
          return false;
        }
        started = state === "PLAYING" || state === "REMATCH_REQUESTED";
        if ((state === "NOT_FOUND" || state === "WAITING") && saved.phase !== "waiting") {
          this.clearSession();
          return false;
        }
      } else {
        started = await this.api.check(saved.key);
        if (!started && saved.phase !== "waiting") {
          this.clearSession();
          return false;
        }
      }

      if (saved.role === "spectator") {
        return (await this.watch(saved.key)).ok;
      }

      this.clear();
      this.key = saved.key;
      this.role = saved.role;
      this.myTile = saved.myTile;
      this.seatToken = saved.token || "";
      this.round = saved.round;
      this.scores = { ...saved.scores };
      this.tab = duplicate || !saved.tab ? TabLink.newToken() : saved.tab;
      this.ticketWritten = false;
      this.startPresence();

      if (!started || saved.phase === "waiting") {
        this.phase = "waiting";
        this.rematchRequested = saved.phase === "waiting" && saved.round > 0;
        this.publish();
        this.startPolling();
        return true;
      }

      const board = await this.api.board(saved.key, this.serverSeat());

      if (Helpers.isBoardEmpty(board) && saved.phase === "rolling") {
        this.startRolling(board);
      } else {
        this.dice = Dice.decide(this.key + "#" + this.round);
        this.first = this.dice.first;
        this.board = board;
        this.phase = "playing";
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
