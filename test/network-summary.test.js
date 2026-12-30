const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { readAppSource } = require("./helpers/app-source");

const source = readAppSource();

function summaryHarness() {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, { textContent: "", dataset: {}, setAttribute: () => {}, classList: {
        toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
        contains: (name) => classes.has(name),
      } });
    }
    return elements.get(id);
  };
  element('.nav-btn[data-target="overview"]').classList.toggle("active", true);
  const recorded = [];
  const context = vm.createContext({
    URL, Map, AbortController,
    localStorage: { getItem: () => "zh" }, navigator: { language: "zh" },
    document: { hidden: false, querySelector: element },
    portInput: {}, carrierValue: element("#carrierValue"), radioValue: element("#radioValue"),
    connectionBadge: element("#connectionBadge"), renderConnectionState: () => {},
    fetchJson: async () => ({ ok: true, stdout: "+CEREG: 0,1" }),
    recordTrafficSample: sample => { recorded.push(sample); return null; },
    renderTrafficLedger: () => {},
  });
  vm.runInContext([
    require("./helpers/browser-state.cjs"),
    source.slice(source.indexOf("function registrationLabel("), source.indexOf("function escapeHtml(")),
    source.slice(source.indexOf("function parseAtCsv("), source.indexOf("function decodeSmsBody(")),
    source.slice(source.indexOf("function formatBytes("), source.indexOf("function smsStatus(")),
    source.slice(source.indexOf("async function refreshModuleStatusQuietly()"), source.indexOf("async function openPairingDialog()")),
  ].join("\n"), context);
  const api = vm.runInContext("({ state, updateSummary, renderSummary, csqToDbm, maskPhone, maskText, maskLogText, refreshModuleStatusQuietly, renderTraffic })", context);
  return { ...api, context, element, recorded, text: (id) => element(id).textContent };
}

function trafficSample(overrides = {}) {
  return JSON.stringify({ name: "USB 4G", description: "Quectel ECM Adapter", interfaceIndex: 9,
    status: "Up", statisticsSource: "windows-performance", statisticsReliable: true,
    receivedBytes: 1000, sentBytes: 500, sampledAt: 10000, ...overrides });
}

test("traffic speed waits for two samples, uses byte deltas and survives a language rerender", () => {
  const ui = summaryHarness();
  ui.renderTraffic(trafficSample());
  assert.equal(ui.text("#trafficRxRate"), "--");
  assert.equal(ui.text("#trafficStatus"), "正在采样速度…");
  const second = trafficSample({ sampledAt: 12000, receivedBytes: 5096, sentBytes: 2548 });
  ui.renderTraffic(second);
  assert.equal(ui.text("#trafficRxRate"), "2.00 KB/s");
  assert.equal(ui.text("#trafficTxRate"), "1.00 KB/s");
  assert.equal(ui.text("#trafficRxSession"), "4.00 KB");
  ui.state.language = "en";
  ui.renderTraffic(second);
  assert.equal(ui.text("#trafficRxRate"), "2.00 KB/s");
  assert.equal(ui.text("#trafficStatus"), "Live USB adapter statistics");
});

test("traffic samples leave unchanged labels alone but update a changed gateway", () => {
  const ui = summaryHarness(), gateway = ui.element("#trafficGateway");
  let text = "", writes = 0;
  Object.defineProperty(gateway, "textContent", {get: () => text, set: value => {text = value; writes++;}});
  for (let i = 0; i < 12; i++) ui.renderTraffic(trafficSample({sampledAt: 10000 + i * 1000, receivedBytes: 1000 + i * 50, gateway: "192.0.2.1"}));
  assert.equal(writes, 1);
  assert.equal(ui.text("#trafficRxRate"), "50 B/s");
  ui.renderTraffic(trafficSample({gateway: "192.0.2.9"}));
  assert.equal(writes, 2);
  assert.equal(text, "192.0.2.9");
});

