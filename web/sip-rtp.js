"use strict";

// One RTP/UDP audio endpoint for the gateway: PCMU/8000 only. It is transport
// only for now — the WASAPI/Go bridge will feed sendPcm() and play onPcm()
// samples once the media layer is wired in.

const dgram = require("node:dgram");
const crypto = require("node:crypto");
const { parseRtpPacket, decodePcmu, RtpPcmuSender, PCMU_PAYLOAD_TYPE, PCMU_FRAME_SAMPLES } = require("./sip-media");

class SipRtpSession {
  constructor({ host = "127.0.0.1", port = 0, ssrc, sequence, timestamp = 0, onPcm = null, logger = null, now = Date.now } = {}) {
    this.host = host;
    this.port = port;
    this.ssrc = ssrc === undefined ? crypto.randomBytes(4).readUInt32BE(0) : (ssrc >>> 0);
    this.sender = new RtpPcmuSender({
      ssrc: this.ssrc,
      sequence: sequence === undefined ? crypto.randomBytes(2).readUInt16BE(0) : sequence,
      timestamp,
    });
    this.socket = null;
    this.remote = null;
    this.onPcm = typeof onPcm === "function" ? onPcm : null;
    this.logger = logger;
    this.now = now;
    this.stats = { rxPackets: 0, txPackets: 0, dropped: 0, lastRxAt: null, lastTxAt: null };
  }

  address() {
    return this.socket ? this.socket.address() : null;
  }

  setRemote(address, port) {
    if (!address || !Number.isInteger(port) || port < 1 || port > 65535) return false;
    this.remote = { address: String(address), port };
    return true;
  }

  start() {
    if (this.socket) return Promise.resolve(this.address());
    return new Promise((resolve, reject) => {
      const socket = dgram.createSocket("udp4");
      this.socket = socket;
      const fail = (error) => { this.socket = null; try { socket.close(); } catch {} reject(error); };
      socket.once("error", fail);
      socket.on("message", (buffer, rinfo) => this.receive(buffer, rinfo));
      socket.bind(this.port, this.host, () => {
        socket.removeListener("error", fail);
        socket.on("error", (error) => this.logger?.error?.("RTP socket error: " + error.message));
        this.port = socket.address().port;
        resolve(socket.address());
      });
    });
  }

  receive(buffer, rinfo) {
    const packet = parseRtpPacket(buffer);
    if (!packet || packet.payloadType !== PCMU_PAYLOAD_TYPE || packet.payload.length !== PCMU_FRAME_SAMPLES) {
      this.stats.dropped += 1;
      return false;
    }
    this.stats.rxPackets += 1;
    this.stats.lastRxAt = this.now();
    if (this.onPcm) {
      try { this.onPcm(decodePcmu(packet.payload), packet, rinfo); }
      catch (error) { this.logger?.error?.("RTP PCM handler error: " + error.message); }
    }
    return true;
  }

  // Takes 16-bit PCM samples (20 ms = 160 samples at 8 kHz), encodes PCMU and
  // sends one RTP packet to the SDP-negotiated address. Returns false if the
  // session is not ready yet.
  sendPcm(samples) {
    if (!this.socket || !this.remote || !samples || samples.length !== PCMU_FRAME_SAMPLES) return false;
    const rtp = this.sender.packet(samples);
    this.socket.send(rtp, this.remote.port, this.remote.address, (error) => {
      if (error) this.logger?.error?.("RTP send failed: " + error.message);
    });
    this.stats.txPackets += 1;
    this.stats.lastTxAt = this.now();
    return true;
  }

  stop() {
    const socket = this.socket;
    this.socket = null;
    if (!socket) return Promise.resolve();
    return new Promise((resolve) => { try { socket.close(resolve); } catch { resolve(); } });
  }
}

module.exports = { SipRtpSession };
