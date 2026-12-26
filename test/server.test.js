const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const {
  buildSmsPdus,
  localIps,
  parseClcc,
  parseModuleTemperature,
  parseDialString,
  buildCallAction,
  normalizeIccid,
  parseSimIdentity,
  normalizeIsdrAid,
  parseLpacData,
  mergeEuiccRecords,
  inventoryCandidateAids,
  sameUsbComposition,
  parseVoiceIdentity,
  parseSmsStorage,
  normalizeNetworkTrafficResult,
  redactModemIdentifiers,
} = require("../web/server");

test("parses named and compact Quectel temperature responses", () => {
  assert.deepEqual(parseModuleTemperature('+QTEMP: "xo_therm",34\r\n+QTEMP: "pa_therm0",41'), {
    maxC: 41,
    averageC: 37.5,
    sensors: [{ name: "xo_therm", valueC: 34 }, { name: "pa_therm0", valueC: 41 }],
  });
  assert.equal(parseModuleTemperature("ERROR"), null);
  assert.equal(parseModuleTemperature("+QTEMP: 31,33,32").maxC, 33);
});

test("normalizes padded ICCIDs and reads the post-switch SIM identity", () => {
  assert.equal(normalizeIccid("890123456789012345F"), "890123456789012345");
  assert.equal(normalizeIccid("A0000005591010"), null);
  assert.deepEqual(parseSimIdentity([
    "----- AT+QCCID -----",
    "AT+QCCID",
    "+QCCID: 890123456789012345F",
    "OK",
    "----- AT+CIMI -----",
    "AT+CIMI",
    "460001234567890",
    "OK",
  ].join("\r\n")), {
    iccid: "890123456789012345",
    imsi: "460001234567890",
    imsiReady: true,
  });
});

test("encodes Chinese SMS in UCS2 PDU mode", () => {
  const [part] = buildSmsPdus("+447700900123", "\u6d4b\u8bd5\u77ed\u4fe1");
  assert.ok(part.pdu.startsWith("0001000C91"));
  assert.ok(part.pdu.endsWith("6D4B8BD577ED4FE1"));
  assert.equal(part.length, part.pdu.length / 2 - 1);
});

test("splits long UCS2 SMS with concatenation headers", () => {
  const parts = buildSmsPdus("+8613800138000", "\u6d4b".repeat(100));
  assert.equal(parts.length, 2);
  for (const [index, part] of parts.entries()) {
    assert.ok(part.pdu.startsWith("0041"));
    assert.ok(part.pdu.includes("050003"));
    assert.ok(part.pdu.includes(`02${String(index + 1).padStart(2, "0")}`));
    assert.equal(part.length, part.pdu.length / 2 - 1);
  }
});

test("supports domestic service numbers", () => {
  const parts = buildSmsPdus("10086", "\u72b6\u6001".repeat(30) + "OK");
  assert.equal(parts.length, 1);
  assert.ok(parts[0].pdu.startsWith("0001"));
});


test("does not mistake the QDC507 data session for a voice call", () => {
  const [call] = parseClcc('+CLCC: 1,1,0,1,0,"",128');
  assert.equal(call.state, "active");
  assert.equal(call.mode, 1);
  assert.equal(call.isVoice, false);
});

test("parses incoming and active voice calls", () => {
  const calls = parseClcc([
    '+CLCC: 2,1,4,0,0,"+447700900123",145',
    '+CLCC: 3,0,0,0,0,"10086",129',
  ].join("\r\n"));
  assert.deepEqual(calls.map((call) => [call.direction, call.state, call.isVoice]), [
    ["incoming", "incoming", true],
    ["outgoing", "active", true],
  ]);
});

