class RefreshScheduler {
  constructor(refresh, notify, clock = {}) {
    this.refresh = refresh;
    this.notify = notify;
    this.now = clock.now || Date.now;
    this.startTimer = clock.startTimer || setInterval;
    this.stopTimer = clock.stopTimer || clearInterval;
    this.entries = new Map();
    this.timer = null;
  }

  start(sourceId, seconds) {
    if (!Number.isSafeInteger(sourceId) || sourceId < 1 ||
        !Number.isSafeInteger(seconds) || seconds < 1 || seconds > 86400) {
      throw new Error('El intervalo debe ser un número entero entre 1 y 86400 segundos.');
    }
    const previous = this.entries.get(sourceId);
    if (previous?.controller) previous.controller.abort();
    const entry = { seconds, nextAt: this.now() + seconds * 1000, running: false, controller: null };
    this.entries.set(sourceId, entry);
    if (!this.timer) this.timer = this.startTimer(() => this.tick(), 1000);
    this.send(sourceId, entry);
  }

  raiseMinimum(sourceId, minimum) {
    const entry = this.entries.get(sourceId);
    if (entry && entry.seconds < minimum) this.start(sourceId, minimum);
  }

  stop(sourceId) {
    const entry = this.entries.get(sourceId);
    if (entry?.controller) entry.controller.abort();
    if (this.entries.delete(sourceId)) this.notify({ kind: 'stopped', sourceId });
    if (!this.entries.size && this.timer) {
      this.stopTimer(this.timer);
      this.timer = null;
    }
  }

  stopAll() {
    for (const id of [...this.entries.keys()]) this.stop(id);
  }

  send(sourceId, entry) {
    this.notify({ kind: 'state', sourceId, seconds: entry.seconds, running: entry.running,
      remainingSeconds: entry.running ? 0 : Math.max(0, Math.ceil((entry.nextAt - this.now()) / 1000)) });
  }

  tick() {
    for (const [sourceId, entry] of this.entries) {
      if (!entry.running && this.now() >= entry.nextAt) {
        entry.running = true;
        entry.controller = new AbortController();
        this.send(sourceId, entry);
        const active = () => this.entries.get(sourceId) === entry;
        Promise.resolve().then(() => this.refresh(sourceId, active, entry.controller.signal)).then((result) => {
          if (active() && result) this.notify({ kind: 'updated', sourceId, ...result });
        }, (error) => {
          if (active()) this.notify({ kind: 'error', sourceId, message: error.message });
        }).finally(() => {
          if (active()) {
            entry.running = false;
            entry.controller = null;
            entry.nextAt = this.now() + entry.seconds * 1000;
            this.send(sourceId, entry);
          }
        });
      } else {
        this.send(sourceId, entry);
      }
    }
  }
}

module.exports = { RefreshScheduler };