test("traffic resets without spikes on source changes, disconnects or counter resets", () => {
  for (const changes of [
    { statisticsSource: "adapter" }, { interfaceIndex: 12 }, { receivedBytes: 2000 }, { sentBytes: 1000 },
  ]) {
    const ui = summaryHarness();
    ui.renderTraffic(trafficSample());
    ui.renderTraffic(trafficSample({ sampledAt: 12000, receivedBytes: 5096, sentBytes: 2548 }));
    ui.renderTraffic(trafficSample({ sampledAt: 14000, receivedBytes: 6096, sentBytes: 3548, ...changes }));
    assert.equal(ui.text("#trafficRxRate"), "--");
    assert.equal(ui.text("#trafficRxSession"), "0 B");
  }
  const ui = summaryHarness();
  ui.renderTraffic(trafficSample());
  ui.renderTraffic("[]");
  assert.equal(ui.state.trafficBaseline, null);
  assert.equal(ui.text("#trafficRxSession"), "--");
  ui.renderTraffic(trafficSample({ sampledAt: 14000 }));
  assert.equal(ui.text("#trafficRxRate"), "--");
});

test("unavailable counters display an explicit reason instead of a false zero", () => {
  const ui = summaryHarness();
  ui.renderTraffic(trafficSample({ statisticsReliable: false }));
  assert.equal(ui.text("#trafficRxRate"), "--");
  assert.equal(ui.text("#trafficRxSession"), "--");
  assert.equal(ui.text("#trafficStatus"), "此网卡暂未返回有效流量计数。");
  ui.renderTraffic(trafficSample({ receivedBytes: null }));
  assert.equal(ui.text("#trafficRxRate"), "--");
});

test("a counter reset while disconnected starts a new session even above the old baseline", () => {
  const ui = summaryHarness();
  ui.renderTraffic(trafficSample({interfaceId: "first"}));
  ui.renderTraffic(trafficSample({interfaceId: "first", sampledAt: 12000, receivedBytes: 9000, sentBytes: 4500}));
  ui.renderTraffic(trafficSample({interfaceId: "first", sampledAt: 14000, receivedBytes: 9000, sentBytes: 4500, status: "Disconnected"}));
  ui.renderTraffic(trafficSample({interfaceId: "first", sampledAt: 16000, receivedBytes: 3000, sentBytes: 1500}));
  assert.equal(ui.text("#trafficRxSession"), "0 B");
  assert.equal(ui.text("#trafficRxRate"), "--");
  ui.renderTraffic(trafficSample({interfaceId: "first", sampledAt: 18000, receivedBytes: 5048, sentBytes: 2524}));
  assert.equal(ui.text("#trafficRxSession"), "2.00 KB");
  ui.renderTraffic(trafficSample({interfaceId: "second", sampledAt: 20000, receivedBytes: 6096, sentBytes: 3548}));
  assert.equal(ui.text("#trafficRxSession"), "0 B");
  assert.equal(ui.text("#trafficRxRate"), "--");
});

test("malformed traffic data does not clear the last adapter", () => {
  const ui = summaryHarness();
  ui.renderTraffic(trafficSample());
  for (const value of ["", "null", "false", "[null]"]) assert.equal(ui.renderTraffic(value), false);
  assert.equal(ui.text("#trafficAdapter"), "Quectel ECM Adapter | Up");
  assert.equal(ui.renderTraffic("[]"), true);
  assert.equal(ui.text("#trafficAdapter"), "没有发现兼容的 USB 4G 网卡。");
});

test("actual zero-address response never claims cellular connectivity", () => {
  const ui = summaryHarness();
  ui.updateSummary('+CPIN: READY\n+COPS: 0\n+CEREG: 0,3\n+CSQ: 99,99\n+QNWINFO: No Service\n+CGPADDR: 1,"0.0.0.0,0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"');
  assert.equal(ui.state.moduleIp, "");
  assert.equal(ui.text("#connectionBadge"), "注册被拒绝");
  assert.equal(ui.text("#carrierValue"), "未知");
  assert.equal(ui.text("#signalValue"), "未知");
  assert.equal(ui.text("#radioValue"), "无服务");
  assert.equal(ui.element("#connectionBadge").classList.contains("online"), false);
});

