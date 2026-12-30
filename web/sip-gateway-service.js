"use strict";

// One SIP dialog owns at most one cellular voice call and one audio bridge.
function sameVoice(expected, call) {
  if (call.id !== expected.id || call.direction !== expected.direction) return false;
  return !expected.number || !call.number || expected.number === call.number;
}

class SipGatewayService {
  constructor({ endpoint, callHandler, rtp, audio = null, pollIntervalMs = 1000, logger = null } = {}) {
    if (!endpoint) throw new TypeError("endpoint is required");
    if (!rtp) throw new TypeError("rtp is required");
    this.endpoint = endpoint;
    this.callHandler = callHandler || endpoint.callHandler;
    if (!this.callHandler || typeof this.callHandler.snapshot !== "function") throw new TypeError("callHandler.snapshot is required");
    this.rtp = rtp;
    this.audio = audio;
    this.audioOn = false;
    this.audioTask = Promise.resolve();
    this.audioState = audio ? "off" : "disabled";
    this.generation = 0;
    this.endpoint.onDialogReleased = () => {
      this.ensureAudio(false);
      this.incomingKey = "";
    };
    this.pollIntervalMs = pollIntervalMs;
    this.logger = logger;
    this.timer = null;
    this.running = false;
    this.polling = false;
    this.incomingKey = "";
    this.remoteKey = "";
  }

