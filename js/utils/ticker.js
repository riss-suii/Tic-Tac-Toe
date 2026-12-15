// A repeating timer that keeps its pace in background tabs.
// Browsers slow down setInterval in hidden tabs (to once a second, and after a few
// minutes to once a minute), which would make a hidden tab late to notice that its
// opponent left or made a move. A worker's timer is not
// slowed down, so the worker does the counting and the page reacts to its messages.
// If workers are not available, it falls back to a plain setInterval.
export class Ticker {
  constructor(ms, handler) {
    this.ms = ms;
    this.handler = handler;
    this.worker = null;
    this.interval = null;
  }

  start() {
    this.stop();
    try {
      const code = "let t=null;onmessage=(e)=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(1),e.data);};";
      const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      const worker = new Worker(url);
      this.worker = worker;
      worker.onmessage = () => this.handler();
      worker.onerror = () => {
        if (this.worker !== worker) return;
        this.worker = null;
        worker.terminate();
        this.useInterval();
      };
      worker.postMessage(this.ms);
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (error) {
      this.worker = null;
      this.useInterval();
    }
  }

  useInterval() {
    if (!this.interval) this.interval = setInterval(() => this.handler(), this.ms);
  }

  stop() {
    if (this.worker) {
      this.worker.postMessage(0);
      this.worker.terminate();
      this.worker = null;
    }
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
  }

  get running() {
    return Boolean(this.worker || this.interval);
  }
}
