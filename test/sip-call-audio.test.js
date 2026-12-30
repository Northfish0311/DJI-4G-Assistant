"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { SipCallAudioController } = require("../web/sip-call-audio");

function fixtures({ bridgeStart = async () => true } = {}) {
  const calls = [];
  const voiceRuntime = {
    startRoute: async () => { calls.push("route-start"); return { ok: true, active: true }; },
    stopRoute: async () => { calls.push("route-stop"); return { ok: true, active: false }; },
  };
  const bridge = {
    start: async () => { calls.push("bridge-start"); return bridgeStart(); },
    stop: async () => { calls.push("bridge-stop"); return true; },
  };
  return { calls, voiceRuntime, bridge, controller: new SipCallAudioController({ voiceRuntime, bridge }) };
}

test("call audio starts the route before the bridge, is idempotent, and stops in reverse order", async () => {
  const { calls, controller } = fixtures();
  assert.deepEqual(await Promise.all([controller.start(), controller.start()]), [true, true]);
  assert.equal(controller.active, true);
  assert.equal(await controller.stop(), true);
  assert.equal(controller.active, false);
  assert.equal(await controller.stop(), true);
  assert.deepEqual(calls, ["route-start", "bridge-start", "bridge-stop", "route-stop"]);
});

test("a failed bridge start rolls the voice route back and leaves call audio inactive", async () => {
  let failures = 1;
  const { calls, controller } = fixtures({ bridgeStart: async () => { if (failures-- > 0) throw new Error("WASAPI devices missing"); return true; } });
  await assert.rejects(controller.start(), /WASAPI devices missing/);
  assert.equal(controller.active, false);
  assert.deepEqual(calls, ["route-start", "bridge-start", "route-stop"]);
  assert.equal(await controller.start(), true, "a later start can retry after the rollback");
  assert.equal(controller.active, true);
  assert.deepEqual(calls, ["route-start", "bridge-start", "route-stop", "route-start", "bridge-start"]);
});
