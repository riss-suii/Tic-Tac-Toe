// Talks to the other tabs of this same browser (same page address), nothing to do with the server.
// It is how a duplicated tab finds out about its twin, how a twin learns that the other one
// was closed, and how both end together when one of them ends the game.
const CHANNEL = "mario-ttt-tabs";

export class TabLink {
  constructor() {
    this.id = Math.random().toString(36).slice(2) + Date.now().toString(36); // this page load
    this.handlers = {};
    this.channel = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        this.channel = new BroadcastChannel(CHANNEL);
        this.channel.onmessage = (event) => this.receive(event.data);
      }
    } catch (error) {
      this.channel = null;
    }
  }

  static newToken() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  on(type, handler) {
    this.handlers[type] = handler;
  }

  send(message) {
    if (!this.channel) return;
    try {
      this.channel.postMessage({ ...message, from: this.id });
    } catch (error) {
    }
  }

  receive(message) {
    if (!message || message.from === this.id) return;
    const handler = this.handlers[message.type];
    if (handler) handler(message);
  }

  // Is another open tab already using this saved-session token? A reloaded tab keeps its token while
  // its old page is gone, but a duplicated tab starts with a copy of it while the original is still open.
  isTokenLive(token, waitMs = 300) {
    if (!this.channel || !token) return Promise.resolve(false);
    return new Promise((resolve) => {
      const previous = this.handlers.here;
      const finish = (live) => {
        clearTimeout(timer);
        this.handlers.here = previous;
        resolve(live);
      };
      const timer = setTimeout(() => finish(false), waitMs);
      this.handlers.here = (message) => {
        if (message.token === token) finish(true);
        else if (previous) previous(message);
      };
      this.send({ type: "who", token });
    });
  }
}
