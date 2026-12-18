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
  constructor(api, tabs = new TabLink(), historyApi = null, playerId = null) {
    this.api = api;
    this.historyApi = historyApi;
    this.playerId = playerId;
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
    this.phase = "lobby";
    this.board = Helpers.emptyBoard();
    this.result = null;
    this.scores = { X: 0, O: 0, D: 0 };
    this.round = 0;
    this.counted = false;
    this.rematchRequested = false;
    this.rematchPrompt = false;
    this.rematchInvite = false;
    this.signalsBusy = false;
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
      rematchPrompt: this.rematchPrompt,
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
    if (!created.ok) return { ok: false, reason: "KEY_IN_USE" };
    if (created.tile !== "X") {
      await this.api.reset(key);
      await this.api.createGame(key);
      return { ok: false, reason: "KEY_IN_USE" };
    }
    this.begin(key, "host", "X");
    return { ok: true };
  }

  async join(key) {
    const created = await this.api.createGame(key);
    if (!created.ok) return { ok: false, reason: "FULL" };
    if (created.tile === "X") {
      await this.api.reset(key).catch(() => {});
      return { ok: false, reason: "NOT_FOUND" };
    }
    this.begin(key, "guest", "O");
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
    this.checkSignals();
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
      await this.api.reset(key);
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
      const started = await this.api.check(key);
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

  handleNotStarted() {
    if (this.phase === "playing" || this.phase === "rolling") {
      this.missCount++;
      if (this.missCount >= CONFIG.MISS_LIMIT) this.end(this.role === "spectator" ? "GAME_ENDED" : "OPPONENT_LEFT");
      return;
    }
    if (this.phase === "finished" && !this.rematchRequested) {
      this.missCount++;
      if (this.missCount < CONFIG.MISS_LIMIT) return;
      if (this.role === "spectator") this.end("GAME_ENDED");
      else if (!this.rematchPrompt) {
        this.rematchPrompt = true;
        this.publish();
      }
      return;
    }
    this.missCount = 0;
  }

  // Reads the rematch/leave signals the other player sent through the history
  // service. It never joins a game on its own: a rematch invite is only shown,
  // and the player chooses REMATCH or EXIT in the popup.
  async checkSignals() {
    if (!this.historyApi || !this.playerId || this.vsBot || this.role === "spectator") return;
    if (!this.key || !this.round || this.signalsBusy) return;
    const watching = this.phase === "finished" || (this.phase === "waiting" && this.rematchRequested);
    if (!watching) return;

    this.signalsBusy = true;
    const key = this.key;
    const round = this.round;
    try {
      const state = await this.historyApi.signals(key, round);
      if (key !== this.key || round !== this.round || this.phase === "ended") return;
      const fromOpponent = (list) => (list || []).filter((id) => id !== this.playerId);
      if (fromOpponent(state.leave).length) {
        this.end("OPPONENT_LEFT");
        return;
      }
      if (fromOpponent(state.rematch).length && !this.rematchRequested && !this.rematchInvite) {
        this.rematchInvite = true;
        this.publish();
      }
    } catch (error) {
    } finally {
      this.signalsBusy = false;
    }
  }

  async sendSignal(type) {
    if (!this.historyApi || !this.playerId || this.vsBot || this.role === "spectator") return;
    if (!this.key || !this.round) return;
    try {
      if (type === "rematch") await this.historyApi.signalRematch(this.key, this.playerId, this.round);
      else await this.historyApi.signalLeave(this.key, this.playerId, this.round);
    } catch (error) {
    }
  }

  acceptRematch() {
    if (this.phase !== "finished" || !this.rematchInvite) return { ok: false, reason: "NO_INVITE" };
    this.rematchInvite = false;
    return this.playAgain();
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
      this.rematchPrompt = false;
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
    this.rematchPrompt = false;
    this.rematchInvite = false;
    clearTimeout(this.rollTimer);
    clearTimeout(this.rollStartTimer);
    this.publish();
  }

  async rollDice() {
    if (this.phase !== "rolling" || this.rollPressed) return;
    this.rollPressed = true;
    this.publish();

    if (this.vsBot || this.role === "spectator" || !this.historyApi || !this.myTile) return this.playRoll(0);

    const key = this.key;
    const round = this.round;
    const dice = this.dice;
    const deadline = Date.now() + CONFIG.ROLL_SYNC_TIMEOUT_MS;
    try {
      for (;;) {
        const reply = await this.historyApi.rollDice(key, this.myTile, round);
        if (!this.stillRolling(key, round, dice)) return;
        if (reply.status === "GO") return this.playRoll(reply.delayMs || 0);
        if (Date.now() >= deadline) return this.playRoll(0);
        await new Promise((resolve) => setTimeout(resolve, CONFIG.ROLL_SYNC_POLL_MS));
      }
    } catch {
      if (this.stillRolling(key, round, dice)) this.playRoll(0);
    }
  }

  stillRolling(key, round, dice) {
    return this.phase === "rolling" && this.key === key && this.round === round && this.dice === dice;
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
      await this.api.move(this.key, this.myTile, y, x);
      this.locked = false;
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
      await this.sendSignal("rematch");
      if (await this.api.check(this.key)) {
        await this.api.reset(this.key);
        await this.api.createGame(this.key).catch(() => {});
      } else {
        const created = await this.api.createGame(this.key);
        if (created.ok && created.tile === "X") {
          await this.api.reset(this.key).catch(() => {});
          this.end("OPPONENT_LEFT");
          return { ok: false, reason: "ENDED" };
        }
      }
      this.tabs.send({ type: "rematch", seat: this.seat() });
      this.rematchRequested = true;
      this.rematchPrompt = false;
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
    const showScore = !alreadyOver && this.role !== "spectator" && this.round > 0;
    this.locked = true;
    this.stopPolling();

    try {
      if (this.isPlayer() && key && !alreadyOver) {
        await this.sendSignal("leave");
        this.tabs.send({ type: "ended", seat: this.seat(), reason: "YOU_LEFT" });
        await this.api.reset(key);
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

  onPageHide() {
    if (this.role === "spectator") return;
    if (!this.isPlayer() || !this.isActive()) return;
    const key = this.key;
    this.tabs.send({ type: "ended", seat: this.seat(), reason: "TAB_CLOSED" });
    this.clearSession();
    this.api.reset(key).catch(() => {});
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

      const started = await this.api.check(saved.key);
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
      this.ticketWritten = false;
      this.startPresence();

      if (!started || saved.phase === "waiting") {
        this.phase = "waiting";
        this.rematchRequested = saved.phase === "waiting" && saved.round > 0;
        this.publish();
        this.startPolling();
        return true;
      }

      const board = await this.api.board(saved.key);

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
