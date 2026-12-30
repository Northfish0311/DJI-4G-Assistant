const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../web/public/traffic-ledger.js"), "utf8");

function fixture() {
  const store = new Map();
  const context = vm.createContext({
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  });
  vm.runInContext(source, context);
  const api = vm.runInContext(`({
    trafficDayKey, trafficCycleStart, trafficWindowStart, trafficWindowTotals,
    trafficRecordSample, trafficLedgerCsv, trafficLedgerLoad, trafficLedgerSave,
    trafficLedgerSettings, trafficLedgerSetSetting, trafficPruneDays, recordTrafficSample,
  })`, context);
  return { ...api, store };
}

// vm 里创建的对象与宿主对象原型不同，比较前统一转回宿主 realm。
const plain = (value) => JSON.parse(JSON.stringify(value));

// 2026-12-26 15:00 本地时间
const NOW = new Date(2026, 11, 26, 15, 0, 0);

test("the first sample of a card only stores counters and records no usage", () => {
  const f = fixture();
  const ledger = f.trafficLedgerLoad();
  assert.equal(f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "eth0", rx: 5000, tx: 1000, at: NOW }), null);
  assert.equal(plain(ledger.cards.A.last).rx, 5000);assert.equal(plain(ledger.cards.A.last).tx, 1000);
  assert.deepEqual(Object.keys(ledger.cards.A.days), []);
});

test("consecutive samples accumulate the difference into today's bucket", () => {
  const f = fixture();
  const ledger = f.trafficLedgerLoad();
  f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "eth0", rx: 5000, tx: 1000, at: NOW });
  const delta = f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "eth0", rx: 8000, tx: 1500, at: NOW });
  assert.equal(delta.rx, 3000);assert.equal(delta.tx, 500);
  assert.equal(ledger.cards.A.days["2026-12-26"].rx, 3000);assert.equal(ledger.cards.A.days["2026-12-26"].tx, 500);
});

test("a counter rollback on the same adapter counts as an interface recreation", () => {
  const f = fixture();
  const ledger = f.trafficLedgerLoad();
  f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "eth0", rx: 5000, tx: 1000, at: NOW });
  const delta = f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "eth0", rx: 700, tx: 200, at: NOW });
  assert.equal(delta.rx, 700);assert.equal(delta.tx, 200);
  assert.equal(ledger.cards.A.days["2026-12-26"].rx, 700);assert.equal(ledger.cards.A.days["2026-12-26"].tx, 200);
  // 只有一个方向回退：回退方向取新值，另一个方向仍只记差值，不能重记整个累计值
  const mixed = f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "eth0", rx: 900, tx: 150, at: NOW });
  assert.equal(mixed.rx, 200);assert.equal(mixed.tx, 150);
  assert.equal(ledger.cards.A.days["2026-12-26"].rx, 900);assert.equal(ledger.cards.A.days["2026-12-26"].tx, 350);
  // 反向也一样：只有 tx 回退时 rx 不重记
  const reverse = f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "eth0", rx: 1100, tx: 10, at: NOW });
  assert.equal(reverse.rx, 200);assert.equal(reverse.tx, 10);
  assert.equal(ledger.cards.A.days["2026-12-26"].rx, 1100);assert.equal(ledger.cards.A.days["2026-12-26"].tx, 360);
});

test("an adapter change records a zero transition and then resumes differences", () => {
  const f = fixture();
  const ledger = f.trafficLedgerLoad();
  f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "eth0", rx: 10000, tx: 4000, at: NOW });
  const transition = f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "wlan0", rx: 500, tx: 100, at: NOW });
  assert.equal(transition.rx, 0);assert.equal(transition.tx, 0);
  assert.deepEqual(Object.keys(ledger.cards.A.days), []);
  const resumed = f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "wlan0", rx: 600, tx: 150, at: NOW });
  assert.equal(resumed.rx, 100);assert.equal(resumed.tx, 50);
});

