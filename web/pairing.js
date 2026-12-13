const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const TOKEN_FILE = "console-token.txt";
const LAN_FILE = "lan-access.txt";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

function isValidConsoleToken(value) {
  return TOKEN_PATTERN.test(String(value || "").trim());
}

function loadOrCreateConsoleToken(dataRoot, randomBytes = crypto.randomBytes) {
  if (!dataRoot) throw new Error("A writable data directory is required.");
  fs.mkdirSync(dataRoot, { recursive: true });
  const tokenPath = path.join(dataRoot, TOKEN_FILE);
  try {
    const existing = fs.readFileSync(tokenPath, "utf8").trim();
    if (isValidConsoleToken(existing)) return existing;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const token = randomBytes(32).toString("base64url");
  fs.writeFileSync(tokenPath, `${token}\n`, { encoding: "utf8", mode: 0o600 });
  return token;
}

function buildPairingDeepLink(baseUrl, token) {
  const target = new URL("dji4g://pair");
  target.searchParams.set("url", String(baseUrl || ""));
  target.searchParams.set("token", String(token || ""));
  return target.toString();
}

// Replacing the stored token revokes every phone or tablet that was paired with the old one.
function rotateConsoleToken(dataRoot, randomBytes = crypto.randomBytes) {
  if (!dataRoot) throw new Error("A writable data directory is required.");
  const token = randomBytes(32).toString("base64url");
  fs.writeFileSync(path.join(dataRoot, TOKEN_FILE), `${token}\n`, { encoding: "utf8", mode: 0o600 });
  return token;
}

// LAN access is opt-in: a missing or unreadable setting means this computer only.
function loadLanAccess(dataRoot) {
  try { return fs.readFileSync(path.join(dataRoot, LAN_FILE), "utf8").trim() === "on"; }
  catch { return false; }
}

function saveLanAccess(dataRoot, enabled) {
  fs.writeFileSync(path.join(dataRoot, LAN_FILE), enabled ? "on\n" : "off\n", "utf8");
}

module.exports = { TOKEN_FILE, LAN_FILE, isValidConsoleToken, loadOrCreateConsoleToken, rotateConsoleToken, loadLanAccess, saveLanAccess, buildPairingDeepLink };
