const http = require("http");
const os = require("os");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const zlib = require("zlib");
const net = require("node:net");
const { createHash } = crypto;
const { spawn } = require("child_process");
const QRCode = require("qrcode");
const { Bonjour } = require("bonjour-service");
const originalUsb = require("./original-usb");
const { buildPairingDeepLink } = require("./pairing");
const { parseVoiceNetwork } = require("./voice-network");
const { createSerialQueue } = require("./serial-queue");
const { createPowerShellHost } = require("./powershell-host");
const { createNetworkSampler } = require("./network-sampler");
const { createAtSipCallHandler } = require("./sip-call-handler");
const { SipGatewayEndpoint } = require("./sip-gateway");
const { SipGatewayService } = require("./sip-gateway-service");
const { SipRtpSession } = require("./sip-rtp");
const { SipAudioBridge, moduleAudioSelection, probeSipAudio } = require("./sip-audio-bridge");
const { SipCallAudioController } = require("./sip-call-audio");
// The page is served by this server, so a mismatch only happens with a stale cached
// page or an older companion app; both are worth naming instead of debugging blind.
const APP_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")).version || "unknown";
  } catch {
    return "unknown";
  }
})();
const CONSOLE_API_VERSION = 2;
let defaultRouteCache, defaultRoutePending;
async function invalidateDefaultRoute() {
  if (defaultRoutePending) await defaultRoutePending.catch(() => {});
  defaultRouteCache = null;
}
// Module first, then virtual adapters: a TUN interface (Clash, WireGuard, TAP) reports
// HardwareInterface=false and would otherwise look like an ordinary Ethernet card.
function classifyEgress(route) {
  if (!route) return "unknown";
  const text = `${route.description || ""} ${route.name || ""}`;
  if (/Quectel|Mobile Broadband|WWAN|Cellular|ECM|Baiwang|QDC507/i.test(text)) return "module";
  if (route.hardware === false) return "vpn";
  if (/Wi-?Fi|WLAN|802\.11|Wireless/i.test(text)) return "wifi";
  if (route.hardware == null) return "unknown";
  return "ethernet";
}
function summarizeRoutes(rows) {
  if (!Array.isArray(rows) || rows.some(r => !r || !Number.isFinite(r.cost) || r.cost < 0 || typeof r.name !== "string" || !r.name.trim())) {
    return {names:null, kind:"unknown", detail:""};
  }
  const cost = Math.min(...rows.map(r => r.cost));
  const best = rows.filter(r => r.cost === cost);
  const names = [...new Set(best.map(r => r.name))];
  const only = names.length === 1 ? best[0] : null;
  return {names, kind:classifyEgress(only), detail:String(only?.description || "")};
}

async function defaultRoutes() {
  if (defaultRouteCache && Date.now() - defaultRouteCache.at < 12000) return defaultRouteCache.value;
  if (!defaultRoutePending) defaultRoutePending = (async () => {
    const result = await runPowerShell(["-File", script("default-route.ps1")], 15000);
    let value = {ok:false, names:[], kind:"unknown"};
    if (result.ok) {
      const routes = JSON.parse(result.stdout);
      // Keep the original IPv4 fields for existing clients. Specific VPN routes
      // may win a destination lookup even when Wi-Fi wins the default route.
      value = {
        ok: true,
        ...summarizeRoutes(Array.isArray(routes) ? routes : routes.ipv4),
        ipv6: summarizeRoutes(routes.ipv6),
        target4: summarizeRoutes([routes.target4]),
        target6: summarizeRoutes([routes.target6]),
      };
    }
    defaultRouteCache = {at:Date.now(), value};
    return value;
  })().finally(() => { defaultRoutePending = null; });
  return defaultRoutePending;
}
const { createEuiccInventoryCache } = require("./euicc-inventory-cache");
const { createConsoleAddressCache } = require("./console-addresses");
const { createStaticCache } = require("./static-cache");
const cachedConsoleAccess = createConsoleAddressCache(() => os.networkInterfaces());
const {
  VoiceRuntimeManager,
  parseUsbComposition,
  usbCompositionCommand,
  voiceUsbTarget,
  parseQadbChallenge,
  legacyQadbPassword,
} = require("./voice-runtime");

const root = path.resolve(process.env.ROAMDOCK_RESOURCE_ROOT || path.resolve(__dirname, ".."));
const dataRoot = path.resolve(process.env.ROAMDOCK_DATA_ROOT || root);
const publicDir = path.join(__dirname, "public");
const port = Number(process.env.PORT || 8787);
let detectedAtPort = "";
let boundPort = null;
let host = process.env.HOST || "127.0.0.1";
let consoleToken = process.env.CONSOLE_TOKEN || "";
const {startReader, createNoticeGate} = require("./sms-notices");
const smsExe = path.join(root, "tools", "sms-reader", "SmsReader.exe");
const smsGate = createNoticeGate(createSerialQueue(), port => startReader(smsExe, ["watch", port]));
const serialQueue = smsGate.serial;
let driverInstallRunning = false;
const voiceRuntime = new VoiceRuntimeManager(dataRoot);
try { loadSipGatewaySavedConfig(); } catch (error) { console.error("SIP_GATEWAY_CONFIG " + error.message); }
let voiceQueue = Promise.resolve();
let networkSampler = null;
let bonjour = null;
let bonjourService = null;
let bonjourShutdown = Promise.resolve();

// Two resident PowerShell hosts: a long SMS or USSD job must not stall the
// once-a-second call-status read. Each host is spawned lazily on first use.
const powerShellHosts = [createPowerShellHost(), createPowerShellHost()];
function pickPowerShellHost() {
  return powerShellHosts.reduce((best, host) => (host.pending() < best.pending() ? host : best), powerShellHosts[0]);
}
process.on("exit", () => {
  smsGate.stop();
  for (const host of powerShellHosts) host.dispose();
});

const DEFAULT_ISDR_AID = "A0000005591010FFFFFFFF8900000100";
// ESTK multi-SE protocol identifiers, documented by estkme-group/openeuicc.
const ESTK_ISDR_AIDS = [
  "A06573746B6D65FFFF4953442D522030",
  "A06573746B6D65FFFF4953442D522031",
];
const KNOWN_ISDR_AIDS = [
  ...ESTK_ISDR_AIDS,
  DEFAULT_ISDR_AID,
  "A0000005591010FFFFFFFF8900050500",
  "A0000005591010000000008900000300",
  "A0000005591010FFFFFFFF8900000177",
];

function normalizeIsdrAid(value) {
  const aid = String(value || "").trim().toUpperCase();
  return aid.length >= 2 && aid.length <= 32 && aid.length % 2 === 0 && /^[0-9A-F]+$/.test(aid) ? aid : null;
}

function parseLpacData(value) {
  const lines = String(value || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      const message = JSON.parse(lines[index]);
      if (message?.type === "lpa" && message?.payload?.code === 0) return message.payload.data;
    } catch {}
  }
  return null;
}

function isEid(value) {
  return /^89[0-9]{30}$/.test(String(value || ""));
}

function localIps() {
  const result = [];
  for (const [name, items] of Object.entries(os.networkInterfaces())) {
    for (const item of items || []) {
      if (item.family !== "IPv4" || item.internal || item.address.startsWith("169.254.")) continue;
      let score = 0;
      if (/Wi-?Fi|WLAN|Wireless|无线/i.test(name)) score += 100;
      if (/^192\.168\.225\./.test(item.address)) score -= 100;
      result.push({ address: item.address, score });
    }
  }
  return [...new Set(result.sort((left, right) => right.score - left.score).map((item) => item.address))];
}

function primaryConsoleUrl() {
  return consoleAddresses().primaryUrl;
}

function consoleAddresses() {
  const address = server.address();
  return cachedConsoleAccess(address?.address || host, address?.port || port);
}

function pairingServiceName() {
  const computerName = os.hostname().replace(/[^A-Za-z0-9 ._-]/g, "").trim() || "Windows";
  return `DJI 4G Assistant - ${computerName}`.slice(0, 63);
}

function startBonjour() {
  if (bonjour || host === "127.0.0.1" || host === "::1") return null;
  bonjour = new Bonjour({}, (error) => {
    console.warn("BONJOUR_ERROR", error?.message || error);
  });
  bonjourService = bonjour.publish({
    name: pairingServiceName(),
    type: "dji4g",
    protocol: "tcp",
    port: server.address()?.port || port,
    disableIPv6: true,
    txt: { path: "/", version: "1", product: "DJI4GAssistant", url: primaryConsoleUrl() },
  });
  bonjourService.on("error", (error) => {
    console.warn("BONJOUR_PUBLISH_ERROR", error?.message || error);
  });
  return bonjourService;
}

function stopBonjour() {
  if (!bonjour) return bonjourShutdown;
  const activeBonjour = bonjour;
  bonjour = null;
  bonjourService = null;
  bonjourShutdown = new Promise((resolve) => {
    try { activeBonjour.destroy(resolve); }
    catch (error) {
      console.warn("BONJOUR_STOP_ERROR", error?.message || error);
      resolve();
    }
  });
  return bonjourShutdown;
}

function sendJson(res, status, body) {
  if (res.destroyed || res.writableEnded) return;
  const data = Buffer.from(JSON.stringify(body), "utf8");
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": data.length,
    "cache-control": "no-store",
  });
  res.end(data);
}

// The console pages are a few hundred KB of static text. Keep each file in memory with
// its compressed forms and revalidate by size and modification time, so a page opened
// again costs one 304 instead of the whole bundle, and an upgrade is never served stale.
const staticCache = createStaticCache({ maxEntries: 64, maxBytes: 32 * 1024 * 1024 });
const staticTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

function sendFile(req, res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const notFound = () => {
    if (res.destroyed || res.writableEnded) return;
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  };
  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) return notFound();
    let entry = staticCache.get(filePath);
    const finish = () => {
      if (res.destroyed || res.writableEnded) return;
      const headers = { "content-type": staticTypes[ext] || "application/octet-stream", "cache-control": "no-cache", etag: entry.etag, vary: "accept-encoding" };
      if (req.headers["if-none-match"] === entry.etag) { res.writeHead(304, headers); res.end(); return; }
      const accepted = String(req.headers["accept-encoding"] || "");
      const textual = ext in staticTypes;
      const encoding = textual && /\bbr\b/.test(accepted) ? "br" : textual && /\bgzip\b/.test(accepted) ? "gzip" : "";
      if (encoding && !entry[encoding]) {
        entry[encoding] = encoding === "br"
          ? zlib.brotliCompressSync(entry.data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 } })
          : zlib.gzipSync(entry.data, { level: 9 });
        staticCache.refresh(filePath);
      }
      const body = encoding ? entry[encoding] : entry.data;
      if (encoding) headers["content-encoding"] = encoding;
      headers["content-length"] = body.length;
      res.writeHead(200, headers);
      res.end(req.method === "HEAD" ? undefined : body);
    };
    if (entry && entry.mtimeMs === stat.mtimeMs && entry.size === stat.size) return finish();
    if (entry) staticCache.delete(filePath);
    fs.readFile(filePath, (error, data) => {
      if (error) return notFound();
      entry = { mtimeMs: stat.mtimeMs, size: stat.size, data, etag: `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"` };
      staticCache.set(filePath, entry);
      finish();
    });
  });
}

// Every risky action sits behind an ALLOW_* switch; answer 403 in one place.
function featureLocked(res, flag, message) {
  if (process.env[flag] === "1") return false;
  sendJson(res, 403, { ok: false, error: message });
  return true;
}

const FEATURE_FLAGS = {
  dangerousAtEnabled: "ALLOW_DANGEROUS_AT",
  profileActionsEnabled: "ALLOW_PROFILE_ACTIONS",
  profileDownloadEnabled: "ALLOW_PROFILE_DOWNLOAD",
  profileNicknameEnabled: "ALLOW_PROFILE_NICKNAME",
  profileNotificationsEnabled: "ALLOW_PROFILE_NOTIFICATIONS",
  profileDeleteEnabled: "ALLOW_PROFILE_DELETE",
  smsSendEnabled: "ALLOW_SMS_SEND",
  smsDeleteEnabled: "ALLOW_SMS_DELETE",
  callActionsEnabled: "ALLOW_CALL_ACTIONS",
  ussdEnabled: "ALLOW_USSD",
  usbModeEnabled: "ALLOW_USB_MODE",
  stockBootstrapEnabled: "ALLOW_STOCK_BOOTSTRAP",
  driverInstallEnabled: "ALLOW_DRIVER_INSTALL",
  voiceRuntimeEnabled: "ALLOW_VOICE_RUNTIME",
};
const featureFlags = () => Object.fromEntries(Object.entries(FEATURE_FLAGS).map(([key, flag]) => [key, process.env[flag] === "1"]));

// Defence in depth for a page that can send SMS and place calls: no framing, no sniffing,
// and no script or style that is not served by this console itself.
const securityHeaders = {
  "content-security-policy": "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
};

// A wrong password costs one comparison, so cap how fast a single address can guess.
const failedLogins = new Map();
const LOGIN_WINDOW_MS = 60000, LOGIN_MAX_FAILURES = 20;
function loginBlocked(req) {
  const entry = failedLogins.get(req.socket.remoteAddress);
  return Boolean(entry && Date.now() - entry.since < LOGIN_WINDOW_MS && entry.count >= LOGIN_MAX_FAILURES);
}
function noteLogin(req, ok) {
  const address = req.socket.remoteAddress, now = Date.now();
  if (ok) { failedLogins.delete(address); return; }
  const entry = failedLogins.get(address);
  if (!entry || now - entry.since >= LOGIN_WINDOW_MS) failedLogins.set(address, { since: now, count: 1 });
  else entry.count += 1;
  if (failedLogins.size > 500) for (const [key, value] of failedLogins) if (now - value.since >= LOGIN_WINDOW_MS) failedLogins.delete(key);
}

// The password is only accepted in a header. A token in the query string would end up
// in browser history, proxy logs and screenshots; it is read once by the page at launch.
function requestToken(req) {
  return req.headers["x-console-token"] || "";
}

function isAuthorized(req) {
  if (!consoleToken) return true;
  const supplied = Buffer.from(String(requestToken(req))), expected = Buffer.from(consoleToken);
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

function runPowerShell(args, timeoutMs = 45000) {
  const blocked = typeof powerShellHosts !== "undefined" && powerShellHosts.find((host) => host.blockedReason());
  if (blocked) return Promise.resolve({ ok: false, code: null, stdout: "", stderr: blocked.blockedReason() });
  const utf8 = "[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); $OutputEncoding = [Console]::OutputEncoding;";
  const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
  const body = args[0] === "-File"
    ? `${utf8}\n& ${quote(args[1])} ${args.slice(2).map(quote).join(" ")}`
    : `${utf8}\n${args[1] || ""}`;
  // The resident host removes the ~400 ms powershell.exe startup that dominated every
  // AT read. DSH_PS_SPAWN=1 forces the old one-process-per-command path for debugging.
  if (typeof powerShellHosts !== "undefined" && powerShellHosts.length
    && (typeof process === "undefined" || process.env.DSH_PS_SPAWN !== "1")) {
    return pickPowerShellHost().run(body, timeoutMs);
  }
  return new Promise((resolve) => {
    const command = args[0] === "-File" ? `${body}\nexit $LASTEXITCODE` : body;
    const child = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command], {
      cwd: root,
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let finished = false;
    const timer = setTimeout(() => {
      if (!finished) {
        killProcessTree(child);
        finished = true;
        resolve({ ok: false, code: null, stdout, stderr: `${stderr}\nTimed out after ${timeoutMs}ms`.trim() });
      }
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({ ok: false, code: null, stdout, stderr: `PowerShell could not start (${diagnosticCode(error)}).` });
    });
    child.on("close", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, code, stdout, stderr });
    });
  });
}

function script(name) {
  return path.join(root, "scripts", "windows", name);
}

