"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  encodePcmuSample, decodePcmuSample, encodePcmu, decodePcmu,
  buildRtpPacket, parseRtpPacket, RtpPcmuSender,
  parseSdp, buildAudioAnswerSdp, PCMU_FRAME_SAMPLES,
} = require("../web/sip-media");

test("PCMU codec maps silence and full-scale values to the standard G.711 values", () => {
  assert.equal(encodePcmuSample(0), 0xff);
  assert.equal(decodePcmuSample(0xff), 0);
  assert.equal(encodePcmuSample(32767), 0x80);
  assert.equal(encodePcmuSample(-32768), 0x00);
  assert.equal(decodePcmuSample(0x80), 32124);
  assert.equal(decodePcmuSample(0x00), -32124);
  assert.equal(encodePcmuSample(40000), 0x80);
  assert.equal(encodePcmuSample(-40000), 0x00);
});

test("PCMU round-trips speech-level samples within the codec tolerance", () => {
  const samples = Int16Array.from([-32768, -20000, -10000, -1000, -100, 0, 100, 1000, 10000, 20000, 32767]);
  const decoded = decodePcmu(encodePcmu(samples));
  for (let i = 0; i < samples.length; i += 1) {
    const error = Math.abs(decoded[i] - samples[i]);
    if (Math.abs(samples[i]) < 100) assert.ok(error <= 8, `sample ${samples[i]} error ${error}`);
    else assert.ok(error / Math.abs(samples[i]) < 0.12, `sample ${samples[i]} error ${error}`);
  }
  const silence = new Int16Array(PCMU_FRAME_SAMPLES);
  assert.equal(encodePcmu(silence).length, 160);
  assert.ok(encodePcmu(silence).every((byte) => byte === 0xff));
  assert.deepEqual([...decodePcmu(encodePcmu(silence))], new Array(160).fill(0));
});

test("RTP packets round-trip and malformed or wrong-version packets are rejected", () => {
  const payload = encodePcmu(Int16Array.from({length: 160}, (_, i) => i * 100 - 8000));
  const packet = buildRtpPacket({marker: true, sequence: 65535, timestamp: 0xffffffff, ssrc: 0x12345678, payload});
  assert.equal(packet.length, 12 + 160);
  assert.equal(packet[0] >> 6, 2);
  const parsed = parseRtpPacket(packet);
  assert.deepEqual({marker: parsed.marker, payloadType: parsed.payloadType, sequence: parsed.sequence, timestamp: parsed.timestamp, ssrc: parsed.ssrc}, {
    marker: true, payloadType: 0, sequence: 65535, timestamp: 0xffffffff, ssrc: 0x12345678,
  });
  assert.deepEqual(parsed.payload, payload);
  assert.equal(parseRtpPacket(Buffer.alloc(11)), null);
  const wrong = Buffer.from(packet); wrong[0] = 0x40;
  assert.equal(parseRtpPacket(wrong), null);

  // A header extension is skipped before the payload.
  const header = Buffer.from(packet.subarray(0, 12)); header[0] |= 0x10; // X bit
  const extension = Buffer.alloc(8); extension.writeUInt16BE(0xbeef, 0); extension.writeUInt16BE(1, 2); extension.write("test", 4);
  const extended = Buffer.concat([header, extension, Buffer.from("hello")]);
  const parsedExtended = parseRtpPacket(extended);
  assert.equal(parsedExtended.payload.toString(), "hello");
});

test("RtpPcmuSender advances sequence and timestamp for 20 ms frames", () => {
  const sender = new RtpPcmuSender({ssrc: 0x01020304, sequence: 7, timestamp: 8000});
  const frame = new Int16Array(PCMU_FRAME_SAMPLES);
  const first = parseRtpPacket(sender.packet(frame));
  const second = parseRtpPacket(sender.packet(frame));
  assert.deepEqual([first.sequence, first.timestamp, first.ssrc], [7, 8000, 0x01020304]);
  assert.deepEqual([second.sequence, second.timestamp], [8, 8160]);
  assert.equal(first.payload.length, 160);
});

test("SDP parser extracts the PCMU audio endpoint and answer builder produces a matching offer", () => {
  const offer = [
    "v=0", "o=- 123 1 IN IP4 192.168.1.50", "s=-", "c=IN IP4 192.168.1.50", "t=0 0",
    "m=audio 40000 RTP/AVP 0 8 101", "a=rtpmap:0 PCMU/8000", "a=rtpmap:8 PCMA/8000",
    "a=rtpmap:101 telephone-event/8000", "a=ptime:20", "a=sendrecv",
  ].join("\r\n");
  const parsed = parseSdp(offer);
  assert.equal(parsed.address, "192.168.1.50");
  assert.equal(parsed.port, 40000);
  assert.deepEqual(parsed.payloadTypes, [0, 8, 101]);
  assert.equal(parsed.pcmu, true);
  assert.equal(parsed.ptime, 20);
  assert.equal(parsed.direction, "sendrecv");

  const answer = parseSdp(buildAudioAnswerSdp({address: "10.0.0.2", port: 40002}));
  assert.equal(answer.address, "10.0.0.2");
  assert.equal(answer.port, 40002);
  assert.deepEqual(answer.payloadTypes, [0]);
  assert.equal(answer.pcmu, true);

  const noPcmu = parseSdp(offer.replace("m=audio 40000 RTP/AVP 0 8 101", "m=audio 40000 RTP/AVP 8 101"));
  assert.equal(noPcmu.pcmu, false);
  assert.equal(parseSdp("v=0\r\n"), null);
  const lateConnection = parseSdp("v=0\r\ns=-\r\nm=audio 40000 RTP/AVP 0\r\nc=IN IP4 203.0.113.5\r\na=sendrecv\r\n");
  assert.equal(lateConnection.address, "203.0.113.5");
});