test("home and roaming registration are distinct from searching and denied", () => {
  for (const code of ["0", "1", "2", "3", "4", "5"]) {
    const ui = summaryHarness();
    ui.updateSummary(`+CEREG: 0,${code}\n+CGPADDR: 1,"10.20.30.40"`);
    assert.equal(ui.element("#connectionBadge").classList.contains("online"), ["1", "5"].includes(code));
    if (!["1", "5"].includes(code)) assert.doesNotMatch(ui.text("#connectionBadge"), /^已注册/);
  }
});

test("losing service clears the old IP and operator", () => {
  const ui = summaryHarness();
  ui.updateSummary('+CEREG: 0,5\n+COPS: 0,0,"Example"\n+CGPADDR: 1,"10.20.30.40"');
  assert.equal(ui.text("#carrierValue"), "Example");
  assert.equal(ui.text("#heroRegistration"), "漫游注册");
  assert.equal(ui.text("#netState"), "模块 IP 10.20.30.40");
  assert.equal(ui.text("#connectionBadge"), "蜂窝数据已连接");
  assert.equal(ui.element("#connectionBadge").classList.contains("online"), true);
  ui.updateSummary("+CEREG: 0,2\n+COPS: 0\n+QNWINFO: No Service");
  assert.equal(ui.text("#netState"), "无服务");
  assert.equal(ui.state.moduleIp, "");
  assert.equal(ui.text("#carrierValue"), "未知");
  assert.equal(ui.element("#connectionBadge").classList.contains("online"), false);
});

test("reads dual-stack addresses without joining zero placeholders into the IP", () => {
  for (const payload of ['"10.20.30.40","::"', '"10.20.30.40,0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"']) {
    const ui = summaryHarness();
    ui.updateSummary(`+CEREG: 0,1\n+CGPADDR: 1,${payload}`);
    assert.equal(ui.state.moduleIp, "10.20.30.40");
  }
  const ui = summaryHarness();
  ui.updateSummary('+CEREG: 0,1\n+CGPADDR: 1,"0.0.0.0","32.1.13.184.0.0.0.0.0.0.0.0.0.0.0.1"');
  assert.equal(ui.state.moduleIp, "2001:db8::1");
  ui.updateSummary('+CGPADDR: 1,"999.1.1.1","not-an-ip"');
  assert.equal(ui.state.moduleIp, "");
});

test("valid address without registration evidence is not labeled online", () => {
  const ui = summaryHarness();
  ui.updateSummary('+CGPADDR: 1,"10.20.30.40"');
  assert.equal(ui.text("#connectionBadge"), "已获得 IP · 10.20.30.40");
  assert.equal(ui.element("#connectionBadge").classList.contains("online"), false);
});

test("numeric operator and signal limits render without confusing COPS mode for a carrier", () => {
  const ui = summaryHarness();
  ui.updateSummary('+COPS: 0,2,"46001",7\n+CSQ: 0,99');
  assert.equal(ui.text("#carrierValue"), "46001");
  assert.equal(ui.text("#signalValue"), "0/31 · -113 dBm");
  ui.updateSummary("+CSQ: 31,99");
  assert.equal(ui.text("#signalValue"), "31/31 · -51 dBm");
  ui.updateSummary("+CSQ: 20,99");
  assert.equal(ui.text("#signalValue"), "20/31 · -73 dBm");
  ui.updateSummary("+CSQ: 32,99");
  assert.equal(ui.text("#signalValue"), "未知");
  ui.state.language = "en";
  ui.updateSummary("+CEREG: 0,3\n+CSQ: 99,99\n+QNWINFO: No Service");
  assert.equal(ui.text("#signalValue"), "Unknown");
  assert.equal(ui.text("#connectionBadge"), "Registration denied");
});