function saveStockBaseline(value) {
  const directory = path.join(dataRoot, ".local", "baselines");
  fs.mkdirSync(directory, { recursive: true });
  const filename = `stock-module-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  fs.writeFileSync(path.join(directory, filename), JSON.stringify(value, null, 2), "utf8");
  return path.join(".local", "baselines", filename);
}

function isTargetUsbConfig(value) {
  return /\+QCFG:\s*"usbcfg"\s*,\s*(?:0x)?2c7c\s*,\s*(?:0x)?0125/i.test(String(value || ""));
}

function findLpac() {
  const candidates = [
    path.join(dataRoot, "tools", "lpac.exe"),
    path.join(dataRoot, "tools", "lpac", "lpac.exe"),
    path.join(root, "tools", "lpac.exe"),
    path.join(root, "tools", "lpac", "lpac.exe"),
    path.join(path.dirname(root), "lpac-windows-x86_64-mingw", "lpac.exe"),
    path.join(path.dirname(root), "EasyLPAC-windows-x86_64-with-lpac", "lpac.exe"),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function runLpac(lpac, portName, args, timeoutMs = 60000, options = {}) {
  return enqueueSerial(() => runLpacProcess(lpac, portName, args, timeoutMs, options));
}

function runLpacWrite(lpac, portName, args, timeoutMs, aid, expectedEid) {
  if (!isEid(expectedEid)) throw new RequestError(400, "EID_REQUIRED", "Refresh the card list and choose an EID before writing.");
  return enqueueSerial(async () => {
    const calls = parseCallStatusResult(await runAtCommands(portName, ["AT+CLCC"], 15000));
    if (!calls.ok) throw new RequestError(409, "CALL_STATUS_UNAVAILABLE", "Could not verify call state. No eSIM write was performed.");
    if (hasVoiceSession(calls)) throw new RequestError(409, "CALL_ACTIVE", "Finish the call before changing eSIM profiles.");
    const result = await runLpacProcess(lpac, portName, ["chip", "info"], 30000, {aid});
    const chip = result.ok ? parseLpacData(result.stdout) : null;
    if (!chip || !isEid(chip.eidValue)) throw new RequestError(409, "EID_UNAVAILABLE", "Could not verify the target eUICC. No write was performed.");
    if (chip.eidValue !== expectedEid) throw new RequestError(409, "EID_CHANGED", "The card changed. Refresh profiles and confirm again.");
    invalidateEuiccInventory();
    try {
      return await runLpacProcess(lpac, portName, args, timeoutMs, {aid});
    } finally {
      // A lost reply does not prove that the card was unchanged.
      invalidateEuiccInventory();
    }
  });
}

function runLpacProcess(lpac, portName, args, timeoutMs, options) {
  return new Promise((resolve) => {
    const aid = normalizeIsdrAid(options.aid) || DEFAULT_ISDR_AID;
    const child = spawn(lpac, args, {
      cwd: root,
      windowsHide: true,
      env: {
        ...process.env,
        LPAC_APDU: "at",
        LPAC_APDU_AT_DEVICE: portName,
        AT_DEVICE: portName,
        LPAC_CUSTOM_ES10X_MSS: "60",
        LPAC_CUSTOM_ISD_R_AID: aid,
      },
    });

    let stdout = "";
    let stderr = "";
    let finished = false;
    let timedOut = false;
    const finish = (result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, timeoutMs);

    child.stdout.on("data", (chunk) => { stdout += chunk.toString("utf8"); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });
    child.on("error", (error) => finish({ ok: false, code: null, stdout, stderr: `${stderr}\n${error.message}`.trim() }));
    child.on("close", (code) => finish({
      ok: !timedOut && code === 0,
      code: timedOut ? null : code,
      stdout,
      stderr: timedOut ? `${stderr}\nTimed out after ${timeoutMs}ms`.trim() : stderr,
    }));
  });
}

function killProcessTree(child) {
  if (!child) return;
  // child.kill() stops powershell.exe but leaves that host's descendants — and their
  // SerialPort handle — alive, so the next request can fail to open the COM port.
  if (process.platform === "win32" && typeof child.pid === "number") {
    const killer = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    killer.on("error", () => { try { child.kill(); } catch {} });
    return;
  }
  try { child.kill(); } catch {}
}

function euiccInventoryPath() {
  return path.join(dataRoot, ".local", "euicc-inventory.json");
}

function readEuiccState() {
  try {
    const value = JSON.parse(fs.readFileSync(euiccInventoryPath(), "utf8"));
    return {
      aids: value?.aids && typeof value.aids === "object" ? value.aids : {},
      labels: value?.labels && typeof value.labels === "object" ? value.labels : {},
    };
  } catch {
    return { aids: {}, labels: {} };
  }
}

function writeEuiccState(value) {
  const target = euiccInventoryPath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = `${target}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify({ version: 1, aids: value.aids, labels: value.labels }, null, 2), "utf8");
  fs.renameSync(temporary, target);
}

function euiccLabel(value) {
  const label = String(value || "").trim();
  return label.length <= 40 && !/[\r\n\x00-\x1f]/.test(label) ? label : null;
}

function parseCardPresence(result) {
  const text = String(result.stdout || "");
  const ready = /\+CPIN:\s*READY\b/i.test(text);
  const iccid = text.match(/\+(?:QCCID|CCID):\s*"?([0-9]{18,22})/i)?.[1];
  return {
    ok: Boolean(result.ok),
    ready,
    signature: ready && iccid ? createHash("sha256").update(iccid).digest("hex") : null,
  };
}

function inventoryCandidateAids(savedState = readEuiccState()) {
  const configured = String(process.env.EUICC_AID_CANDIDATES || "").split(/[,;\s]+/);
  const saved = Object.values(savedState.aids || {});
  return [...new Set([...KNOWN_ISDR_AIDS, ...saved, ...configured].map(normalizeIsdrAid).filter(Boolean))];
}

function mergeEuiccRecords(records, labels = {}) {
  const eids = [];
  const byEid = new Map();
  for (const record of records || []) {
    const eid = String(record?.eid || "");
    const aid = normalizeIsdrAid(record?.aid);
    if (!isEid(eid) || !aid) continue;
    if (byEid.has(eid)) {
      const existing = byEid.get(eid);
      if (!existing.aids.includes(aid)) existing.aids.push(aid);
      // A second alias may succeed after the first profile query failed.
      if (existing.profilesLoaded || !Array.isArray(record.profiles)) continue;
      existing.aid = aid;
      existing.profiles = record.profiles;
      existing.profilesLoaded = true;
      existing.profileCount = record.profiles.length;
      existing.activeCount = record.profiles.filter((profile) => String(profile?.profileState).toLowerCase() === "enabled").length;
      continue;
    }
    const profiles = Array.isArray(record.profiles) ? record.profiles : null;
    const item = {
      eid,
      aid,
      aids: [aid],
      label: euiccLabel(labels[eid]) || "",
      profilesLoaded: profiles !== null,
      profileCount: profiles?.length ?? null,
      activeCount: profiles ? profiles.filter((profile) => String(profile?.profileState).toLowerCase() === "enabled").length : null,
      freeMemory: Number(record.freeMemory) || 0,
      firmware: String(record.firmware || ""),
      profileVersion: String(record.profileVersion || ""),
      profiles,
    };
    byEid.set(eid, item);
    eids.push(item);
  }
  return eids;
}

async function scanEuiccInventory(candidates, query, labels = {}) {
  const records = [];
  const probes = [];
  const seenEids = new Set();
  const loadedEids = new Set();
  for (const aid of candidates) {
    const chipResult = await query(aid, ["chip", "info"], 30000);
    const chip = chipResult.ok ? parseLpacData(chipResult.stdout) : null;
    if (!chip || !isEid(chip.eidValue)) {
      probes.push({ aid, status: "eid-unavailable" });
      continue;
    }
    const card = {
      eid: chip.eidValue,
      aid,
      profiles: null,
      freeMemory: chip.EUICCInfo2?.extCardResource?.freeNonVolatileMemory,
      firmware: chip.EUICCInfo2?.euiccFirmwareVer,
      profileVersion: chip.EUICCInfo2?.profileVersion,
    };
    // ESTK and clone cards answer on several AIDs for the same EID. Re-reading a profile
    // list that already succeeded costs a full APDU round trip for nothing; a second
    // alias is still tried when the first read failed, because that route may work.
    if (seenEids.has(chip.eidValue) && loadedEids.has(chip.eidValue)) {
      probes.push({ aid, status: "duplicate-eid" });
      records.push(card);
      continue;
    }
    seenEids.add(chip.eidValue);
    const profileResult = await query(aid, ["profile", "list"], 45000);
    const profiles = profileResult.ok ? parseLpacData(profileResult.stdout) : null;
    probes.push({ aid, status: Array.isArray(profiles) ? "loaded" : "profiles-unavailable" });
    card.profiles = Array.isArray(profiles) ? profiles : null;
    if (Array.isArray(profiles)) loadedEids.add(chip.eidValue);
    records.push(card);
  }
  const eids = mergeEuiccRecords(records, labels);
  return {
    ok: eids.length > 0,
    eids,
    count: eids.length,
    candidatesChecked: candidates.length,
    discoveryScope: "known-aids",
    profilesComplete: eids.length > 0 && eids.every((item) => item.profilesLoaded),
    probes,
    warning: eids.length ? "" : "No accessible eUICC EID was found.",
  };
}

const euiccInventoryCache = createEuiccInventoryCache({
  readIdentity: async ({ portName }) => {
    const card = parseCardPresence(await enqueueAt(portName, ["AT+CPIN?", "AT+QCCID"], 15000));
    return card.ok && card.ready ? card.signature : null;
  },
  scan: ({ lpac, portName }) => scanEuiccInventory(inventoryCandidateAids(),
    (aid, args, timeout) => runLpac(lpac, portName, args, timeout, { aid })),
  remember: (context, result) => {
    // Merge into the latest state so an overlapping label edit is never overwritten.
    const state = readEuiccState();
    for (const item of result.eids) {
      state.aids[item.eid] = item.aid;
      item.label = euiccLabel(state.labels[item.eid]) || "";
    }
    writeEuiccState(state);
  },
});

function invalidateEuiccInventory() {
  euiccInventoryCache.invalidate();
}

function discoverEuiccInventory(lpac, portName, options) {
  return euiccInventoryCache.read({ lpac, portName }, options);
}

function requestedAid(url, body = {}) {
  const raw = body.aid || url.searchParams.get("aid") || DEFAULT_ISDR_AID;
  return normalizeIsdrAid(raw);
}

function activationCode(value) {
  const code = String(value || "").trim();
  const parts = code.split("$");
  if (
    code.length > 1024 ||
    /[\r\n\x00-\x1f]/.test(code) ||
    parts.length < 3 ||
    parts.length > 4 ||
    parts[0] !== "LPA:1" ||
    parts.slice(1).some((part) => !part)
  ) {
    return null;
  }
  return code;
}

function redactResult(result, secret) {
  if (!secret) return result;
  const redact = (value) => String(value || "").split(secret).join("[activation code redacted]");
  return { ...result, stdout: redact(result.stdout), stderr: redact(result.stderr) };
}

function profileId(value) {
  const id = String(value || "").trim();
  return /^[0-9a-f]+$/i.test(id) ? id : null;
}

function normalizeIccid(value) {
  const candidate = String(value || "").replace(/[\s"']/g, "").toUpperCase();
  return /^\d{18,22}F*$/.test(candidate) ? candidate.replace(/F+$/, "") : null;
}

function parseSimIdentity(text) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const iccidLine = lines.find((line) => /^\+(?:QCCID|CCID):/i.test(line));
  const iccid = normalizeIccid(iccidLine?.replace(/^\+(?:QCCID|CCID):\s*/i, ""));
  let imsi = null;
  let waitingForImsi = false;
  for (const line of lines) {
    if (/^(?:-+\s*)?AT\+CIMI(?:\s*-+)?$/i.test(line)) {
      waitingForImsi = true;
      continue;
    }
    if (waitingForImsi && /^\d{14,16}$/.test(line)) {
      imsi = line;
      break;
    }
    if (waitingForImsi && /^(?:OK|ERROR|\+CME ERROR)/i.test(line)) waitingForImsi = false;
  }
  return { iccid, imsi, imsiReady: Boolean(imsi) };
}

// Three short attempts: an ICCID that already changed is verified on the first read, and
// a slower network attach reports "pending" instead of freezing the switch for 8 seconds.
async function verifyProfileActivation(portName, targetId, attempts = 3) {
  const targetIccid = normalizeIccid(targetId);
  if (!targetIccid) return { status: "not-applicable", matched: null, imsiReady: null, attempts: 0 };
  let identity = { iccid: null, imsi: null, imsiReady: false };
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const result = await enqueueAt(portName, ["AT+QCCID", "AT+CIMI"], 20000);
    identity = parseSimIdentity(result.stdout);
    const matched = identity.iccid === targetIccid;
    if (matched && identity.imsiReady) return { status: "verified", matched: true, imsiReady: true, attempts: attempt };
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 1200));
  }
  const matched = identity.iccid === targetIccid;
  return { status: matched ? "network-pending" : "profile-pending", matched, imsiReady: identity.imsiReady, attempts };
}

function profileNickname(value) {
  const nickname = String(value || "").trim();
  return nickname && nickname.length <= 64 && !/[\r\n\x00-\x1f]/.test(nickname) ? nickname : null;
}

function smsRecipient(value) {
  const number = String(value || "").trim();
  return /^\+?[0-9]{3,20}$/.test(number) ? number : null;
}

function smsText(value) {
  const message = String(value || "").trim();
  return message && message.length <= 480 && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(message) ? message : null;
}

function byteHex(value) {
  return Number(value).toString(16).padStart(2, "0").toUpperCase();
}

function ucs2Hex(value) {
  let result = "";
  for (let index = 0; index < value.length; index += 1) {
    result += value.charCodeAt(index).toString(16).padStart(4, "0");
  }
  return result.toUpperCase();
}

function splitUcs2(value, maxBytes) {
  const parts = [];
  let current = "";
  let currentBytes = 0;
  for (const character of value) {
    const bytes = character.length * 2;
    if (current && currentBytes + bytes > maxBytes) {
      parts.push(current);
      current = "";
      currentBytes = 0;
    }
    current += character;
    currentBytes += bytes;
  }
  if (current) parts.push(current);
  return parts;
}

function encodeAddress(number) {
  const international = number.startsWith("+");
  const digits = number.replace(/^\+/, "");
  const padded = digits.length % 2 ? `${digits}F` : digits;
  let swapped = "";
  for (let index = 0; index < padded.length; index += 2) {
    swapped += padded[index + 1] + padded[index];
  }
  return { digits, swapped, type: international ? "91" : "81" };
}

function buildSmsPdus(number, message) {
  const address = encodeAddress(number);
  const singlePart = ucs2Hex(message).length / 2 <= 140;
  const chunks = singlePart ? [message] : splitUcs2(message, 134);
  const reference = Math.floor(Math.random() * 256);
  return chunks.map((chunk, index) => {
    const header = chunks.length > 1
      ? `050003${byteHex(reference)}${byteHex(chunks.length)}${byteHex(index + 1)}`
      : "";
    const userData = `${header}${ucs2Hex(chunk)}`;
    const firstOctet = chunks.length > 1 ? "41" : "01";
    const tpdu = [
      firstOctet,
      "00",
      byteHex(address.digits.length),
      address.type,
      address.swapped,
      "00",
      "08",
      byteHex(userData.length / 2),
      userData,
    ].join("");
    return { pdu: `00${tpdu}`, length: tpdu.length / 2 };
  });
}

function smsSubmitResult(run, total) {
  let reply;
  if (run.ok) {
    try { reply = JSON.parse(run.stdout); } catch { /* No trustworthy submission receipt. */ }
  }
  const count = reply?.submittedSegments;
  const valid = reply?.totalSegments === total && Number.isInteger(count) && count >= 0 && count <= total
    && (reply.status === "submitted" ? count === total
      : ["not-submitted", "rejected", "unconfirmed"].includes(reply.status) && count < total);
  const status = valid ? reply.status : "unconfirmed";
  const cardError = status === "not-submitted" && ["CARD_CHANGED", "CARD_UNVERIFIED"].includes(reply.code);
  const modemError = status === "rejected" && typeof reply?.modemError === "string" && /^(?:ERROR|\+CM[ES] ERROR\s*:[^\x00-\x1f\x7f]{0,108})$/i.test(reply.modemError) ? reply.modemError : null;
  const note = status === "submitted" ? "Submitted to the modem; delivery is not confirmed."
    : status === "rejected" ? `The modem rejected the SMS: ${modemError || "ERROR"}.`
    : status === "not-submitted" ? "The modem did not accept the next SMS segment for submission."
    : "Submission could not be confirmed. Check before resending.";
  const detail = valid ? `${note} Confirmed segments: ${count}/${total}.` : note;
  return {ok: status === "submitted", status, totalSegments: total, submittedSegments: valid ? count : null, modemError,
    ...(cardError ? {code: reply.code} : {}),
    ...(valid && reply.cleanupFailed ? {portCleanupFailed: true} : {}),
    ...(status === "submitted" ? {stdout: detail} : {error: detail})};
}

function sendSms(portName, number, message, expectedCard) {
  if (typeof expectedCard !== "string" || !/^[a-f0-9]{64}$/.test(expectedCard)) {
    return {ok:false, code:"CARD_UNVERIFIED", status:"not-submitted", submittedSegments:0};
  }
  const pdus = buildSmsPdus(number, message);
  const payload = Buffer.from(JSON.stringify({pdus, expectedCard}), "utf8").toString("base64");
  return enqueueSerial(async () => {
    // Each segment has its own prompt and network acknowledgement deadlines.
    const run = await runPowerShell(["-File", script("send-sms.ps1"), portName, payload], 20000 + 80000 * pdus.length);
    return smsSubmitResult(run, pdus.length);
  });
}

