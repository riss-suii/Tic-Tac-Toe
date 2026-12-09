class GameSession {
  constructor(api) {
    this.api = api;
    this.listeners = {};
    this.timer = null;
    this.botTimer = null;
    this.clear();
  }

  clear() {
    this.stopPolling();
    clearTimeout(this.botTimer);
    this.vsBot = false;
    this.first = "X"; 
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
      result: this.result,
      scores: { ...this.scores },
      round: this.round,
      rematchRequested: this.rematchRequested,
      rematchInvite: this.rematchInvite,
      endReason: this.endReason,
      vsBot: this.vsBot
    };
  }

  publish() {
    this.emit("state", this.snapshot());
  }

  async host(key) {
    const status = await this.api.check(key);
    if (status.exists) return { ok: false, reason: "KEY_IN_USE" };
    await this.api.createGame(key);
    this.begin(key, "host", "X");
    return { ok: true };
  }

  async join(key) {
    const status = await this.api.check(key);
    if (!status.exists) return { ok: false, reason: "NOT_FOUND" };
    if (status.started) return { ok: false, reason: "FULL" };
    await this.api.createGame(key);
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
    this.role = "solo"
    this.myTile = "X"
    this.round = 1;
    this.startRound(Helpers.emptyBoard());
  }

  begin(key, role, tile) {
    this.clear();
    this.key = key;
    this.role = role;
    this.myTile = tile;
    this.phase = "waiting";
    this.publish();
    this.startPolling();
  }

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

  async poll() {
    if (this.busy || this.locked || this.phase === "lobby" || this.phase === "ended") return;
    this.busy = true;
    const key = this.key;

    try {
      const status = await this.api.check(key);
      if (key !== this.key || this.locked) return;
      this.netErrors = 0;

      if (!status.exists) {
        this.handleMissing();
        return;
      }
      this.missCount = 0;

      if (!status.started) {
        this.handleNotStarted();
        return;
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

  handleMissing() {
    this.missCount++;
    if (this.missCount < CONFIG.MISS_LIMIT) return;
    this.end(this.role === "spectator" ? "GAME_ENDED" : "OPPONENT_LEFT");
  }

  handleNotStarted() {
    if (this.phase === "finished" && !this.rematchRequested && !this.rematchInvite) {
      this.rematchInvite = true;
      this.publish();
    }
  }

  applyBoard(board) {
    const newRound = this.phase === "waiting" || (this.phase === "finished" && Helpers.isBoardEmpty(board));

    if (newRound) {
      this.round++;
      this.counted = false;
      this.result = null;
      this.rematchRequested = false;
      this.rematchInvite = false;

      this.startRound(board);
      return;
    }

    if (this.phase === "playing" && !Helpers.sameBoard(board, this.board)) {
      this.board = board;
      this.checkResult();
      this.publish();
    }
  }

  startRound(board) {
    this.first = "X";
    this.board = board;
    this.phase = "playing";
    this.checkResult();
    this.publish();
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

  end(reason) {
    this.stopPolling();
    this.phase = "ended";
    this.endReason = reason;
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
    this.board[index] = this.myTile; // show it right away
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

  botTurn() {
    clearTimeout(this.botTimer);
    this.botTimer = setTimeout(() => {
      if (!this.vsBot || this.phase !== "playing") return;
      const index = this.bestMove("O");
      if (index === -1) return;
      this.board[index] = "O";
      this.checkResult();
      this.publish();
    }, 600);
  }

  bestMove(tile) {
    const other = tile === "X" ? "O" : "X";
    const empty = this.board.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
    if (!empty.length) return -1;

    const finds = (who) =>
      empty.find((i) => {
        const copy = [...this.board];
        copy[i] = who;
        return Helpers.checkWin(copy);
      });

    const win = finds(tile);
    if (win !== undefined) return win;
    const block = finds(other);
    if (block !== undefined) return block;
    for (const i of [4, 0, 2, 6, 8, 1, 3, 5, 7]) if (empty.includes(i)) return i;
  }

  async playAgain() {
    if (this.role === "spectator" || this.phase !== "finished") return { ok: false, reason: "NOT_FINISHED" };

    if (this.vsBot) {
      this.result = null;
      this.counted = false;
      this.round++;
      this.startRound(Helpers.emptyBoard());
      return { ok: true };
    }
    this.locked = true;

    try {
      const status = await this.api.check(this.key);
      if (status.exists && !status.started) {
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
    const isPlayer = this.role === "host" || this.role === "guest";
    const key = this.key;
    const alreadyOver = this.phase === "ended";
    this.locked = true;
    this.stopPolling();

    try {
      if (isPlayer && key && !alreadyOver) await this.api.reset(key);
    } catch (error) {
    }

    this.clear();
    this.publish();
  }

  leaveSilently() {
    const isPlayer = this.role === "host" || this.role === "guest";
    if (isPlayer && this.key && this.phase !== "lobby" && this.phase !== "ended") {
      try {
        const result = this.api.reset(this.key);
        if (result && result.catch) result.catch(() => {});
      } catch (error) {
      }
    }
  }
}
