"use strict";

// 按天累计的本机流量账本：网卡累计计数 → 每张卡（套餐）每天的增量。
// 只在页面本地统计（localStorage），不上传；本机估算不冒充运营商余额。
//
// 增量规则（对应方案验收：换卡不混卡、计数回退重置、缺测不记零）：
// - 该卡第一次出现：不记录（没观察到区间，不把历史累计当成本期用量）
// - 同一网卡、计数前进：记差值（应用关闭期间的流量下次启动会一并算进来）
// - 同一网卡、计数回退：网卡重建，当前计数即重建以来的用量
// - 切换网卡或卡身份（包括未知卡）时只建立基线，不能跨卡计算同一段增量

const TRAFFIC_LEDGER_KEY = "trafficLedger";
const TRAFFIC_LEDGER_VERSION = 1;
const TRAFFIC_LEDGER_KEEP_DAYS = 400;
let trafficLedgerCache = null;
let trafficLedgerLastSave = 0;

function trafficDayKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// 账单周期起点：本月账单日；还没到就用上个月的账单日。
// 某月没有第 31 天（如 2 月）时落在该月最后一天，与 CellDock 的处理一致。
function trafficCycleStart(now, billingDay) {
  const day = Math.min(Math.max(Math.trunc(Number(billingDay) || 1), 1), 31);
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const thisStart = new Date(year, month, Math.min(day, daysInMonth));
  if (now >= thisStart) return thisStart;
  const previousDays = new Date(year, month, 0).getDate();
  return new Date(year, month - 1, Math.min(day, previousDays));
}

// 各窗口的起始日期（YYYY-MM-DD，字符串比较即可）；all 返回 null。
function trafficWindowStart(window, now, billingDay) {
  if (window === "today") return trafficDayKey(now);
  if (window === "7d") return trafficDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  if (window === "cycle") return trafficDayKey(trafficCycleStart(now, billingDay));
  return null;
}

function trafficPruneDays(days, now, keepDays = TRAFFIC_LEDGER_KEEP_DAYS) {
  const cutoff = trafficDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - keepDays));
  for (const day of Object.keys(days)) {
    if (day < cutoff) delete days[day];
  }
}

// 记录一个样本，返回本次计入的增量；不满足条件时返回 null。
function trafficRecordSample(ledger, sample) {
  const rx = Number(sample.rx);
  const tx = Number(sample.tx);
  if (!ledger || !Number.isFinite(rx) || !Number.isFinite(tx) || rx < 0 || tx < 0) return null;
  const cardKey = String(sample.cardKey || "unknown");
  const adapterKey = String(sample.adapterKey || "");
  const at = new Date(Number(sample.at ?? Date.now()));
  const previous = ledger.lastSample;
  if (!Number.isFinite(at.getTime()) || at.getTime() < previous?.at) return null;
  // v1 旧账本只有每张卡的末次读数，无法确定上一条属于谁。保留历史，重新采样。
  ledger.lastSample = { cardKey, at: at.getTime() };
  let card = ledger.cards[cardKey];
  if (!card) {
    // 首次见到这张卡：只记下计数起点，不虚构历史用量。
    ledger.cards[cardKey] = { adapter: adapterKey, last: { rx, tx }, days: {} };
    return null;
  }
  let deltaRx;
  let deltaTx;
  if (previous?.cardKey !== cardKey || card.adapter !== adapterKey) {
    deltaRx = 0;
    deltaTx = 0;
  } else {
    // 收、发两个计数各自判断：只有一个方向回退时，另一个方向仍只记差值，
    // 不能把仍是累计值的那个方向整个重记一遍。
    deltaRx = rx >= card.last.rx ? rx - card.last.rx : rx;
    deltaTx = tx >= card.last.tx ? tx - card.last.tx : tx;
  }
  card.adapter = adapterKey;
  card.last = { rx, tx };
  if (deltaRx > 0 || deltaTx > 0) {
    const day = trafficDayKey(at);
    const bucket = card.days[day] || (card.days[day] = { rx: 0, tx: 0 });
    bucket.rx += deltaRx;
    bucket.tx += deltaTx;
  }
  trafficPruneDays(card.days, at);
  return { rx: deltaRx, tx: deltaTx };
}

// 汇总某个窗口的用量；cardKey 省略时汇总全部卡。
function trafficWindowTotals(ledger, window, now, billingDay, cardKey) {
  const start = trafficWindowStart(window, now, billingDay);
  let rx = 0;
  let tx = 0;
  for (const [key, card] of Object.entries((ledger && ledger.cards) || {})) {
    if (cardKey && key !== cardKey) continue;
    for (const [day, bucket] of Object.entries(card.days || {})) {
      if (start === null || day >= start) {
        rx += Number(bucket.rx) || 0;
        tx += Number(bucket.tx) || 0;
      }
    }
  }
  return { rx, tx };
}

function trafficLedgerCsv(ledger) {
  const rows = ["date,card,rx_bytes,sent_bytes,total_bytes"];
  const cards = Object.keys((ledger && ledger.cards) || {}).sort();
  for (const card of cards) {
    const label = String(card).replace(/[^A-Za-z0-9_-]/g, "") || "unknown";
    const days = Object.keys(ledger.cards[card].days || {}).sort();
    for (const day of days) {
      const bucket = ledger.cards[card].days[day];
      const rx = Number(bucket.rx) || 0;
      const tx = Number(bucket.tx) || 0;
      rows.push([day, label, rx, tx, rx + tx].join(","));
    }
  }
  return rows.join("\r\n") + "\r\n";
}