function ussdCode(value) {
  const code = String(value || "").trim();
  return /^[0-9*#]{1,32}$/.test(code) ? code : null;
}

function callNumber(value) {
  const number = String(value || "").trim();
  return /^\+?[0-9]{3,20}$/.test(number) ? number : null;
}

function parseDialString(value) {
  const compact = String(value || "").trim().replace(/[\s()-]/g, "");
  const separator = compact.indexOf(",");
  const number = callNumber(separator < 0 ? compact : compact.slice(0, separator));
  const postDial = separator < 0 ? "" : compact.slice(separator);
  if (!number || (postDial && (postDial.length > 64 || !/^[,0-9*#]+$/.test(postDial) || !/[0-9*#]/.test(postDial)))) return null;
  return { number, postDial };
}

function dtmfDigits(value) {
  const digits = String(value || "").trim();
  return /^[0-9*#]{1,32}$/.test(digits) ? digits : null;
}

const callStateNames = {
  0: "active",
  1: "held",
  2: "dialing",
  3: "alerting",
  4: "incoming",
  5: "waiting",
  6: "disconnected",
};

function parseClcc(text) {
  const calls = [];
  const pattern = /\+CLCC:\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*"([^"]*)"\s*,\s*(\d+))?/gi;
  for (const match of String(text || "").matchAll(pattern)) {
    const mode = Number(match[4]);
    const stateCode = Number(match[3]);
    calls.push({
      id: Number(match[1]),
      direction: Number(match[2]) === 1 ? "incoming" : "outgoing",
      state: callStateNames[stateCode] || "unknown",
      stateCode,
      mode,
      isVoice: mode === 0,
      multiparty: Number(match[5]) === 1,
      number: match[6] || "",
      type: match[7] ? Number(match[7]) : null,
    });
  }
  return calls;
}

function extractAtResponse(result, command) {
  const text = String(result?.stdout || "").replace(/\r/g, "");
  const sections = text.split(/^----- ([^\n]+) -----\s*$/m);
  const index = sections.findIndex((section, position) => position % 2 === 1 && section.trim() === command);
  return index >= 0 ? sections[index + 1] : sections.length === 1 ? text : "";
}

function parseCallStatusResult(result) {
  const response = extractAtResponse(result, "AT+CLCC");
  const calls = parseClcc(response);
  const lines = String(response).match(/^\s*\+CLCC:[^\n]*$/gmi) || [];
  const ok = atAccepted({ ok: result?.ok, stdout: response }) && calls.length === lines.length;
  const activityResponse = extractAtResponse(result, "AT+CPAS");
  const activityMatch = activityResponse.match(/^\s*\+CPAS:\s*([0-5])\s*$/m);
  const activity = activityMatch && atAccepted({ ok: result?.ok, stdout: activityResponse }) ? Number(activityMatch[1]) : null;
  return {
    ...result,
    ok,
    activity,
    ...(ok ? {} : { code: "CALL_STATUS_UNAVAILABLE", error: "The module did not return a complete successful AT+CLCC response. Existing call audio was not stopped." }),
    calls: ok ? calls : [],
    voiceCalls: ok ? calls.filter((call) => call.isVoice) : [],
    dataCalls: ok ? calls.filter((call) => !call.isVoice) : [],
  };
}

function hasVoiceSession(snapshot) {
  return snapshot.voiceCalls.some((call) => call.state !== "disconnected");
}

function callIdleFailure(snapshot) {
  if (!snapshot?.ok || !Array.isArray(snapshot.calls)) return { ok: false, code: "CALL_STATUS_UNAVAILABLE", error: "Could not verify call state. No change was made." };
  // An active packet-data call is normal while the module is online; only voice calls block.
  const voiceCalls = Array.isArray(snapshot.voiceCalls) ? snapshot.voiceCalls : snapshot.calls.filter((call) => call.isVoice);
  if (voiceCalls.some((call) => call.state !== "disconnected")) {
    return { ok: false, code: "CALL_ACTIVE", error: "Handle the current call before continuing. No change was made." };
  }
  // +CPAS 3 (ringing) and 4 (call in progress) mean a call; 1/2/5 are unavailable/unknown/asleep.
  if (snapshot.activity === 3 || snapshot.activity === 4) {
    return { ok: false, code: "CALL_ACTIVE", error: "Handle the current call before continuing. No change was made." };
  }
  if (snapshot.activity !== 0) return { ok: false, code: "CALL_STATUS_UNAVAILABLE", error: "Could not verify call state. No change was made." };
  return null;
}

async function checkCallIdle(portName) {
  if (!portName) return callIdleFailure(null);
  try {
    return callIdleFailure(parseCallStatusResult(await runAtCommands(portName, ["AT+CLCC", "AT+CPAS"], 20000)));
  } catch {
    return callIdleFailure(null);
  }
}

async function checkMaintenanceIdle() {
  return enqueueSerial(async () => (await checkCallIdle(detectedAtPort)) || { ok: true });
}

function parseModuleTemperature(text) {
  const sensors = [];
  const source = String(text || "");
  const named = /\+QTEMP:\s*"([^"]+)"\s*,\s*(-?\d+(?:\.\d+)?)/gi;
  for (const match of source.matchAll(named)) {
    const valueC = Number(match[2]);
    if (Number.isFinite(valueC) && valueC >= -50 && valueC <= 150) sensors.push({ name: match[1], valueC });
  }
  if (!sensors.length) {
    const line = source.match(/\+QTEMP:\s*([^\r\n]+)/i)?.[1] || "";
    for (const [index, raw] of [...line.matchAll(/-?\d+(?:\.\d+)?/g)].entries()) {
      const valueC = Number(raw[0]);
      if (Number.isFinite(valueC) && valueC >= -50 && valueC <= 150) sensors.push({ name: `sensor${index + 1}`, valueC });
    }
  }
  if (!sensors.length) return null;
  const values = sensors.map((sensor) => sensor.valueC);
  return {
    maxC: Math.max(...values),
    averageC: Math.round((values.reduce((total, value) => total + value, 0) / values.length) * 10) / 10,
    sensors,
  };
}

function buildCallAction(body = {}) {
  const action = String(body.action || "").trim().toLowerCase();
  const confirm = String(body.confirm || "").trim().toUpperCase();
  if (action === "dial") {
    const dial = parseDialString(body.number);
    if (!dial || confirm !== "DIAL") return null;
    return { action, commands: ["ATD" + dial.number + ";"], ...(dial.postDial ? { postDial: dial.postDial } : {}) };
  }
  if (action === "answer") return confirm === "ANSWER" ? { action, commands: ["ATA"] } : null;
  if (["hangup", "reject"].includes(action)) return confirm === "HANGUP" ? { action, commands: ["ATH"] } : null;
  if (action === "dtmf") {
    const digits = dtmfDigits(body.digits);
    return digits && confirm === "DTMF" ? { action, commands: [...digits].map((digit) => 'AT+VTS="' + digit + '"') } : null;
  }
  if (action === "caller-id") return confirm === "CALLERID" ? { action, commands: ["AT+CLIP=1"] } : null;
  return null;
}

function sendUssd(portName, code) {
  const ps = `
$sp = New-Object System.IO.Ports.SerialPort '${portName.replace(/'/g, "''")}',115200,'None',8,'One'
$sp.ReadTimeout = 1800
$sp.WriteTimeout = 1800
$sp.NewLine = "\`r"
try {
  $sp.Open()
  $sp.DiscardInBuffer()
  $sp.WriteLine('AT+CUSD=1,"${code}",15')
  $out = ''
  $deadline = (Get-Date).AddSeconds(35)
  while ((Get-Date) -lt $deadline) {
    $out += $sp.ReadExisting()
    if ($out -match '(\`r|\`n)\+CUSD:') { break }
    if ($out -match '(\`r|\`n)ERROR(\`r|\`n)') { break }
    Start-Sleep -Milliseconds 150
  }
  ($out -replace "\`r","")
} finally {
  if ($sp.IsOpen) { $sp.Close() }
}`;
  return enqueueSerial(() => runPowerShell(["-Command", ps], 45000));
}
function portArg(url) {
  const value = url.searchParams.get("port") || detectedAtPort;
  if (!value) throw new RequestError(409, "AT_PORT_REQUIRED", "Connect the module and scan for an AT port first.");
  if (!/^COM\d+$/i.test(value)) throw new RequestError(400, "INVALID_AT_PORT", "Invalid AT port.");
  return value.toUpperCase();
}

function atAccepted(result) {
  return Boolean(result?.ok && /(^|\r?\n)OK(\r?\n|$)/i.test(result.stdout || "") && !/(^|\r?\n)(?:ERROR|NO CARRIER|BUSY|NO ANSWER|\+CM[ES] ERROR:[^\r\n]*)(\r?\n|$)/i.test(result.stdout || ""));
}

function enqueueVoice(task) {
  const queued = voiceQueue.then(task);
  // Recover the queue tail; the caller still receives the original rejection.
  voiceQueue = queued.catch(() => {});
  return queued;
}

function redactAtResult(result, values = []) {
  const redact = (value) => values.reduce(
    (text, secret) => secret ? String(text || "").split(String(secret)).join("[redacted]") : String(text || ""),
    value,
  );
  return { ...result, stdout: redact(result?.stdout), stderr: redact(result?.stderr) };
}

function redactModemIdentifiers(result) {
  const redact = (value) => String(value || "").replace(
    /\b[0-9]{14,16}\b/g,
    "[redacted]",
  );
  return { ...result, stdout: redact(result?.stdout), stderr: redact(result?.stderr) };
}

function sameUsbComposition(left, right) {
  return Boolean(
    left && right &&
    Number(left.vendorId) === Number(right.vendorId) &&
    Number(left.productId) === Number(right.productId) &&
    Array.isArray(left.flags) &&
    Array.isArray(right.flags) &&
    left.flags.length === 7 &&
    right.flags.length === 7 &&
    left.flags.every((flag, index) => Number(flag) === Number(right.flags[index])),
  );
}

function parseVoiceIdentity(text) {
  const value = String(text || "");
  const imeiMatches = [...value.matchAll(/(?:^|\n)\s*([0-9]{15})\s*(?:\n|$)/g)].map((match) => match[1]);
  const imei = imeiMatches.find((candidate) => /^[0-9]{15}$/.test(candidate)) || "";
  const revision = (value.match(/\bQDC507GLEFM21[A-Z0-9._-]*\b/i) || [])[0] || "";
  if (!/\bQDC507\b/i.test(value) || !revision || !imei) {
    throw new Error("Voice USB setup is limited to the verified QDC507 / QDC507GLEFM21 firmware with a readable IMEI.");
  }
  return { model: "QDC507", revision, imei };
}

function voiceBackupDirectory() {
  return path.join(dataRoot, ".local", "voice-usb-backups");
}

function saveVoiceUsbBackup(reason, identity, composition) {
  const directory = voiceBackupDirectory();
  fs.mkdirSync(directory, { recursive: true });
  const createdAt = new Date().toISOString();
  const filename = "voice-usb-" + createdAt.replace(/[:.]/g, "-") + ".json";
  const backup = {
    schemaVersion: 2,
    createdAt,
    reason,
    module: { model: identity.model, revision: identity.revision, imei: identity.imei },
    usb: { vendorId: Number(composition.vendorId), productId: Number(composition.productId), flags: composition.flags.map(Number) },
    restoreCommand: usbCompositionCommand(composition),
    note: "QADBKEY authorization is persistent and is not reversed by restoring USB flags.",
  };
  fs.writeFileSync(path.join(directory, filename), JSON.stringify(backup, null, 2), { encoding: "utf8", flag: "wx" });
  return { filename, relativePath: path.join(".local", "voice-usb-backups", filename), backup };
}

function voiceBackupSummary(saved) {
  const backup = saved.backup || saved;
  return {
    filename: saved.filename || "",
    relativePath: saved.relativePath || "",
    createdAt: backup.createdAt,
    reason: backup.reason,
    imeiSuffix: String(backup.module?.imei || "").slice(-4),
    vendorId: backup.usb?.vendorId,
    productId: backup.usb?.productId,
    flags: backup.usb?.flags,
  };
}

function latestVoiceUsbBackup(identity, currentComposition) {
  const directory = voiceBackupDirectory();
  let names = [];
  try {
    names = fs.readdirSync(directory).filter((name) => /^voice-usb-[0-9T-]+Z\.json$/i.test(name)).sort().reverse();
  } catch {
    return null;
  }
  for (const filename of names.slice(0, 100)) {
    try {
      const backup = JSON.parse(fs.readFileSync(path.join(directory, filename), "utf8"));
      const usb = backup?.usb;
      if (
        backup?.schemaVersion === 2 &&
        backup?.module?.imei === identity.imei &&
        Number(usb?.vendorId) === Number(currentComposition.vendorId) &&
        Number(usb?.productId) === Number(currentComposition.productId) &&
        Array.isArray(usb?.flags) &&
        usb.flags.length === 7 &&
        usb.flags.every((flag) => flag === 0 || flag === 1)
      ) {
        return { filename, relativePath: path.join(".local", "voice-usb-backups", filename), backup };
      }
    } catch {}
  }
  return null;
}

// A full PnP enumeration costs ~500 ms and only changes when the module is replugged
// or a USB mode is written. Cache it briefly, and let every writer invalidate it.
const VOICE_PNP_CACHE_MS = 8000;
let voicePnpCache = null;
let voicePnpPending = null;
let voicePnpGeneration = 0;

function invalidateVoicePnp() {
  voicePnpGeneration += 1;
  voicePnpCache = null;
  voicePnpPending = null;
}

async function voicePnpStatus({ maxAgeMs = VOICE_PNP_CACHE_MS } = {}) {
  if (voicePnpCache && Date.now() - voicePnpCache.at < maxAgeMs) return voicePnpCache.value;
  if (voicePnpPending) return voicePnpPending;
  const generation = voicePnpGeneration;
  const pending = readVoicePnpStatus().then((value) => {
    if (generation === voicePnpGeneration) voicePnpCache = { at: Date.now(), value };
    return value;
  }).finally(() => { if (voicePnpPending === pending) voicePnpPending = null; });
  voicePnpPending = pending;
  return pending;
}

async function readVoicePnpStatus() {
  const command = [
    "$ErrorActionPreference = 'Stop'",
    // Get-WmiObject answers the same query in ~480 ms on hardware where the CIM
    // provider needs ~9.4 s for the identical filter. This runs under `powershell`
    // (5.1), where the older cmdlet is still supported.
    "$devices = @(Get-WmiObject Win32_PnPEntity -Filter \"Present = TRUE AND (PNPDeviceID LIKE 'USB\\\\VID_2C7C&PID_0125%' OR PNPDeviceID LIKE 'USB\\\\VID_2CA3&PID_4006%' OR PNPClass = 'AudioEndpoint')\" | Select-Object Status,Service,@{Name='Class';Expression={$_.PNPClass}},@{Name='FriendlyName';Expression={$_.Name}},@{Name='InstanceId';Expression={$_.PNPDeviceID}})",
    "$adb = @($devices | Where-Object { $_.InstanceId -like 'USB\\VID_2C7C&PID_0125&MI_06*' -or $_.InstanceId -like 'USB\\VID_2CA3&PID_4006&MI_06*' })",
    "$services = @($adb | Select-Object -ExpandProperty Service)",
    "$audioUsb = @($devices | Where-Object { $_.Class -eq 'MEDIA' -and $_.Status -eq 'OK' -and $_.FriendlyName -match 'AC Interface|AS Interface' })",
    "$audio = @($devices | Where-Object { $_.Class -eq 'AudioEndpoint' -and $_.Status -eq 'OK' -and $_.FriendlyName -match 'AC Interface|AS Interface' })",
    "$ac = @($audio | Where-Object { $_.InstanceId -match '\\{0\\.0\\.1\\.' })",
    "$as = @($audio | Where-Object { $_.InstanceId -match '\\{0\\.0\\.0\\.' })",
    "if ($audioUsb.Count -ne 1) { $ac = @(); $as = @() }",
    "[PSCustomObject]@{ adbInterfacePresent = [bool]$adb.Count; adbWinUsb = [bool]($services -contains 'WinUSB'); audioInputPresent = [bool]$ac.Count; audioOutputPresent = [bool]$as.Count; adbInterfaces = @($adb | Select-Object Status,Class,FriendlyName,InstanceId); audioDevices = @($audio | Select-Object Status,Class,FriendlyName,InstanceId) } | ConvertTo-Json -Depth 5 -Compress",
  ].join("; ");
  const result = await runPowerShell(["-Command", command], 30000);
  let details = {};
  try { details = JSON.parse(String(result.stdout || "").trim() || "{}"); } catch {}
  return {
    ok: result.ok,
    adbInterfacePresent: Boolean(details.adbInterfacePresent),
    adbWinUsb: Boolean(details.adbWinUsb),
    audioInputPresent: Boolean(details.audioInputPresent),
    audioOutputPresent: Boolean(details.audioOutputPresent),
    standardUsbAudio: Boolean(details.audioInputPresent && details.audioOutputPresent),
    adbInterfaces: details.adbInterfaces || [],
    audioDevices: details.audioDevices || [],
    error: result.ok ? "" : (result.stderr || "Windows device inspection failed."),
  };
}

function latestVoiceImsBackup(identity) {
  const directory = path.join(dataRoot, ".local", "voice-ims-backups");
  let names;
  try { names = fs.readdirSync(directory).filter(name => /^ims-[A-Za-z0-9-]+\.json$/.test(name)).sort().reverse(); }
  catch { return null; }
  for (const filename of names.slice(0, 100)) {
    try {
      const backup = JSON.parse(fs.readFileSync(path.join(directory, filename), "utf8"));
      if (backup.schemaVersion === 1 && backup.module?.imei === identity.imei && backup.module?.revision === identity.revision && [0, 1, 2].includes(backup.imsMode)) return { filename, backup };
    } catch {}
  }
  return null;
}

function isSafeAt(command) {
  if (typeof command !== "string" || command.length > 240 || /[^\x20-\x7e]|;/.test(command)) return false;
  const normalized = command.trim().toUpperCase();
  if (!normalized.startsWith("AT")) return false;
  if (process.env.ALLOW_DANGEROUS_AT === "1") return true;
  if (/^(?:AT|ATI|AT\+(?:CGMI|CGMM|CGMR|CGSN|GMI|GMM|GMR|GSN|CIMI|QCCID|CCID|CSQ|CESQ|QNWINFO|QTEMP|CLCC))$/.test(normalized)) return true;
  if (/^AT\+(?:CPIN|COPS|CREG|CGREG|CEREG|C5GREG|CGATT|CGACT|CGDCONT|CGCONTRDP|CPMS|CMGF|CSCS|CSCA|CNMI|CLIP|CNUM|CFUN|QNETDEVSTATUS)\?$/.test(normalized)) return true;
  if (/^AT\+QCFG="[A-Z0-9_]+"\??$/.test(normalized)) return true;
  if (/^AT\+QENG="(?:SERVINGCELL|NEIGHBOURCELL)"$/.test(normalized)) return true;
  return /^AT\+CGPADDR(?:\?|=(?:[1-9]|1[0-6]))$/.test(normalized);
}

function runAtCommands(portName, commands, timeoutMs = 60000, expectedCard) {
  const dialing = commands.some(command => /^ATD/i.test(command));
  if (dialing && (commands.length !== 1 || typeof expectedCard !== "string" || !/^[0-9a-f]{64}$/.test(expectedCard))) {
    return Promise.resolve({ok:false, stdout:"CARD_UNVERIFIED"});
  }
  const cardCheck = dialing ? `
  $ErrorActionPreference='Stop'
  . '${script("sending-card.ps1").replace(/'/g, "''")}'
  $cardError=Get-SendingCardError $sp '${expectedCard}'
  if($cardError){ return $cardError }
` : "";
  const commandArray = `@(${commands.map((command) => `'${command.replace(/'/g, "''")}'`).join(",")})`;
  const ps = `
$portName='${portName.replace(/'/g, "''")}'
$commands=${commandArray}
$sp=New-Object System.IO.Ports.SerialPort $portName,115200,'None',8,'One'
$sp.ReadTimeout=1800
$sp.WriteTimeout=1800
$sp.NewLine="\`r"
try {
  $sp.Open()
  ${cardCheck}
  foreach($cmd in $commands){
    $sp.DiscardInBuffer()
    $sp.WriteLine($cmd)
    # Read-driven: the module answers in 15-105 ms on the verified hardware, so poll
    # instead of waiting a fixed 450 ms per command. The 5 s deadline still bounds a
    # silent command, and the terminal OK/ERROR check still decides when to stop.
    $out=''
    $deadline=(Get-Date).AddSeconds(5)
    while((Get-Date) -lt $deadline){
      $chunk=$sp.ReadExisting()
      if($chunk){ $out += $chunk }
      if($out -match "(\`r|\`n)(OK|ERROR)(\`r|\`n)") { break }
      Start-Sleep -Milliseconds 15
    }
    "----- $cmd -----"
    ($out -replace "\`r","")
  }
} finally {
  if($sp.IsOpen){ $sp.Close() }
}`;
  return runPowerShell(["-Command", ps], timeoutMs);
}

