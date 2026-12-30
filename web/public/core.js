const launchParameters = new URLSearchParams(location.search);
const nativePlatform = launchParameters.get("native");
const nativeCompanion = nativePlatform === "ios" || nativePlatform === "android";
if (nativeCompanion) document.documentElement.classList.add("native-companion", "native-" + nativePlatform);

const output = document.querySelector("#output");
const statusPill = document.querySelector("#statusPill");
const hostLine = document.querySelector("#hostLine");
const portInput = document.querySelector("#portInput");
const tokenInput = document.querySelector("#tokenInput");
const languageBtn = document.querySelector("#languageBtn");
const pairIosBtn = document.querySelector("#pairIosBtn");
const pairingDialog = document.querySelector("#pairingDialog");
const pairingQr = document.querySelector("#pairingQr");
const pairingQrPlaceholder = document.querySelector("#pairingQrPlaceholder");
const pairingUrl = document.querySelector("#pairingUrl");
const pairingStatus = document.querySelector("#pairingStatus");
const retryPairingBtn = document.querySelector("#retryPairingBtn");
const copyPairingBtn = document.querySelector("#copyPairingBtn");
let pairingDeepLink = "";
let pairingRequest = null;
const carrierValue = document.querySelector("#carrierValue");
const radioValue = document.querySelector("#radioValue");
const connectionBadge = document.querySelector("#connectionBadge");