function trafficLedgerLoad() {
  if (trafficLedgerCache) return trafficLedgerCache;
  let ledger = null;
  try {
    const raw = localStorage.getItem(TRAFFIC_LEDGER_KEY);
    if (raw) ledger = JSON.parse(raw);
  } catch { /* 损坏的账本按空账本处理 */ }
  if (!ledger || ledger.v !== TRAFFIC_LEDGER_VERSION || typeof ledger.cards !== "object" || !ledger.cards) {
    ledger = { v: TRAFFIC_LEDGER_VERSION, cards: {} };
  }
  trafficLedgerCache = ledger;
  return ledger;
}

// 节流写入：丢掉最后几秒没落盘的样本也不丢数据——下次差值会把它们补回来。
function trafficLedgerSave(force) {
  if (!trafficLedgerCache) return;
  const now = Date.now();
  if (!force && now - trafficLedgerLastSave < 5000) return;
  trafficLedgerLastSave = now;
  try { localStorage.setItem(TRAFFIC_LEDGER_KEY, JSON.stringify(trafficLedgerCache)); } catch { /* 存储满时保留内存态 */ }
}

function trafficLedgerSettings() {
  let billingDay = 1;
  let allowanceGB = 0;
  try {
    const day = parseInt(localStorage.getItem("trafficBillingDay") || "", 10);
    if (Number.isFinite(day)) billingDay = Math.min(Math.max(day, 1), 31);
    const allowance = parseFloat(localStorage.getItem("trafficAllowanceGB") || "");
    if (Number.isFinite(allowance) && allowance >= 0) allowanceGB = allowance;
  } catch { /* 用默认值 */ }
  return { billingDay, allowanceGB };
}

function trafficLedgerSetSetting(name, value) {
  try {
    if (name === "billingDay") {
      const day = Math.min(Math.max(parseInt(value, 10) || 1, 1), 31);
      localStorage.setItem("trafficBillingDay", String(day));
    } else if (name === "allowanceGB") {
      const allowance = Math.max(parseFloat(value) || 0, 0);
      localStorage.setItem("trafficAllowanceGB", String(allowance));
    }
  } catch { /* 存储不可用时设置仅本次生效 */ }
}

// renderTraffic 的挂钩点：可靠样本才记账。
function recordTrafficSample(sample) {
  const ledger = trafficLedgerLoad();
  const previousCard = ledger.lastSample?.cardKey;
  const delta = trafficRecordSample(ledger, sample);
  trafficLedgerSave(previousCard !== ledger.lastSample?.cardKey);
  return delta;
}

function renderTrafficLedger() {
  const ledger = trafficLedgerLoad();
  const now = new Date();
  const settings = trafficLedgerSettings();
  const element = (id) => document.getElementById(id);
  const today = element("ledgerToday");
  if (!today) return;
  const anyData = Object.values(ledger.cards).some((card) => Object.keys(card.days || {}).length > 0);
  const put = (id, window) => {
    const node = element(id);
    if (!node) return;
    if (!anyData) {
      node.textContent = t("trafficNoData");
      node.removeAttribute("title");
      return;
    }
    const total = trafficWindowTotals(ledger, window, now, settings.billingDay);
    node.textContent = formatBytes(total.rx + total.tx);
    node.setAttribute("title", `↓ ${formatBytes(total.rx)}  ↑ ${formatBytes(total.tx)}`);
  };
  put("ledgerToday", "today");
  put("ledger7d", "7d");
  put("ledgerCycle", "cycle");
  put("ledgerAll", "all");
  const since = element("ledgerCycleSince");
  if (since) since.textContent = anyData ? t("trafficCycleSince", { date: trafficDayKey(trafficCycleStart(now, settings.billingDay)) }) : "";
  const allowanceNode = element("ledgerAllowanceState");
  if (allowanceNode) {
    if (settings.allowanceGB > 0 && anyData) {
      const used = trafficWindowTotals(ledger, "cycle", now, settings.billingDay, state.cardSignature || "unknown").rx
        + trafficWindowTotals(ledger, "cycle", now, settings.billingDay, state.cardSignature || "unknown").tx;
      const limit = settings.allowanceGB * 1e9;
      const percent = Math.min(999.9, (used / limit) * 100);
      allowanceNode.textContent = t("trafficAllowanceState", {
        used: formatBytes(used),
        limit: `${settings.allowanceGB} GB`,
        percent: `${percent.toFixed(1)}%`,
      });
      allowanceNode.dataset.tone = percent >= 90 ? "hot" : percent >= 70 ? "warm" : "normal";
    } else {
      allowanceNode.textContent = "";
      allowanceNode.removeAttribute("data-tone");
    }
  }
  const list = element("ledgerPerCard");
  if (list) {
    const rows = Object.keys(ledger.cards).sort().map((key) => {
      const total = trafficWindowTotals(ledger, "cycle", now, settings.billingDay, key);
      const label = key === "unknown" ? t("unknownCard") : `…${key.slice(0, 12)}`;
      return `<div class="ledger-card-row"><code>${escapeHtml(label)}</code><strong>${escapeHtml(formatBytes(total.rx + total.tx))}</strong></div>`;
    });
    list.innerHTML = rows.join("") || `<p class="hint">${escapeHtml(t("trafficNoData"))}</p>`;
  }
  const exportButton = element("exportTrafficCsvBtn");
  if (exportButton) exportButton.disabled = !anyData;
}

function exportTrafficLedgerCsv() {
  const csv = trafficLedgerCsv(trafficLedgerLoad());
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `traffic-${trafficDayKey(new Date())}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