function enqueueSerial(task, options) {
  return serialQueue(() => {
    const blocked = typeof powerShellHosts !== "undefined" && powerShellHosts.find((host) => host.blockedReason());
    if (blocked) throw Object.assign(new Error(blocked.blockedReason()), { code: "POWERSHELL_CLEANUP_FAILED" });
    return task();
  }, options);
}

function enqueueAt(portName, commands, timeoutMs = 60000) {
  return enqueueSerial(() => runAtCommands(portName, commands, timeoutMs));
}

function parseSmsStorage(text) {
  const matches = [...String(text || "").matchAll(/\+CPMS:\s*(?:"[^"]+"\s*,\s*)?(\d+)\s*,\s*(\d+)/gi)];
  const values = matches.map((match) => ({ used: Number(match[1]), total: Number(match[2]) })).filter((item) => item.total > 0 && item.used >= 0 && item.used <= item.total);
  if (!values.length) return null;
  const storage = values[values.length - 1];
  return { ...storage, full: storage.used >= storage.total, percent: Math.round((storage.used / storage.total) * 100) };
}

function parseSmsListResult(result) {
  const response = extractAtResponse(result, 'AT+CMGL="ALL"');
  // SMS bodies can contain literal ERROR/OK lines. Check the terminal response, not body text.
  const ok = Boolean(result?.ok && /(?:^|\n)OK\s*$/i.test(response));
  return {...result, ok, storage: parseSmsStorage(result?.stdout), ...(ok ? {} : {code: "SMS_READ_INCOMPLETE", error: "The module did not return a complete successful SMS list. Previous messages were kept."})};
}

function normalizeNetworkTrafficResult(result) {
  if (!result?.ok) return result;
  const invalid = () => ({ ...result, ok: false, stdout: "", stderr: "Windows network inventory returned invalid data." });
  try {
    const parsed = JSON.parse(result.stdout);
    const items = Array.isArray(parsed) ? parsed : [parsed];
    if (items.some(item => !item || typeof item !== "object" || Array.isArray(item))) return invalid();
    for (const item of items) {
      const validCounter = (value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value < 2 ** 50;
      // Raw performance counters are cumulative bytes, despite the Persec field names.
      const performance = item.performanceCounters;
      const usePerformance = performance?.name === item.description && performance?.unique === true
        && validCounter(performance.receivedBytes) && validCounter(performance.sentBytes);
      if (usePerformance) {
        item.receivedBytes = performance.receivedBytes;
        item.sentBytes = performance.sentBytes;
        item.statisticsReliable = true;
      }
      delete item.performanceCounters;
      const received = item.receivedBytes;
      const sent = item.sentBytes;
      const driverSentinel = (received === 4294967297 && sent === 0) || (sent === 4294967297 && received === 0);
      item.statisticsReliable = item.statisticsReliable !== false && validCounter(received) && validCounter(sent) && !driverSentinel;
      item.statisticsSource = item.statisticsReliable ? (usePerformance ? "windows-performance" : "adapter") : "unavailable";
      item.sampledAt = Number.isSafeInteger(item.sampledAt) && item.sampledAt > 0 && item.sampledAt <= Date.now() ? item.sampledAt : Date.now();
      if (!item.statisticsReliable) {
        item.receivedBytes = 0;
        item.sentBytes = 0;
      }
    }
    return { ...result, stdout: JSON.stringify(Array.isArray(parsed) ? items : items[0]) };
  } catch {
    return invalid();
  }
}

const MAX_BODY_BYTES = 20 * 1024;

class RequestError extends Error {
  constructor(statusCode, code, message, closeConnection = false) {
    super(message);
    this.name = "RequestError";
    this.statusCode = statusCode;
    this.code = code;
    this.closeConnection = closeConnection;
  }
}

function diagnosticCode(error) {
  const code = error?.code || error?.name || "UNEXPECTED_ERROR";
  return /^[A-Za-z0-9_]{1,64}$/.test(code) ? code : "UNEXPECTED_ERROR";
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let chunks = [], bytes = 0, settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(Buffer.concat(chunks, bytes).toString("utf8"));
      chunks = [];
    };
    const onData = (chunk) => {
      if (settled) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > MAX_BODY_BYTES) {
        finish(new RequestError(413, "BODY_TOO_LARGE", "JSON request body exceeds 20 KiB.", true));
        return;
      }
      chunks.push(buffer);
    };
    const cleanup = () => {
      req.off("data", onData);
      req.off("end", onEnd);
      req.off("aborted", onAborted);
      req.off("error", onError);
      req.off("close", onClose);
    };
    const onEnd = () => { finish(); cleanup(); };
    const onAborted = () => finish(new RequestError(400, "REQUEST_ABORTED", "Request body was interrupted.", true));
    const onError = () => finish(new RequestError(400, "REQUEST_STREAM_ERROR", "Could not read the request body.", true));
    const onClose = () => { if (!settled) onAborted(); cleanup(); };
    // After an abort, keep the error listener until close to consume ECONNRESET.
    req.on("data", onData);
    req.once("end", onEnd);
    req.once("aborted", onAborted);
    req.on("error", onError);
    req.once("close", onClose);
  });
}

async function readJsonBody(req) {
  const raw = await readBody(req);
  let body;
  try { body = JSON.parse(raw.trim() || "{}"); }
  catch { throw new RequestError(400, "INVALID_JSON", "Request body must be valid JSON."); }
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new RequestError(400, "INVALID_JSON_OBJECT", "Request body must be a JSON object.");
  }
  return body;
}

function handleRequestError(req, res, error) {
  if (error?.code === "EUICC_INVENTORY_CHANGED") error = new RequestError(409, error.code, error.message);
  if (["SERIAL_QUEUE_TIMEOUT", "SERIAL_QUEUE_FULL", "POWERSHELL_CLEANUP_FAILED"].includes(error?.code)) error = new RequestError(503, error.code, error.message);
  const expected = error instanceof RequestError;
  if (!expected) console.error("API_ERROR", diagnosticCode(error));
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) { res.destroy(); return; }
  if (expected && error.closeConnection) res.setHeader("connection", "close");
  sendJson(res, expected ? error.statusCode : 500, {
    ok: false,
    code: expected ? error.code : "INTERNAL_ERROR",
    error: expected ? error.message : "The local operation failed. Check the local diagnostic log.",
  });
}

// Each endpoint has one named handler; method restrictions stay beside the route.

async function apiRoutePairing(req, res, url) {
  const access = consoleAddresses();
  if (!access.pairingAvailable) {
    sendJson(res, 409, { ok: false, code: access.pairingReason, error: access.pairingReason === "LOCAL_ONLY"
      ? "This service is available only on this Windows computer. Open the desktop app for LAN pairing."
      : "No suitable LAN address is available. Connect Windows and the phone or tablet to the same trusted Wi-Fi or wired LAN." });
    return;
  }
  if (!consoleToken) {
    sendJson(res, 409, { ok: false, error: "Pairing requires CONSOLE_TOKEN. The Windows desktop app configures it automatically." });
    return;
  }
  const baseUrl = access.primaryUrl;
  const deepLink = buildPairingDeepLink(baseUrl, consoleToken);
  const qrDataUrl = await QRCode.toDataURL(deepLink, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 360,
    color: { dark: "#111114", light: "#FFFFFF" },
  });
  sendJson(res, 200, {
    ok: true,
    name: pairingServiceName(),
    url: baseUrl,
    token: consoleToken,
    deepLink,
    qrDataUrl,
  });
  return;
}

async function apiRouteStockModuleProbe(req, res, url) {
  const result = await enqueueSerial(() => originalUsb.inspect());
  sendJson(res, 200, result);
  return;
}

async function apiRouteStockModuleConvert(req, res, url) {
  if (featureLocked(res, "ALLOW_STOCK_BOOTSTRAP", "Original-module conversion is locked. Start the dedicated original-module setup launcher first.")) return;
  const body = await readJsonBody(req);
  if (String(body.confirm || "").toUpperCase() !== "CONVERT") {
    sendJson(res, 400, { ok: false, error: "Confirm CONVERT before changing the USB identity." });
    return;
  }
  let baselineFile = null;
  const result = await enqueueSerial(() => originalUsb.convert({
    onBaseline: (snapshot) => {
      baselineFile = saveStockBaseline(snapshot);
    },
  }));
  sendJson(res, 200, { ...result, baselineFile });
  return;
}

async function apiRouteStockModuleUsbnet(req, res, url) {
  if (featureLocked(res, "ALLOW_STOCK_BOOTSTRAP", "Original-module setup is locked. Start the dedicated original-module setup launcher first.")) return;
  const body = await readJsonBody(req);
  if (String(body.confirm || "").toUpperCase() !== "USBNET") {
    sendJson(res, 400, { ok: false, error: "Confirm USBNET before changing the USB networking mode." });
    return;
  }
  const portName = portArg(url);
  // One serial session: a status poll landing between the write and the reboot would
  // otherwise observe (or disturb) a configuration that is still being applied.
  const outcome = await enqueueSerial(async () => {
    const busy = await checkCallIdle(portName);
    if (busy) return { status: 409, body: busy };
    const baseline = await runAtCommands(portName, ["AT+QCFG=\"usbcfg\"", "AT+QCFG=\"usbnet\""], 30000);
    if (!baseline.ok || !isTargetUsbConfig(baseline.stdout)) {
      return { status: 409, body: { ok: false, error: "The AT port did not report target USB identity 2C7C:0125. Reconnect the converted module and run Find AT first.", baseline } };
    }
    const write = await runAtCommands(portName, ["AT+QCFG=\"usbnet\",1"], 30000);
    if (!write.ok || !/(^|\r?\n)OK(\r?\n|$)/i.test(write.stdout)) {
      return { status: 502, body: { ok: false, error: "The module rejected usbnet=1. No reboot command was sent.", write } };
    }
    await runAtCommands(portName, ["AT+CFUN=1,1"], 15000);
    return { status: 200, body: { ok: true, baseline, write, message: "usbnet=1 was accepted and a modem restart was requested. Reconnect after the module finishes restarting." } };
  });
  sendJson(res, outcome.status, outcome.body);
  return;
}

async function apiRoutePorts(req, res, url) {
  const result = await runPowerShell(["-Command", "[System.IO.Ports.SerialPort]::GetPortNames() | Sort-Object"]);
  sendJson(res, 200, result);
  return;
}

async function apiRouteDeviceCheck(req, res, url) {
  const result = await runPowerShell(["-File", script("read-only-device-check.ps1")], 45000);
  sendJson(res, 200, result);
  return;
}

async function apiRouteFindAt(req, res, url) {
  const result = await enqueueSerial(() => runPowerShell(["-File", script("find-at-port.ps1")], 30000));
  const found = String(result.stdout || "").match(/AT_PORT=(COM\d+)/i);
  const snapshot = [...String(result.stdout || "").matchAll(/^PORT_SNAPSHOT=((?:COM\d+(?:,COM\d+)*)?)\r?$/gim)].pop();
  detectedAtPort = found ? found[1].toUpperCase() : "";
  invalidateEuiccInventory();
  void invalidateDefaultRoute();
  sendJson(res, 200, { ...result, port: detectedAtPort || null,
    ports: snapshot ? snapshot[1].split(",").filter(Boolean) : undefined,
    usbDetected: /^MODEM_USB_PRESENT=1\s*$/m.test(result.stdout || "") });
  return;
}

async function apiRouteBaseline(req, res, url) {
  const result = await enqueueSerial(() => runPowerShell(["-File", script("at-baseline.ps1"), "-PortName", portArg(url)], 60000));
  sendJson(res, 200, result);
  return;
}

async function apiRouteModuleStatus(req, res, url) {
  const startup = url.searchParams.get("startup") === "1";
  const brief = url.searchParams.get("brief") === "1";
  // Keep the initial summary and final SIM fingerprint in one serial session.
  const commands = startup ? [
    "ATI", "AT+COPS?", "AT+CEREG?", "AT+CSQ", "AT+QTEMP", "AT+QNWINFO",
    "AT+CGPADDR=1", "AT+QCFG=\"usbnet\"", "AT+CPIN?", "AT+QCCID",
  ] : brief ? ["AT+CPIN?", "AT+COPS?", "AT+CEREG?", "AT+CSQ", "AT+QTEMP", "AT+QNWINFO", "AT+CGPADDR=1"] : [
    "ATI",
    "AT+CPIN?",
    "AT+CIMI",
    "AT+COPS?",
    "AT+CEREG?",
    "AT+CGREG?",
    "AT+CSQ",
    "AT+QTEMP",
    "AT+QNWINFO",
    "AT+QENG=\"servingcell\"",
    "AT+CGDCONT?",
    "AT+CGACT?",
    "AT+CGPADDR=1",
    "AT+QCFG=\"usbnet\"",
    "AT+QNETDEVSTATUS?",
  ];
  const result = await enqueueAt(portArg(url), commands, brief && !startup ? 30000 : 60000);
  sendJson(res, 200, { ...result, temperature: parseModuleTemperature(result.stdout), ...(startup ? {card: parseCardPresence(result)} : {}) });
  return;
}

async function apiRouteModuleTemperature(req, res, url) {
  const result = await enqueueAt(portArg(url), ["AT+QTEMP"], 15000);
  sendJson(res, 200, { ...result, temperature: parseModuleTemperature(result.stdout) });
  return;
}

async function apiRouteCardStatus(req, res, url) {
  const result = await enqueueAt(portArg(url), ["AT+CPIN?", "AT+QCCID"], 15000);
  sendJson(res, 200, parseCardPresence(result));
  return;
}

async function apiRouteCallStatus(req, res, url) {
  const portName = portArg(url);
  const brief = url.searchParams?.get("brief") === "1";
  const result = await enqueueAt(portName, brief ? ["AT+CLCC", "AT+CPAS"] : ["AT+CLCC", "AT+CPAS", "AT+CLIP?"], 30000);
  const snapshot = parseCallStatusResult(result);
  const clipMatch = String(result.stdout || "").match(/\+CLIP:\s*(\d+)/i);
  if (voiceRuntime.routeActive && snapshot.ok && !hasVoiceSession(snapshot) && snapshot.activity === 0) {
    enqueueVoice(async () => {
      if (!voiceRuntime.routeActive) return;
      // A new call may have arrived while another voice operation held the queue.
      const latest = parseCallStatusResult(await enqueueAt(portName, ["AT+CLCC", "AT+CPAS"], 20000));
      if (latest.ok && !hasVoiceSession(latest) && latest.activity === 0) await voiceRuntime.stopRoute();
    }).catch((error) => console.error("VOICE_ROUTE_STOP", error.message));
  }
  sendJson(res, 200, {
    ...snapshot,
    callerIdEnabled: clipMatch ? Number(clipMatch[1]) === 1 : null,
    voiceRouteActive: voiceRuntime.routeActive,
  });
  return;
}

async function apiRouteCallEndReason(req, res, url) {
  const result = await enqueueAt(portArg(url), ["AT+CEER", 'AT+QCFG="ims"', "AT+CEREG?", "AT+CREG?", "AT+CGDCONT?", "AT+CGACT?"], 45000);
  sendJson(res, 200, { ...redactModemIdentifiers(result), voiceNetwork: parseVoiceNetwork(result.stdout) });
  return;
}