test("CSQ conversion rejects missing and non-integer values without treating them as zero", () => {
  const ui = summaryHarness();
  for (const value of ["", "  ", null, undefined, false, "20.5", -1, 32, 99, NaN]) {
    assert.equal(ui.csqToDbm(value), null);
  }
  assert.equal(ui.csqToDbm("0"), -113);
  assert.equal(ui.csqToDbm(31), -51);
});


test("privacy demo mode masks numbers and message text without touching normal rendering", () => {
  const ui = summaryHarness();
  assert.equal(ui.maskPhone("+8613800138000"), "+8613800138000");
  assert.equal(ui.maskText("hello world"), "hello world");
  ui.state.privacyMode = true;
  assert.equal(ui.maskPhone("+8613800138000"), "•••000");
  assert.equal(ui.maskPhone("12345"), "•••345");
  assert.equal(ui.maskPhone(""), "");
  assert.equal(ui.maskPhone("12"), "•••");
  assert.equal(ui.maskText("hello world"), "•••");
  assert.equal(ui.maskText("hello world", 2), "he•••");
  assert.equal(ui.maskText(""), "");
});
test("the first screen shows egress, registration and the current card, with 未检测 when unread", () => {
  const ui = summaryHarness();
  ui.renderSummary();
  assert.equal(ui.text("#heroEgress"), "未检测");
  assert.equal(ui.text("#heroRegistration"), "未检测");
  assert.equal(ui.text("#heroCard"), "未检测");
  ui.state.routeNames = ["WLAN"];
  ui.state.routeKind = "wifi";
  ui.state.registrationCode = "5";
  ui.state.iccid = "89852342022517257852";
  ui.renderSummary();
  assert.equal(ui.text("#heroEgress"), "WLAN · Wi-Fi");
  assert.equal(ui.text("#heroRegistration"), "漫游注册");
  assert.equal(ui.text("#heroCard"), "•••• 257852");
  // 跟随“显示卡号”开关，但隐私模式强制遮挡
  ui.state.revealCardIds = true;
  ui.renderSummary();
  assert.equal(ui.text("#heroCard"), "89852342022517257852");
  ui.state.privacyMode = true;
  ui.renderSummary();
  assert.equal(ui.text("#heroCard"), "•••• 257852");
  // eSIM 已启用的套餐名优先于 ICCID
  ui.state.privacyMode = false;
  ui.state.euiccInventory = [{ eid: "E1", profiles: [{ profileState: "enabled", serviceProviderName: "CMLINK" }] }];
  ui.state.activeEid = "E1";
  ui.renderSummary();
  assert.equal(ui.text("#heroCard"), "CMLINK");
});

test("the show-card-numbers toggle re-renders the first-screen card", () => {
  const ui = summaryHarness();
  vm.runInContext(source.slice(source.indexOf("function setCardIdVisibility("), source.indexOf('document.querySelector("#revealCardIds").addEventListener')), ui.context);
  const toggle = vm.runInContext("setCardIdVisibility", ui.context);
  ui.state.iccid = "89852342022517257852";
  ui.state.revealCardIds = false;
  ui.renderSummary();
  assert.equal(ui.text("#heroCard"), "•••• 257852");
  toggle(true);
  assert.equal(ui.text("#heroCard"), "89852342022517257852");
  toggle(false);
  assert.equal(ui.text("#heroCard"), "•••• 257852");
  // Privacy mode still wins over the reveal toggle.
  ui.state.privacyMode = true;
  toggle(true);
  assert.equal(ui.text("#heroCard"), "•••• 257852");
});

