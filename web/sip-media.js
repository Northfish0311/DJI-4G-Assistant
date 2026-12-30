"use strict";

// Minimal SDP + RTP + G.711 PCMU helpers for the Windows SIP gateway.
// Only the one codec we plan to support first (PCMU/8000, 20 ms frames).

const RTP_HEADER_BYTES = 12;
const RTP_VERSION = 2;
const PCMU_PAYLOAD_TYPE = 0;
const PCMU_RATE = 8000;
const PCMU_FRAME_SAMPLES = 160; // 20 ms at 8 kHz

// ITU-T G.711 mu-law, the same mapping used by standard PCMU/8000 RTP.
function encodePcmuSample(sample) {
  const value = Math.max(-32768, Math.min(32767, Math.round(Number(sample) || 0)));
  const sign = value < 0 ? 0x80 : 0;
  const magnitude = Math.min(Math.abs(value), 32635) + 0x84;
  let exponent = 7;
  let mask = 0x4000;
  while (exponent > 0 && !(magnitude & mask)) { exponent -= 1; mask >>= 1; }
  const mantissa = (magnitude >> (exponent + 3)) & 0x0f;
  return (~(sign | (exponent << 4) | mantissa)) & 0xff;
}

function decodePcmuSample(byte) {
  const value = (~(Number(byte) || 0)) & 0xff;
  const exponent = (value >> 4) & 0x07;
  const magnitude = ((value & 0x0f) << 3) + 0x84;
  const sample = (magnitude << exponent) - 0x84;
  return value & 0x80 ? -sample : sample;
}

function encodePcmu(samples) {
  const output = Buffer.alloc(samples.length);
  for (let i = 0; i < samples.length; i += 1) output[i] = encodePcmuSample(samples[i]);
  return output;
}

function decodePcmu(bytes) {
  const output = new Int16Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) output[i] = decodePcmuSample(bytes[i]);
  return output;
}

function buildRtpPacket({ payloadType = PCMU_PAYLOAD_TYPE, marker = false, sequence = 0, timestamp = 0, ssrc = 0, payload }) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload || []);
  const packet = Buffer.alloc(RTP_HEADER_BYTES + body.length);
  packet[0] = (RTP_VERSION << 6);
  packet[1] = (marker ? 0x80 : 0) | (payloadType & 0x7f);
  packet.writeUInt16BE(sequence & 0xffff, 2);
  packet.writeUInt32BE(timestamp >>> 0, 4);
  packet.writeUInt32BE(ssrc >>> 0, 8);
  body.copy(packet, RTP_HEADER_BYTES);
  return packet;
}

// Returns null for anything that is not a well-formed RTP v2 packet.
function parseRtpPacket(buffer) {
  const packet = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (packet.length < RTP_HEADER_BYTES) return null;
  const version = packet[0] >> 6;
  if (version !== RTP_VERSION) return null;
  const padding = Boolean(packet[0] & 0x20);
  const extension = Boolean(packet[0] & 0x10);
  const csrcCount = packet[0] & 0x0f;
  let offset = RTP_HEADER_BYTES + csrcCount * 4;
  if (offset > packet.length) return null;
  if (extension) {
    if (offset + 4 > packet.length) return null;
    const words = packet.readUInt16BE(offset + 2);
    offset += 4 + words * 4;
    if (offset > packet.length) return null;
  }
  let end = packet.length;
  if (padding) {
    const count = packet[packet.length - 1];
    if (count < 1 || offset + count > end) return null;
    end -= count;
  }
  if (offset > end) return null;
  return {
    version, padding, extension, csrcCount,
    marker: Boolean(packet[1] & 0x80),
    payloadType: packet[1] & 0x7f,
    sequence: packet.readUInt16BE(2),
    timestamp: packet.readUInt32BE(4),
    ssrc: packet.readUInt32BE(8),
    payload: packet.subarray(offset, end),
  };
}

// Small sender state for one audio stream: 20 ms = 160 samples = 160 timestamp
// ticks at 8 kHz. Callers pass decoded PCM samples; this handles PCMU + RTP.
class RtpPcmuSender {
  constructor({ ssrc = 1, sequence = 0, timestamp = 0 } = {}) {
    this.ssrc = ssrc >>> 0;
    this.sequence = sequence & 0xffff;
    this.timestamp = timestamp >>> 0;
  }

  packet(samples) {
    const payload = encodePcmu(samples);
    const packet = buildRtpPacket({ sequence: this.sequence, timestamp: this.timestamp, ssrc: this.ssrc, payload });
    this.sequence = (this.sequence + 1) & 0xffff;
    this.timestamp = (this.timestamp + samples.length) >>> 0;
    return packet;
  }
}

// Pull all SDP lines we need for a single audio stream. The answer we generate
// is intentionally narrow: PCMU/8000 only, one sendrecv audio m-line.
function parseSdp(text) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  let sessionAddress = "";
  let audio = null;
  let inAudio = false;
  let ptime = 20;
  for (const line of lines) {
    const connection = /^c=IN IP4\s+(\S+)/i.exec(line);
    if (connection && !inAudio) { sessionAddress = connection[1]; continue; }
    const media = /^m=audio\s+(\d+)\s+(\S+)\s+(.+)$/i.exec(line);
    if (media) {
      if (audio) break; // only the first audio stream is supported
      inAudio = true;
      audio = {
        port: Number(media[1]), protocol: media[2].toUpperCase(), payloadTypes: media[3].split(/\s+/).map(Number),
        address: sessionAddress, direction: "sendrecv",
      };
      continue;
    }
    if (!inAudio || !audio) continue;
    const mediaConnection = /^c=IN IP4\s+(\S+)/i.exec(line);
    if (mediaConnection) { audio.address = mediaConnection[1]; continue; }
    const direction = /^a=(sendrecv|sendonly|recvonly|inactive)/i.exec(line);
    if (direction) audio.direction = direction[1].toLowerCase();
    const ptimeLine = /^a=ptime:(\d+)/i.exec(line);
    if (ptimeLine) ptime = Number(ptimeLine[1]);
    if (/^m=/.test(line)) break;
  }
  if (!audio || !audio.address || !audio.port) return null;
  return { address: audio.address, port: audio.port, payloadTypes: audio.payloadTypes, pcmu: audio.payloadTypes.includes(PCMU_PAYLOAD_TYPE), direction: audio.direction, ptime };
}

function buildAudioAnswerSdp({ address, port, payloadType = PCMU_PAYLOAD_TYPE, ptime = 20, sessionId = 1, direction = "sendrecv" }) {
  return [
    "v=0",
    `o=- ${sessionId} ${sessionId} IN IP4 ${address}`,
    "s=DJI 4G SIP",
    `c=IN IP4 ${address}`,
    "t=0 0",
    `m=audio ${port} RTP/AVP ${payloadType}`,
    `a=rtpmap:${payloadType} PCMU/8000`,
    `a=ptime:${ptime}`,
    `a=${direction}`,
  ].join("\r\n") + "\r\n";
}

module.exports = {
  RTP_HEADER_BYTES, PCMU_PAYLOAD_TYPE, PCMU_RATE, PCMU_FRAME_SAMPLES,
  encodePcmuSample, decodePcmuSample, encodePcmu, decodePcmu,
  buildRtpPacket, parseRtpPacket, RtpPcmuSender, parseSdp, buildAudioAnswerSdp,
};