async function apiRouteCallCapabilities(req, res, url) {
  const result = await enqueueAt(portArg(url), ["ATI", "AT+GMR", "AT+CGSN", "AT+CLIP?", "AT+QPCMV=?", "AT+QCFG=\"usbcfg\"", "AT+QCFG=\"usbnet\"", "AT+QCFG=\"ims\"", "AT+CEREG?", "AT+CREG?", "AT+CGDCONT?", "AT+CGACT?"], 60000);
  const pnp = await voicePnpStatus();
  const runtime = await enqueueVoice(() => voiceRuntime.status());
  const qpcmvAdvertised = /\+QPCMV:\s*\(/i.test(result.stdout || "");
  const qpcmvKnownBlocked = /QDC507GLEFM21/i.test(result.stdout || "");
  let imsBackupAvailable = false;
  try { imsBackupAvailable = Boolean(latestVoiceImsBackup(parseVoiceIdentity(result.stdout))); } catch {}
  sendJson(res, 200, {
    ...redactModemIdentifiers(result),
    callerIdSupported: /\+CLIP:/i.test(result.stdout || ""),
    callerIdEnabled: /\+CLIP:\s*[01]\b/i.test(result.stdout || "") ? /\+CLIP:\s*1\b/i.test(result.stdout || "") : null,
    qpcmvAdvertised,
    qpcmvKnownBlocked,
    standardUsbAudio: pnp.standardUsbAudio,
    voiceUsb: pnp,
    runtime,
    voiceSetupSupported: /QDC507GLEFM21/i.test(result.stdout || ""),
    voiceNetwork: parseVoiceNetwork(result.stdout),
    imsBackupAvailable,
  });
  return;
}

async function apiRouteVoiceRuntimeStatus(req, res, url) {
  const [runtime, pnp] = await Promise.all([enqueueVoice(() => voiceRuntime.status()), voicePnpStatus()]);
  sendJson(res, 200, { ok: true, runtime, voiceUsb: pnp });
  return;
}

async function apiRouteVoiceDownloadStatus(req, res, url) {
  sendJson(res, 200, { ok: true, ...voiceRuntime.downloadProgress });
  return;
}

async function apiRouteVoiceRuntimeDownload(req, res, url) {
  if (featureLocked(res, "ALLOW_VOICE_RUNTIME", "Voice runtime setup is disabled on this local server.")) return;
  const body = await readJsonBody(req);
  if (String(body.confirm || "").toUpperCase() !== "DOWNLOADVOICE") {
    sendJson(res, 400, { ok: false, error: "Confirm DOWNLOADVOICE before downloading the pinned voice runtime." });
    return;
  }
  try {
    const result = await enqueueVoice(() => voiceRuntime.download());
    sendJson(res, 200, result);
  } catch (error) {
    const code = /^VOICE_DOWNLOAD_(?:NETWORK|HTTP|INTEGRITY|STORAGE)$/.test(error.code) ? error.code : "VOICE_DOWNLOAD_STORAGE";
    sendJson(res, 502, { ok: false, code, error: code === "VOICE_DOWNLOAD_INTEGRITY"
      ? "Voice file verification failed. No module setting was changed."
      : code === "VOICE_DOWNLOAD_STORAGE" ? "Voice files could not be saved. Check free space and app permissions."
        : "Could not download voice files from GitHub. Check connectivity and retry; verified files are reused." });
  }
  return;
}

async function apiRouteCallImsEnable(req, res, url) {
  if (featureLocked(res, "ALLOW_VOICE_RUNTIME", "Voice setup is disabled on this local server.")) return;
  const body = await readJsonBody(req);
  if (String(body.confirm || "").toUpperCase() !== "ENABLEIMS") {
    sendJson(res, 400, { ok: false, error: "Confirm ENABLEIMS before changing persistent IMS configuration and restarting the module." });
    return;
  }
  const result = await enqueueSerial(async () => {
    const portName = portArg(url);
    const baseline = await runAtCommands(portName, ["ATI", "AT+CGSN", "AT+CLCC", "AT+CPAS", 'AT+QCFG="ims"'], 30000);
    const busy = callIdleFailure(parseCallStatusResult(baseline));
    if (busy) return busy;
    let identity;
    try { identity = parseVoiceIdentity(baseline.stdout); }
    catch { return { ok: false, code: "VOICE_SETUP_UNSUPPORTED", error: "IMS setup only supports verified QDC507GLEFM21 firmware." }; }
    const network = parseVoiceNetwork(baseline.stdout);
    if (!atAccepted(baseline) || network.imsMode === null) return { ok: false, error: "The module did not return a valid IMS baseline." };
    if (network.imsMode === 1) return { ok: true, alreadyEnabled: true, voiceNetwork: network };
    const directory = path.join(dataRoot, ".local", "voice-ims-backups");
    fs.mkdirSync(directory, { recursive: true });
    const filename = "ims-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
    fs.writeFileSync(path.join(directory, filename), JSON.stringify({ schemaVersion: 1, module: identity, imsMode: network.imsMode, restoreCommand: 'AT+QCFG="ims",' + network.imsMode }, null, 2), { flag: "wx" });
    const write = await runAtCommands(portName, ['AT+QCFG="ims",1'], 15000);
    if (!atAccepted(write)) return { ok: false, error: "The module rejected IMS enable. No reboot was requested.", backup: filename };
    const readback = await runAtCommands(portName, ['AT+QCFG="ims"'], 15000);
    if (!atAccepted(readback) || parseVoiceNetwork(readback.stdout).imsMode !== 1) return { ok: false, error: "IMS readback did not match. No reboot was requested.", backup: filename };
    const reboot = await runAtCommands(portName, ["AT+CFUN=1,1"], 15000);
    return { ok: true, backup: filename, rebootRequested: true, rebootAccepted: atAccepted(reboot), voiceNetwork: parseVoiceNetwork(readback.stdout) };
  });
  sendJson(res, result.ok ? 200 : ["CALL_ACTIVE", "CALL_STATUS_UNAVAILABLE"].includes(result.code) ? 409 : 502, result);
  return;
}

async function apiRouteCallImsRestore(req, res, url) {
  if (featureLocked(res, "ALLOW_VOICE_RUNTIME", "Voice setup is disabled on this local server.")) return;
  const body = await readJsonBody(req);
  if (String(body.confirm || "").toUpperCase() !== "RESTOREIMS") {
    sendJson(res, 400, { ok: false, error: "Confirm RESTOREIMS before restoring the matching module IMS backup and restarting." });
    return;
  }
  const result = await enqueueSerial(async () => {
    const portName = portArg(url);
    const baseline = await runAtCommands(portName, ["ATI", "AT+CGSN", "AT+CLCC", "AT+CPAS", 'AT+QCFG="ims"'], 30000);
    const busy = callIdleFailure(parseCallStatusResult(baseline));
    if (busy) return busy;
    let identity;
    try { identity = parseVoiceIdentity(baseline.stdout); }
    catch { return { ok: false, code: "VOICE_SETUP_UNSUPPORTED", error: "IMS restore only supports verified QDC507GLEFM21 firmware." }; }
    const matched = latestVoiceImsBackup(identity);
    if (!matched) return { ok: false, error: "No local IMS backup matches this module." };
    if (parseVoiceNetwork(baseline.stdout).imsMode === matched.backup.imsMode) return { ok: true, alreadyRestored: true };
    const write = await runAtCommands(portName, ['AT+QCFG="ims",' + matched.backup.imsMode], 15000);
    const readback = await runAtCommands(portName, ['AT+QCFG="ims"'], 15000);
    if (!atAccepted(write) || !atAccepted(readback) || parseVoiceNetwork(readback.stdout).imsMode !== matched.backup.imsMode) return { ok: false, error: "IMS restore was not verified. No reboot was requested." };
    const reboot = await runAtCommands(portName, ["AT+CFUN=1,1"], 15000);
    return { ok: true, backup: matched.filename, rebootRequested: true, rebootAccepted: atAccepted(reboot) };
  });
  sendJson(res, result.ok ? 200 : ["CALL_ACTIVE", "CALL_STATUS_UNAVAILABLE"].includes(result.code) ? 409 : 502, result);
  return;
}

async function apiRouteVoiceUsbEnable(req, res, url) {
  if (featureLocked(res, "ALLOW_VOICE_RUNTIME", "Voice USB setup is disabled on this local server.")) return;
  const body = await readJsonBody(req);
  if (String(body.confirm || "").toUpperCase() !== "VOICEUSB") {
    sendJson(res, 400, { ok: false, error: "Confirm VOICEUSB before persistent QADBKEY authorization and USB composition changes." });
    return;
  }
  const local = await voiceRuntime.localStatus();
  if (!local.downloaded) {
    sendJson(res, 409, { ok: false, error: "Download and verify the pinned voice runtime before changing the module.", runtime: local });
    return;
  }
  const portName = portArg(url);
  // Identity, QADBKEY, the protected write, the readback and the reboot form one
  // transaction: an interleaved status poll could read a half-applied composition.
  const outcome = await enqueueSerial(async () => {
    const baseline = await runAtCommands(portName, ["ATI", "AT+GMR", "AT+CGMM", "AT+CGSN", "AT+CLCC", "AT+CPAS", "AT+QCFG=\"usbcfg\""], 45000);
    const busy = callIdleFailure(parseCallStatusResult(baseline));
    if (busy) return { status: 409, body: busy };
    if (!baseline.ok) {
      return { status: 502, body: { ok: false, error: "Could not read the module identity and USB baseline.", baseline: redactModemIdentifiers(baseline) } };
    }
    let identity;
    let current;
    let target;
    try {
      identity = parseVoiceIdentity(baseline.stdout);
      current = parseUsbComposition(baseline.stdout);
      target = voiceUsbTarget(current);
    } catch (error) {
      return { status: 409, body: { ok: false, error: error.message } };
    }
    if (sameUsbComposition(current, target)) {
      return { status: 200, body: { ok: true, alreadyEnabled: true, message: "ADB and UAC flags are already enabled. Bind WinUSB only to the ADB MI_06 interface if Windows still cannot open ADB.", imeiSuffix: identity.imei.slice(-4) } };
    }

    const saved = saveVoiceUsbBackup("before-voice-usb-enable", identity, current);
    let authorization = { required: current.flags[5] === 0, accepted: current.flags[5] === 1 };
    if (current.flags[5] === 0) {
      const challengeResult = await runAtCommands(portName, ["AT+QADBKEY?"], 20000);
      let challenge;
      try { challenge = parseQadbChallenge(challengeResult.stdout); }
      catch (error) {
        return { status: 502, body: { ok: false, error: error.message, backup: voiceBackupSummary(saved), note: "No USBCFG write or reboot was attempted." } };
      }
      const password = legacyQadbPassword(challenge);
      const unlockedRaw = await runAtCommands(portName, ["AT+QADBKEY=\"" + password + "\""], 20000);
      const unlocked = redactAtResult(unlockedRaw, [challenge, password]);
      if (!atAccepted(unlockedRaw)) {
        return { status: 502, body: { ok: false, error: "The module rejected QADBKEY authorization.", authorization: unlocked, backup: voiceBackupSummary(saved), note: "No USBCFG write or reboot was attempted." } };
      }
      authorization = { required: true, accepted: true };
    }

    const write = await runAtCommands(portName, [usbCompositionCommand(target)], 30000);
    if (!atAccepted(write)) {
      return { status: 502, body: { ok: false, error: "The module rejected the protected ADB/UAC USB composition.", write, authorization, backup: voiceBackupSummary(saved), note: "QADBKEY authorization may remain persistent even though USB flags were not changed." } };
    }
    const readback = await runAtCommands(portName, ["AT+QCFG=\"usbcfg\""], 20000);
    let observed;
    try { observed = parseUsbComposition(readback.stdout); } catch {}
    if (!atAccepted(readback) || !sameUsbComposition(observed, target)) {
      return { status: 502, body: { ok: false, error: "USBCFG readback did not exactly match the protected target, so no reboot was sent.", write, readback, authorization, backup: voiceBackupSummary(saved) } };
    }
    const reboot = await runAtCommands(portName, ["AT+CFUN=1,1"], 15000);
    invalidateVoicePnp();
    return { status: 200, body: { ok: true, authorization, backup: voiceBackupSummary(saved), rebootRequested: true, rebootAccepted: atAccepted(reboot), message: "ADB and UAC were enabled with the existing VID/PID and all unrelated flags preserved. Reconnect the module after it restarts." } };
  });
  sendJson(res, outcome.status, outcome.body);
  return;
}

async function apiRouteVoiceUsbRestore(req, res, url) {
  if (featureLocked(res, "ALLOW_VOICE_RUNTIME", "Voice USB restore is disabled on this local server.")) return;
  const body = await readJsonBody(req);
  if (String(body.confirm || "").toUpperCase() !== "RESTOREVOICE") {
    sendJson(res, 400, { ok: false, error: "Confirm RESTOREVOICE before restoring the latest matching USB backup." });
    return;
  }
  const portName = portArg(url);
  // Baseline, the restore write, its readback and the reboot stay in one session.
  const outcome = await enqueueSerial(async () => {
    const baseline = await runAtCommands(portName, ["ATI", "AT+GMR", "AT+CGMM", "AT+CGSN", "AT+CLCC", "AT+CPAS", "AT+QCFG=\"usbcfg\""], 45000);
    const busy = callIdleFailure(parseCallStatusResult(baseline));
    if (busy) return { status: 409, body: busy };
    let identity;
    let current;
    try {
      identity = parseVoiceIdentity(baseline.stdout);
      current = parseUsbComposition(baseline.stdout);
    } catch (error) {
      return { status: 409, body: { ok: false, error: error.message } };
    }
    const matched = latestVoiceUsbBackup(identity, current);
    if (!matched) {
      return { status: 404, body: { ok: false, error: "No local USB backup matches this module IMEI and VID/PID." } };
    }
    const target = { vendorId: Number(matched.backup.usb.vendorId), productId: Number(matched.backup.usb.productId), flags: matched.backup.usb.flags.map(Number) };
    if (sameUsbComposition(current, target)) {
      return { status: 200, body: { ok: true, alreadyRestored: true, backup: voiceBackupSummary(matched) } };
    }
    const protective = saveVoiceUsbBackup("before-voice-usb-restore", identity, current);
    const write = await runAtCommands(portName, [usbCompositionCommand(target)], 30000);
    if (!atAccepted(write)) {
      return { status: 502, body: { ok: false, error: "The module rejected the saved USB composition.", write, backup: voiceBackupSummary(matched), protectiveBackup: voiceBackupSummary(protective) } };
    }
    const readback = await runAtCommands(portName, ["AT+QCFG=\"usbcfg\""], 20000);
    let observed;
    try { observed = parseUsbComposition(readback.stdout); } catch {}
    if (!atAccepted(readback) || !sameUsbComposition(observed, target)) {
      return { status: 502, body: { ok: false, error: "Restore readback did not exactly match the backup, so no reboot was sent.", readback, protectiveBackup: voiceBackupSummary(protective) } };
    }
    const reboot = await runAtCommands(portName, ["AT+CFUN=1,1"], 15000);
    invalidateVoicePnp();
    return { status: 200, body: { ok: true, backup: voiceBackupSummary(matched), protectiveBackup: voiceBackupSummary(protective), rebootRequested: true, rebootAccepted: atAccepted(reboot), message: "The saved USB composition was restored. QADBKEY authorization is persistent and may remain authorized." } };
  });
  sendJson(res, outcome.status, outcome.body);
  return;
}

async function apiRouteVoiceRuntimePrepare(req, res, url) {
  if (featureLocked(res, "ALLOW_VOICE_RUNTIME", "Voice runtime preparation is disabled on this local server.")) return;
  const body = await readJsonBody(req);
  if (String(body.confirm || "").toUpperCase() !== "PREPAREVOICE") {
    sendJson(res, 400, { ok: false, error: "Confirm PREPAREVOICE before loading the temporary QDC507 voice runtime." });
    return;
  }
  // Refresh the network snapshot on outgoing calls without adding work to
  // the one-second poll or delaying an incoming answer with optional queries.
  const commands = body.purpose === "dial"
    ? ["AT+GMR", 'AT+QCFG="ims"', "AT+CEREG?", "AT+CGDCONT?", "AT+CGACT?"] : ["AT+GMR"];
  const baseline = await enqueueAt(portArg(url), commands, 15000);
  const firmware = extractAtResponse(baseline, "AT+GMR");
  if (!atAccepted({ ok: baseline.ok, stdout: firmware }) || !/^\s*QDC507GLEFM21\s*$/m.test(firmware)) {
    sendJson(res, 409, { ok: false, error: "QDC507GLEFM21 firmware could not be verified. Voice preparation skipped." });
    return;
  }
  const result = await enqueueVoice(async () => {
    if (await voiceRuntime.canReusePrepared()) return { ok: true, prepared: true, reused: true };
    const pnp = await voicePnpStatus();
    if (!pnp.adbWinUsb) {
      return { ok: false, error: "Windows has not bound WinUSB to the QDC507 ADB MI_06 child interface. Do not replace the composite parent or any modem/network/audio interface.", voiceUsb: pnp };
    }
    return voiceRuntime.prepare();
  });
  const voiceNetwork = body.purpose === "dial" ? parseVoiceNetwork(baseline.stdout) : undefined;
  sendJson(res, result.ok ? 200 : 409, { ...result, voiceNetwork });
  return;
}

async function apiRouteVoiceRouteStart(req, res, url) {
  if (featureLocked(res, "ALLOW_VOICE_RUNTIME", "Voice audio routing is disabled on this local server.")) return;
  const body = await readJsonBody(req);
  if (String(body.confirm || "").toUpperCase() !== "AUDIO") {
    sendJson(res, 400, { ok: false, error: "Confirm AUDIO before opening the live call audio route." });
    return;
  }
  const portName = portArg(url);
  const baseline = parseCallStatusResult(await enqueueAt(portName, ["AT+GMR", "AT+CLCC"], 20000));
  if (!baseline.ok) {
    sendJson(res, 502, { ok: false, code: baseline.code, error: "Call status could not be verified. The voice route was not changed." });
    return;
  }
  if (!matchesVoiceSession(baseline, body)) {
    sendJson(res, 409, { ok: false, code: "VOICE_CALL_CHANGED", error: "The active voice call could not be confirmed." });
    return;
  }
  const firmware = extractAtResponse(baseline, "AT+GMR");
  if (!atAccepted({ ok: baseline.ok, stdout: firmware }) || !/^\s*QDC507GLEFM21\s*$/m.test(firmware)) {
    sendJson(res, 409, { ok: false, error: "The live module firmware is not the verified QDC507GLEFM21. The voice route was not changed." });
    return;
  }
  // ADB and audio capture verify the real interfaces without a slow full Windows inventory.
  const result = await enqueueVoice(async () => {
    const route = await voiceRuntime.startRoute();
    // Enabling the USB audio interface can re-enumerate the entire modem.
    // Never release a newly opened route to the UI on stale CLCC evidence.
    const verified = await verifyVoiceSession({port:portName, callId:body.callId, direction:body.direction}).catch(() => false);
    if (verified) return route;
    if (!route.reused) await voiceRuntime.stopRoute();
    return {ok:false, code:"VOICE_CALL_CHANGED", error:"Cannot confirm the same active call after USB audio startup."};
  });
  sendJson(res, result.ok ? 200 : 409, result);
  return;
}

function matchesVoiceSession(snapshot, {callId, direction}) {
  const live = snapshot.voiceCalls.filter(call => call.state !== "disconnected");
  return snapshot.ok && live.length === 1 && live[0].state === "active" &&
    live[0].id === callId && live[0].direction === direction;
}

// Used after USB re-enumeration and before Electron authorizes microphone access.
async function verifyVoiceSession({port, callId, direction}) {
  if (!voiceRuntime.routeActive || process.env.ALLOW_VOICE_RUNTIME !== "1" || !/^COM\d+$/i.test(port) ||
      !Number.isSafeInteger(callId) || !["incoming","outgoing"].includes(direction)) return false;
  const result = parseCallStatusResult(await enqueueAt(port, ["AT+CLCC", "AT+CPAS"], 6000));
  return voiceRuntime.routeActive && matchesVoiceSession(result, {callId, direction});
}

async function apiRouteVoiceRouteStop(req, res, url) {
  if (!voiceRuntime.routeActive) {
    sendJson(res, 200, { ok: true, active: false, alreadyStopped: true });
    return;
  }
  const result = await enqueueVoice(() => voiceRuntime.stopRoute());
  sendJson(res, 200, result);
  return;
}

async function apiRouteCallAction(req, res, url) {
  if (featureLocked(res, "ALLOW_CALL_ACTIONS", "Call controls are disabled on this local server.")) return;
  const body = await readJsonBody(req);
  const callAction = buildCallAction(body);
  if (!callAction) {
    sendJson(res, 400, { ok: false, error: "Invalid call action, number, DTMF digits, or confirmation." });
    return;
  }
  const portName = portArg(url);
  const outcome = await enqueueSerial(async () => {
    if (callAction.action === "dial") {
      const busy = await checkCallIdle(portName);
      if (busy) return { busy };
    }
    const result = await runAtCommands(portName, callAction.commands, 30000, body.expectedCard);
    if (callAction.action === "dial" && /^CARD_(?:CHANGED|UNVERIFIED)$/.test(result.stdout?.trim())) {
      return {busy:{ok:false, code:result.stdout.trim(), error:"The sending SIM could not be matched. No call was placed."}};
    }
    const accepted = atAccepted(result);
    if (accepted || callAction.action !== "dial") return { result, accepted };
    const diagnostic = await runAtCommands(portName, ["AT+CEER", 'AT+QCFG="ims"', "AT+CEREG?", "AT+CREG?", "AT+CGDCONT?", "AT+CGACT?"], 30000);
    return { result, accepted, voiceNetwork: parseVoiceNetwork(diagnostic.stdout) };
  }, {priority: 10, waitMs: 30000});
  if (outcome.busy) {
    sendJson(res, 409, outcome.busy);
    return;
  }
  const { result, accepted, voiceNetwork } = outcome;
  if (accepted && ["hangup", "reject"].includes(callAction.action) && voiceRuntime.routeActive) {
    enqueueVoice(() => voiceRuntime.stopRoute()).catch((error) => console.error("VOICE_ROUTE_STOP", error.message));
  }
  sendJson(res, accepted ? 200 : 502, { ...result, ok: accepted, action: callAction.action, postDial: callAction.postDial || "", ...(voiceNetwork ? { voiceNetwork } : {}) });
  return;
}

async function apiRouteDefaultRoute(req, res, url) {
  const value = await defaultRoutes();
  sendJson(res, value.ok ? 200 : 503, value);
  return;
}

async function apiRouteSmsWatch(req, res, url) {
  const port = portArg(url), body = await readJsonBody(req);
  if (port !== detectedAtPort || !/^[a-f0-9]{64}$/.test(body.signature || "") ||
      !["SM", "ME", "MT"].includes(body.store) || !fs.existsSync(smsExe)) {
    sendJson(res, 200, {ok:true, unavailable:true}); return;
  }
  const notice = await smsGate.watch(port);
  const match = /^(SM|ME|MT):([0-9]{1,5})$/.exec(notice.text);
  if (!match || res.destroyed) { if (!res.destroyed) sendJson(res, 200, {ok:true}); return; }
  if (match[1] !== body.store) { sendJson(res, 200, {ok:true, reconcile:true}); return; }
  const record = await enqueueSerial(() => startReader(smsExe, ["read", port, match[1], match[2], body.signature]).done, {priority:-1, waitMs:2000});
  sendJson(res, 200, record.ok ? {ok:true, index:match[2], record:record.text} : {ok:true, reconcile:true});
  return;
}

async function apiRouteSmsList(req, res, url) {
  const commands = [
    "AT+CMGF=1",
    "AT+CPMS=\"MT\",\"MT\",\"MT\"",
    "AT+CPMS?",
    "AT+CMGL=\"ALL\"",
  ];
  const result = parseSmsListResult(await enqueueAt(portArg(url), commands, 60000));
  result.store = /^\+CPMS:\s*"(MT|SM|ME)",/m.exec(extractAtResponse(result, "AT+CPMS?"))?.[1] || null;
  sendJson(res, result.ok ? 200 : 502, result);
  return;
}

async function apiRouteSmsDelete(req, res, url) {
  if (featureLocked(res, "ALLOW_SMS_DELETE", "SMS deletion is disabled on this local server.")) return;
  const body = await readJsonBody(req);
  const index = Number(body.index);
  if (!Number.isInteger(index) || index < 0 || index > 255 || String(body.confirm || "").toUpperCase() !== "DELETE") {
    sendJson(res, 400, { ok: false, error: "Choose one valid SMS and confirm DELETE." });
    return;
  }
  const portName = portArg(url);
  const baseline = await enqueueAt(portName, ["AT+CMGF=1", "AT+CMGR=" + index], 30000);
  if (!baseline.ok || !/\+CMGR:/i.test(baseline.stdout || "")) {
    sendJson(res, 409, { ok: false, error: "That SMS index is no longer present. Refresh the inbox before retrying.", baseline });
    return;
  }
  const result = await enqueueAt(portName, ["AT+CMGD=" + index], 30000);
  sendJson(res, atAccepted(result) ? 200 : 502, { ...result, ok: atAccepted(result), deletedIndex: index });
  return;
}

async function apiRouteSmsPurge(req, res, url) {
  if (featureLocked(res, "ALLOW_SMS_DELETE", "SMS deletion is disabled on this local server.")) return;
  const body = await readJsonBody(req);
  const keep = Number(body.keep);
  if (!Number.isInteger(keep) || keep < 1 || keep > 50 || String(body.confirm || "").toUpperCase() !== "PURGE") {
    sendJson(res, 400, { ok: false, error: "Choose how many newest messages to keep (1-50) and confirm PURGE." });
    return;
  }
  const portName = portArg(url);
  const readIndices = async () => {
    const listing = await enqueueAt(portName, ["AT+CMGF=1", 'AT+CMGL="ALL"'], 60000);
    const response = extractAtResponse(listing, 'AT+CMGL="ALL"');
    // A body line can contain the word OK; only the terminal response counts.
    const complete = Boolean(listing.ok && /(?:^|\n)OK\s*$/i.test(response));
    const indices = [...response.matchAll(/^\+CMGL:\s*(\d+)\s*,/gm)]
      .map((match) => Number(match[1]))
      .filter((value) => Number.isInteger(value) && value >= 0 && value <= 255);
    return { complete, indices: [...new Set(indices)].sort((a, b) => a - b) };
  };
  const before = await readIndices();
  if (!before.complete) {
    // Deleting from an incomplete listing could remove the wrong messages.
    sendJson(res, 502, { ok: false, error: "The module did not return a complete SMS list. Nothing was deleted." });
    return;
  }
  const remove = before.indices.slice(0, Math.max(0, before.indices.length - keep));
  if (!remove.length) {
    sendJson(res, 200, { ok: true, purged: 0, kept: before.indices.length, total: before.indices.length });
    return;
  }
  const purge = await enqueueAt(portName, ["AT+CMGF=1", ...remove.map((value) => "AT+CMGD=" + value)], 30000 + remove.length * 2000);
  const after = await readIndices();
  // Report what the module actually holds now instead of counting OK replies.
  const kept = after.complete ? after.indices.length : null;
  const purged = kept === null ? null : before.indices.length - kept;
  const ok = Boolean(purge.ok) && after.complete;
  sendJson(res, ok ? 200 : 502, { ok, purged, kept, total: before.indices.length, requested: remove.length,
    ...(ok ? {} : { error: after.complete ? "The module rejected part of the purge." : "The purge ran but the module did not return a readable list afterwards." }) });
  return;
}

async function apiRouteSmsSend(req, res, url) {
  if (featureLocked(res, "ALLOW_SMS_SEND", "SMS sending is disabled. Start the dedicated local SMS launcher first.")) return;
  const body = await readJsonBody(req);
  const number = smsRecipient(body.number);
  const message = smsText(body.message);
  if (!number || !message || String(body.confirm || "").toUpperCase() !== "SEND") {
    sendJson(res, 400, { ok: false, error: "Use an international number such as +447700900123, enter a message, and confirm SEND." });
    return;
  }
  const result = await sendSms(portArg(url), number, message, body.expectedCard);
  sendJson(res, result.ok ? 200 : result.code ? 409 : 502, result);
  return;
}

async function apiRouteUssd(req, res, url) {
  if (featureLocked(res, "ALLOW_USSD", "USSD is disabled.")) return;
  const body = await readJsonBody(req);
  const code = ussdCode(body.code);
  if (!code || String(body.confirm || "").toUpperCase() !== "USSD") {
    sendJson(res, 400, { ok: false, error: "Enter a USSD code such as *100# and confirm USSD." });
    return;
  }
  const result = await sendUssd(portArg(url), code);
  sendJson(res, result.ok ? 200 : 502, result);
  return;
}

async function apiRouteUsbnetMode(req, res, url) {
  if (featureLocked(res, "ALLOW_USB_MODE", "USB mode switching is disabled.")) return;
  const body = await readJsonBody(req);
  const mode = Number(body.mode);
  const expected = mode === 0 ? "USBNET0" : mode === 1 ? "USBNET1" : "";
  if (!expected || String(body.confirm || "").toUpperCase() !== expected) {
    sendJson(res, 400, { ok: false, error: "Only usbnet modes 0 and 1 are exposed. Confirm the selected mode." });
    return;
  }
  const portName = portArg(url);
  const outcome = await enqueueSerial(async () => {
    const busy = await checkCallIdle(portName);
    if (busy) return { status: 409, body: busy };
    const baseline = await runAtCommands(portName, ["AT+QCFG=\"usbcfg\"", "AT+QCFG=\"usbnet\""], 30000);
    if (!baseline.ok || !isTargetUsbConfig(baseline.stdout)) {
      return { status: 409, body: { ok: false, error: "The connected module is not the verified 2C7C:0125 target. No write was made.", baseline } };
    }
    const write = await runAtCommands(portName, ["AT+QCFG=\"usbnet\"," + mode], 30000);
    if (!write.ok || !/(^|\r?\n)OK(\r?\n|$)/i.test(write.stdout)) {
      return { status: 502, body: { ok: false, error: "The module rejected the requested USB mode. No reboot command was sent.", write } };
    }
    const reboot = await runAtCommands(portName, ["AT+CFUN=1,1"], 15000);
    return { status: 200, body: { ok: true, baseline, write, reboot, message: "USB mode accepted. The module is restarting and will reconnect shortly." } };
  });
  sendJson(res, outcome.status, outcome.body);
  return;
}

async function apiRouteWindowsNetwork(req, res, url) {
  // Get-NetIPConfiguration costs about 300 ms even warm; the three targeted queries below
  // answer in 15-40 ms each and carry the same fields this page prints.
  const ps = `
$pattern = 'Quectel|手机网络|Mobile Broadband|WWAN|Cellular'
$adapters = @(Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object {
  $_.InterfaceDescription -match $pattern -or $_.Name -match $pattern
})
$adapters | Select-Object Name,Status,LinkSpeed,MacAddress,InterfaceDescription | Format-Table -AutoSize | Out-String
foreach ($adapter in $adapters) {
  $address = Get-NetIPAddress -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1
  $route = Get-NetRoute -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
    Sort-Object RouteMetric | Select-Object -First 1
  $dns = Get-DnsClientServerAddress -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue
  [pscustomobject]@{
    InterfaceAlias = $adapter.Name
    IPv4Address = if ($address) { "$($address.IPAddress)/$($address.PrefixLength)" } else { '' }
    IPv4DefaultGateway = if ($route) { [string]$route.NextHop } else { '' }
    DnsServer = if ($dns) { ($dns.ServerAddresses -join ', ') } else { '' }
  } | Format-List | Out-String
}
`;
  const result = await runPowerShell(["-Command", ps]);
  sendJson(res, 200, result);
  return;
}

async function apiRouteNetworkTraffic(req, res, url) {
  const ps = `
# pnputil needs ~11 s on this machine and Win32_PnPSignedDriver ~2.4 s, both paid on every
# full read. Detect the interface through .NET (about 55 ms) and only look up the driver
# when the adapter is actually present.
$targetPresent = [bool]([System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
  Where-Object { $_.Description -eq 'Quectel ECM Adapter' })
$driver = $null
if ($targetPresent) {
  $driver = Get-CimInstance Win32_PnPSignedDriver -ErrorAction SilentlyContinue | Where-Object {
    $_.DeviceID -like 'USB\\VID_2C7C&PID_0125&MI_04*'
  } | Sort-Object DriverDate -Descending | Select-Object -First 1
}
$driverVersion = $null
if ($driver -and $driver.DriverVersion) {
  try { $driverVersion = [version]$driver.DriverVersion } catch { $driverVersion = $null }
}
$driverReady = [bool]($targetPresent -and $driver -and $driver.DeviceName -eq 'Quectel ECM Adapter' -and $driverVersion -and $driverVersion -ge [version]'19.0.33.201')
$items = @()
$adapters = @(Get-NetAdapter -IncludeHidden -ErrorAction SilentlyContinue | Where-Object {
  $_.InterfaceDescription -match 'Quectel|Mobile Broadband|WWAN|Cellular|Remote NDIS|USB Ethernet' -and
  $_.InterfaceDescription -notmatch 'WFP Native MAC Layer' -and
  [string]$_.Status -notmatch '^Not ?Present$'
})
$performance = @()
if ($adapters.Count -gt 0) {
  $performanceFilter = "Name LIKE '%Quectel%' OR Name LIKE '%Mobile Broadband%' OR Name LIKE '%WWAN%' OR Name LIKE '%Cellular%' OR Name LIKE '%Remote NDIS%' OR Name LIKE '%USB Ethernet%'"
  $performance = @(Get-CimInstance Win32_PerfRawData_Tcpip_NetworkInterface -Filter $performanceFilter -Property Name,BytesReceivedPersec,BytesSentPersec -ErrorAction SilentlyContinue)
}
$performanceSampledAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
if (-not $targetPresent) {
  $adapters = @($adapters | Where-Object { $_.InterfaceDescription -ne 'Quectel ECM Adapter' })
}
foreach ($adapter in $adapters) {
  $stats = Get-NetAdapterStatistics -Name $adapter.Name -ErrorAction SilentlyContinue
  $statsSampledAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $receivedRaw = if ($stats) { [uint64]$stats.ReceivedBytes } else { [uint64]0 }
  $sentRaw = if ($stats) { [uint64]$stats.SentBytes } else { [uint64]0 }
  $statisticsReliable = [bool]($stats -and $receivedRaw -lt [uint64]1PB -and $sentRaw -lt [uint64]1PB)
  $receivedBytes = if ($statisticsReliable) { [int64]$receivedRaw } else { [int64]0 }
  $sentBytes = if ($statisticsReliable) { [int64]$sentRaw } else { [int64]0 }
  $matchingPerformance = @($performance | Where-Object { $_.Name -ceq $adapter.InterfaceDescription })
  $matchingAdapters = @($adapters | Where-Object { $_.InterfaceDescription -ceq $adapter.InterfaceDescription })
  $performanceCounters = $null
  if ($matchingPerformance.Count -eq 1 -and $matchingAdapters.Count -eq 1) {
    $performanceCounters = [pscustomobject]@{
      name = [string]$matchingPerformance[0].Name
      unique = $true
      receivedBytes = $matchingPerformance[0].BytesReceivedPersec
      sentBytes = $matchingPerformance[0].BytesSentPersec
    }
  }
  $ipAddress = Get-NetIPAddress -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
    $_.IPAddress -notlike '169.254.*'
  } | Select-Object -First 1
  $defaultRoute = Get-NetRoute -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1
  $ipInterface = Get-NetIPInterface -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue
  $items += [pscustomobject]@{
    name = $adapter.Name
    interfaceId = [string]$adapter.InterfaceGuid
    description = $adapter.InterfaceDescription
    interfaceIndex = $adapter.ifIndex
    status = [string]$adapter.Status
    mediaState = [string]$adapter.MediaConnectionState
    linkSpeed = [string]$adapter.LinkSpeed
    receivedBytes = $receivedBytes
    sentBytes = $sentBytes
    statisticsReliable = $statisticsReliable
    performanceCounters = $performanceCounters
    sampledAt = if ($performanceCounters) { $performanceSampledAt } else { $statsSampledAt }
    ipv4 = [string]$ipAddress.IPAddress
    gateway = [string]$defaultRoute.NextHop
    dhcp = [string]($ipInterface.Dhcp)
    driverName = if ($driver) { [string]$driver.DeviceName } else { '' }
    driverVersion = if ($driver) { [string]$driver.DriverVersion } else { '' }
    driverDate = if ($driver) { [string]$driver.DriverDate } else { '' }
    driverInf = if ($driver) { [string]$driver.InfName } else { '' }
    driverSigned = if ($driver) { [bool]$driver.IsSigned } else { $false }
    driverTargetPresent = $targetPresent
    driverReady = $driverReady
  }
}
if ($targetPresent -and $items.Count -eq 0) {
  $items += [pscustomobject]@{
    name = 'Quectel ECM interface'
    description = if ($driver) { [string]$driver.DeviceName } else { 'Quectel ECM interface' }
    status = 'Present'
    mediaState = ''
    linkSpeed = ''
    receivedBytes = 0
    sentBytes = 0
    statisticsReliable = $false
    ipv4 = ''
    gateway = ''
    dhcp = ''
    driverName = if ($driver) { [string]$driver.DeviceName } else { '' }
    driverVersion = if ($driver) { [string]$driver.DriverVersion } else { '' }
    driverDate = if ($driver) { [string]$driver.DriverDate } else { '' }
    driverInf = if ($driver) { [string]$driver.InfName } else { '' }
    driverSigned = if ($driver) { [bool]$driver.IsSigned } else { $false }
    driverTargetPresent = $true
    driverReady = $driverReady
  }
}
ConvertTo-Json -InputObject @($items) -Depth 4 -Compress
`;
  if (!networkSampler) networkSampler = createNetworkSampler({
    readFull: () => runPowerShell(["-Command", ps]),
    readFast: () => runPowerShell(["-File", script("network-counters.ps1")], 15000),
  });
  const result = normalizeNetworkTrafficResult(await networkSampler.sample({refreshDetails: url.searchParams.get("details") === "1"}));
  sendJson(res, 200, result);
  return;
}

async function apiRouteEcmDriverInstall(req, res, url) {
  if (featureLocked(res, "ALLOW_DRIVER_INSTALL", "ECM driver installation is available only in the Windows desktop app.")) return;
  const body = await readJsonBody(req);
  if (String(body.confirm || "").toUpperCase() !== "ECMDRIVER") {
    sendJson(res, 400, { ok: false, error: "Confirm ECMDRIVER before installing a Windows driver." });
    return;
  }
  if (driverInstallRunning) {
    sendJson(res, 409, { ok: false, error: "An ECM driver operation is already running." });
    return;
  }

  driverInstallRunning = true;
  try {
    const result = await runPowerShell(["-File", script("install-quectel-ecm-driver.ps1")], 600000);
    let detail = null;
    try { detail = JSON.parse(String(result.stdout || "").trim()); } catch {}
    const response = detail ? { ...result, detail } : result;
    sendJson(res, result.ok && detail?.ok ? 200 : 502, response);
  } finally {
    driverInstallRunning = false;
    networkSampler?.invalidate();
    invalidateVoicePnp();
  }
  return;
}

async function apiRouteAt(req, res, url) {
  const body = await readJsonBody(req);
  const command = body.command;
  if (!isSafeAt(command)) {
    sendJson(res, 400, {
      ok: false,
      code: null,
      stdout: "",
      stderr: "Blocked by safe AT guard. Set ALLOW_DANGEROUS_AT=1 on the server to allow risky write commands.",
    });
    return;
  }
  const result = await enqueueAt(portArg(url), [command.trim()], 30000);
  const accepted = atAccepted(result);
  sendJson(res, accepted ? 200 : 502, { ...result, ok: accepted, ...(accepted ? {} : { error: "The modem did not return a successful final OK response." }) });
  return;
}

async function apiRouteEuiccInventory(req, res, url) {
  const lpac = findLpac();
  if (!lpac) {
    sendJson(res, 200, { ok: false, eids: [], count: 0, error: "lpac.exe not found" });
    return;
  }
  const result = await discoverEuiccInventory(lpac, portArg(url), { force: url.searchParams.get("refresh") === "1" });
  sendJson(res, 200, result);
  return;
}

async function apiRouteEuiccLabel(req, res, url) {
  const body = await readJsonBody(req);
  const eid = String(body.eid || "");
  const label = euiccLabel(body.label);
  if (!isEid(eid) || label === null) {
    sendJson(res, 400, { ok: false, error: "Invalid EID or label." });
    return;
  }
  const state = readEuiccState();
  if (label) state.labels[eid] = label;
  else delete state.labels[eid];
  writeEuiccState(state);
  invalidateEuiccInventory();
  sendJson(res, 200, { ok: true, eid, label });
  return;
}

async function apiRouteEuiccAid(req, res, url) {
  const body = await readJsonBody(req);
  const aid = normalizeIsdrAid(body.aid);
  if (!aid || String(body.confirm || "").toUpperCase() !== "ADD") {
    sendJson(res, 400, { ok: false, error: "Enter a valid ISD-R AID and confirm ADD." });
    return;
  }
  const lpac = findLpac();
  if (!lpac) {
    sendJson(res, 200, { ok: false, error: "lpac.exe not found" });
    return;
  }
  const chipResult = await runLpac(lpac, portArg(url), ["chip", "info"], 30000, { aid });
  const chip = chipResult.ok ? parseLpacData(chipResult.stdout) : null;
  if (!chip || !isEid(chip.eidValue)) {
    sendJson(res, 422, { ok: false, error: "This AID did not return a valid EID." });
    return;
  }
  const state = readEuiccState();
  state.aids[chip.eidValue] = aid;
  writeEuiccState(state);
  invalidateEuiccInventory();
  sendJson(res, 200, { ok: true, eid: chip.eidValue, aid });
  return;
}

async function apiRouteLpacChip(req, res, url) {
  const lpac = findLpac();
  if (!lpac) {
    sendJson(res, 200, { ok: false, code: null, stdout: "", stderr: "lpac.exe not found" });
    return;
  }
  const aid = requestedAid(url);
  if (!aid) { sendJson(res, 400, { ok: false, error: "Invalid ISD-R AID." }); return; }
  const result = await runLpac(lpac, portArg(url), ["chip", "info"], 60000, { aid });
  sendJson(res, 200, result);
  return;
}

async function apiRouteLpacDiscovery(req, res, url) {
  const lpac = findLpac();
  if (!lpac) {
    sendJson(res, 200, { ok: false, code: null, stdout: "", stderr: "lpac.exe not found" });
    return;
  }
  const aid = requestedAid(url);
  if (!aid) { sendJson(res, 400, { ok: false, error: "Invalid ISD-R AID." }); return; }
  const result = await runLpac(lpac, portArg(url), ["profile", "discovery"], 180000, { aid });
  sendJson(res, 200, result);
  return;
}

async function apiRouteLpacProfiles(req, res, url) {
  const lpac = findLpac();
  if (!lpac) {
    sendJson(res, 200, { ok: false, code: null, stdout: "", stderr: "lpac.exe not found" });
    return;
  }
  const aid = requestedAid(url);
  if (!aid) { sendJson(res, 400, { ok: false, error: "Invalid ISD-R AID." }); return; }
  const result = await runLpac(lpac, portArg(url), ["profile", "list"], 60000, { aid });
  sendJson(res, 200, result);
  return;
}

async function apiRouteLpacProfileAction(req, res, url) {
  if (process.env.ALLOW_PROFILE_ACTIONS !== "1") {
    sendJson(res, 403, {
      ok: false,
      error: "Profile writes are disabled. Set ALLOW_PROFILE_ACTIONS=1 on the local server first.",
    });
    return;
  }

  const body = await readJsonBody(req);
  const action = String(body.action || "").toLowerCase();
  const aid = requestedAid(url, body);
  const id = profileId(body.id);
  const confirm = String(body.confirm || "").toUpperCase();
  if (!aid || !["enable", "disable", "delete"].includes(action) || !id || !["ENABLE", "DISABLE", "DELETE"].includes(confirm) || confirm !== action.toUpperCase()) {
    sendJson(res, 400, { ok: false, error: "Invalid profile action or confirmation." });
    return;
  }

  const lpac = findLpac();
  if (!lpac) {
    sendJson(res, 200, { ok: false, code: null, stdout: "", stderr: "lpac.exe not found" });
    return;
  }

  if (action === "delete" && process.env.ALLOW_PROFILE_DELETE !== "1") {
    sendJson(res, 403, { ok: false, error: "Profile deletion is disabled." });
    return;
  }
  const args = action === "delete" ? ["profile", "delete", id] : ["profile", action, id, "1"];
  const result = await runLpacWrite(lpac, portArg(url), args, 90000, aid, body.expectedEid);
  const verification = action === "enable" && result.ok ? await verifyProfileActivation(portArg(url), id) : null;
  sendJson(res, result.ok ? 200 : 502, { ...result, verification });
  return;
}

async function apiRouteLpacProfileNickname(req, res, url) {
  if (featureLocked(res, "ALLOW_PROFILE_NICKNAME", "Profile nickname changes are disabled. Start eSIM management first.")) return;
  const body = await readJsonBody(req);
  const aid = requestedAid(url, body);
  const id = profileId(body.id);
  const nickname = profileNickname(body.nickname);
  if (!aid || !id || !nickname || String(body.confirm || "").toUpperCase() !== "RENAME") {
    sendJson(res, 400, { ok: false, error: "Enter a profile nickname and confirm RENAME." });
    return;
  }
  const lpac = findLpac();
  if (!lpac) {
    sendJson(res, 200, { ok: false, code: null, stdout: "", stderr: "lpac.exe not found" });
    return;
  }
  const result = await runLpacWrite(lpac, portArg(url), ["profile", "nickname", id, nickname], 90000, aid, body.expectedEid);
  sendJson(res, result.ok ? 200 : 502, result);
  return;
}

async function apiRouteLpacNotifications(req, res, url) {
  const lpac = findLpac();
  if (!lpac) {
    sendJson(res, 200, { ok: false, code: null, stdout: "", stderr: "lpac.exe not found" });
    return;
  }
  const aid = requestedAid(url);
  if (!aid) { sendJson(res, 400, { ok: false, error: "Invalid ISD-R AID." }); return; }
  const result = await runLpac(lpac, portArg(url), ["notification", "list"], 60000, { aid });
  sendJson(res, 200, result);
  return;
}

async function apiRouteLpacNotificationsProcess(req, res, url) {
  if (featureLocked(res, "ALLOW_PROFILE_NOTIFICATIONS", "Notification processing is disabled. Start eSIM management first.")) return;
  const body = await readJsonBody(req);
  const aid = requestedAid(url, body);
  if (!aid || String(body.confirm || "").toUpperCase() !== "PROCESS") {
    sendJson(res, 400, { ok: false, error: "Confirm PROCESS before sending profile notifications." });
    return;
  }
  const lpac = findLpac();
  if (!lpac) {
    sendJson(res, 200, { ok: false, code: null, stdout: "", stderr: "lpac.exe not found" });
    return;
  }
  const result = await runLpacWrite(lpac, portArg(url), ["notification", "process", "-a", "-r"], 180000, aid, body.expectedEid);
  sendJson(res, result.ok ? 200 : 502, result);
  return;
}

async function apiRouteLpacProfileDownload(req, res, url) {
  if (featureLocked(res, "ALLOW_PROFILE_DOWNLOAD", "Profile download is disabled. Start the local download launcher first.")) return;

  const body = await readJsonBody(req);
  const aid = requestedAid(url, body);
  const code = activationCode(body.activationCode);
  if (!aid || !code || String(body.confirm || "").toUpperCase() !== "DOWNLOAD") {
    sendJson(res, 400, { ok: false, error: "Enter a complete LPA:1 activation code and confirm DOWNLOAD." });
    return;
  }

  const lpac = findLpac();
  if (!lpac) {
    sendJson(res, 200, { ok: false, code: null, stdout: "", stderr: "lpac.exe not found" });
    return;
  }

  const result = redactResult(
    await runLpacWrite(lpac, portArg(url), ["profile", "download", "-a", code], 300000, aid, body.expectedEid),
    code,
  );
  sendJson(res, result.ok ? 200 : 502, result);
  return;
}

// Read-only status for the console. Never returns SIP credentials or the
// console token; configuration errors are safe to show (they name env vars).
function apiRouteSipGatewayStatus(req, res, url) {
  const details = sipGatewayStatus();
  const settings = sipGatewaySettings();
  const configured = !settings.error;
  sendJson(res, 200, {
    ok: true, enabled: process.env.ALLOW_SIP_GATEWAY === "1", configured,
    ...(configured ? {
      listenHost: settings.listenHost, sipPort: settings.port, advertiseHost: settings.advertiseHost,
      rtpPort: settings.rtpPort, atPort: settings.atPort, audioEnabled: settings.audioEnabled, user: settings.user,
    } : { error: settings.error }),
    localAddresses: localIps(), detectedAtPort: detectedAtPort || null,
    ...details,
  });
}

function validateSipGatewayConfig(body = {}) {
  const config = {
    enabled: body.enabled === true,
    user: typeof body.user === "string" ? body.user.trim() : "",
    password: typeof body.password === "string" ? body.password : "",
    host: typeof body.host === "string" && body.host.trim() ? body.host.trim() : "127.0.0.1",
    port: Number(body.port ?? 5060),
    advertiseHost: typeof body.advertiseHost === "string" ? body.advertiseHost.trim() : "",
    com: typeof body.com === "string" ? body.com.trim().toUpperCase() : "",
    audioEnabled: body.audioEnabled !== false,
    rtpPort: Number(body.rtpPort ?? 0),
  };
  if (!config.enabled) return { ok: true, config };
  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(config.user)) return { ok: false, error: "SIP username must be 1-64 characters: letters, digits, dot, underscore or dash." };
  if (config.password.length < 6 || config.password.length > 128) return { ok: false, error: "SIP password must be 6-128 characters." };
  if (!net.isIPv4(config.host)) return { ok: false, error: "SIP listen host must be an IPv4 address." };
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) return { ok: false, error: "SIP port must be 1-65535." };
  if (config.advertiseHost && (!net.isIPv4(config.advertiseHost) || config.advertiseHost === "0.0.0.0")) return { ok: false, error: "Advertise host must be a reachable IPv4 address." };
  if (config.host === "0.0.0.0" && !config.advertiseHost) return { ok: false, error: "Advertise host is required when listening on 0.0.0.0." };
  if (!/^COM\d+$/.test(config.com)) return { ok: false, error: "COM port is required (for example COM3)." };
  if (!Number.isInteger(config.rtpPort) || config.rtpPort < 0 || config.rtpPort > 65535) return { ok: false, error: "RTP port must be 0-65535." };
  return { ok: true, config };
}

