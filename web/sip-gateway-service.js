"use strict";

// Polls the AT call snapshot and drives the SIP endpoint + RTP session. This is
// the first piece that makes the individually tested parts act like a gateway.
// It still has no bridge to the module's audio device; it only negotiates the
// addresses and call signaling.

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
    this.pendingMisses = 0;
    this.pollIntervalMs = pollIntervalMs;
    this.logger = logger;
    this.timer = null;
    this.running = false;
    this.polling = false;
    this.incomingKey = "";
    this.remoteKey = "";
  }

  schedule(delay) {
    this.timer = setTimeout(() => {
      this.timer = null;
      this.pollOnce().finally(() => { if (this.running) this.schedule(this.pollIntervalMs); });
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
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.audio && this.audioOn) {
      this.audioOn = false;
      try { await this.audio.stop(); } catch (error) { this.logger?.error?.("SIP call audio stop failed: " + error.message); }
    }
    try { await this.rtp.stop(); } finally { await this.endpoint.stop(); }
  }

  async pollOnce() {
    if (this.polling) return;
    this.polling = true;
    try {
      const snapshot = await this.callHandler.snapshot();
      this.lastSnapshot = snapshot;
      await this.applySnapshot(snapshot);
    } catch (error) {
      this.logger?.error?.("SIP call poll failed: " + error.message);
    } finally {
      this.polling = false;
    }
  }

  useRemote(remote) {
    if (!remote || !remote.address || !Number.isInteger(remote.port)) return false;
    const key = remote.address + ":" + remote.port;
    if (key !== this.remoteKey) { this.rtp.setRemote(remote.address, remote.port); this.remoteKey = key; }
    return true;
  }

  // Started only once signaling has an established media pair. The controller
  // is idempotent and serialized; a failed start is retried on the next poll.
  ensureAudio(wanted) {
    if (!this.audio || wanted === this.audioOn) return;
    this.audioOn = wanted;
    Promise.resolve(wanted ? this.audio.start() : this.audio.stop()).catch((error) => {
      if (wanted && this.audioOn) this.audioOn = false;
      this.logger?.error?.("SIP call audio " + (wanted ? "start" : "stop") + " failed: " + error.message);
    });
  }

  // Returns a short action label, mostly for tests and the gateway log later.
  async applySnapshot(snapshot) {
    if (!snapshot?.ok) return "unavailable";
    const live = (snapshot.voiceCalls || []).filter((call) => call && call.state !== "disconnected");

    const pending = this.endpoint.pendingInvite;
    if (pending) {
      if (pending.state === "ringing" && live.some((call) => call.state === "active")) {
        if (!pending.remoteMedia) return "outbound_no_remote_media";
        this.useRemote(pending.remoteMedia);
        if (this.endpoint.acceptInvite({ localPort: this.rtp.address()?.port })) { this.ensureAudio(true); return "accept"; }
      }
      const established = ["accepted", "active"].includes(pending.state);
      if (established && live.length) this.ensureAudio(true);
      if (established && live.length === 0) {
        this.ensureAudio(false);
        if (this.endpoint.endOutboundByModule()) return "bye";
      }
      // Snapshot parsing and the AT dial result are asynchronous. Requiring two
      // consecutive empty snapshots avoids terminating a call that has only just
      // started dialing but has not appeared in CLCC yet.
      if (pending.state === "ringing" && live.length === 0) {
        this.pendingMisses += 1;
        if (this.pendingMisses >= 2) {
          this.pendingMisses = 0;
          this.ensureAudio(false);
          if (this.endpoint.abortPendingInvite(480)) return "terminated";
        }
      } else if (pending.state === "ringing") this.pendingMisses = 0;
      return "outbound_wait";
    }
    this.pendingMisses = 0;

    const incoming = this.endpoint.phoneInvite;
    if (incoming) {
      if (incoming.remoteMedia) this.useRemote(incoming.remoteMedia);
      if (incoming.state === "active" && incoming.remoteMedia && live.some((call) => call.state === "active")) this.ensureAudio(true);
      if (incoming.state === "active" && live.length === 0) {
        this.ensureAudio(false);
        if (this.endpoint.endIncomingByModule()) return "bye";
      }
      if (["calling", "ringing"].includes(incoming.state) && live.length === 0) {
        this.ensureAudio(false);
        if (this.endpoint.cancelPhoneInvite()) return "cancelled";
      }
      return "incoming_wait";
    }

    const ring = live.find((call) => call.state === "incoming");
    if (!ring) { this.ensureAudio(false); this.incomingKey = ""; this.remoteKey = ""; return "idle"; }
    const key = `${ring.id}:${ring.direction}:${ring.number || ""}`;
    if (key === this.incomingKey) return "incoming_seen";
    const localPort = this.rtp.address()?.port;
    if (!localPort) return "rtp_not_started";
    if (this.endpoint.inviteRegistered({ number: ring.number || "", mediaPort: localPort })) {
      this.incomingKey = key;
      return "invite";
    }
    return "invite_failed";
  }
}

module.exports = { SipGatewayService };
