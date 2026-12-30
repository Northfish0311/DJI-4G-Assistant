"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const { SipAudioBridge, encodePcmLine, decodePcmLine, moduleAudioSelection } = require("../web/sip-audio-bridge");

function fakeChild() {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = 1234; child.exitCode = null;
  child.kill = () => { child.exitCode = 1; child.emit("exit", 1, "SIGTERM"); };
  return child;
}

test("PCM bridge lines round-trip signed little-endian 16-bit 160-sample frames", () => {
  const samples = Int16Array.from({length:160}, (_, i) => (i * 257 - 17000) & 0xffff);
  const text = encodePcmLine(samples);
  assert.match(text, /^PCM [A-Za-z0-9+/]+=*\n$/);
  assert.deepEqual(decodePcmLine(text.trim()), samples);
  assert.equal(decodePcmLine("PCM AAAA"), null);
  assert.equal(decodePcmLine("LEVEL 1 2 3"), null);
  const signed = Int16Array.from([-32768, -1, 0, 1, 32767]);
  assert.equal(decodePcmLine(encodePcmLine(signed).trim())[0], -32768);
  assert.equal(decodePcmLine(encodePcmLine(signed).trim())[4], 32767);
});

test("moduleAudioSelection picks the module AC Interface endpoints from probe output", () => {
  const selected = moduleAudioSelection({
    inputs: ["麦克风阵列 (Realtek(R) Audio)", "麦克风 (AC Interface)"],
    outputs: ["扬声器 (Realtek(R) Audio)", "扬声器 (AC Interface)"],
  });
  assert.deepEqual(selected, { ModemIn: "麦克风 (AC Interface)", ModemOut: "扬声器 (AC Interface)" });
  assert.equal(moduleAudioSelection({inputs: ["Mic"], outputs: ["Speaker"]}), null);
});

test("SipAudioBridge starts with an interactive selection, forwards PCM both ways, and stops cleanly", async () => {
  const child = fakeChild();
  const writes = [];
  child.stdin.on("data", (chunk) => writes.push(String(chunk)));
  let spawned = null;
  const rtp = { onPcm: null, sent: [], sendPcm(samples) { this.sent.push(samples); return true; } };
  const bridge = new SipAudioBridge({
    selection: { ModemIn: "麦克风 (AC Interface)", ModemOut: "扬声器 (AC Interface)", Mic: "ignored" },
    rtp, spawnProcess: (executable, args, options) => { spawned = { executable, args, options }; return child; },
  });
  const starting = bridge.start();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(spawned.args, ["--sip-bridge"]);
  assert.equal(JSON.parse(writes.join("")).ModemIn, "麦克风 (AC Interface)");
  assert.equal(writes.join("").includes("Mic"), false, "only the module endpoints are passed to Go");
  assert.equal(bridge.running, false, "not ready before READY");
  child.stdout.write("READY\n");
  assert.equal(await starting, true);
  assert.equal(bridge.running, true);
  assert.equal(typeof rtp.onPcm, "function");
  assert.equal(bridge.diagnostics().fromPhone.firstMs, null);

  rtp.onPcm(Int16Array.from({length:160}, (_, i) => i - 80));
  await new Promise((resolve) => setImmediate(resolve));
  const outbound = writes.join("").split("\n").find((line) => line.startsWith("PCM "));
  assert.ok(outbound);
  assert.equal(decodePcmLine(outbound)[0], -80);
  assert.equal(decodePcmLine(outbound)[159], 79);
  assert.equal(bridge.diagnostics().fromPhone.count, 1);
  assert.equal(bridge.diagnostics().fromModule.count, 0);

  const inbound = Int16Array.from({length:160}, (_, i) => -i);
  child.stdout.write(encodePcmLine(inbound));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(rtp.sent[0], inbound);
  assert.equal(bridge.diagnostics().fromModule.count, 1);
  assert.ok(bridge.diagnostics().fromModule.firstMs >= 0);

  const stopping = bridge.stop();
  child.emit("exit", 0, null);
  await stopping;
  assert.equal(bridge.running, false);
  assert.equal(rtp.onPcm, null);
  assert.equal(writes.join("").includes("QUIT"), true);
});

test("restarting the audio process resets counters and ignores buffered frames from the previous process", async () => {
  const old = fakeChild(), next = fakeChild();
  const children = [old, next];
  const bridge = new SipAudioBridge({
    selection: { ModemIn: "input", ModemOut: "output" },
    rtp: { sendPcm: () => true }, spawnProcess: () => children.shift(),
  });
  const first = bridge.start();
  const pcm = encodePcmLine(new Int16Array(160));
  old.stdout.write("READY\n" + pcm);
  await first;
  assert.equal(bridge.diagnostics().fromModule.count, 1);
  old.kill();
  const second = bridge.start();
  next.stdout.write("READY\n");
  await second;
  old.stdout.write(pcm);
  assert.equal(bridge.diagnostics().fromModule.count, 0);
  next.kill();
  await bridge.stop();
});