function applySipGatewayEnvironment(config) {
  process.env.ALLOW_SIP_GATEWAY = config.enabled ? "1" : "0";
  process.env.SIP_GATEWAY_USER = config.user;
  process.env.SIP_GATEWAY_PASSWORD = config.password;
  process.env.SIP_GATEWAY_HOST = config.host;
  process.env.SIP_GATEWAY_PORT = String(config.port);
  process.env.SIP_GATEWAY_COM = config.com;
  process.env.SIP_GATEWAY_RTP_PORT = String(config.rtpPort);
  process.env.SIP_GATEWAY_AUDIO = config.audioEnabled ? "1" : "0";
  if (config.advertiseHost) process.env.SIP_GATEWAY_ADVERTISE_HOST = config.advertiseHost;
  else delete process.env.SIP_GATEWAY_ADVERTISE_HOST;
  if (!process.env.SIP_GATEWAY_REALM) process.env.SIP_GATEWAY_REALM = "dji4g";
  if (!process.env.SIP_GATEWAY_POLL_MS) process.env.SIP_GATEWAY_POLL_MS = "1000";
}

function saveSipGatewayConfig(config) {
  try {
    fs.mkdirSync(dataRoot, { recursive: true });
    fs.writeFileSync(path.join(dataRoot, "sip-gateway.json"), JSON.stringify({ version: 1, ...config }, null, 2), { encoding: "utf8", mode: 0o600 });
    return true;
  } catch (error) {
    console.error("SIP_GATEWAY_CONFIG_SAVE " + error.message);
    return false;
  }
}