test("builds guarded call commands and rejects AT injection", () => {
  assert.deepEqual(buildCallAction({ action: "dial", number: "+447700900123", confirm: "DIAL" }), {
    action: "dial",
    commands: ["ATD+447700900123;"],
  });
  assert.deepEqual(buildCallAction({ action: "dtmf", digits: "12#*", confirm: "DTMF" }), {
    action: "dtmf",
    commands: ['AT+VTS="1"', 'AT+VTS="2"', 'AT+VTS="#"', 'AT+VTS="*"'],
  });
  assert.equal(buildCallAction({ action: "dial", number: "10086;AT+CFUN=1", confirm: "DIAL" }), null);
  assert.equal(buildCallAction({ action: "hangup", confirm: "DIAL" }), null);
});

test("separates post-dial extension keys from the phone number", () => {
  assert.deepEqual(parseDialString("010-12345678,,123#"), { number: "01012345678", postDial: ",,123#" });
  assert.deepEqual(buildCallAction({ action: "dial", number: "10086,,1#", confirm: "DIAL" }), {
    action: "dial",
    commands: ["ATD10086;"],
    postDial: ",,1#",
  });
  assert.equal(parseDialString("10086,,"), null);
  assert.equal(parseDialString("10086,1;AT+CFUN=1"), null);
});

test("prefers a Wi-Fi console URL over the modem ECM subnet", () => {
  const original = os.networkInterfaces;
  os.networkInterfaces = () => ({
    "Ethernet 7": [{ family: "IPv4", internal: false, address: "192.168.225.23" }],
    WLAN: [{ family: "IPv4", internal: false, address: "192.168.50.20" }],
    "Ethernet 2": [{ family: "IPv4", internal: false, address: "169.254.12.9" }],
  });
  try {
    assert.deepEqual(localIps(), ["192.168.50.20", "192.168.225.23"]);
  } finally {
    os.networkInterfaces = original;
  }
});

test("sender passes structured PDU segments to the packaged PowerShell helper inside the serial queue", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../web/server.js"), "utf8");
  let queued = false, invoked = false;
  const ctx = vm.createContext({Buffer, buildSmsPdus, smsSubmitResult: require("../web/server").smsSubmitResult,
    script: name => path.join(__dirname, "../scripts/windows", name),
    enqueueSerial: fn => {queued = true; return fn();},
    runPowerShell(args, timeout) {
      assert.equal(queued, true); assert.equal(args[0], "-File");
      assert.equal(path.basename(args[1]), "send-sms.ps1"); assert.ok(fs.existsSync(args[1]));
      assert.equal(args[2], "COM9");
      const {pdus:parts,expectedCard} = JSON.parse(Buffer.from(args[3], "base64").toString("utf8"));
      assert.equal(expectedCard, "a".repeat(64));
      assert.equal(parts.length, 2); assert.ok(parts.every(x => /^[0-9A-F]+$/.test(x.pdu)));
      assert.ok(timeout >= 2 * 70000);
      invoked = true;
      return {ok:true, stdout:JSON.stringify({status:"submitted",submittedSegments:2,totalSegments:2})};
    }});
  vm.runInContext(source.slice(source.indexOf("function sendSms("), source.indexOf("function ussdCode(")), ctx);
  assert.equal((await ctx.sendSms("COM9", "10086", "A".repeat(100))).code, "CARD_UNVERIFIED");
  assert.equal(invoked,false);
  assert.equal((await ctx.sendSms("COM9", "10086", "A".repeat(100), "a".repeat(64))).status, "submitted");
  assert.equal(invoked,true);
});


test("validates ISD-R AIDs without accepting shell input", () => {
  assert.equal(normalizeIsdrAid("a0000005591010ffffffff8900000100"), "A0000005591010FFFFFFFF8900000100");
  assert.equal(normalizeIsdrAid("A0000;SET"), null);
  assert.equal(normalizeIsdrAid("ABC"), null);
  assert.equal(normalizeIsdrAid("AA".repeat(17)), null);
});

test("parses the last successful lpac payload", () => {
  const output = [
    JSON.stringify({ type: "progress", payload: { step: 1 } }),
    JSON.stringify({ type: "lpa", payload: { code: 0, data: { eidValue: "ok" } } }),
  ].join("\r\n");
  assert.deepEqual(parseLpacData(output), { eidValue: "ok" });
});

