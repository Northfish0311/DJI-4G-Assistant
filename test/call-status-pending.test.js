const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { readAppSource } = require("./helpers/app-source");
const source = readAppSource();
const fragment = (start, end) => source.slice(source.indexOf(start), source.indexOf(end));

function fixture() {
  const state = { atPort: "COM5", cardEpoch: 1, callActionsEnabled: true, callStatusData: null };
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {value: "10086", dataset: {}, options: [], classList: {add() {}, remove() {} }});
    return elements.get(id);
  };
  const events = {stops: 0, starts: 0, ended: 0, dtmf: 0, history: []};
  const context = vm.createContext({state, Date, localAudioBridgeHost: true, nativeCompanion: false,
    document: {querySelector: element}, statusPill: element("pill"),
    maskPhone: value => String(value || ""), maskText: value => String(value || ""), t: key => key, callStateText: call => call.state, parseDialInput: value => value,
    rememberCall: call => events.history.push(call),
    stopAudioBridge: () => {events.stops++;state.audioBridge = null;state.audioBridgeStarting = false;},
    inspectEndedCall: () => events.ended++, connectAutomaticCallAudio: () => events.starts++,
    runPendingPostDial: () => events.dtmf++, cancelPendingPostDial() {}, setCallFeedback() {}, renderConnectionState() {}, renderCallNextStep() {},
  });
  vm.runInContext([
    fragment("function renderCallGuidance()", "function renderCallNextStep("),
    fragment("function syncCallButtons()", "function cancelPendingPostDial()"),
    fragment("function renderCallStatus(", "function renderCallCapabilities("),
  ].join("\n"), context);
  const render = (data, requestedAt) => context.renderCallStatus(data, requestedAt);
  const active = () => render({ok: true, activity: 4, voiceCalls: [{id: 1, direction: "outgoing", state: "active", number: "10086"}]});
  return {state, events, element, render, active};
}

test("empty CLCC preserves known audio, call controls and last number until idle is confirmed", () => {
  for (const activity of [null, undefined, 1, 2, 3, 4, 5]) {
    const f = fixture();f.active();f.state.audioBridge = {};
    f.render({ok: true, activity, voiceCalls: []});
    assert.equal(f.events.stops, 0);
    assert.equal(f.events.ended, 0);
    assert.equal(f.events.starts, 1);
    assert.equal(f.events.dtmf, 1);
    assert.equal(f.state.callStatusData.callStateUncertain, true);
    assert.equal(f.state.callStatusData.voiceCalls[0].statusPending, true);
    assert.equal(f.element("#hangupCallBtn").disabled, false);
    assert.equal(f.element(".call-primary-actions").hidden, false);
    assert.equal(f.element("#dialCallBtn").disabled, true);
    assert.equal(f.element("#sendDtmfBtn").disabled, true);
    assert.equal(f.element("#callNumber").textContent, "10086");
    assert.equal(f.element("#callStateLabel").textContent, "callChecking");
    // Language changes rerender cached data, which must remain pending.
    f.render(f.state.callStatusData);
    assert.equal(f.state.callStatusData.callStateUncertain, true);
    assert.equal(f.events.starts, 1);
    f.render({ok: true, activity: 0, voiceCalls: []});
    assert.equal(f.events.stops, 1);
    assert.equal(f.events.ended, 1);
    assert.equal(f.state.lastVoiceCall, null);
    assert.equal(f.element("#callStateLabel").textContent, "callIdle");
    f.render({ok: true, activity: 0, voiceCalls: []});
    assert.equal(f.events.ended, 1);
  }
});

test("CPAS activity without call history stays pending without inventing caller details", () => {
  for (const activity of [3, 4]) {
    const f = fixture();f.render({ok: true, activity, voiceCalls: []});
    assert.equal(f.state.callStatusData.voiceCalls.length, 0);
    assert.equal(f.state.callStatusData.callStateUncertain, true);
    assert.equal(f.element("#callNumber").textContent, "--");
    assert.equal(f.element("#hangupCallBtn").disabled, false);
    assert.equal(f.element(".call-primary-actions").hidden, false);
    assert.equal(f.element("#answerCallBtn").disabled, activity !== 3);
    assert.equal(f.events.starts, 0);
  }
});

test("a valid CLCC recovers pending state, while a failed read cannot end a call", () => {
  const f = fixture();f.active();f.state.audioBridgeStarting = true;
  f.render({ok: false, voiceCalls: [], activity: 0});
  assert.equal(f.events.stops, 0);
  assert.equal(f.state.lastVoiceCall.id, 1);
  f.render({ok: true, voiceCalls: [], activity: 4});
  f.active();
  assert.equal(f.state.callStatusData.callStateUncertain, false);
  assert.equal(f.state.callStatusReadError, false);
  assert.equal(f.element("#callStateLabel").textContent, "active");
  assert.equal(f.events.ended, 0);
});