const state = {
  profileFilters: new Map(), profileDrafts: new Map(), profileDetailsOpen: new Set(), smsPendingKeys: new Set(),
  privacyMode: localStorage.getItem("privacyMode") === "1", automaticCallAudioEnabled: localStorage.getItem("callAutomaticAudio") !== "0", callCapabilityRefresh: null,
  viewScrollPositions: new Map(), trafficLastRead: 0, trafficReadError: false, trafficFailureCount: 0, trafficRetryAfter: 0,
  logEntries: [], logCharacters: 0, logFollow: true, logPending: 0, logDropped: false, logCopying: false, logActionKey: "", logOpenViews: new Map(), atFeedback: null,
  overviewRefreshInFlight: false, moduleReadError: false,
  smsDrafts: new Map(), smsSentThisSession: [], cardEpoch: 0, smsSending: false, smsRefreshing: false, smsLastRead: 0, smsReadError: false, confirming: false, failedViews: new Set(),
  language: localStorage.getItem("uiLanguage") || (navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en"),
  smsActiveSender: null, smsQuery: "", smsNewDraft: false, smsStorage: null, smsConversationOpen: false,
  authRequired: false, dangerousAtEnabled: false, profileActionsEnabled: false, profileDownloadEnabled: false, profileNicknameEnabled: false, profileNotificationsEnabled: false, profileDeleteEnabled: false, smsSendEnabled: false, smsDeleteEnabled: false, callActionsEnabled: false, ussdEnabled: false, usbModeEnabled: false, stockBootstrapEnabled: false, driverInstallEnabled: false, voiceRuntimeEnabled: false, smsPolling: false, callMonitoring: false, callRefreshInFlight: false, callActionInFlight: false, trafficRefreshInFlight: false, busy: false, busyKey: "running", busyParams: {},
  primaryUrl: "", euiccInventory: [], euiccCandidatesChecked: 0, activeEid: "", activeAid: "", inventoryLoaded: false, chipText: "", discoveryText: "", profileText: "", notificationText: "", smsText: "", networkText: "", callStatusData: null, callCapabilityData: null, voiceRuntimeStatus: null, voiceSetupBusy: false, callHistory: [], lastCallKey: "", lastVoiceCall: null, pendingPostDial: null, postDialRunning: false, postDialGeneration: 0, postDialAbortController: null, audioBridge: null, audioBridgeStarting: false, usb: "", atPort: "", networkKind: "", moduleIp: "", sim: "", iccid: "", signal: "", carrier: "", radio: "", registrationCode: "", deviceModel: "", deviceRevision: "", temperature: null, temperatureSensors: [], temperatureSupported: null, trafficPrevious: null, trafficBaseline: null, autoLoadedViews: new Set(),
};

function t(key, params = {}) {
  const languageCopy = copy[state.language] || copy.en;
  return String(languageCopy[key] || copy.en[key] || key).replace(/\{(\w+)\}/g, (_, name) => params[name] ?? "");
}

function applyLanguage() {
  document.documentElement.lang = state.language === "zh" ? "zh-CN" : "en";
  document.title = t("title");
  for (const element of document.querySelectorAll("[data-i18n-aria]")) element.setAttribute("aria-label", t(element.dataset.i18nAria));
  document.querySelector("nav[aria-label]").setAttribute("aria-label", state.language === "zh" ? "分区" : "Sections");
  for (const element of document.querySelectorAll("[data-i18n]")) element.textContent = t(element.dataset.i18n);
  for (const element of document.querySelectorAll("[data-i18n-placeholder]")) element.placeholder = t(element.dataset.i18nPlaceholder);
  languageBtn.textContent = state.language === "zh" ? t("switchToEnglish") : t("switchToChinese");
  document.querySelector("#nativeLanguageBtn span").textContent = languageBtn.textContent;
  document.querySelector("#nativeRailLanguageBtn span").textContent = languageBtn.textContent;
  pairingQr.alt = t("pairingQrAlt");
  document.querySelector("#closePairingBtn").setAttribute("aria-label", t("close"));
  document.querySelector("#closePairingBtn").title = t("close");
  renderConnectionState();
  hostLine.textContent = state.primaryUrl ? t(state.accessMode === "local" ? "localConsoleUrl" : state.pairingAvailable === false ? "noLanConsoleUrl" : "ipadUrl", { url: state.primaryUrl }) : t("hostLocal");
  const reveal = document.querySelector("#revealCardIds");
  reveal.textContent = t(state.revealCardIds ? "hideIds" : "revealIds");
  reveal.setAttribute("aria-pressed", String(!!state.revealCardIds));
  renderDefaultRoute();
  updateProfileHint();
  renderSummary();
  if (state.inventoryLoaded) renderEuiccInventory({ eids: state.euiccInventory, candidatesChecked: state.euiccCandidatesChecked });
  else if (state.chipText) renderChip(state.chipText);
  if (state.discoveryText) renderDiscovery(state.discoveryText);
  if (state.profileText && !state.inventoryLoaded) renderProfiles(state.profileText);
  if (state.notificationText) renderNotifications(state.notificationText);
  renderSms(state.smsText);
  document.querySelector("#smsSearchInput").setAttribute("aria-label", t("searchMessages"));
  document.querySelector("#dialBackspaceBtn").setAttribute("aria-label", state.language === "zh" ? "退格" : "Backspace");
  document.querySelector("#dialBackspaceBtn").title = state.language === "zh" ? "退格" : "Backspace";
  if (state.networkText) renderTraffic(state.networkText, false);
  renderTrafficSyncState();
  renderLogControls(); renderAtFeedback();
  if (state.callStatusData) {
    const readError = state.callStatusReadError;
    renderCallStatus(state.callStatusData);
    state.callStatusReadError = readError;
  }
  if (state.callCapabilityData) renderCallCapabilities({ ...state.callCapabilityData, voiceNetwork: state.voiceNetwork || state.callCapabilityData.voiceNetwork });
  if (state.voiceRuntimeStatus) renderVoiceSetup(state.voiceRuntimeStatus);
  renderLastCallReport();
  renderCallHistory();
  syncCallButtons(); renderSmsRefreshState(); updateSmsComposer();
  if (state.smsFeedback) setSmsFeedback(state.smsFeedback.key, state.smsFeedback.tone, state.smsFeedback.params);
  document.querySelector("#callNumberInput").setAttribute("aria-label", t("callNumberLabel"));
  refreshAudioDeviceOptions(false).catch(() => {});
  window.refreshDesktopIcons?.();
}

function showFeedback(message, tone = "neutral", view) {
  if (view && document.querySelector(".view.active")?.id !== view) return;
  clearTimeout(state.feedbackTimer);
  const element = document.querySelector("#operationFeedback");
  document.querySelector("#operationFeedbackText").textContent = message;
  element.dataset.tone = tone; element.hidden = !message;
  if (message && tone === "success") state.feedbackTimer = setTimeout(() => {element.hidden = true;}, 5000);
}

// Session-only, never put drafts or SIM identifiers in localStorage.
function parkCardDrafts() {
  if (!state.cardSignature || !state.smsDrafts.size) return;
  const parked = state.parkedDrafts ??= new Map();
  parked.set(state.cardSignature, {drafts:new Map(state.smsDrafts), key:smsDraftKey()});
  if (parked.size > 4) parked.delete(parked.keys().next().value);
}

function clearCardView() {
  parkCardDrafts();
  state.trafficBaseline = null;
  state.networkText = "";
  resetNetworkSnapshot();
  state.profileFilters.clear(); state.profileDrafts.clear(); state.profileDetailsOpen.clear(); state.smsPendingKeys.clear();
  const profileList = document.querySelector("#profilesList");
  profileList.replaceChildren(); delete profileList.dataset.markup;
  state.cardEpoch += 1; state.smsDrafts.clear(); state.smsSentThisSession = []; state.smsLastRead = 0; state.smsReadError = false; state.failedViews.clear(); setSmsFeedback(null);
  state.smsParsedInbox = null; state.smsRenderedInbox = null; state.smsRenderKey = ""; state.revealCardIds = false;
  const reveal = document.querySelector("#revealCardIds");
  reveal.textContent = t("revealIds"); reveal.setAttribute("aria-pressed", "false");
  state.activeEid = ""; state.activeAid = ""; state.euiccProbes = []; state.smsInboxStore = null; state.smsWatchBackoff = 0;
  state.euiccCandidatesChecked = 0;
  state.autoLoadedViews.delete("euicc"); state.autoLoadedViews.delete("sms"); state.autoLoadedViews.delete("calls");
  state.chipText = ""; state.profileText = ""; state.discoveryText = ""; state.notificationText = "";
  state.smsText = ""; state.sim = ""; state.carrier = ""; state.radio = ""; state.moduleIp = ""; state.registrationCode = ""; state.iccid = ""; state.signal = ""; state.moduleReadError = false;
  state.temperature = null; state.temperatureSensors = []; state.temperatureSupported = null;
  state.voiceNetwork = null; state.voiceSetupFeedback = null; state.callCapabilityData = null; state.voiceRuntimeStatus = null;
  state.callStatusData = null; state.callStatusReadError = true; state.lastVoiceCall = null;
  state.callEvidence = null; state.lastCallReport = null;
  renderLastCallReport();
  document.querySelector("#callNetworkWarning").hidden = true;
  state.automaticCallAudio = null; state.callEndReadGeneration = (state.callEndReadGeneration || 0) + 1;
  if (state.audioBridge || state.audioBridgeStarting) stopAudioBridge();
  state.postDialGeneration += 1; state.postDialAbortController?.abort(); state.postDialAbortController = null; state.pendingPostDial = null; state.postDialRunning = false;
  state.cardSignature = null;
  state.networkKind = "";
  renderEuiccInventory({ eids: [], probes: [], candidatesChecked: 0 });
  state.smsActiveSender = null; state.smsQuery = ""; state.smsNewDraft = false; state.smsStorage = null;
  setNativeSmsPane(false);
  for (const id of ["smsNumberInput", "smsMessageInput", "smsSearchInput", "callNumberInput", "dtmfInput"]) document.getElementById(id).value = "";
  renderSms("");
  document.querySelector("#smsCount").textContent = "0";
  document.querySelector("#smsStorageWarning").hidden = true;
  document.querySelector("#notificationsList").textContent = t("noNotifications");
  document.querySelector("#pendingProfileCount").textContent = "--";
  renderSummary();
}

function setBusy(isBusy, labelKey = "running", params = {}) {
  state.busy = isBusy; state.busyKey = labelKey; state.busyParams = params;
  renderConnectionState();
  statusPill.classList.toggle("busy", isBusy);
  for (const button of document.querySelectorAll("button")) {
    if (button.closest("#routePreferenceActions")) { button.disabled = isBusy || !!state.routeWriting; continue; }
    if (button.matches(".nav-btn, [data-open-view], #languageBtn, #nativeMoreBtn, #nativeLanguageBtn, #nativeRailLanguageBtn, #nativeSmsBackBtn, #newSmsBtn, #smsPollingBtn, #smsNewMessagesBtn, #clearProfileSearchBtn, #clearSmsSearchBtn, [data-sms-thread], [data-copy-code], #dismissFeedbackBtn") || button.closest("#actionConfirmDialog, #nativeToolsDialog")) {button.disabled = false; continue;}
    if (button.closest(".log-actions, #calls, #pairingDialog")) continue;
    button.disabled = button.dataset.profileAction ? isBusy || !state.profileActionsEnabled
      : button.dataset.profileDownload ? isBusy || !state.profileDownloadEnabled
        : button.dataset.profileNickname ? isBusy || !state.profileNicknameEnabled
          : button.dataset.profileNotifications ? isBusy || !state.profileNotificationsEnabled
            : button.dataset.profileDelete ? isBusy || !state.profileDeleteEnabled
              : button.dataset.smsSend ? isBusy || !state.smsSendEnabled
                : button.dataset.smsDelete ? isBusy || !state.smsDeleteEnabled
                  : button.dataset.callAction ? isBusy || !state.callActionsEnabled
                  : button.dataset.ussd ? isBusy || !state.ussdEnabled
                  : button.dataset.usbMode ? isBusy || !state.usbModeEnabled
                    : button.dataset.driverInstall ? isBusy || !state.driverInstallEnabled || button.dataset.driverEligible !== "1" || button.dataset.driverReady === "1"
                      : button.dataset.euiccSelect ? isBusy || (!nativeCompanion && button.dataset.euiccSelect === state.activeEid) : isBusy;
    if (button.dataset.stockAction) button.disabled = isBusy || !state.stockBootstrapEnabled;
  }
  syncCallButtons(); updateSmsComposer(); renderCallGuidance();
  if (!isBusy) queueMicrotask(ensureCurrentViewLoaded);
}

function append(title, text) {
  const stamp = new Date().toLocaleTimeString();
  let entry = `[${stamp}] ${title}\n${text || "(no output)"}\n`;
  if (entry.length > 24000) entry = entry.slice(0, 24000) + `\n${t("logTruncated")}\n`;
  entry = entry.replace(/\b89(?:\d{30}|\d{16,20})\b/g, id => "•••• " + id.slice(-6));
  const top = output.scrollTop;
  const node = document.createElement("span");
  node.className = "log-entry";
  node.textContent = entry;
  output.append(node);
  state.logEntries.push(node); state.logCharacters += entry.length;
  const heightBeforeTrim = output.scrollHeight;
  // Bound both DOM size and text size without rebuilding entries being read.
  while (state.logEntries.length > 200 || state.logCharacters > 200000) {
    const removed = state.logEntries.shift();
    state.logCharacters -= removed.textContent.length;
    removed.remove(); state.logDropped = true;
  }
  if (state.logFollow) output.scrollTop = output.scrollHeight;
  else {
    output.scrollTop = Math.max(0, top - (heightBeforeTrim - output.scrollHeight));
    state.logPending += 1;
  }
  renderLogControls();
}

function renderLogControls() {
  document.querySelector("#logFollowInput").checked = state.logFollow;
  document.querySelector("#logCount").textContent = t(state.logDropped ? "logLimited" : "logCount", {count: state.logEntries.length});
  document.querySelector("#logReadState").textContent = t(state.logFollow ? "logLive" : state.logPending ? "logPending" : "logPaused", {count: state.logPending});
  document.querySelector("#logReadState").dataset.tone = state.logPending ? "pending" : "normal";
  document.querySelector("#logActionStatus").textContent = state.logActionKey ? t(state.logActionKey) : "";
  document.querySelector("#logEmpty").hidden = state.logEntries.length > 0;
  document.querySelector("#clearBtn").disabled = state.logEntries.length === 0;
  document.querySelector("#copyLogBtn").disabled = state.logCopying || state.logEntries.length === 0;
  document.querySelector("#logLatestBtn").disabled = state.logFollow || state.logEntries.length === 0;
}

function followLatestLog() {
  state.logFollow = true; state.logPending = 0;
  output.scrollTop = output.scrollHeight;
  renderLogControls();
}

function clearLog() {
  output.replaceChildren();
  state.logEntries = []; state.logCharacters = 0; state.logDropped = false;
  state.logActionKey = "";
  followLatestLog();
}

async function copyLog() {
  if (state.logCopying || !state.logEntries.length) return;
  state.logCopying = true; state.logActionKey = ""; renderLogControls();
  try { await navigator.clipboard.writeText(maskLogText(output.textContent)); state.logActionKey = "logCopied"; }
  catch { state.logActionKey = "logCopyFailed"; }
  finally { state.logCopying = false; renderLogControls(); }
}

function renderAtFeedback() {
  const element = document.querySelector("#atFeedback");
  const feedback = state.atFeedback;
  element.textContent = t(feedback?.key || "atReady", {command: feedback?.command || ""});
  element.dataset.tone = feedback?.tone || "neutral";
}

function actionTitle(action) {
  return ({ "device-check": t("deviceCheck"), "find-at": t("findAt"), "module-status": t("moduleStatus"), "module-temperature": t("moduleTemperature"), "euicc-inventory": t("esimLibrary"), "lpac-chip": t("euiccInfo"), "lpac-discovery": t("checkPendingProfiles"), "lpac-profiles": t("esimProfiles"), "lpac-notifications": t("profileNotifications"), "sms-list": t("readSms"), "call-status": t("callStatus"), "call-capabilities": t("callCapabilities"), "windows-network": t("windowsNetwork"), "network-traffic": t("networkTraffic"), "stock-module-probe": t("stockProbe"), baseline: t("baseline"), health: t("connection"), ports: t("ports") }[action] || action);
}

function apiHeaders(extra = {}) {
  const token = tokenInput.value.trim();
  return { ...extra, ...(token ? { "x-console-token": token } : {}) };
}

function textFromResult(data) { return [data.stdout, data.stderr, data.error].filter(Boolean).join("\n"); }

function registrationLabel(code) {
  const key = ({ "1": "registrationHome", "5": "registrationRoaming", "2": "registrationSearching", "3": "registrationDenied", "0": "registrationUnknown", "4": "registrationUnknown" })[String(code || "")];
  return key ? t(key) : "";
}

// 首屏三状态：上网出口 / 模块注册 / 当前卡。没有可靠读数时显示“未检测”，不用 0 占位。
function heroEgressLabel() {
  if (!Array.isArray(state.routeNames)) return t("notDetected");
  if (!state.routeNames.length) return t("routeAbsent");
  const kind = state.routeKind && state.routeKind !== "unknown" ? state.routeKind : "";
  const suffix = kind ? " · " + t("routeKind" + kind.charAt(0).toUpperCase() + kind.slice(1)) : "";
  return state.routeNames.join(" / ") + suffix;
}

function heroRegistrationLabel() {
  return registrationLabel(state.registrationCode) || t("notDetected");
}

function heroCardLabel() {
  // eSIM 已启用的套餐名最直观；否则显示 ICCID 尾号（默认遮挡，跟随“显示卡号”开关与隐私模式）。
  const profiles = (state.euiccInventory || []).flatMap((item) =>
    (item.profiles || []).map((profile) => ({ eid: item.eid, profile })));
  const active = profiles.find((entry) => entry.profile.profileState === "enabled" && (!state.activeEid || entry.eid === state.activeEid))
    || profiles.find((entry) => entry.profile.profileState === "enabled");
  if (active) {
    const profile = active.profile;
    return profile.profileNickname || profile.serviceProviderName || profile.profileName || t("notDetected");
  }
  const digits = String(state.iccid || "").replace(/\D/g, "");
  if (!digits) return t("notDetected");
  if (digits.length > 6 && (state.privacyMode || !state.revealCardIds)) return "•••• " + digits.slice(-6);
  return String(state.iccid).trim();
}

function renderHeroStatus() {
  const set = (id, value) => {
    const node = document.querySelector("#" + id);
    if (node && node.textContent !== value) node.textContent = value;
  };
  set("heroEgress", heroEgressLabel());
  set("heroRegistration", heroRegistrationLabel());
  set("heroCard", heroCardLabel());
}

function csqToDbm(csq) {
  if ((typeof csq !== "string" && typeof csq !== "number") || (typeof csq === "string" && !csq.trim())) return null;
  const value = Number(csq);
  if (!Number.isInteger(value) || value < 0 || value > 31) return null;
  return -113 + 2 * value;
}

function renderSummary() {
  const registration = registrationLabel(state.registrationCode);
  const registered = ["1", "5"].includes(state.registrationCode);
  const noService = /no service/i.test(state.radio);
  const connected = registered && !noService && Boolean(state.moduleIp) && !state.moduleReadError;
  document.querySelector("#vidPid").textContent = state.usb || t("unknown");
  document.querySelector("#atPort").textContent = state.atPort || t("unknown");
  const dBm = csqToDbm(state.signal);
  document.querySelector("#signalValue").textContent = dBm === null ? t("unknown") : `${state.signal}/31 · ${dBm} dBm`;
  document.querySelector("#simState").textContent = state.sim || t("unknown");
  carrierValue.textContent = state.carrier || t("unknown");
  radioValue.textContent = noService ? t("noService") : state.radio || t("unknown");
  const temperatureValue = document.querySelector("#temperatureValue");
  temperatureValue.textContent = Number.isFinite(state.temperature) ? `${state.temperature} °C` : state.temperatureSupported === false ? t("unsupported") : "--";
  temperatureValue.dataset.tone = Number.isFinite(state.temperature) && state.temperature >= 80 ? "hot" : Number.isFinite(state.temperature) && state.temperature >= 65 ? "warm" : "normal";
  temperatureValue.title = state.temperatureSensors.map((sensor) => `${sensor.name}: ${sensor.valueC} °C`).join("\n");
  document.querySelector("#deviceTitle").textContent = state.deviceModel || t("waitingScan");
  renderHeroStatus();
  document.querySelector("#deviceSubtitle").textContent = state.deviceRevision ? t("revision", { value: state.deviceRevision }) : t("insertScan");
  const adapter = state.networkKind === "disconnected" ? t("adapterDisconnected") : state.networkKind === "present" ? t("adapterPresent") : t("unknown");
  document.querySelector("#netState").textContent = state.moduleReadError ? t("networkStatusUnavailable")
    : connected ? t("moduleIp", { ip: state.moduleIp }) : noService ? t("noService") : adapter;
  const status = state.moduleReadError ? t("networkStatusUnavailable") : connected ? t("cellularConnected") : registration ? registered ? `${t("registered")} · ${registration}` : registration : noService ? t("noService") : state.moduleIp ? `${t("addressAssigned")} · ${state.moduleIp}` : t("noNetwork");
  connectionBadge.textContent = status;
  connectionBadge.classList.toggle("online", connected);
  connectionBadge.classList.toggle("registered", registered && !connected && !state.moduleReadError);
  renderConnectionState();
}

function updateTemperature(data) {
  if (!data || !Object.hasOwn(data, "temperature")) return;
  const temperature = data.temperature;
  if (temperature && Number.isFinite(Number(temperature.maxC))) {
    state.temperature = Number(temperature.maxC);
    state.temperatureSensors = Array.isArray(temperature.sensors) ? temperature.sensors : [];
    state.temperatureSupported = true;
  } else {
    state.temperature = null;
    state.temperatureSensors = [];
    state.temperatureSupported = false;
  }
  renderSummary();
}

function updateSummary(text) {
  const at = text.match(/AT_PORT=(COM\d+)/i) || text.match(/Quectel USB AT Port \((COM\d+)\)/i);
  if (at) { state.atPort = at[1].toUpperCase(); portInput.value = state.atPort; state.usb = t("quectelDetected"); }
  if (/Baiwang[\s\S]*QDC507/i.test(text) && /QCFG.*usbnet.*1/i.test(text)) state.usb = "2C7C:0125";
  if (/Quectel Wireless Ethernet Adapter/i.test(text)) state.networkKind = /Disconnected/i.test(text) ? "disconnected" : "present";
  const cpin = text.match(/\+CPIN:\s*([^\r\n]+)/), cereg = text.match(/\+CEREG:\s*([^\r\n]+)/), cops = text.match(/\+COPS:\s*([^\r\n]+)/), qnwinfo = text.match(/\+QNWINFO:\s*([^\r\n]+)/);
  if (cpin) state.sim = cpin[1].trim();
  if (cereg) {
    const registrationFields = cereg[1].split(",").map((field) => field.trim());
    state.registrationCode = registrationFields.length > 1 ? registrationFields[1] : registrationFields[0];
    state.moduleReadError = false;
  }
  if (cops) {
    state.carrier = parseAtCsv(cops[1])[2] || "";
  }
  if (qnwinfo) {
    const fields = [...qnwinfo[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    state.radio = fields.filter((field, index) => index === 0 || /BAND|NR5G|LTE/i.test(field)).join(" / ") || fields[0] || qnwinfo[1].trim();
  }
  const csq = text.match(/\+CSQ:\s*(\d+)/); if (csq) state.signal = csq[1];
  const qccid = text.match(/\+QCCID:\s*"?([^"\r\n]+)/); if (qccid) state.iccid = qccid[1].trim();
  const temperatures = [...text.matchAll(/\+QTEMP:\s*"([^"]+)"\s*,\s*(-?\d+(?:\.\d+)?)/gi)]
    .map((match) => ({ name: match[1], valueC: Number(match[2]) }))
    .filter((sensor) => Number.isFinite(sensor.valueC) && sensor.valueC >= -50 && sensor.valueC <= 150);
  if (temperatures.length) {
    state.temperatureSensors = temperatures;
    state.temperature = Math.max(...temperatures.map((sensor) => sensor.valueC));
    state.temperatureSupported = true;
  }
  const model = text.match(/Baiwang[\s\S]*?QDC507[\s\S]*?Revision:\s*([^\r\n]+)/i);
  if (model) { state.deviceModel = "Baiwang / QDC507"; state.deviceRevision = model[1].trim(); }
  const ip = text.match(/\+CGPADDR:\s*1\s*,([^\r\n]*)/);
  if (ip) state.moduleIp = parseAtCsv(ip[1]).flatMap((field) => field.split(",")).map(normalizeModuleAddress).filter(Boolean).join(" / ");
  if ((state.registrationCode && !["1", "5"].includes(state.registrationCode)) || /no service/i.test(state.radio)) state.moduleIp = "";
  renderSummary();
}

function normalizeModuleAddress(value) {
  const address = value.trim();
  const octets = address.split(".");
  const decimal = octets.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
  if (decimal && octets.length === 4) return octets.some((part) => Number(part) !== 0) ? octets.map(Number).join(".") : "";
  const ipv6 = decimal && octets.length === 16
    ? Array.from({ length: 8 }, (_, index) => ((Number(octets[index * 2]) << 8) | Number(octets[index * 2 + 1])).toString(16)).join(":")
    : address;
  if (!/^[0-9a-f:.]+$/i.test(ipv6) || !ipv6.includes(":")) return "";
  try {
    const normalized = new URL(`http://[${ipv6}]/`).hostname.slice(1, -1);
    return normalized === "::" ? "" : normalized;
  } catch { return ""; }
}

// Demo/privacy mode: hide phone numbers, message text, card numbers and caller identity so a
// screenshot or a shared screen never shows real subscriber data. Reads of the module are
// untouched; only what this page renders is masked.
function maskPhone(value) {
  const text = String(value || "");
  if (!state.privacyMode || !text) return text;
  const digits = text.replace(/\D/g, "");
  if (digits.length < 4) return "•••";
  return "•••" + digits.slice(-3);
}

function maskText(value, visible = 0) {
  const text = String(value || "");
  if (!state.privacyMode || !text) return text;
  return visible > 0 ? text.slice(0, visible) + "•••" : "•••";
}

// 隐私模式下复制日志：长数字（ICCID/IMSI）、手机号和国际号码一律遮挡。
function maskLogText(value) {
  const text = String(value || "");
  if (!state.privacyMode) return text;
  return text
    // 12 位以上数字串不依赖词边界：贴着字母的卡号（…52F）和 ATD 后的号码也能遮住。
    .replace(/\d{12,}/g, (match) => "•••" + match.slice(-4))
    // 先完整匹配括号型和国家码型号码，避免只遮中段而漏出区号。
    .replace(/(?:\+?1[ .-]?)?(?:\(\d{3}\)[ .-]?|\d{3}[ .-])\d{3}[ .-]?\d{4}\b/g, (match) => {
      const digits = match.replace(/\D/g, "");
      return digits.length >= 10 ? "•••" + digits.slice(-3) : "•••";
    })
    // 其余电话号码允许空格、括号、点、斜杠和连字符分隔；短号码也遮挡。
    .replace(/(?<!\d)\+?\d(?:[ ()\/.-]?\d){4,}/g, (match) => {
      // 常见日期（可带小时）不是号码，保留日志时间线的可读性。
      if (/^\d{4}[-./]\d{1,2}[-./]\d{1,2}(?:[ T]\d{1,2})?$/.test(match)) return match;
      return "•••" + match.replace(/\D/g, "").slice(-3);
    });
}
function escapeHtml(value) { return String(value || "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])); }