test("privacy mode masks identifiers in the copied diagnostic log", () => {
  const ui = summaryHarness();
  const line = "iccid 89852342022517257852 imsi 460011234567890 phone 13800138000 intl +447700900123";
  assert.equal(ui.maskLogText(line), line);
  ui.state.privacyMode = true;
  const masked = ui.maskLogText(line);
  for (const secret of ["89852342022517257852", "460011234567890", "13800138000", "+447700900123"]) {
    assert.ok(!masked.includes(secret), secret);
  }
  assert.ok(masked.includes("•••7852"));
  assert.ok(masked.includes("•••000"));
  // 号码贴着字母（ATD…）、带分隔符、短号码，以及带字母后缀的 ICCID 也不能漏。
  const tricky = "ATD13800138000; +86 138 0013 8000 010-12345678 10086 +44 7700 900123 (415) 555-2671 +1 (415) 555-2671 iccid 89852342022517257852F";
  const hidden = ui.maskLogText(tricky);
  for (const secret of ["13800138000", "138 0013 8000", "010-12345678", "10086", "7700 900123", "(415)", "555-2671", "89852342022517257852"]) {
    assert.ok(!hidden.includes(secret), secret);
  }
  assert.ok(hidden.includes("ATD•••000;"));
  // 日期仍保留，日志时间线可读。
  assert.equal(ui.maskLogText("2026-12-26 15:00:00"), "2026-12-26 15:00:00");
});
test("a reliable traffic sample is handed to the per-card ledger", () => {
  const ui = summaryHarness();
  ui.state.cardSignature = "SIG";
  ui.renderTraffic(trafficSample(), true);
  assert.equal(ui.recorded.length, 1);
  const sample = ui.recorded[0];
  assert.equal(sample.cardKey, "SIG");
  assert.equal(sample.rx, 1000);
  assert.equal(sample.tx, 500);
  assert.equal(sample.adapterKey, "USB 4G|Quectel ECM Adapter||9|windows-performance");
});
test("overview polling shares one pending read and discards results after a card change", async () => {
  const ui = summaryHarness();
  ui.state.atPort = "COM5";
  let finish, calls = 0;
  ui.context.fetchJson = () => { calls++; return new Promise((resolve) => { finish = resolve; }); };
  const pending = ui.refreshModuleStatusQuietly();
  await ui.refreshModuleStatusQuietly();
  assert.equal(calls, 1);
  ui.state.cardEpoch++;
  finish({ ok: true, stdout: '+CEREG: 0,1\n+CGPADDR: 1,"10.20.30.40"' });
  await pending;
  assert.equal(ui.state.moduleIp, "");
  assert.equal(ui.state.overviewRefreshInFlight, false);
});

test("failed overview refresh cannot leave a stale green connected badge", async () => {
  const ui = summaryHarness();
  ui.state.atPort = "COM5";
  ui.updateSummary('+CEREG: 0,1\n+CGPADDR: 1,"10.20.30.40"');
  ui.context.fetchJson = async () => ({ ok: false });
  await ui.refreshModuleStatusQuietly();
  assert.equal(ui.text("#connectionBadge"), "网络状态待确认");
  assert.equal(ui.element("#connectionBadge").classList.contains("online"), false);
  ui.context.fetchJson = async () => ({ ok: true, stdout: "+CEREG: 0,3" });
  await ui.refreshModuleStatusQuietly();
  assert.equal(ui.text("#connectionBadge"), "注册被拒绝");
});

test("overview reads pause for calls, writes, hidden pages and inactive overview", async () => {
  for (const mode of ["busy", "call", "hidden", "inactive"]) {
    const ui = summaryHarness();
    ui.state.atPort = "COM5";
    if (mode === "busy") ui.state.busy = true;
    if (mode === "call") ui.state.callStatusData = { voiceCalls: [{}] };
    if (mode === "hidden") ui.context.document.hidden = true;
    if (mode === "inactive") ui.element('.nav-btn[data-target="overview"]').classList.toggle("active", false);
    ui.context.fetchJson = () => { assert.fail("Unexpected module read"); };
    await ui.refreshModuleStatusQuietly();
    assert.equal(ui.state.overviewRefreshInFlight, false);
  }
});
