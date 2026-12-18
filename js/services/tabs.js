import { attempt } from "../utils/safe.js";

const CHANNEL = "mario-ttt-tabs";

export class TabLink {
  constructor() {
    this.id = Math.random().toString(36).slice(2) + Date.now().toString(36);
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
    attempt(() => this.channel.postMessage({ ...message, from: this.id }));
  }

  receive(message) {
    if (!message || message.from === this.id) return;
    const handler = this.handlers[message.type];
    if (handler) handler(message);
  }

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