test("discovers any number of unique EIDs and deduplicates alternate AIDs", () => {
  const eid = (value) => `89${String(value).padStart(30, "0")}`;
  const aid = (value) => `A0000005591010FFFFFFFF890000${String(value).padStart(4, "0")}`;
  const records = [
    { eid: eid(1), aid: aid(100), profiles: [{ profileState: "enabled" }], freeMemory: 1000 },
    { eid: eid(2), aid: aid(200), profiles: [], freeMemory: 2000 },
    { eid: eid(3), aid: aid(300), profiles: [{ profileState: "disabled" }, { profileState: "enabled" }], freeMemory: 3000 },
    { eid: eid(1), aid: aid(101), profiles: [{ profileState: "enabled" }] },
  ];
  const result = mergeEuiccRecords(records, { [eid(1)]: "Long term" });
  assert.equal(result.length, 3);
  assert.equal(result[0].label, "Long term");
  assert.deepEqual(result[0].aids, [aid(100), aid(101)]);
  assert.equal(result[2].profileCount, 2);
  assert.equal(result[2].activeCount, 1);
});

test("keeps remembered private AIDs in automatic discovery candidates", () => {
  const privateAid = "A0000005591010FFFFFFFF8900000199";
  const candidates = inventoryCandidateAids({ aids: { local: privateAid }, labels: {} });
  assert.ok(candidates.includes(privateAid));
  assert.equal(new Set(candidates).size, candidates.length);
});


test("reports a full SMS storage without guessing", () => {
  const storage = parseSmsStorage('+CPMS: "MT",23,23,"MT",23,23,"MT",23,23');
  assert.deepEqual(storage, { used: 23, total: 23, percent: 100, full: true });
  assert.equal(parseSmsStorage("ERROR"), null);
});

test("network inventory distinguishes an empty adapter list from invalid output", () => {
  const empty = normalizeNetworkTrafficResult({ok: true, stdout: "[]"});
  assert.equal(empty.ok, true);
  assert.deepEqual(JSON.parse(empty.stdout), []);
  for (const stdout of ["", " ", "null", "false", "[null]", "[[]]", "not json"]) {
    const invalid = normalizeNetworkTrafficResult({ok: true, stdout});
    assert.equal(invalid.ok, false, stdout);
    assert.equal(invalid.stdout, "");
  }
  const failed = {ok: false, stdout: "", stderr: "timeout"};
  assert.equal(normalizeNetworkTrafficResult(failed), failed);
});

test("rejects the Quectel ECM traffic counter sentinel", () => {
  const normalized = normalizeNetworkTrafficResult({
    ok: true,
    stdout: JSON.stringify({ receivedBytes: 4294967297, sentBytes: 0, statisticsReliable: true }),
  });
  const rejected = JSON.parse(normalized.stdout);
  assert.equal(rejected.receivedBytes, 0);
  assert.equal(rejected.sentBytes, 0);
  assert.equal(rejected.statisticsReliable, false);
  assert.equal(rejected.statisticsSource, "unavailable");
  assert.ok(rejected.sampledAt > 0);
  const regular = normalizeNetworkTrafficResult({
    ok: true,
    stdout: JSON.stringify({ receivedBytes: 1200, sentBytes: 300, statisticsReliable: true }),
  });
  assert.equal(JSON.parse(regular.stdout).receivedBytes, 1200);
});

test("prefers uniquely matched USB performance counters to corrupt driver statistics", () => {
  const result = normalizeNetworkTrafficResult({ ok: true, stdout: JSON.stringify({
    description: "Quectel ECM Adapter", receivedBytes: 0, sentBytes: 0, statisticsReliable: false,
    performanceCounters: { name: "Quectel ECM Adapter", unique: true, receivedBytes: 1463641, sentBytes: 811014 },
  }) });
  const data = JSON.parse(result.stdout);
  assert.equal(data.statisticsSource, "windows-performance");
  assert.equal(data.statisticsReliable, true);
  assert.equal(data.receivedBytes, 1463641);
  assert.equal(data.sentBytes, 811014);
  assert.equal(data.performanceCounters, undefined);
});

