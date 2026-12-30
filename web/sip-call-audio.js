"use strict";

// Serializes the two pieces that must start/stop together for a SIP call:
//   1. the module voice route (ADB / voiceRuntime.startRoute)
//   2. the WASAPI <-> RTP audio bridge
// A failed bridge start rolls the voice route back. start()/stop() are idempotent
// and serialized so a quick hangup cannot interleave with an in-progress start.

class SipCallAudioController {
  constructor({ voiceRuntime, bridge, logger = null } = {}) {
    if (!voiceRuntime || typeof voiceRuntime.startRoute !== "function" || typeof voiceRuntime.stopRoute !== "function") {
      throw new TypeError("voiceRuntime.startRoute/stopRoute are required");
    }
    if (!bridge || typeof bridge.start !== "function" || typeof bridge.stop !== "function") {
      throw new TypeError("an audio bridge is required");
    }
    this.voiceRuntime = voiceRuntime;
    this.bridge = bridge;
    this.logger = logger;
    this.active = false;
    this.queue = Promise.resolve();
  }

  serialize(task) {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => {});
    return next;
  }

  get disconnected() { return this.active && this.bridge.running === false; }

  diagnostics() {
    return this.active ? this.bridge.diagnostics?.() ?? null : null;
  }

  start() {
    return this.serialize(async () => {
      if (this.active) return true;
      const route = await this.voiceRuntime.startRoute();
      if (!route || route.ok === false || route.active !== true) throw new Error("The module voice route did not start.");
      try { await this.bridge.start(); }
      catch (error) {
        try { await this.voiceRuntime.stopRoute(); } catch {}
        throw error;
      }
      this.active = true;
      return true;
    });
  }

  stop() {
    return this.serialize(async () => {
      if (!this.active) return true;
      this.active = false;
      let failure = null;
      try { await this.bridge.stop(); } catch (error) { failure = error; }
      try { await this.voiceRuntime.stopRoute(); } catch (error) { failure = failure || error; }
      if (failure) {
        this.logger?.error?.("SIP call audio stop failed: " + failure.message);
        throw failure;
      }
      return true;
    });
  }
}

module.exports = { SipCallAudioController };
