"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { SipRtpSession } = require("../web/sip-rtp");
const { buildRtpPacket, decodePcmu, encodePcmu, PCMU_FRAME_SAMPLES } = require("../web/sip-media");

test("two SipRtpSession endpoints exchange PCMU over loopback UDP", async (t) => {
  const a = new SipRtpSession({host: "127.0.0.1", ssrc: 1, sequence: 10, timestamp: 1000});
  const b = new SipRtpSession({host: "127.0.0.1", ssrc: 2, sequence: 20});
  await a.start();
  await b.start();
  t.after(() => Promise.all([a.stop(), b.stop()]));
  assert.ok(a.setRemote("127.0.0.1", b.address().port));
  assert.ok(b.setRemote("127.0.0.1", a.address().port));

  const received = new Promise((resolve) => { b.onPcm = (samples, packet) => resolve({samples, packet}); });
  const samples = Int16Array.from({length: PCMU_FRAME_SAMPLES}, (_, i) => Math.round(8000 * Math.sin(i / 6)));
  assert.equal(a.sendPcm(samples), true);
  const got = await received;
  assert.equal(got.samples.length, PCMU_FRAME_SAMPLES);
  assert.deepEqual(Array.from(got.samples), Array.from(decodePcmu(encodePcmu(samples))));
  assert.deepEqual([got.packet.sequence, got.packet.timestamp, got.packet.payloadType], [10, 1000, 0]);
  assert.deepEqual([a.stats.txPackets, b.stats.rxPackets], [1, 1]);
  assert.equal(a.sendPcm(new Int16Array(159)), false, "only 20 ms PCMU frames are sent");
});

test("SipRtpSession drops non-PCMU or wrong-sized payloads and needs a socket plus remote", () => {
  const session = new SipRtpSession();
  let calls = 0;
  session.onPcm = () => { calls += 1; };
  const frame = Buffer.alloc(PCMU_FRAME_SAMPLES, 0xff);
  assert.equal(session.sendPcm(new Int16Array(PCMU_FRAME_SAMPLES)), false, "not started");
  assert.equal(session.receive(buildRtpPacket({payloadType: 8, payload: frame})), false);
  assert.equal(session.receive(buildRtpPacket({payloadType: 0, payload: frame.subarray(0, 159)})), false);
  assert.equal(session.receive(buildRtpPacket({payloadType: 0, payload: frame})), true);
  assert.equal(calls, 1);
  assert.equal(session.stats.rxPackets, 1);
  assert.equal(session.stats.dropped, 2);
  assert.equal(session.setRemote("", 99999), false);
});