function loadSipGatewaySavedConfig() {
  if (process.env.ALLOW_SIP_GATEWAY !== undefined) return false;
  let saved;
  try { saved = JSON.parse(fs.readFileSync(path.join(dataRoot, "sip-gateway.json"), "utf8")); }
  catch { return false; }
  if (!saved || saved.version !== 1) return false;
  const checked = validateSipGatewayConfig(saved);
  if (!checked.ok) { console.error("SIP_GATEWAY_CONFIG " + checked.error); return false; }
  applySipGatewayEnvironment(checked.config);
  return true;
}

async function stopSipGatewayRuntime() {
  const service = sipGatewayRuntime;
  sipGatewayRuntime = null;
  if (service) await service.stop();
}

async function apiRouteSipGatewayConfig(req, res, url) {
  const body = await readJsonBody(req);
  // The form never echoes the password. An empty password keeps the saved one
  // only when the username is unchanged.
  if (body.enabled === true && (body.password === undefined || body.password === "") &&
      typeof body.user === "string" && body.user.trim() === process.env.SIP_GATEWAY_USER && process.env.SIP_GATEWAY_PASSWORD) {
    body.password = process.env.SIP_GATEWAY_PASSWORD;
  }
  const checked = validateSipGatewayConfig(body);
  if (!checked.ok) { sendJson(res, 400, { ok: false, error: checked.error }); return; }
  const config = checked.config;
  try {
    await stopSipGatewayRuntime();
    applySipGatewayEnvironment(config);
    if (config.enabled) {
      const settings = sipGatewaySettings();
      if (settings.error) { sendJson(res, 409, { ok: false, error: settings.error }); return; }
      const service = await startSipGatewayIfConfigured();
      if (!service) { sendJson(res, 502, { ok: false, error: "SIP gateway did not start; check the server log." }); return; }
    }
    if (!saveSipGatewayConfig(config)) { sendJson(res, 500, { ok: false, error: "SIP gateway settings could not be saved." }); return; }
    sendJson(res, 200, { ok: true, ...sipGatewayStatus() });
  } catch (error) {
    console.error("SIP_GATEWAY_CONFIG " + error.message);
    sendJson(res, 502, { ok: false, error: error.message || "SIP gateway configuration failed." });
  }
}