test("never substitutes Wi-Fi, ambiguous interfaces or invalid performance counters", () => {
  for (const changes of [
    { name: "Intel[R] Wi-Fi 6 AX201 160MHz" }, { unique: false }, { unique: undefined },
    { receivedBytes: null }, { sentBytes: -1 }, { receivedBytes: 2 ** 60 }, { sentBytes: "123" },
  ]) {
    const data = JSON.parse(normalizeNetworkTrafficResult({ ok: true, stdout: JSON.stringify({
      description: "Quectel ECM Adapter", receivedBytes: 0, sentBytes: 0, statisticsReliable: false,
      performanceCounters: { name: "Quectel ECM Adapter", unique: true, receivedBytes: 123, sentBytes: 456, ...changes },
    }) }).stdout);
    assert.equal(data.statisticsReliable, false);
    assert.equal(data.statisticsSource, "unavailable");
  }
});

test("falls back to valid adapter counters and rejects malformed totals", () => {
  for (const receivedBytes of [null, -1, 2 ** 60, "500"]) {
    const data = JSON.parse(normalizeNetworkTrafficResult({ ok: true, stdout: JSON.stringify({ receivedBytes, sentBytes: 42 }) }).stdout);
    assert.equal(data.statisticsReliable, false);
  }
  const data = JSON.parse(normalizeNetworkTrafficResult({ ok: true, stdout: JSON.stringify([
    { receivedBytes: 123, sentBytes: 456, performanceCounters: null },
  ]) }).stdout)[0];
  assert.equal(data.statisticsSource, "adapter");
  assert.equal(data.receivedBytes, 123);
});

test("compares every USB composition field", () => {
  const baseline = { vendorId: 0x2c7c, productId: 0x0125, flags: [1, 1, 1, 1, 1, 0, 0] };
  assert.equal(sameUsbComposition(baseline, { ...baseline, flags: [...baseline.flags] }), true);
  assert.equal(sameUsbComposition(baseline, { ...baseline, flags: [1, 1, 1, 1, 1, 1, 0] }), false);
});

test("accepts only the verified QDC507 voice identity", () => {
  const identity = parseVoiceIdentity([
    "Baiwang",
    "QDC507",
    "Revision: QDC507GLEFM21",
    "867530912345678",
  ].join("\r\n"));
  assert.equal(identity.model, "QDC507");
  assert.equal(identity.revision, "QDC507GLEFM21");
  assert.equal(identity.imei, "867530912345678");
  assert.throws(
    () => parseVoiceIdentity("EC25\r\nRevision: EC25EFAR06A01"),
    /verified QDC507/,
  );
});


test("returns the queued serial operation to API callers", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../web/server.js"), "utf8");
  const queueSource = source.slice(source.indexOf("function enqueueSerial("), source.indexOf("function enqueueAt("));
  const context = vm.createContext({serialQueue: require("../web/serial-queue").createSerialQueue()});
  vm.runInContext("let atQueue = Promise.resolve();\n" + queueSource, context);
  assert.equal(await context.enqueueSerial(() => Promise.resolve("operation result")), "operation result");
});


test("redacts full modem identifiers from setup errors", () => {
  const redacted = redactModemIdentifiers({
    ok: false,
    stdout: "----- AT+CGSN -----\r\n867530912345678\r\nERROR\r\n",
    stderr: "device 867530912345678 failed",
  });
  assert.equal(redacted.stdout.includes("867530912345678"), false);
  assert.equal(redacted.stderr.includes("867530912345678"), false);
  assert.match(redacted.stdout, /\[redacted\]/);
});