  schedule(delay) {
    const generation = this.generation;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.pollOnce().finally(() => {
        if (this.running && this.generation === generation) this.schedule(this.pollIntervalMs);
      });
    }, delay);
    this.timer.unref?.();
  }

  async start() {
    if (this.running) return;
    await this.rtp.start();
    try { await this.endpoint.start(); }
    catch (error) { await this.rtp.stop(); throw error; }
    this.running = true;
    this.schedule(0);
  }

  async stop() {
    this.running = false;
    this.generation++;
    this.polling = false;
    this.incomingKey = "";
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.ensureAudio(false);
    await Promise.all([this.endpoint.stop(), this.rtp.stop(), this.audioTask]);
  }

  async pollOnce() {
    if (!this.running || this.polling) return;
    const generation = this.generation;
    const dialog = this.endpoint.pendingInvite || this.endpoint.phoneInvite;
    this.polling = true;
    try {
      const snapshot = await this.callHandler.snapshot();
      if (!this.running || this.generation !== generation ||
          dialog !== (this.endpoint.pendingInvite || this.endpoint.phoneInvite)) return;
      this.lastSnapshot = snapshot;
      await this.applySnapshot(snapshot);
    } catch (error) {
      this.logger?.error?.("SIP call poll failed: " + error.message);
    } finally {
      if (this.generation === generation) this.polling = false;
    }
  }

  useRemote(remote) {
    if (!remote || !remote.address || !Number.isInteger(remote.port)) return false;
    const key = remote.address + ":" + remote.port;
    if (key !== this.remoteKey) {
      if (!this.rtp.setRemote(remote.address, remote.port)) return false;
      this.remoteKey = key;
    }
    return true;
  }

  // Started only once signaling has an established media pair. The controller
  // is idempotent and serialized; a failed start is retried on the next poll.
  ensureAudio(wanted, stoppedState = "off") {
    if (!wanted) {
      this.remoteKey = "";
      this.rtp.remote = null;
    }
    if (!this.audio || wanted === this.audioOn) return;
    this.audioOn = wanted;
    this.audioState = wanted ? "starting" : "stopping";
    const started = Date.now();
    const task = Promise.resolve(wanted ? this.audio.start() : this.audio.stop()).then(() => {
      if (this.audioTask !== task) return;
      this.audioState = wanted ? "connected" : stoppedState;
      this.logger?.info?.("SIP audio " + this.audioState + " in " + (Date.now() - started) + "ms");
    }).catch((error) => {
      if (this.audioTask === task) {
        this.audioOn = false;
        this.audioState = wanted ? "start_failed" : "stop_failed";
      }
      this.logger?.error?.("SIP call audio " + (wanted ? "start" : "stop") + " failed: " + error.message);
    });
    this.audioTask = task;
  }

  // Returns a short action label, mostly for tests and the gateway log later.
  async applySnapshot(snapshot) {
    const pending = this.endpoint.pendingInvite;
    const disconnected = this.audioOn && this.audio?.disconnected;
    if (disconnected) {
      this.logger?.warn?.("SIP audio bridge exited; releasing route before next call check");
      this.ensureAudio(false, "disconnected");
    }
    if (!snapshot?.ok || !Array.isArray(snapshot.voiceCalls)) {
      if (pending) pending.misses = 0;
      return "unavailable";
    }
    const live = snapshot.voiceCalls.filter(call => call && call.state !== "disconnected");
    const dialog = pending || this.endpoint.phoneInvite;
    if (dialog) {
      const wait = pending ? "outbound_wait" : "incoming_wait";
      if (["ending", "cancelling", "trying"].includes(dialog.state)) return wait;
      const direction = pending ? "outgoing" : "incoming";
      const call = live.length === 1 ? live[0] : null;
      const idle = !live.length && snapshot.activity === 0;
      // Never infer a hangup solely from an empty CLCC list. An uncertain
      // snapshot or call waiting cannot authorize a different audio source.
      const replaced = live.length && (dialog.voice
        ? !live.some(row => sameVoice(dialog.voice, row))
        : !live.some(row => row.direction === direction));
      if (!idle) dialog.misses = 0;
      if (idle || replaced) {
        this.ensureAudio(false);
        if (pending && pending.state === "ringing") {
          // Give a just-dialed call two consecutive idle samples to appear.
          dialog.misses = (dialog.misses || 0) + 1;
          if ((replaced || dialog.misses >= 2) && this.endpoint.abortPendingInvite(480)) return "terminated";
        } else if (!pending && ["calling", "ringing"].includes(dialog.state)) {
          if (this.endpoint.cancelPhoneInvite()) return "cancelled";
        } else if (pending ? this.endpoint.endOutboundByModule() : this.endpoint.endIncomingByModule()) {
          return "bye";
        }
        return wait;
      }
      if (!call || call.direction !== direction || !Number.isInteger(call.id) || call.multiparty) {
        this.ensureAudio(false);
        return wait;
      }
      if (!dialog.voice) dialog.voice = { id: call.id, direction, number: call.number };
      if (!dialog.voice.number && call.number) dialog.voice.number = call.number;
      if (call.state !== "active" || !dialog.remoteMedia) {
        this.ensureAudio(false);
        return wait;
      }
      if (disconnected) return "bridge_disconnected";
      const accepted = pending && pending.state === "ringing" &&
        this.endpoint.acceptInvite({ localPort: this.rtp.address()?.port });
      if (["accepted", "active"].includes(dialog.state)) this.ensureAudio(this.useRemote(dialog.remoteMedia));
      return accepted ? "accept" : wait;
    }

    const ring = live.length === 1 && live[0].state === "incoming" ? live[0] : null;
    if (!ring) { this.ensureAudio(false); this.incomingKey = ""; this.remoteKey = ""; return "idle"; }
    const key = `${ring.id}:${ring.direction}:${ring.number || ""}`;
    if (key === this.incomingKey) return "incoming_seen";
    const localPort = this.rtp.address()?.port;
    if (!localPort) return "rtp_not_started";
    if (this.endpoint.inviteRegistered({ number: ring.number || "", mediaPort: localPort })) {
      this.endpoint.phoneInvite.voice = { id: ring.id, direction: ring.direction, number: ring.number };
      this.incomingKey = key;
      return "invite";
    }
    return "invite_failed";
  }
}

module.exports = { SipGatewayService };
