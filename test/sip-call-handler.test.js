"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAtSipCallHandler } = require("../web/sip-call-handler");
const { buildCallAction, callIdleFailure, sipCallHandler } = require("../web/server");

function idleSnapshot() {
  return { ok: true, calls: [], voiceCalls: [], activity: 0 };
}

function harness({ snapshot = idleSnapshot(), dialAccepted = true, failDial = null } = {}) {
  const events = [];
  const handler = createAtSipCallHandler({
    portName: "COM3",
    enqueueSerial: async (task, options) => { events.push({ queue: options }); return task(); },
    runAtCommands: async (port, commands) => {
      events.push({ port, commands });
      if (commands[0] === "AT+CLCC") return { ok: true, stdout: "" };
      if (failDial) throw new Error(failDial);
      return dialAccepted ? { ok: true, stdout: "OK" } : { ok: true, stdout: "ERROR" };
    },
    parseCallStatusResult: () => snapshot,
    callIdleFailure, atAccepted: (result) => Boolean(result?.ok && /OK/.test(result.stdout || "")), buildCallAction,
  });
  return { handler, events };
}

test("SIP call handler checks idle and dials through the existing AT queue", async () => {
  const { handler, events } = harness();
  const result = await handler.dial("10086");
  assert.equal(result.ok, true);
  assert.equal(result.number, "10086");
  assert.match(result.commands[0], /^ATD10086;$/);
  assert.deepEqual(events[0].queue, { priority: 10, waitMs: 30000 });
  assert.deepEqual(events[1].commands, ["AT+CLCC", "AT+CPAS"]);
  assert.deepEqual(events[2].commands, ["ATD10086;"]);
  assert.equal(events[2].port, "COM3");
});

test("SIP call handler maps an active module call to BUSY without sending ATD", async () => {
  const activeCall = { id: 1, state: "active", direction: "incoming", isVoice: true };
  const { handler, events } = harness({ snapshot: { ok: true, calls: [activeCall], voiceCalls: [activeCall], activity: 4 } });
  const result = await handler.dial("10086");
  assert.equal(result.ok, false);
  assert.equal(result.code, "BUSY");
  assert.equal(events.some((event) => event.commands?.some((command) => command.startsWith("ATD"))), false);
});

test("SIP call handler maps unavailable status, rejected dialing and invalid numbers safely", async () => {
  const unavailable = harness({ snapshot: { ok: false, calls: [], voiceCalls: [], activity: null } });
  assert.equal((await unavailable.handler.dial("10086")).code, "UNAVAILABLE");

  const rejected = harness({ dialAccepted: false });
  assert.equal((await rejected.handler.dial("10086")).code, "DIAL_FAILED");

  const invalid = harness();
  assert.equal((await invalid.handler.dial("abc")).code, "INVALID_NUMBER");
  assert.equal(invalid.events.length, 0, "invalid numbers never reach the serial queue");

  const thrown = harness({ failDial: "COM port disappeared" });
  assert.deepEqual([(await thrown.handler.dial("10086")).ok, (await thrown.handler.dial("10086")).code], [false, "DIAL_FAILED"]);
});

test("snapshot, answer and hangup use the same AT queue and return actionable failures", async () => {
  const { handler, events } = harness();
  const snapshot = await handler.snapshot();
  assert.equal(snapshot.ok, true);
  assert.deepEqual(events[0].queue, { priority: 0, waitMs: 30000 });
  assert.equal((await handler.answer()).ok, true);
  assert.equal((await handler.hangup()).ok, true);
  assert.deepEqual(events.filter((event) => event.commands).map((event) => event.commands[0]), ["AT+CLCC", "ATA", "ATH"]);

  const rejected = harness({ dialAccepted: false });
  assert.equal((await rejected.handler.answer()).code, "ANSWER_FAILED");
  assert.equal((await rejected.handler.hangup()).code, "HANGUP_FAILED");
});

test("server exposes the call handler seam with the real dependencies", () => {
  const handler = sipCallHandler("COM3");
  assert.equal(typeof createAtSipCallHandler, "function");
  assert.equal(typeof handler.dial, "function");
  assert.equal(typeof handler.snapshot, "function");
  assert.equal(typeof handler.answer, "function");
  assert.equal(typeof handler.hangup, "function");
});
