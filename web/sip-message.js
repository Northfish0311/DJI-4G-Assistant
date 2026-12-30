"use strict";

// Minimal SIP message helpers for the experimental remote-voice gateway.
// Pure functions only: no sockets, no AT commands, no Electron dependencies.

const crypto = require("node:crypto");

const REASONS = {
  100: "Trying",
  180: "Ringing",
  200: "OK",
  202: "Accepted",
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  408: "Request Timeout",
  480: "Temporarily Unavailable",
  481: "Call/Transaction Does Not Exist",
  486: "Busy Here",
  487: "Request Terminated",
  488: "Not Acceptable Here",
  500: "Server Internal Error",
  503: "Service Unavailable",
};

function md5Hex(value) {
  return crypto.createHash("md5").update(String(value)).digest("hex");
}

function timingSafeTextEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Returns null for blank/keep-alive datagrams. Never throws on malformed input:
// a UDP listener must not crash because a random packet arrived.
function parseSipMessage(input) {
  const raw = Buffer.isBuffer(input) ? input.toString("utf8") : String(input || "");
  if (!raw.trim()) return null;
  const boundary = /\r?\n\r?\n/.exec(raw);
  const head = boundary ? raw.slice(0, boundary.index) : raw;
  const body = boundary ? raw.slice(boundary.index + boundary[0].length) : "";
  const lines = head.split(/\r?\n/);
  if (!lines.length) return null;
  const first = lines[0].trim().split(/\s+/);
  let message;
  if (first.length >= 3 && /^SIP\/2\.0$/i.test(first[0]) && /^\d{3}$/.test(first[1])) {
    message = { type: "response", statusCode: Number(first[1]), reason: first.slice(2).join(" "), version: "SIP/2.0" };
  } else if (first.length === 3 && /^SIP\/2\.0$/i.test(first[2]) && /^[A-Za-z]+$/.test(first[0]) && /^sips?:/i.test(first[1])) {
    message = { type: "request", method: first[0].toUpperCase(), uri: first[1], version: "SIP/2.0" };
  } else {
    return null;
  }
  const headers = Object.create(null);
  let last = "";
  for (const line of lines.slice(1)) {
    if (/^[ \t]/.test(line) && last) {
      const values = headers[last];
      values[values.length - 1] += " " + line.trim();
      continue;
    }
    const colon = line.indexOf(":");
    if (colon <= 0) return null;
    const name = line.slice(0, colon).trim().toLowerCase();
    if (!/^[a-z0-9!%*+.^_`|~-]+$/.test(name)) return null;
    (headers[name] ||= []).push(line.slice(colon + 1).trim());
    last = name;
  }
  return { ...message, headers, body, raw };
}

function sipHeader(message, name, index = 0) {
  const values = message?.headers?.[String(name || "").toLowerCase()];
  return values?.[index] ?? "";
}

function sipHeaders(message, name) {
  return message?.headers?.[String(name || "").toLowerCase()] || [];
}

function token() {
  return crypto.randomBytes(8).toString("hex");
}

// Build a response from a parsed request. Copies the dialog headers a SIP UAS
// must echo (all Via values, From, To, Call-ID, CSeq) and always computes the
// Content-Length from the actual UTF-8 body.
function buildSipResponse(request, statusCode, options = {}) {
  if (!request || request.type !== "request") throw new TypeError("a SIP request is required");
  const code = Number(statusCode);
  const reason = options.reason || REASONS[code] || "Unknown";
  const lines = [`SIP/2.0 ${code} ${reason}`];
  for (const via of sipHeaders(request, "via")) lines.push("Via: " + via);
  lines.push("From: " + sipHeader(request, "from"));
  let to = sipHeader(request, "to");
  if (code !== 100 && to && !/;\s*tag=/i.test(to) && options.toTag !== null) {
    to += ";tag=" + (options.toTag || token());
  }
  if (to) lines.push("To: " + to);
  for (const name of ["call-id", "cseq"]) {
    for (const value of sipHeaders(request, name)) lines.push((name === "call-id" ? "Call-ID: " : "CSeq: ") + value);
  }
  const extra = options.headers || {};
  for (const [name, value] of Object.entries(extra)) {
    if (["content-length", "via", "from", "to", "call-id", "cseq"].includes(name.toLowerCase())) continue;
    for (const item of Array.isArray(value) ? value : [value]) lines.push(`${name}: ${item}`);
  }
  const body = String(options.body || "");
  lines.push("Content-Length: " + Buffer.byteLength(body, "utf8"));
  return lines.join("\r\n") + "\r\n\r\n" + body;
}

// Build an outgoing request (used for the gateway -> phone INVITE/ACK/BYE).
// Header names keep the caller's spelling; Content-Length is always computed.
function buildSipRequest({ method, uri, headers = {}, body = "" } = {}) {
  if (typeof method !== "string" || !method || typeof uri !== "string" || !/^sips?:/i.test(uri)) throw new TypeError("a SIP request method and URI are required");
  const lines = [`${method.toUpperCase()} ${uri} SIP/2.0`];
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() === "content-length") continue;
    for (const item of Array.isArray(value) ? value : [value]) lines.push(`${name}: ${item}`);
  }
  const text = String(body || "");
  lines.push("Content-Length: " + Buffer.byteLength(text, "utf8"));
  return lines.join("\r\n") + "\r\n\r\n" + text;
}

function parseDigestHeader(value) {
  const text = String(value || "").trim().replace(/^Digest\s+/i, "");
  const fields = Object.create(null);
  const pattern = /([A-Za-z0-9_-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^,\s]*))/g;
  let match;
  while ((match = pattern.exec(text))) {
    fields[match[1].toLowerCase()] = match[2] !== undefined ? match[2].replace(/\\(["\\])/g, "$1") : match[3];
  }
  return fields;
}

// RFC 2617 / RFC 7616 MD5 digest. qop=auth only; legacy RFC 2069 is rejected.
function digestResponse({ username, password, realm, nonce, method, uri, nc, cnonce }) {
  const ha1 = md5Hex(`${username}:${realm}:${password}`);
  const ha2 = md5Hex(`${String(method).toUpperCase()}:${uri}`);
  return md5Hex(`${ha1}:${nonce}:${nc}:${cnonce}:auth:${ha2}`);
}

const NONCE_RAW_BYTES = 32;
const NONCE_TTL_MS = 5 * 60 * 1000;
const MAX_TRACKED_NONCES = 1024;

class SipDigestAuth {
  constructor({ users = {}, realm = "dji4g", now = Date.now, nonceTtlMs = NONCE_TTL_MS, secret } = {}) {
    this.users = new Map(Object.entries(users));
    this.realm = realm;
    this.now = now;
    this.nonceTtlMs = nonceTtlMs;
    this.secret = secret || crypto.randomBytes(32);
    this.nonces = new Map(); // nonce -> {lastNc, expiresAt}
  }

  addUser(username, password) {
    this.users.set(String(username), String(password));
  }

  hasUser(username) {
    return this.users.has(String(username));
  }

  nonceMac(prefix) {
    return crypto.createHmac("sha256", this.secret).update(this.realm).update("\0").update(prefix).digest().subarray(0, 16);
  }

  newNonce() {
    const buffer = Buffer.alloc(NONCE_RAW_BYTES);
    buffer.writeBigUInt64BE(BigInt(Math.floor(this.now() / 1000)), 0);
    crypto.randomFillSync(buffer, 8, 8);
    this.nonceMac(buffer.subarray(0, 16)).copy(buffer, 16);
    return buffer.toString("base64url");
  }

  challenge(stale = false) {
    const nonce = this.newNonce();
    this.prune();
    this.nonces.set(nonce, { lastNc: 0, expiresAt: this.now() + this.nonceTtlMs });
    return `Digest realm="${this.realm}", nonce="${nonce}", qop="auth", algorithm=MD5${stale ? ", stale=true" : ""}`;
  }

  prune() {
    const now = this.now();
    for (const [nonce, state] of this.nonces) if (state.expiresAt <= now) this.nonces.delete(nonce);
    if (this.nonces.size <= MAX_TRACKED_NONCES) return;
    // Map preserves insertion order: drop the oldest entries.
    for (const nonce of [...this.nonces.keys()].slice(0, this.nonces.size - MAX_TRACKED_NONCES)) this.nonces.delete(nonce);
  }

  decodeNonce(nonce) {
    let buffer;
    try { buffer = Buffer.from(String(nonce), "base64url"); } catch { return null; }
    if (buffer.length !== NONCE_RAW_BYTES) return null;
    const expected = this.nonceMac(buffer.subarray(0, 16));
    if (!crypto.timingSafeEqual(buffer.subarray(16), expected)) return null;
    const seconds = Number(buffer.readBigUInt64BE(0));
    return { issuedAt: seconds * 1000 };
  }

  // Returns {ok, status: "ok"|"missing"|"invalid"|"stale", username}.
  // `expectedUser` is the AoR user from the To header; it must match the
  // Authorization username, otherwise a second valid account could register
  // somebody else's address of record.
  verify(message, expectedUser = "") {
    const header = sipHeader(message, "authorization") || sipHeader(message, "proxy-authorization");
    if (!String(header || "").trim()) return { ok: false, status: "missing", username: "" };
    const fields = parseDigestHeader(header);
    const username = fields.username || "";
    const password = this.users.get(username);
    if (!username || password === undefined || (expectedUser && username !== expectedUser)) {
      return { ok: false, status: "invalid", username };
    }
    if (fields.realm !== this.realm) return { ok: false, status: "invalid", username };
    const nonceInfo = this.decodeNonce(fields.nonce);
    if (!nonceInfo) return { ok: false, status: "invalid", username };
    const now = this.now();
    if (now - nonceInfo.issuedAt > this.nonceTtlMs) return { ok: false, status: "stale", username };
    if (nonceInfo.issuedAt > now + 30000) return { ok: false, status: "invalid", username };
    if ((fields.algorithm || "MD5").toUpperCase() !== "MD5") return { ok: false, status: "invalid", username };
    if (fields.qop !== "auth" || !fields.cnonce || !/^[0-9a-f]{8}$/i.test(fields.nc || "") || /^0+$/.test(fields.nc)) {
      return { ok: false, status: "invalid", username };
    }
    const nc = Number.parseInt(fields.nc, 16);
    if (!Number.isFinite(nc) || nc <= 0) return { ok: false, status: "invalid", username };
    const state = this.nonces.get(fields.nonce);
    if (state && nc <= state.lastNc) return { ok: false, status: "invalid", username };
    if (fields.uri !== message.uri) return { ok: false, status: "invalid", username };
    const expected = digestResponse({
      username, password, realm: this.realm, nonce: fields.nonce, method: message.method,
      uri: fields.uri, nc: fields.nc.toLowerCase(), cnonce: fields.cnonce,
    });
    if (!timingSafeTextEqual(expected, String(fields.response || "").toLowerCase())) {
      return { ok: false, status: "invalid", username };
    }
    this.prune();
    this.nonces.set(fields.nonce, { lastNc: nc, expiresAt: nonceInfo.issuedAt + this.nonceTtlMs });
    return { ok: true, status: "ok", username };
  }
}

// Extract the user part of a SIP URI in a header such as
// `<sip:alice@192.168.1.2:5060>;tag=...`. Returns "" when there is none.
function sipUriUser(headerValue) {
  const match = /<sips?:([^@>]+)@/i.exec(String(headerValue || ""));
  const plain = /sips?:([^@;\s>]+)@/i.exec(String(headerValue || ""));
  const raw = match ? match[1] : plain ? plain[1] : "";
  try { return decodeURIComponent(raw); } catch { return ""; }
}

module.exports = {
  md5Hex, timingSafeTextEqual,
  parseSipMessage, sipHeader, sipHeaders, buildSipResponse, buildSipRequest,
  parseDigestHeader, digestResponse, SipDigestAuth, sipUriUser,
};
