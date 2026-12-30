"use strict";

// Adapter between the SIP gateway's `callHandler.dial(number)` and the existing
// AT call path. The functions are injected so this stays cheap to test without
// PowerShell, a COM port or a modem.
//
// Dial and the idle check share one enqueueSerial critical section. Otherwise a
// call arriving between "idle" and "ATD" could be clobbered by a second dial.
function createAtSipCallHandler({
  portName, enqueueSerial, runAtCommands, parseCallStatusResult, callIdleFailure,
  atAccepted, buildCallAction,
} = {}) {
  if (typeof portName !== "string" || !/^COM\d+$/i.test(portName)) throw new TypeError("a COM port is required");
  for (const [name, value] of Object.entries({ enqueueSerial, runAtCommands, parseCallStatusResult, callIdleFailure, atAccepted, buildCallAction })) {
    if (typeof value !== "function") throw new TypeError(name + " must be a function");
  }

  async function dial(number) {
    const action = buildCallAction({ action: "dial", number, confirm: "DIAL" });
    if (!action) return { ok: false, code: "INVALID_NUMBER" };
    try {
      return await enqueueSerial(async () => {
        const baseline = parseCallStatusResult(await runAtCommands(portName, ["AT+CLCC", "AT+CPAS"], 30000));
        if (!baseline.ok) return { ok: false, code: "UNAVAILABLE", error: "Could not verify the module call state. No dial was sent." };
        const busy = callIdleFailure(baseline);
        if (busy) {
          return {
            ok: false, code: busy.code === "CALL_ACTIVE" ? "BUSY" : "UNAVAILABLE",
            error: busy.error || "The module is not ready to dial.",
          };
        }
        const result = await runAtCommands(portName, action.commands, 30000);
        if (!atAccepted(result)) return { ok: false, code: "DIAL_FAILED", error: "The module did not accept the dial command." };
        return { ok: true, number: String(number).trim(), postDial: action.postDial || "", commands: action.commands };
      }, { priority: 10, waitMs: 30000 });
    } catch (error) {
      return { ok: false, code: "DIAL_FAILED", error: error?.message || "The dial command failed." };
    }
  }

  async function snapshot() {
    try {
      const result = await enqueueSerial(() => runAtCommands(portName, ["AT+CLCC", "AT+CPAS"], 30000), { priority: 0, waitMs: 30000 });
      return parseCallStatusResult(result);
    } catch (error) {
      return { ok: false, code: "UNAVAILABLE", error: error?.message || "The module call state could not be read.", calls: [], voiceCalls: [] };
    }
  }

  async function callAction(name) {
    const action = buildCallAction({ action: name, confirm: name.toUpperCase() });
    if (!action) return { ok: false, code: "INVALID_ACTION" };
    try {
      return await enqueueSerial(async () => {
        const result = await runAtCommands(portName, action.commands, 30000);
        if (!atAccepted(result)) return { ok: false, code: name.toUpperCase() + "_FAILED", error: `The module did not accept the ${name} command.` };
        return { ok: true };
      }, { priority: 10, waitMs: 30000 });
    } catch (error) {
      return { ok: false, code: name.toUpperCase() + "_FAILED", error: error?.message || `The ${name} command failed.` };
    }
  }

  return { dial, snapshot, answer: () => callAction("answer"), hangup: () => callAction("hangup") };
}

module.exports = { createAtSipCallHandler };