test("idle legacy modules without CPAS still work when there is no existing call or route", () => {
  const f = fixture();f.render({ok: true, voiceCalls: []});
  assert.equal(f.state.callStatusData.callStateUncertain, false);
  assert.equal(f.element("#dialCallBtn").disabled, false);
  assert.equal(f.events.stops, 0);
});

test("the last call report distinguishes measured silence from missing audio and hides on a new call", () => {
  const f = fixture();
  f.active();
  f.state.callEvidence.connectedAt = Date.now() - 5000;
  f.state.callEvidence.audio = "audioBridgeActive";
  f.state.callEvidence.signals = [true, false];
  f.render({ok: true, activity: 4, voiceCalls: []});
  assert.equal(f.state.lastCallReport, null);
  f.render({ok: true, activity: 0, voiceCalls: []});
  assert.equal(f.events.ended, 1);
  assert.equal(f.state.lastCallReport.seconds, 5);
  assert.deepEqual([...f.state.lastCallReport.signals], [true, false]);
  assert.equal(f.element("#lastCallReport").hidden, false);
  assert.equal(f.element("#lastCallReason").textContent, "callEndReading");
  assert.equal(JSON.stringify(f.state.lastCallReport).includes("10086"), false);
  f.active();
  assert.equal(f.element("#lastCallReport").hidden, true);
  assert.deepEqual([...f.state.callEvidence.signals], [null, null]);
  f.state.callEvidence.audio = "callAudioConnecting";
  f.render({ok: true, activity: 0, voiceCalls: []});
  assert.equal(f.element("#lastCallAudio").textContent, "callAudioInterrupted");
});

test("unanswered calls do not imply even a short connection or claim missing audio", () => {
  const f = fixture();
  f.render({ok:true, activity:3, voiceCalls:[{id:1, direction:"incoming", state:"incoming"}]});
  f.render({ok:true, activity:0, voiceCalls:[]});
  assert.equal(f.element("#lastCallDuration").textContent, "callNoConnectionObserved");
  assert.equal(f.element("#lastCallAudio").hidden, true);
});

test("only a fresh post-fault active read can place an audio fault before the end", () => {
  for (const time of ["none","before","after"]) {
    const f=fixture();
    f.active();
    f.state.callEvidence.fault();
    const issued = f.state.callEvidence.faultAt;
    f.render(f.state.callStatusData, time === "none" ? undefined : issued + (time === "after" ? 1 : -1));
    f.render({ok:true, activity:0, voiceCalls:[]});
    assert.equal(f.state.lastCallReport.order,time==="after"?"traceAudioFirst":"traceUnclear");
  }
});

test("hold or a second voice leg releases only audio, not the call", () => {
  for (const state of ["held","waiting"]) {
    const f = fixture();
    f.active();
    f.state.audioBridge = {};
    const calls = [{id:1, direction:"outgoing", state:state === "held" ? "held" : "active"}];
    if (state === "waiting") calls.push({id:2, direction:"incoming", state});
    f.render({ok:true,activity:4,voiceCalls:calls});
    assert.equal(f.events.stops, 1);
    assert.equal(f.events.ended, 0);
    assert.equal(f.element("#startAudioBridgeBtn").disabled, true);
  }
});

test("ordinary silence is not a disconnect and long conversations have a bounded trace", () => {
  const f=fixture();
  f.active();
  f.state.audioBridge={};
  const trace=f.state.callEvidence;
  trace.audio="audioBridgeActive";
  for(let n=0;n<600;n++) trace.signal(n%2,n%7===0);
  trace.signal(1,false);
  assert.equal(trace.faultAt,undefined);
  f.render({ok:true, activity:0, voiceCalls:[]});
  const report=f.state.lastCallReport;
  assert.equal(report.order,"traceIdleFirst");
  assert.equal(report.events.length,48);
  assert.equal(report.events[0].key,"callActive");
  assert.equal(report.events.at(-1).key,"traceIdle");
  assert.ok(report.events.every(item=>Number.isFinite(item.ms)));
});

test("a different live call never inherits the prior microphone or authorization", () => {
  const f=fixture();
  f.active();
  f.state.audioBridge={native:true};
  f.state.automaticCallAudio={attempted:true};
  f.render({ok:true,activity:4,voiceCalls:[{id:2,direction:"incoming",state:"active"}]});
  assert.equal(f.events.stops,1);
  assert.equal(f.state.audioBridge,null);
  assert.equal(f.state.automaticCallAudio,null);
  assert.equal(f.state.lastVoiceCall.id,2);
});
