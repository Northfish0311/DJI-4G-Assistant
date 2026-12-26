function parseAtCsv(line) {
  return [...line.matchAll(/(?:^|,)(?:"([^"]*)"|([^,]*))/g)].map((match) => (match[1] ?? match[2] ?? "").trim());
}

function decodeSmsBody(value) {
  const body = value.trim();
  if (!/^(?:[0-9a-f]{4})+$/i.test(body)) return body;
  const decoded = body.match(/.{4}/g).map((chunk) => String.fromCharCode(Number.parseInt(chunk, 16))).join("");
  return /[\p{L}\p{N}\p{P}\p{Z}\r\n]/u.test(decoded) ? decoded : body;
}

function parseSmsMessages(text) {
  // Only the final OK terminates the response; an OK inside a message is content.
  const response = String(text || "").replace(/\r\n?/g, "\n").replace(/(?:^|\n)[\t ]*OK[\t ]*\n*$/, "");
  const headers = [...response.matchAll(/^\+CMGL:[\t ]*(\d+[\t ]*,[\t ]*"(?:REC (?:READ|UNREAD)|STO (?:SENT|UNSENT))"[\t ]*,[^\n]*)(?:\n|$)/gm)];
  return headers.map((header, index) => ["", header[1], response.slice(header.index + header[0].length, headers[index + 1]?.index ?? response.length)]);
}

function smsSearchPattern(query) {
  const value = String(query || "").trim();
  return value ? new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu") : null;
}

function highlightSmsText(value, query) {
  const text = String(value || ""), pattern = smsSearchPattern(query);
  if (!pattern) return escapeHtml(text);
  let html = "", offset = 0;
  for (const match of text.matchAll(pattern)) {
    html += escapeHtml(text.slice(offset, match.index)) + `<mark>${escapeHtml(match[0])}</mark>`;
    offset = match.index + match[0].length;
  }
  return html + escapeHtml(text.slice(offset));
}

function smsSearchPreview(value, query) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  const match = smsSearchPattern(query)?.exec(text);
  const start = match ? Math.max(0, match.index - 8) : 0;
  const end = Math.max(start + 120, (match?.index || 0) + (match?.[0].length || 0));
  return (start ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
}

function extractVerificationCode(body) {
  const patterns = [
    /(?:验证码|校验码|动态码|验证代码|verification\s*code|security\s*code|one[-\s]?time\s*(?:password|code)|otp|passcode|login\s*code|code)\D{0,12}([0-9]{4,8})/i,
    /([0-9]{4,8})\D{0,12}(?:验证码|校验码|动态码|verification\s*code|security\s*code|one[-\s]?time\s*(?:password|code)|otp|passcode|login\s*code)/i,
  ];
  for (const pattern of patterns) {
    const match = body.match(pattern);
    if (match) return match[1];
  }
  return "";
}

function formatBytes(value, perSecond = false) {
  const bytes = Math.max(0, Number(value) || 0);
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = bytes;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  const digits = amount >= 100 || index === 0 ? 0 : amount >= 10 ? 1 : 2;
  return `${amount.toFixed(digits)} ${units[index]}${perSecond ? "/s" : ""}`;
}

function renderTraffic(text, freshSample = true) {
  let adapters = [];
  try {
    const parsed = JSON.parse(String(text || "").trim());
    adapters = Array.isArray(parsed) ? parsed : [parsed];
    if (adapters.some(item => !item || typeof item !== "object" || Array.isArray(item))) return false;
  } catch {
    return false;
  }
  state.networkText = text;
  if (freshSample) {
    state.trafficReadError = false; state.trafficFailureCount = 0; state.trafficRetryAfter = 0; state.trafficLastRead = Date.now();
  }
  renderTrafficSyncState();
  const adapter = adapters.find((item) => String(item.status).toLowerCase() === "up") || adapters[0];
  const ids = {
    adapter: document.querySelector("#trafficAdapter"),
    rxRate: document.querySelector("#trafficRxRate"),
    txRate: document.querySelector("#trafficTxRate"),
    rxSession: document.querySelector("#trafficRxSession"),
    txSession: document.querySelector("#trafficTxSession"),
    ipv4: document.querySelector("#trafficIpv4"),
    gateway: document.querySelector("#trafficGateway"),
    driver: document.querySelector("#trafficDriver"),
    dhcp: document.querySelector("#trafficDhcp"),
    driverBadge: document.querySelector("#ecmDriverBadge"),
    driverDetail: document.querySelector("#ecmDriverDetail"),
    repairButton: document.querySelector("#installEcmDriverBtn"),
    status: document.querySelector("#trafficStatus"),
  };
  const show = (key, value) => {
    if (ids[key].textContent !== value) ids[key].textContent = value;
  };
  if (!adapter) {
    show("adapter", t("noAdapter"));
    for (const key of ["rxRate", "txRate", "rxSession", "txSession", "ipv4", "gateway", "dhcp"]) show(key, "--");
    show("driver", t("driverMissing"));
    show("driverBadge", t("driverMissing"));
    ids.driverBadge.className = "driver-badge warning";
    show("driverDetail", t("noAdapter"));
    ids.repairButton.dataset.driverReady = "0";
    ids.repairButton.dataset.driverEligible = "0";
    show("repairButton", t("repairDriver"));
    ids.repairButton.disabled = true;
    state.trafficPrevious = null;
    state.trafficBaseline = null;
    show("status", t("noAdapter"));
    return true;
  }
  const rx = adapter.receivedBytes;
  const tx = adapter.sentBytes;
  const connected = String(adapter.status).toLowerCase() === "up";
  const statisticsReliable = adapter.statisticsReliable !== false && Number.isSafeInteger(rx) && rx >= 0 && Number.isSafeInteger(tx) && tx >= 0;
  const now = Number(adapter.sampledAt) || Date.now();
  const key = `${adapter.name}|${adapter.description}|${adapter.interfaceId || ""}|${adapter.interfaceIndex || ""}|${adapter.statisticsSource || "adapter"}`;
  const previous = state.trafficPrevious;
  const baseline = state.trafficBaseline;
  const reset = (previous?.key === key && now < previous.time)
    || (baseline?.key === key && (rx < baseline.lastRx || tx < baseline.lastTx));
  if (statisticsReliable && (!state.trafficBaseline || state.trafficBaseline.key !== key || reset)) {
    state.trafficBaseline = { key, rx, tx, lastRx: rx, lastTx: tx };
    state.trafficPrevious = null;
  }
  if (statisticsReliable) {
    state.trafficBaseline.lastRx = rx;
    state.trafficBaseline.lastTx = tx;
  }
  let rxRate = null;
  let txRate = null;
  if (statisticsReliable && connected && state.trafficPrevious?.key === key) {
    if (now === state.trafficPrevious.time) {
      rxRate = state.trafficPrevious.rxRate;
      txRate = state.trafficPrevious.txRate;
    } else {
      const seconds = (now - state.trafficPrevious.time) / 1000;
      rxRate = Math.max(0, rx - state.trafficPrevious.rx) / seconds;
      txRate = Math.max(0, tx - state.trafficPrevious.tx) / seconds;
    }
  }
  state.trafficPrevious = statisticsReliable && connected ? { key, rx, tx, time: now, rxRate, txRate } : null;
  if (statisticsReliable) {
    // 按卡（套餐）记账：可靠计数才进账本，渲染统计面板。
    recordTrafficSample({ adapterKey: key, rx, tx, at: now, cardKey: state.cardSignature || "unknown" });
    renderTrafficLedger();
  }
  if (!statisticsReliable) state.trafficBaseline = null;
  show("adapter", `${adapter.description || adapter.name || t("unknown")} | ${adapter.status || "--"}`);
  show("rxRate", !state.trafficReadError && rxRate !== null ? formatBytes(rxRate, true) : "--");
  show("txRate", !state.trafficReadError && txRate !== null ? formatBytes(txRate, true) : "--");
  show("status", t(state.trafficReadError ? "trafficStale" : !connected ? "trafficDisconnected" : !statisticsReliable ? "trafficCountersUnavailable" : rxRate === null ? "trafficWaiting" : "trafficActive"));
  show("rxSession", statisticsReliable ? formatBytes(rx - state.trafficBaseline.rx) : "--");
  show("txSession", statisticsReliable ? formatBytes(tx - state.trafficBaseline.tx) : "--");
  show("ipv4", adapter.ipv4 || "--");
  show("gateway", adapter.gateway || "--");
  show("driver", adapter.driverVersion || t("driverMissing"));
  show("dhcp", adapter.dhcp || "--");

  const driverTargetPresent = Boolean(adapter.driverTargetPresent);
  const driverReady = Boolean(adapter.driverReady);
  show("driverBadge", driverReady ? t("driverReady") : driverTargetPresent ? t("driverOutdated") : t("driverMissing"));
  ids.driverBadge.className = `driver-badge ${driverReady ? "ready" : "warning"}`;
  show("driverDetail", driverReady
    ? t("driverReadyDetail", { version: adapter.driverVersion || "--", ip: adapter.ipv4 || "--" })
    : driverTargetPresent
      ? t("driverOutdatedDetail", { name: adapter.driverName || adapter.description || t("unknown"), version: adapter.driverVersion || "--" })
      : t("driverUnsupportedDetail"));
  ids.repairButton.dataset.driverEligible = driverTargetPresent ? "1" : "0";
  ids.repairButton.dataset.driverReady = driverReady ? "1" : "0";
  show("repairButton", driverReady ? t("driverReady") : t("repairDriver"));
  ids.repairButton.disabled = state.busy || !state.driverInstallEnabled || !driverTargetPresent || driverReady;
  return true;
}

function renderDefaultRoute() {
  const label = (names, kind) => {
    if (names === undefined) return "--";
    if (!names) return t("routeUnavailable");
    if (!names.length) return t("routeAbsent");
    if (names.length > 1) return t("routeTie", {names:names.join(" / ")});
    if (!kind || kind === "unknown") return names[0];
    return names[0] + " · " + t("routeKind" + kind.charAt(0).toUpperCase() + kind.slice(1));
  };
  for (const [id, key] of [["defaultRouteName6","ipv6"],["routeTarget4","target4"],["routeTarget6","target6"]]) {
    const route = state.routeDetails?.[key];
    document.getElementById(id).textContent = label(route?.names, route?.kind);
  }
  document.querySelector("#defaultRouteName").textContent = label(state.routeNames, state.routeKind);
  renderHeroStatus();
}

function renderTrafficSyncState() {
  const element = document.querySelector("#trafficSyncState");
  const time = state.trafficLastRead ? new Date(state.trafficLastRead).toLocaleTimeString(state.language === "zh" ? "zh-CN" : "en-GB", {hour:"2-digit", minute:"2-digit", second:"2-digit"}) : "";
  element.textContent = t(state.trafficReadError ? "trafficRefreshFailed" : state.trafficRefreshInFlight ? "trafficRefreshing" : time ? "trafficUpdated" : "trafficNotSynced", {time});
  element.dataset.tone = state.trafficReadError ? "error" : "normal";
  if (state.trafficReadError) {
    document.querySelector("#trafficRxRate").textContent = "--";
    document.querySelector("#trafficTxRate").textContent = "--";
    document.querySelector("#trafficStatus").textContent = t("trafficStale");
  }
}

function noteTrafficReadFailure() {
  state.trafficReadError = true;
  state.trafficFailureCount += 1;
  state.trafficRetryAfter = Date.now() + Math.min(30000, 4000 * 2 ** Math.min(state.trafficFailureCount, 3));
  renderTrafficSyncState();
}
function smsStatus(status) {
  const normalized = String(status || "").toUpperCase();
  if (normalized.includes("UNREAD")) return { label: t("smsUnread"), className: "unread" };
  if (normalized.includes("UNSENT")) return { label: t("smsUnsent"), className: "unsent" };
  if (normalized.includes("SENT")) return { label: t("smsSent"), className: "sent" };
  return { label: t("smsRead"), className: "read" };
}

function parseSmsStorageText(text) {
  const matches = [...String(text || "").matchAll(/\+CPMS:\s*(?:"[^"]+"\s*,\s*)?(\d+)\s*,\s*(\d+)/gi)];
  const values = matches.map((match) => ({ used: Number(match[1]), total: Number(match[2]) })).filter((item) => item.total > 0 && item.used >= 0 && item.used <= item.total);
  if (!values.length) return null;
  const storage = values[values.length - 1];
  return { ...storage, full: storage.used >= storage.total, percent: Math.round((storage.used / storage.total) * 100) };
}

function renderSmsStorage(storage) {
  const banner = document.querySelector("#smsStorageWarning");
  if (!banner) return;
  if (!storage?.total) {
    banner.hidden = true;
    banner.textContent = "";
    return;
  }
  banner.hidden = false;
  banner.className = "sms-storage-banner " + (storage.full ? "full" : storage.percent >= 80 ? "warning" : "healthy");
  const message = storage.full
    ? t("smsStorageFull", storage)
    : storage.percent >= 80
      ? t("smsStorageNearFull", storage)
      : t("smsStorageUsage", storage);
  // Bulk cleanup only appears when storage is close to full, so ordinary reading
  // never puts a destructive button in the way.
  const purge = storage.percent >= 80 && state.smsDeleteEnabled
    ? `<button type="button" class="secondary compact" data-sms-purge>${escapeHtml(t("purgeSms"))}</button>`
    : "";
  banner.innerHTML = `<span>${escapeHtml(message)}</span>${purge}`;
  banner.querySelector("[data-sms-purge]")?.addEventListener("click", purgeOldSms);
}

async function purgeOldSms() {
  if (!state.smsDeleteEnabled) {
    append(t("smsInbox"), t("smsDeleteLocked"));
    return;
  }
  const answer = window.prompt(t("purgeKeepPrompt"), "50");
  if (answer === null) return;
  const keep = Number(String(answer).trim());
  if (!Number.isInteger(keep) || keep < 1 || keep > 50) {
    append(t("purgeSms"), t("purgeKeepInvalid"));
    return;
  }
  if (!window.confirm(t("confirmPurgeSms", { keep }))) return;
  const port = encodeURIComponent(portInput.value.trim());
  try {
    const res = await fetch("/api/sms-purge?port=" + port, {
      method: "POST",
      headers: apiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ keep, confirm: "PURGE" }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || t("smsDeleteLocked"));
    append(t("purgeSms"), data.purged ? t("smsPurged", { purged: data.purged, kept: data.kept }) : t("smsPurgeNothing", { kept: data.kept }));
    await callApi("sms-list");
  } catch (error) {
    append(t("purgeSms"), error.message || String(error));
  }
}

async function deleteSmsMessage(index) {
  if (!state.smsDeleteEnabled) {
    append(t("smsInbox"), t("smsDeleteLocked"));
    return;
  }
  if (!window.confirm(t("confirmDeleteSms", { index }))) return;
  const port = encodeURIComponent(portInput.value.trim());
  try {
    const res = await fetch("/api/sms-delete?port=" + port, {
      method: "POST",
      headers: apiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ index, confirm: "DELETE" }),
    });
    const data = await res.json();
    append(t("deleteSms"), textFromResult(data) || JSON.stringify(data, null, 2));
    if (!res.ok) throw new Error(data.error || t("smsDeleteLocked"));
    append(t("smsInbox"), t("smsDeleted"));
    await callApi("sms-list");
  } catch (error) {
    append(t("deleteSms"), error.message || String(error));
  }
}

function normalizePhone(value) {
  return String(value).trim().replace(/[\s()-]/g, "");
}

function parseDialInput(value) {
  const compact = normalizePhone(value);
  const separator = compact.indexOf(",");
  const number = separator < 0 ? compact : compact.slice(0, separator);
  const postDial = separator < 0 ? "" : compact.slice(separator);
  if (!/^\+?[0-9]{3,20}$/.test(number)) return null;
  if (postDial && (postDial.length > 64 || !/^[,0-9*#]+$/.test(postDial) || !/[0-9*#]/.test(postDial))) return null;
  return { number, postDial, compact };
}

function smsDraftKey() { return state.smsNewDraft ? "new" : (state.smsActiveSender || "new"); }

function saveSmsDraft() {
  const draft = { number: document.querySelector("#smsNumberInput").value, message: document.querySelector("#smsMessageInput").value };
  if (draft.message || (smsDraftKey() === "new" && draft.number)) state.smsDrafts.set(smsDraftKey(), draft);
  else state.smsDrafts.delete(smsDraftKey());
  updateSmsComposer();
  for (const badge of document.querySelectorAll("[data-draft-for]")) badge.hidden = !state.smsDrafts.get(badge.dataset.draftFor)?.message;
}

function setSmsFeedback(key, tone = "neutral", params = {}) {
  state.smsFeedback = key ? { key, tone, params } : null;
  const element = document.querySelector("#smsComposeFeedback");
  element.hidden = !key;
  const cms = key === "smsRejected" && /^\+CMS ERROR:\s*(310|330|331|332|500)$/i.exec(params.reason || "");
  element.textContent = key ? t(key, cms ? {...params, reason: t("smsCms" + cms[1]) + " (" + params.reason + ")"} : params) : "";
  element.dataset.tone = tone;
}

function updateSmsComposer() {
  const number = normalizePhone(document.querySelector("#smsNumberInput").value);
  const message = document.querySelector("#smsMessageInput").value;
  const validNumber = /^\+?[0-9]{3,20}$/.test(number);
  const button = document.querySelector("#sendSmsBtn");
  button.disabled = state.busy || state.smsSending || !state.smsSendEnabled || !state.atPort || state.cardReady === false || !validNumber || !message.trim() || message.length > 480;
  button.title = !state.smsSendEnabled ? t("smsSendLocked") : !validNumber || !message.trim() ? t("invalidSms") : t("smsShortcut");
  document.querySelector("#smsCharacterCount").textContent = `${message.length} / 480`;
  document.querySelector("#smsDraftHint").textContent = message ? t("draftKept") : nativeCompanion ? "" : t("smsShortcut");
  const input = document.querySelector("#smsNumberInput");
  input.setAttribute("aria-invalid", String(Boolean(number) && !validNumber));
  const replying = !state.smsNewDraft && Boolean(state.smsActiveSender) && validNumber;
  document.querySelector("#smsRecipientRow").hidden = replying;
  document.querySelector("#smsReplyTarget").textContent = replying ? t("replyTo", {number: maskPhone(number)}) : "";
  document.querySelector("#smsMessageInput").placeholder = t(replying ? "replyMessage" : "writeMessage");
  document.querySelector("#smsSendHint").hidden = state.smsSendEnabled;
}

function renderSmsRefreshState() {
  const button = document.querySelector("#smsPollingBtn");
  const label = t(state.smsPolling ? "pauseSmsRefresh" : "resumeSmsRefresh");
  button.title = label;
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-pressed", String(state.smsPolling));
  const iconState = `${nativeCompanion}:${Boolean(state.smsPolling)}`;
  if (button.dataset.iconState !== iconState || !button.firstElementChild) {
    button.dataset.iconState = iconState;
    button.classList.add(nativeCompanion ? "native-icon-button" : "desktop-icon-button");
    const icon = document.createElement("i");
    icon.dataset.lucide = state.smsPolling ? "pause" : "play";
    icon.setAttribute("aria-hidden", "true");
    button.replaceChildren(icon);
    window.lucide?.createIcons();
  }
  const time = state.smsLastRead ? new Date(state.smsLastRead).toLocaleTimeString(state.language === "zh" ? "zh-CN" : "en-GB", {hour:"2-digit", minute:"2-digit", second:"2-digit"}) : "";
  document.querySelector("#smsRefreshState").textContent = state.smsRefreshing ? t("smsRefreshing") : state.smsReadError ? t("smsRefreshFailed") : time ? t(state.smsPolling ? "smsLastSynced" : "smsSyncPaused", {time}) : t("smsNotSynced");
  document.querySelector("#smsRetryBtn").hidden = !state.smsReadError;
}

async function refreshSmsQuietly() {
  if (!state.started || state.busy || state.smsRefreshing || state.smsSending || !state.atPort || state.cardReady === false || state.confirming || document.hidden || state.callActionInFlight || state.callStatusData?.callStateUncertain || state.callStatusData?.voiceCalls?.length) return;
  const epoch = state.cardEpoch;
  state.smsRefreshing = true;
  renderSmsRefreshState();
  try {
    const {data, text} = await requestAction("sms-list");
    if (!data.ok) throw new Error(data.error || "SMS read failed");
    if (epoch !== state.cardEpoch) return;
    state.smsLastRead = Date.now(); state.smsReadError = false;
    renderSms(text, data);
  } catch (error) {
    if (epoch === state.cardEpoch) {state.smsReadError = true; append(t("readSms"), error.message);}
  } finally { state.smsRefreshing = false; renderSmsRefreshState(); }
}

function renderConnectionState() {
  const call = state.callStatusData?.voiceCalls?.[0];
  statusPill.textContent = state.busy ? t(state.busyKey, state.busyParams) : call?.state === "incoming" ? t("callIncoming") : state.atPort && state.cardReady !== false ? t("deviceConnected", {port: state.atPort}) : t("cardNotConnected");
}

function renderCallGuidance() {
  const call = state.callStatusData?.voiceCalls?.[0];
  const hasDevice = Boolean(state.atPort) && state.cardReady !== false;
  const warning = hasDevice && state.voiceNetwork?.diagnosis && state.voiceNetwork.diagnosis !== "VOICE_NETWORK_UNVERIFIED";
  const note = document.querySelector("#callNetworkWarning");
  note.hidden = !warning;
  note.textContent = warning ? voiceNetworkText(state.voiceNetwork) : "";
  let key = !hasDevice ? "callConnectFirst" : !state.callActionsEnabled ? "callControlsLocked" : !state.callStatusData ? "callChecking" : call ? "callInProgressHint" : "callReadyFeedback";
  if (hasDevice && state.callStatusReadError) key = "callReadFailed";
  if (hasDevice && state.callStatusData?.callStateUncertain) key = "callStatePending";
  const availability = document.querySelector("#callAvailability");
  availability.textContent = t(key);
  availability.hidden = (nativeCompanion || Boolean(warning)) && key === "callReadyFeedback";
  if (!call) document.querySelector("#callStateLabel").textContent = t(!hasDevice ? "cardNotConnected" : !state.callActionsEnabled ? "callReadOnly" : !state.callStatusData || state.callStatusData.callStateUncertain ? "callChecking" : warning ? "voiceServicePending" : "callIdle");
  if (!call && state.callStatusReadError && !state.callStatusData?.callStateUncertain) document.querySelector("#callStateLabel").textContent = t("callStatusUncertain");
  document.querySelector(".call-inline-control").hidden = state.callStatusData?.callStateUncertain || !call || !["active", "held"].includes(call.state);
  document.querySelector(".call-primary-actions").hidden = !call && !state.callStatusData?.callStateUncertain;
  document.querySelector(".call-audio-actions").hidden = !call && !state.audioBridge;
  renderCallNextStep(call, hasDevice);
}


function renderCallNextStep(call, hasDevice) {
  document.querySelector(".call-identity").hidden = !call && !state.callStatusData?.callStateUncertain;
  document.querySelector("#callNextStep").hidden = Boolean(call) || Boolean(state.callStatusData?.callStateUncertain);
  const button = document.querySelector("#callNextBtn");
  const uncertain = state.callStatusReadError || state.callStatusData?.ok !== true;
  const key = !hasDevice ? "callNextDisconnected" : !state.callActionsEnabled ? "callNextLocked" : uncertain ? "callNextWaiting" : "callNextReady";
  document.querySelector("#callNextDescription").textContent = t(key);
  button.hidden = Boolean(call) || (hasDevice && !state.callActionsEnabled);
  button.dataset.next = !hasDevice ? "scan" : uncertain ? "retry" : "dial";
  button.textContent = t(!hasDevice ? "autoScan" : uncertain ? "callRetryStatus" : "callFocusDialer");
  button.disabled = state.busy || state.callRefreshInFlight;
  const runtime = state.voiceRuntimeStatus?.runtime, usb = state.voiceRuntimeStatus?.voiceUsb;
  const audioKey = !hasDevice || !state.callCapabilityData?.ok || state.voiceRuntimeStatus?.ok !== true ? "voiceSummaryUnknown"
    : !localAudioBridgeHost ? "voiceSummaryRemote"
    : !state.callCapabilityData.voiceSetupSupported ? "voiceSummaryUnsupported"
    : !runtime?.local?.downloaded ? "voiceSummaryRuntime"
    : !usb?.adbWinUsb || !usb?.standardUsbAudio ? "voiceSummaryUsb"
    : !runtime?.prepared || !runtime?.adb?.root || !runtime?.adb?.kernelCompatible ? "voiceSummaryPrepare" : "voiceSummaryReady";
  document.querySelector("#voiceSetupSummary").textContent = t(audioKey);
}

function confirmOperation({title, description, details = [], confirmLabel}) {
  if (state.confirming || state.busy) return Promise.resolve(false);
  state.confirming = true;
  const dialog = document.querySelector("#actionConfirmDialog");
  document.querySelector("#actionConfirmTitle").textContent = title;
  document.querySelector("#actionConfirmDescription").textContent = description;
  const list = document.querySelector("#actionConfirmDetails");
  list.replaceChildren();
  for (const [label, value] of details) {
    const row = document.createElement("div"), name = document.createElement("dt"), detail = document.createElement("dd");
    name.textContent = label; detail.textContent = value; row.append(name, detail); list.append(row);
  }
  document.querySelector("#actionConfirmSubmit").textContent = confirmLabel;
  dialog.returnValue = "cancel";
  dialog.showModal();
  document.querySelector("#actionConfirmCancel").focus();
  return new Promise(resolve => dialog.addEventListener("close", () => {state.confirming = false; resolve(dialog.returnValue === "confirm");}, {once:true}));
}

function ensureCurrentViewLoaded() {
  const target = document.querySelector(".view.active")?.id;
  if ((state.callStatusData?.callStateUncertain || state.callStatusData?.voiceCalls?.length) && ["sms", "euicc"].includes(target)) return;
  if (state.failedViews.has(target)) return;
  if (!state.started || state.busy || state.connecting || state.autoLoadedViews.has(target)) return;
  state.autoLoadedViews.add(target);
  if (target === "sms") {state.smsPolling = true; renderSmsRefreshState(); callApi("sms-list");}
  if (target === "network") callApi("network-traffic");
  if (target === "euicc") callApi("euicc-inventory");
}

function renderSmsNewMessages() {
  const button = document.querySelector("#smsNewMessagesBtn");
  const list = document.querySelector("#smsList");
  if (list.scrollHeight - list.scrollTop - list.clientHeight < 24) state.smsPendingKeys.clear();
  button.hidden = !state.smsPendingKeys.size;
  document.querySelector("#smsNewMessagesText").textContent = t("newSmsMessages", {count: state.smsPendingKeys.size});
}

function parsedSmsInbox(text) {
  const cached = state.smsParsedInbox;
  if (cached && cached.epoch === state.cardEpoch && cached.text === text) return cached;
  const rows = parseSmsMessages(text).map(match => {
    const [index, status, from, , time] = parseAtCsv(match[1]);
    return {index, status, from, sender: normalizePhone(from || ""), time, body: decodeSmsBody(match[2])};
  });
  return state.smsParsedInbox = {epoch: state.cardEpoch, text, rows};
}

function renderSms(text, data = {}) {
  if (Object.hasOwn(data, "store")) state.smsInboxStore = data.store;
  state.smsText = text;
  state.smsStorage = data.storage || parseSmsStorageText(text) || state.smsStorage;
  renderSmsStorage(state.smsStorage);
  const inbox = parsedSmsInbox(text);
  const renderKey = () => JSON.stringify([
    state.language, state.smsQuery, state.smsActiveSender, state.smsNewDraft,
    Boolean(state.smsLastRead), state.smsPageSize, state.smsDeleteEnabled, state.smsSentThisSession, [...state.smsDrafts],
    // 隐私开关改变遮挡结果，必须绕过“短信没变就不重绘”的缓存。
    state.privacyMode,
    document.querySelector("#smsMessageInput").value,
  ]);
  // A successful poll can update freshness without reparsing or measuring unchanged messages.
  if (state.smsRenderedInbox === inbox && state.smsRenderKey === renderKey()) {
    updateSmsComposer(); renderSmsRefreshState(); renderSmsNewMessages();
    return;
  }
  const list = document.querySelector("#smsList");
  const wasAtBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
  const previousTop = list.scrollTop;
  const previousCards = [...list.querySelectorAll("[data-sms-key]")];
  const previousKeys = new Set(previousCards.map(card => card.dataset.smsKey));
  const listTop = list.getBoundingClientRect().top;
  const anchor = previousCards.find(card => card.getBoundingClientRect().bottom > listTop);
  const anchorOffset = anchor ? anchor.getBoundingClientRect().top - listTop : 0;
  const matches = [...inbox.rows];
  const storedSent = new Map();
  for (const item of matches) if (item.status === "STO SENT") {
    const key = item.sender + "\n" + item.body;
    storedSent.set(key, (storedSent.get(key) || 0) + 1);
  }
  for (const sent of state.smsSentThisSession) {
    const key = sent.number + "\n" + sent.message, copies = storedSent.get(key);
    if (copies) {storedSent.set(key, copies - 1); continue;}
    matches.push({index:"local", status:"STO SENT", from:sent.number, sender:sent.number, time:sent.time, body:sent.message, local:true});
  }
  const groups = new Map();
  for (const match of matches) {
    const sender = match.sender;
    if (!groups.has(sender)) groups.set(sender, []);
    groups.get(sender).push(match);
  }
  for (const [key, draft] of state.smsDrafts) if (key !== "new" && draft.message && !groups.has(key)) groups.set(key, []);
  if (!state.smsNewDraft && !groups.has(state.smsActiveSender)) {
    if (document.querySelector("#smsMessageInput").value.trim()) {saveSmsDraft(); groups.set(state.smsActiveSender, []);}
    else {state.smsActiveSender = groups.keys().next().value ?? null; document.querySelector("#smsNumberInput").value = state.smsActiveSender ?? "";}
  }
  const threads = document.querySelector("#smsThreads");
  const query = state.smsQuery.trim(), pattern = smsSearchPattern(query);
  const containsQuery = value => !pattern || String(value).search(pattern) >= 0;
  const filtered = [...groups].filter(([sender, messages]) => containsQuery(sender) || messages.some(m => containsQuery(m.body)) || containsQuery(state.smsDrafts.get(sender)?.message || ""));
  const searchCount = document.querySelector("#smsSearchCount");
  searchCount.hidden = !state.smsLastRead && !text && !groups.size;
  searchCount.textContent = t(query ? "smsSearchCount" : "smsThreadCount", {visible: filtered.length, total: groups.size});
  document.querySelector("#clearSmsSearchBtn").hidden = !state.smsQuery;
  document.querySelector("#clearSmsSearchBtn").title = t("clearSearch");
  threads.className = "sms-threads" + (filtered.length ? "" : " empty");
  const threadHtml = filtered.map(([sender, messages]) => {
    const unread = messages.filter(m => m.status === "REC UNREAD").length;
    const draft = state.smsDrafts.get(sender)?.message;
    const matching = query && messages.find(m => containsQuery(m.body));
    const preview = matching ? matching.body : query && draft && containsQuery(draft) ? draft : messages.length ? messages.at(-1).body : t("draftKept");
    return `<button class="sms-thread" data-sms-thread="${escapeHtml(sender)}" aria-pressed="${sender === state.smsActiveSender && !state.smsNewDraft}"><span class="thread-avatar" aria-hidden="true">${escapeHtml(state.privacyMode ? "••" : sender.replace(/\D/g, "").slice(-2) || "SMS")}</span><span class="thread-copy"><strong>${highlightSmsText(maskPhone(sender) || t("unknown"), query)}</strong><small>${highlightSmsText(maskText(smsSearchPreview(preview, query), 0), query)}</small><em data-draft-for="${escapeHtml(sender)}" ${draft ? "" : "hidden"}>${t("draftLabel")}</em></span><span class="thread-count ${unread ? "has-unread" : ""}" aria-label="${escapeHtml(t(unread ? "unreadCount" : "conversationMessages", {count: unread || messages.length}))}">${unread || messages.length}</span></button>`;
  }).join("") || escapeHtml(query ? t("noMatchingThreads") : t(state.smsLastRead ? "smsNoConversations" : "noSms"));
  if (threads.dataset.markup !== threadHtml) {
    const threadTop = threads.scrollTop, focusSender = document.activeElement?.dataset.smsThread;
    threads.innerHTML = threadHtml; threads.dataset.markup = threadHtml;
    for (const button of threads.querySelectorAll("[data-sms-thread]")) button.addEventListener("click", () => selectSmsConversation(button.dataset.smsThread));
    threads.scrollTop = threadTop;
    if (focusSender !== undefined) [...threads.querySelectorAll("[data-sms-thread]")].find(button => button.dataset.smsThread === focusSender)?.focus({preventScroll: true});
  }
  const visible = state.smsNewDraft ? [] : (groups.get(state.smsActiveSender) || []);
  const conversationKey = JSON.stringify([state.cardEpoch, state.smsNewDraft, state.smsActiveSender]);
  const sameConversation = list.dataset.conversation === conversationKey;
  const pageKey = JSON.stringify([conversationKey, query]);
  if (list.dataset.page !== pageKey) {list.dataset.page = pageKey; state.smsPageSize = 40;}
  const results = query && !containsQuery(state.smsActiveSender) ? visible.filter(row => containsQuery(row.body)) : visible;
  const windowSize = state.smsPageSize || 40;
  const rows = results.slice(-windowSize);
  const older = results.length - rows.length;
  const loadingOlder = state.smsLoadingOlder;
  list.dataset.conversation = conversationKey;
  if (!sameConversation) state.smsPendingKeys.clear();
  document.querySelector("#smsCount").textContent = t(visible.length === 1 ? "conversationMessage" : "conversationMessages", {count:visible.length});
  document.querySelector("#smsConversationTitle").textContent = state.smsNewDraft ? t("newMessage") : (maskPhone(state.smsActiveSender) || t("smsInbox"));
  list.className = "sms-list" + (visible.length ? "" : " empty");
  const olderButton = older ? `<button type="button" class="secondary compact" data-sms-older>${escapeHtml(t("olderSms", {count:older}))}</button>` : "";
  const markup = olderButton + rows.map(match => {
    const {index, status: rawStatus, from: sender, time: receivedAt, body} = match;
    const status = match.local ? {label: t("smsSubmitted"), className: "sent"} : smsStatus(rawStatus || "READ"), otp = extractVerificationCode(body), code = state.privacyMode ? "" : otp;
    const key = JSON.stringify([index, sender, receivedAt, body]);
    const stamp = /^(\d{2,4}\/\d{2}\/\d{2}),(\d{2}:\d{2}):\d{2}(?:[+-]\d{2})?$/.exec(receivedAt || "");
    const time = receivedAt ? `<time title="${escapeHtml(receivedAt)}">${escapeHtml(stamp ? stamp[1] + " " + stamp[2] : receivedAt)}</time>` : "";
    const label = match.local ? t("sentThisSession") : t("smsMessageNumber", {value:index});
    const remove = !match.local && state.smsDeleteEnabled ? `<button class="secondary compact sms-remove" data-sms-delete="${escapeHtml(index)}" aria-label="${escapeHtml(t("deleteSms") + " · " + label)}" title="${escapeHtml(t("deleteSms"))}" ${state.busy ? "disabled" : ""}><i data-lucide="trash-2" aria-hidden="true"></i></button>` : "";
    return `<article data-sms-key="${escapeHtml(key)}" class="sms-card ${["sent","unsent"].includes(status.className) ? "outgoing" : "incoming"}">
      <div class="sms-card-head"><div class="sms-contact"><strong>${highlightSmsText(maskPhone(sender) || t("unknown"), query)}</strong></div><span class="sms-status ${status.className}">${escapeHtml(status.label)}</span></div>
      <p class="sms-body">${highlightSmsText(maskText(body, 2), query)}</p>
      ${code ? `<div class="sms-code"><span>${t("otpCode")}</span><strong>${escapeHtml(code)}</strong><button class="secondary compact" data-copy-code="${escapeHtml(code)}">${t("copyCode")}</button></div>` : otp ? `<div class="sms-code"><span>${t("otpCode")}</span><strong>••••</strong></div>` : ""}
      <div class="sms-card-foot">${time}<span>${escapeHtml(label)}</span>${remove}</div></article>`;
  }).join("") || escapeHtml(state.smsNewDraft || state.smsDrafts.get(state.smsActiveSender)?.message ? t("newMessageHint") : state.smsLastRead || text.includes("+CPMS:") ? t("smsEmpty") : t("noSmsData"));
  if (list.dataset.markup !== markup) {
    list.innerHTML = markup; list.dataset.markup = markup;
    if (older) list.querySelector("[data-sms-older]")?.addEventListener("click", loadEarlierSms);
    for (const button of list.querySelectorAll("[data-copy-code]")) button.addEventListener("click", async () => {try {await navigator.clipboard.writeText(button.dataset.copyCode); button.textContent = t("copied");} catch {setSmsFeedback("copyCodeFailed", "error");}});
    for (const button of list.querySelectorAll("[data-sms-delete]")) {
      button.addEventListener("click", () => deleteSmsMessage(Number(button.dataset.smsDelete)));
    }
    if (state.smsDeleteEnabled) window.lucide?.createIcons({root: list});
    const currentCards = [...list.querySelectorAll("[data-sms-key]")];
    if (sameConversation && !wasAtBottom) {
      const keys = new Set(currentCards.map(card => card.dataset.smsKey));
      for (const key of keys) if (!loadingOlder && !previousKeys.has(key)) state.smsPendingKeys.add(key);
      for (const key of state.smsPendingKeys) if (!keys.has(key)) state.smsPendingKeys.delete(key);
      list.scrollTop = previousTop;
      const restored = currentCards.find(card => card.dataset.smsKey === anchor?.dataset.smsKey);
      if (restored) list.scrollTop += restored.getBoundingClientRect().top - list.getBoundingClientRect().top - anchorOffset;
    } else {list.scrollTop = list.scrollHeight; state.smsPendingKeys.clear();}
  }
  updateSmsComposer(); renderSmsRefreshState(); renderSmsNewMessages();
  state.smsRenderKey = renderKey();
  state.smsRenderedInbox = inbox;
}

function selectSmsConversation(sender) {
  saveSmsDraft();
  state.smsActiveSender = sender; state.smsNewDraft = sender === null;
  const draft = state.smsDrafts.get(sender === null ? "new" : sender);
  document.querySelector("#smsNumberInput").value = draft?.number ?? sender ?? "";
  document.querySelector("#smsMessageInput").value = draft?.message ?? "";
  setSmsFeedback(null); renderSms(state.smsText);
  setNativeSmsPane(true);
  const singlePane = nativeCompanion || Boolean(document.querySelector("#nativeSmsBackBtn").getClientRects().length);
  if (singlePane) resetViewScroll();
  const list = document.querySelector("#smsList"); list.scrollTop = list.scrollHeight;
  scrollToSmsSearchMatch();
  document.querySelector(sender === null ? "#smsNumberInput" : singlePane ? "#smsConversationTitle" : "#smsMessageInput").focus({preventScroll: singlePane});
}

function loadEarlierSms() {
  if (state.smsLoadingOlder) return;
  state.smsLoadingOlder = true;
  try { state.smsPageSize = (state.smsPageSize || 40) + 40; renderSms(state.smsText); }
  finally { state.smsLoadingOlder = false; }
}

function mergeIndexedSms(text, record, index) {
  if (!/^\d{1,5}$/.test(index) || !record.startsWith("+CMGL: " + index + ",") || parseSmsMessages(record + "\nOK").length !== 1) return null;
  // An occupied or reused index needs a real snapshot, never a duplicate bubble.
  if (parseSmsMessages(text).some(m => parseAtCsv(m[1])[0] === index)) return null;
  return text.trimEnd().replace(/(?:^|\n)OK$/, "") + "\n" + record + "\nOK";
}

async function pollSmsNotice() {
  const allowed = () => state.started && state.smsPolling && !document.hidden && document.querySelector("#sms").classList.contains("active") &&
    !state.busy && !state.confirming && !state.smsRefreshing && !state.smsSending && !state.callActionInFlight &&
    !state.callStatusData?.callStateUncertain && !state.callStatusData?.voiceCalls?.length;
  if (!allowed() || state.smsWatchPending || !state.cardSignature || !state.smsInboxStore || Date.now() < (state.smsWatchBackoff || 0)) return;
  const port = state.atPort, epoch = state.cardEpoch, signature = state.cardSignature, before = state.smsText;
  state.smsWatchPending = true;
  try {
    const reply = await fetch("/api/sms-watch?port=" + encodeURIComponent(port), {method:"POST", headers:apiHeaders({"content-type":"application/json"}),
      body:JSON.stringify({signature, store:state.smsInboxStore}), signal:AbortSignal.timeout(25000)});
    if (!reply.ok) throw new Error();
    const data = await reply.json();
    if (!allowed() || epoch !== state.cardEpoch || signature !== state.cardSignature || port !== state.atPort || before !== state.smsText) return;
    if (data.unavailable) state.smsWatchBackoff = Date.now() + 60000;
    if (data.record) {
      const merged = mergeIndexedSms(before, data.record, data.index);
      if (merged !== null) {state.smsLastRead = Date.now(); state.smsReadError = false; renderSms(merged); return;}
    }
    if (data.reconcile || data.record) await refreshSmsQuietly();
  } catch { state.smsWatchBackoff = Date.now() + 20000; } // The independent full-inbox poll stays available.
  finally { state.smsWatchPending = false; }
}

function scrollToSmsSearchMatch() {
  if (!state.smsQuery?.trim()) return;
  const list = document.querySelector("#smsList"), match = list.querySelector(".sms-body mark");
  if (!match) return;
  const matchTop = match.getBoundingClientRect().top, cardTop = match.closest(".sms-card").getBoundingClientRect().top;
  const top = matchTop - cardTop < list.clientHeight - 48 ? cardTop : matchTop;
  list.scrollTop += top - list.getBoundingClientRect().top - 16;
}

function setNativeSmsPane(open) {
  state.smsConversationOpen = open;
  document.querySelector("#sms").classList.toggle("native-sms-detail", open);
}

function returnToSmsThreads() {
  saveSmsDraft();
  setNativeSmsPane(false);
  renderSms(state.smsText);
  const thread = [...document.querySelectorAll("[data-sms-thread]")].find(button => button.dataset.smsThread === state.smsActiveSender);
  (state.smsNewDraft ? document.querySelector("#newSmsBtn") : thread || document.querySelector("#smsSearchInput")).focus({preventScroll: true});
  resetViewScroll();
}

async function sendSmsMessage() {
  if (state.busy || state.smsSending || state.confirming) return;
  const number = normalizePhone(document.querySelector("#smsNumberInput").value), message = document.querySelector("#smsMessageInput").value.trim();
  if (!state.smsSendEnabled) {setSmsFeedback("smsSendLocked", "error"); return;}
  if (!/^\+?[0-9]{3,20}$/.test(number) || !message || message.length > 480) {setSmsFeedback("invalidSms", "error"); return;}
  const epoch = state.cardEpoch, key = smsDraftKey(), targetPort = state.atPort;
  const expectedCard = state.cardSignature;
  if (!expectedCard) {setSmsFeedback("sendingCardUnknown", "error"); return;}
  if (!await confirmOperation({title:t("sendSms"), description:t("smsConfirmDescription"), details:[[t("recipient"), number], [t("message"), message]], confirmLabel:t("sendSms")})) return;
  if (epoch !== state.cardEpoch || expectedCard !== state.cardSignature) {setSmsFeedback("cardChangedRetry", "error"); return;}
  state.smsSending = true; setBusy(true, "sendSms"); setSmsFeedback("smsSending", "working", {number});
  let posted = false;
  try {
    const found = await requestAction("find-at"); updateSummary(found.text);
    if (epoch !== state.cardEpoch) return;
    if (!targetPort || state.atPort !== targetPort || expectedCard !== state.cardSignature) {setSmsFeedback("cardChangedRetry", "error"); return;}
    posted = true;
    const res = await fetch(`/api/sms-send?port=${encodeURIComponent(targetPort)}`, {method:"POST", headers:apiHeaders({"content-type":"application/json"}), body:JSON.stringify({number, message, expectedCard, confirm:"SEND"})});
    const data = await res.json();
    if (epoch !== state.cardEpoch) return;
    append(t("sendSms"), textFromResult(data) || data.status || t("smsUnknown"));
    if (!res.ok || data.ok !== true || data.status !== "submitted") {
      const params = {reason: data.modemError || "ERROR", submitted: data.submittedSegments, total: data.totalSegments};
      if (["CARD_CHANGED","CARD_UNVERIFIED"].includes(data.code)) {
        setSmsFeedback(data.submittedSegments > 0 ? "smsCardPartial" : data.code === "CARD_CHANGED" ? "sendingCardChanged" : "sendingCardUnknown", "error", params);
        return;
      }
      const key = res.status === 401 ? "tokenRequired" : res.status === 403 ? "smsSendLocked" : res.status === 400 ? "invalidSms"
        : data.status === "rejected" ? "smsRejected" : data.status === "not-submitted" ? "smsBeforeSubmit"
        : Number.isInteger(data.submittedSegments) ? "smsUnknownParts" : "smsUnknown";
      setSmsFeedback(key, "error", params); return;
    }
    state.smsSentThisSession.push({number, message, time:new Date().toLocaleTimeString()});
    if (state.smsDrafts.get(key)?.message.trim() === message) state.smsDrafts.delete(key);
    if (smsDraftKey() === key && document.querySelector("#smsMessageInput").value.trim() === message && normalizePhone(document.querySelector("#smsNumberInput").value) === number) {
      document.querySelector("#smsMessageInput").value = ""; state.smsActiveSender = number; state.smsNewDraft = false;
    }
    renderSms(state.smsText); setSmsFeedback("smsSentTo", "success", {number});
  } catch (error) {if (epoch === state.cardEpoch) {setSmsFeedback(posted ? "smsUnknown" : "smsSendFailedDraft", "error"); append(t("sendSms"), error.message);}}
  finally {state.smsSending = false; setBusy(false);}
}