test("cards never mix: an unknown signature keeps its own bucket", () => {
  const f = fixture();
  const ledger = f.trafficLedgerLoad();
  f.trafficRecordSample(ledger, { cardKey: "unknown", adapterKey: "eth0", rx: 100, tx: 0, at: NOW });
  f.trafficRecordSample(ledger, { cardKey: "unknown", adapterKey: "eth0", rx: 110, tx: 0, at: NOW });
  f.trafficRecordSample(ledger, { cardKey: "SIG1", adapterKey: "eth0", rx: 120, tx: 0, at: NOW });
  f.trafficRecordSample(ledger, { cardKey: "SIG1", adapterKey: "eth0", rx: 500, tx: 0, at: NOW });
  f.trafficRecordSample(ledger, { cardKey: "unknown", adapterKey: "eth0", rx: 520, tx: 0, at: NOW });
  assert.equal(ledger.cards.unknown.days["2026-12-26"].rx, 10);
  assert.equal(ledger.cards.SIG1.days["2026-12-26"].rx, 380);
  const onlyUnknown = f.trafficWindowTotals(ledger, "all", NOW, 5, "unknown");
  assert.equal(onlyUnknown.rx, 10);
});

test("returning to A never charges B's interval to A, even across a reload", () => {
  let f = fixture();
  const take = (cardKey, rx) => f.recordTrafficSample({ cardKey, adapterKey: "USB", rx, tx: rx * 2, at: NOW });
  take("A", 100);
  take("A", 150);
  take("B", 150);
  const stored = f.store.get("trafficLedger");
  f = fixture();
  f.store.set("trafficLedger", stored);
  take("B", 250);
  take("A", 250);
  take("A", 270);
  const ledger = f.trafficLedgerLoad();
  assert.deepEqual(plain(f.trafficWindowTotals(ledger, "all", NOW, 1, "A")), { rx: 70, tx: 140 });
  assert.deepEqual(plain(f.trafficWindowTotals(ledger, "all", NOW, 1, "B")), { rx: 100, tx: 200 });
  assert.deepEqual(plain(f.trafficWindowTotals(ledger, "all", NOW, 1)), { rx: 170, tx: 340 });
  assert.match(f.trafficLedgerCsv(ledger), /,A,70,140,210/);
});

test("legacy totals survive a fresh baseline and out-of-order samples cannot roll it back", () => {
  const f = fixture();
  const ledger = { v: 1, cards: { A: { adapter: "USB", last: { rx: 30, tx: 5 },
    days: { "2026-12-26": { rx: 10, tx: 2 } } } } };
  const take = (rx, offset) => f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "USB", rx, tx: 5, at: +NOW + offset });
  take(100, 0);
  take(80, -1000);
  take(110, 1000);
  assert.deepEqual(plain(f.trafficWindowTotals(ledger, "all", NOW, 1)), { rx: 20, tx: 2 });
});

test("window totals split today, last 7 days, billing cycle and all time", () => {
  const ledger = {
    v: 1,
    cards: {
      S: {
        adapter: "eth0",
        last: { rx: 0, tx: 0 },
        days: {
          "2026-12-26": { rx: 100, tx: 10 },
          "2026-12-25": { rx: 200, tx: 20 },
          "2026-12-20": { rx: 400, tx: 40 },
          "2026-12-19": { rx: 800, tx: 80 },
          "2026-12-06": { rx: 1600, tx: 160 },
          "2026-11-30": { rx: 3200, tx: 320 },
        },
      },
    },
  };
  const f = fixture();
  assert.deepEqual(plain(f.trafficWindowTotals(ledger, "today", NOW, 5)), { rx: 100, tx: 10 });
  assert.deepEqual(plain(f.trafficWindowTotals(ledger, "7d", NOW, 5)), { rx: 700, tx: 70 });
  assert.deepEqual(plain(f.trafficWindowTotals(ledger, "cycle", NOW, 5)), { rx: 3100, tx: 310 });
  assert.deepEqual(plain(f.trafficWindowTotals(ledger, "all", NOW, 5)), { rx: 6300, tx: 630 });
});

test("the billing cycle starts on the billing day and clamps to the month length", () => {
  const f = fixture();
  const key = (date, day) => f.trafficDayKey(f.trafficCycleStart(date, day));
  assert.equal(key(new Date(2026, 11, 26), 5), "2026-12-05");
  assert.equal(key(new Date(2026, 11, 3), 5), "2026-11-05");
  // 3 月 5 日、账单日 31：上个周期从 2 月的钳制边界（2 月没有 31 日）开始
  assert.equal(key(new Date(2026, 2, 5), 31), "2026-02-28");
  // 11 月 20 日、账单日 31：11 月只有 30 天，本周期还没开始 → 上月 10-31
  assert.equal(key(new Date(2026, 10, 20), 31), "2026-10-31");
});