const API_ROUTES = new Map([
  ["/api/pairing", { ANY: apiRoutePairing }],
  ["/api/stock-module-probe", { ANY: apiRouteStockModuleProbe }],
  ["/api/stock-module-convert", { POST: apiRouteStockModuleConvert }],
  ["/api/stock-module-usbnet", { POST: apiRouteStockModuleUsbnet }],
  ["/api/ports", { ANY: apiRoutePorts }],
  ["/api/device-check", { ANY: apiRouteDeviceCheck }],
  ["/api/find-at", { ANY: apiRouteFindAt }],
  ["/api/baseline", { ANY: apiRouteBaseline }],
  ["/api/module-status", { ANY: apiRouteModuleStatus }],
  ["/api/module-temperature", { ANY: apiRouteModuleTemperature }],
  ["/api/card-status", { ANY: apiRouteCardStatus }],
  ["/api/call-status", { ANY: apiRouteCallStatus }],
  ["/api/call-end-reason", { ANY: apiRouteCallEndReason }],
  ["/api/call-capabilities", { ANY: apiRouteCallCapabilities }],
  ["/api/voice-runtime-status", { ANY: apiRouteVoiceRuntimeStatus }],
  ["/api/voice-download-status", { ANY: apiRouteVoiceDownloadStatus }],
  ["/api/voice-runtime-download", { POST: apiRouteVoiceRuntimeDownload }],
  ["/api/call-ims-enable", { POST: apiRouteCallImsEnable }],
  ["/api/call-ims-restore", { POST: apiRouteCallImsRestore }],
  ["/api/voice-usb-enable", { POST: apiRouteVoiceUsbEnable }],
  ["/api/voice-usb-restore", { POST: apiRouteVoiceUsbRestore }],
  ["/api/voice-runtime-prepare", { POST: apiRouteVoiceRuntimePrepare }],
  ["/api/voice-route-start", { POST: apiRouteVoiceRouteStart }],
  ["/api/voice-route-stop", { POST: apiRouteVoiceRouteStop }],
  ["/api/call-action", { POST: apiRouteCallAction }],
  ["/api/default-route", { ANY: apiRouteDefaultRoute }],
  ["/api/sms-watch", { POST: apiRouteSmsWatch }],
  ["/api/sms-list", { ANY: apiRouteSmsList }],
  ["/api/sms-delete", { POST: apiRouteSmsDelete }],
  ["/api/sms-purge", { POST: apiRouteSmsPurge }],
  ["/api/sms-send", { POST: apiRouteSmsSend }],
  ["/api/ussd", { POST: apiRouteUssd }],
  ["/api/usbnet-mode", { POST: apiRouteUsbnetMode }],
  ["/api/windows-network", { ANY: apiRouteWindowsNetwork }],
  ["/api/network-traffic", { ANY: apiRouteNetworkTraffic }],
  ["/api/ecm-driver-install", { POST: apiRouteEcmDriverInstall }],
  ["/api/at", { POST: apiRouteAt }],
  ["/api/euicc-inventory", { ANY: apiRouteEuiccInventory }],
  ["/api/euicc-label", { POST: apiRouteEuiccLabel }],
  ["/api/euicc-aid", { POST: apiRouteEuiccAid }],
  ["/api/lpac-chip", { ANY: apiRouteLpacChip }],
  ["/api/lpac-discovery", { ANY: apiRouteLpacDiscovery }],
  ["/api/lpac-profiles", { ANY: apiRouteLpacProfiles }],
  ["/api/lpac-profile-action", { POST: apiRouteLpacProfileAction }],
  ["/api/lpac-profile-nickname", { POST: apiRouteLpacProfileNickname }],
  ["/api/lpac-notifications", { ANY: apiRouteLpacNotifications }],
  ["/api/lpac-notifications-process", { POST: apiRouteLpacNotificationsProcess }],
  ["/api/lpac-profile-download", { POST: apiRouteLpacProfileDownload }],
  ["/api/sip-gateway-status", { ANY: apiRouteSipGatewayStatus }],
  ["/api/sip-gateway-config", { POST: apiRouteSipGatewayConfig }],
]);

function resolveApiRoute(pathname, method) {
  const handlers = API_ROUTES.get(pathname);
  return handlers?.[method] || handlers?.ANY;
}

async function handleApi(req, res, url) {
  if (url.pathname === "/api/health") {
    // Anyone on the LAN can reach this without the password, so the unauthenticated answer
    // carries only what the page needs to decide whether to ask for it: the mode ("local" or
    // "lan") decides the wording, while the machine name and every LAN address stay behind
    // the password.
    const authorized = isAuthorized(req);
    const access = consoleAddresses();
    sendJson(res, 200, {
      ok: true,
      name: "DJI 4G Assistant for Windows",
      version: APP_VERSION,
      // Bumped whenever the console API changes shape. Clients compare it instead of
      // guessing from a failed request why the page and the server disagree.
      apiVersion: CONSOLE_API_VERSION,
      time: new Date().toISOString(),
      ...(authorized ? {host: os.hostname(), ...access} : {accessMode: access.accessMode}),
      authRequired: Boolean(consoleToken),
      ...featureFlags(),
    });
    return;
  }

  // Check the password before the throttle so a correct one always works: the lockout is
  // meant to slow guessing, and it should not make the owner wait a minute after a few typos.
  const authorized = isAuthorized(req);
  if (requestToken(req)) noteLogin(req, authorized);
  if (!authorized) {
    if (loginBlocked(req)) {
      res.setHeader("retry-after", String(Math.ceil(LOGIN_WINDOW_MS / 1000)));
      sendJson(res, 429, { ok: false, error: "Too many failed attempts. Wait a minute and try again." });
      return;
    }
    sendJson(res, 401, {
      ok: false,
      error: "Unauthorized",
      authRequired: true,
    });
    return;
  }

  const handler = resolveApiRoute(url.pathname, req.method);
  if (!handler) {
    sendJson(res, 404, { ok: false, error: "Unknown API" });
    return;
  }
  await handler(req, res, url);
}

const server = http.createServer((req, res) => {
  for (const [name, value] of Object.entries(securityHeaders)) res.setHeader(name, value);
  let url;
  try { url = new URL(req.url, "http://localhost"); }
  catch { handleRequestError(req, res, new RequestError(400, "INVALID_URL", "Invalid request URL.", true)); return; }

  if (url.pathname.startsWith("/api/")) {
    handleApi(req, res, url).catch((error) => handleRequestError(req, res, error));
    return;
  }

  const requestPath = url.pathname === "/" ? "/index.html" : url.pathname;
  if (requestPath === "/vendor/lucide.js") {
    sendFile(req, res, path.join(path.dirname(require.resolve("lucide")), "../umd/lucide.min.js"));
    return;
  }
  const resolved = path.resolve(publicDir, `.${requestPath}`);
  if (resolved !== publicDir && !resolved.startsWith(publicDir + path.sep)) {
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  sendFile(req, res, resolved);
});

server.on("close", stopBonjour);

function startServer() {
  if (!["127.0.0.1", "::1", "localhost"].includes(host) && !consoleToken) return Promise.reject(new Error("LAN access requires CONSOLE_TOKEN. Use the desktop app, launcher, or bind HOST=127.0.0.1."));
  if (server.listening) return Promise.resolve(server);
  return new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once("error", onError);
    server.listen(boundPort ?? port, host, () => {
      boundPort = server.address().port;
      server.off("error", onError);
      startBonjour();
      void startSipGatewayIfConfigured().catch((error) => console.error("SIP_GATEWAY_START " + error.message));
      const access = consoleAddresses();
      console.log(`DJI 4G Assistant running on ${access.localUrl}`);
      console.log("");
      if (access.pairingAvailable) {
        console.log("Open this in any browser on this Windows PC, or from a trusted device on the same LAN:");
        console.log(primaryConsoleUrl());
        for (const url of access.urls) console.log(`LAN: ${url}`);
      }
      resolve(server);
    });
  });
}

// Lets the desktop app change who can reach the console without restarting. Open
// connections are always dropped, so a revoked client cannot keep using one.
async function reconfigureServer({ host: nextHost = host, token = consoleToken } = {}) {
  const previousHost = host;
  consoleToken = token;
  if (nextHost === previousHost) { server.closeAllConnections(); return; }
  const listen = async (target) => {
    if (server.listening) {
      await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
    }
    await stopBonjour();
    host = target;
    await startServer();
  };
  const activePort = server.address()?.port;
  try { await listen(nextHost); }
  catch (error) { await listen(previousHost); throw error; }
  if (activePort && server.address().port !== activePort) throw new Error("The console port changed unexpectedly.");
}

// Experimental SIP gateway seam. Nothing calls this yet; it lets a future
// gateway attach the real AT queue without reaching into server closures.
function sipCallHandler(portName) {
  return createAtSipCallHandler({ portName, enqueueSerial, runAtCommands, parseCallStatusResult, callIdleFailure, atAccepted, buildCallAction });
}

let sipGatewayRuntime = null;

// Environment-only MVP entry point. Disabled unless ALLOW_SIP_GATEWAY=1 is set.
// No credentials are ever written to logs; realm/port/COM can be overridden.
function sipGatewaySettings() {
  const listenHost = process.env.SIP_GATEWAY_HOST || "127.0.0.1";
  const port = Number(process.env.SIP_GATEWAY_PORT || 5060);
  const advertiseHost = process.env.SIP_GATEWAY_ADVERTISE_HOST || listenHost;
  const rtpPort = Number(process.env.SIP_GATEWAY_RTP_PORT || 0);
  const pollMs = Number(process.env.SIP_GATEWAY_POLL_MS || 1000);
  const atPort = String(process.env.SIP_GATEWAY_COM || detectedAtPort || "").toUpperCase();
  const user = process.env.SIP_GATEWAY_USER || "";
  const password = process.env.SIP_GATEWAY_PASSWORD || "";
  if (!/^COM\d+$/.test(atPort)) return { error: "SIP_GATEWAY_COM (or a previously detected AT port) is required." };
  if (!user || !password) return { error: "SIP_GATEWAY_USER and SIP_GATEWAY_PASSWORD are required." };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: "SIP_GATEWAY_PORT is invalid." };
  if (!Number.isInteger(rtpPort) || rtpPort < 0 || rtpPort > 65535) return { error: "SIP_GATEWAY_RTP_PORT is invalid." };
  if (!Number.isFinite(pollMs) || pollMs < 250 || pollMs > 10000) return { error: "SIP_GATEWAY_POLL_MS must be 250-10000." };
  if (["0.0.0.0", "::"].includes(listenHost) && !process.env.SIP_GATEWAY_ADVERTISE_HOST) return { error: "SIP_GATEWAY_ADVERTISE_HOST is required when binding a wildcard address." };
  if (process.env.ALLOW_CALL_ACTIONS !== "1") return { error: "ALLOW_CALL_ACTIONS=1 is also required for the gateway's AT call controls." };
  const audioEnabled = process.env.SIP_GATEWAY_AUDIO !== "0";
  if (audioEnabled && process.env.ALLOW_VOICE_RUNTIME !== "1") return { error: "ALLOW_VOICE_RUNTIME=1 is required for call audio (or set SIP_GATEWAY_AUDIO=0 for signaling only)." };
  return {
    listenHost, port, advertiseHost, rtpPort, pollMs, atPort, user, password, audioEnabled,
    realm: process.env.SIP_GATEWAY_REALM || "dji4g",
    rtpHost: process.env.SIP_GATEWAY_RTP_HOST || (listenHost === "0.0.0.0" ? "0.0.0.0" : listenHost),
  };
}

async function startSipGatewayIfConfigured() {
  if (sipGatewayRuntime || process.env.ALLOW_SIP_GATEWAY !== "1") return null;
  const settings = sipGatewaySettings();
  if (settings.error) {
    console.error("SIP_GATEWAY_CONFIG " + settings.error);
    return null;
  }
  const callHandler = sipCallHandler(settings.atPort);
  const endpoint = new SipGatewayEndpoint({
    users: { [settings.user]: settings.password }, realm: settings.realm,
    host: settings.listenHost, port: settings.port, advertiseHost: settings.advertiseHost,
    callHandler, logger: console,
  });
  const rtp = new SipRtpSession({ host: settings.rtpHost, port: settings.rtpPort });
  let audio = null;
  if (settings.audioEnabled) {
    try {
      const selection = moduleAudioSelection(await probeSipAudio());
      if (!selection) throw new Error("VoiceBridge --probe did not list a module AC Interface input and output.");
      const bridge = new SipAudioBridge({ selection, rtp, logger: console });
      audio = new SipCallAudioController({ voiceRuntime, bridge, logger: console });
    } catch (error) {
      console.error("SIP_GATEWAY_AUDIO " + error.message);
      await rtp.stop();
      return null;
    }
  }
  const service = new SipGatewayService({ endpoint, callHandler, rtp, audio, pollIntervalMs: settings.pollMs, logger: console });
  await service.start();
  sipGatewayRuntime = service;
  console.log(`SIP gateway listening on ${settings.listenHost}:${endpoint.address().port}; RTP ${rtp.address().port}; AT ${settings.atPort}`);
  server.once("close", () => {
    if (sipGatewayRuntime === service) sipGatewayRuntime = null;
    service.stop().catch((error) => console.error("SIP_GATEWAY_STOP " + error.message));
  });
  return service;
}

function sipGatewayStatus() {
  if (!sipGatewayRuntime) return { running: false };
  const endpoint = sipGatewayRuntime.endpoint;
  return {
    running: true, sip: endpoint.address(), rtp: sipGatewayRuntime.rtp.address(),
    audioState: sipGatewayRuntime.audioState,
    audioFrames: sipGatewayRuntime.audioOn ? sipGatewayRuntime.audio?.diagnostics() : null,
    registrations: endpoint.registrar.list().map((binding) => ({ username: binding.username, expiresAt: binding.expiresAt })),
    pendingInvite: endpoint.pendingInvite?.state || null, phoneInvite: endpoint.phoneInvite?.state || null,
  };
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}


module.exports = { checkMaintenanceIdle, callIdleFailure, reconfigureServer, invalidateDefaultRoute, classifyEgress, resolveApiRoute, apiRouteCount: API_ROUTES.size, resetConsoleAddressCache: () => cachedConsoleAccess.reset(), server, startServer, startBonjour, stopBonjour, pairingServiceName, localIps, primaryConsoleUrl, buildSmsPdus, smsSubmitResult, parseClcc, extractAtResponse, parseCallStatusResult, hasVoiceSession, parseModuleTemperature, parseDialString, buildCallAction, normalizeIccid, parseSimIdentity, normalizeIsdrAid, parseLpacData, mergeEuiccRecords, inventoryCandidateAids, scanEuiccInventory, atAccepted, sameUsbComposition, parseVoiceIdentity, voiceBackupSummary, parseSmsStorage, normalizeNetworkTrafficResult, redactModemIdentifiers };
module.exports.checkMaintenanceIdle = checkMaintenanceIdle;
module.exports.verifyVoiceSession = verifyVoiceSession;
module.exports.callIdleFailure = callIdleFailure;
module.exports.summarizeRoutes = summarizeRoutes;
module.exports.sipCallHandler = sipCallHandler;
module.exports.startSipGatewayIfConfigured = startSipGatewayIfConfigured;
module.exports.sipGatewayStatus = sipGatewayStatus;
module.exports.validateSipGatewayConfig = validateSipGatewayConfig;
module.exports.loadSipGatewaySavedConfig = loadSipGatewaySavedConfig;