test("days older than the retention window are pruned", () => {
  const f = fixture();
  const days = { "2025-01-01": { rx: 1, tx: 1 }, "2026-01-01": { rx: 2, tx: 2 }, "2026-12-26": { rx: 3, tx: 3 } };
  f.trafficPruneDays(days, NOW);
  assert.deepEqual(Object.keys(days), ["2026-01-01", "2026-12-26"]);
});

test("csv lists every day sorted with a total column", () => {
  const ledger = {
    v: 1,
    cards: {
      "zz-signature": { adapter: "a", last: { rx: 0, tx: 0 }, days: { "2026-12-26": { rx: 5, tx: 2 }, "2026-12-25": { rx: 1, tx: 1 } } },
      unknown: { adapter: "a", last: { rx: 0, tx: 0 }, days: { "2026-12-26": { rx: 9, tx: 0 } } },
    },
  };
  const f = fixture();
  const csv = f.trafficLedgerCsv(ledger);
  const lines = csv.trim().split("\r\n");
  assert.equal(lines[0], "date,card,rx_bytes,sent_bytes,total_bytes");
  assert.deepEqual(lines.slice(1), [
    "2026-12-26,unknown,9,0,9",
    "2026-12-25,zz-signature,1,1,2",
    "2026-12-26,zz-signature,5,2,7",
  ]);
});

test("settings clamp to valid ranges and persist", () => {
  const f = fixture();
  f.trafficLedgerSetSetting("billingDay", "0");
  assert.equal(f.trafficLedgerSettings().billingDay, 1);
  f.trafficLedgerSetSetting("billingDay", "40");
  assert.equal(f.trafficLedgerSettings().billingDay, 31);
  f.trafficLedgerSetSetting("allowanceGB", "-5");
  assert.equal(f.trafficLedgerSettings().allowanceGB, 0);
  f.trafficLedgerSetSetting("allowanceGB", "12.5");
  assert.equal(f.trafficLedgerSettings().allowanceGB, 12.5);
  assert.equal(f.store.get("trafficBillingDay"), "31");
});

test("corrupt or unknown-version storage loads as an empty ledger and saves back", () => {
  const f = fixture();
  f.store.set("trafficLedger", "{oops");
  assert.deepEqual(plain(f.trafficLedgerLoad()), { v: 1, cards: {} });
  const other = fixture();
  other.store.set("trafficLedger", JSON.stringify({ v: 99, cards: { X: {} } }));
  assert.deepEqual(plain(other.trafficLedgerLoad()), { v: 1, cards: {} });
});

test("recordTrafficSample persists through localStorage with throttled writes", () => {
  const f = fixture();
  f.recordTrafficSample({ cardKey: "A", adapterKey: "eth0", rx: 1, tx: 1, at: NOW });
  assert.equal(JSON.parse(f.store.get("trafficLedger")).cards.A.last.rx, 1);
  f.recordTrafficSample({ cardKey: "A", adapterKey: "eth0", rx: 10, tx: 1, at: NOW });
  // 5 秒内的第二次写入被节流，内存态已更新
  assert.equal(f.trafficLedgerLoad().cards.A.last.rx, 10);
  assert.equal(JSON.parse(f.store.get("trafficLedger")).cards.A.last.rx, 1);
  f.trafficLedgerSave(true);
  assert.equal(JSON.parse(f.store.get("trafficLedger")).cards.A.last.rx, 10);
});

test("invalid samples never fabricate usage", () => {
  const f = fixture();
  const ledger = f.trafficLedgerLoad();
  assert.equal(f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "e", rx: NaN, tx: 1, at: NOW }), null);
  assert.equal(f.trafficRecordSample(ledger, { cardKey: "A", adapterKey: "e", rx: -5, tx: 1, at: NOW }), null);
  assert.equal(f.trafficRecordSample(null, { cardKey: "A", adapterKey: "e", rx: 1, tx: 1, at: NOW }), null);
  assert.deepEqual(Object.keys(ledger.cards), []);
});
