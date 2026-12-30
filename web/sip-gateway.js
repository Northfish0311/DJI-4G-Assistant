"use strict";

// M1 of the remote-voice gateway: UDP SIP endpoint + REGISTER registrar.
// It has no call handling and no media yet. The endpoint is deliberately only
// reachable on the address the caller binds (default loopback); exposing it to
// a LAN/Tailscale is an explicit later decision.

const dgram = require("node:dgram");
const { parseSipMessage, sipHeader, sipHeaders, sipUriUser, buildSipResponse, SipDigestAuth } = require("./sip-message");

const ALLOW = "REGISTER, OPTIONS";
const DEFAULT_EXPIRES = 3600;

function parseContact(value) {
  const source = String(value || "").trim();
  const bracketed = /<([^>]+)>/.exec(source);
  const uri = bracketed ? bracketed[1].trim() : source.split(";")[0].trim();
  if (!/^sips?:/i.test(uri)) return null;
  const expires = /;\s*expires\s*=\s*(\d+)/i.exec(source);
  return { uri, expires: expires ? Number(expires[1]) : null };
}

class SipRegistrar {
  constructor({ now = Date.now } = {}) {
    this.now = now;
    this.bindings = new Map(); // username -> {uri, remoteAddress, remotePort, expiresAt}
  }

  put(username, contact, rinfo, seconds) {
    if (seconds <= 0) return this.remove(username);
    this.bindings.set(username, {
      username, uri: contact.uri, remoteAddress: rinfo.address, remotePort: rinfo.port,
      expiresAt: this.now() + seconds * 1000,
    });
  }

  remove(username) { this.bindings.delete(username); }

  prune() {
    const now = this.now();
    for (const [username, binding] of this.bindings) if (binding.expiresAt <= now) this.bindings.delete(username);
  }

  get(username) {
    this.prune();
    const binding = this.bindings.get(username);
    return binding ? { ...binding } : null;
  }

  list() { this.prune(); return [...this.bindings.values()].map((binding) => ({ ...binding })); }
  clear() { this.bindings.clear(); }
}

class SipGatewayEndpoint {
  constructor({ users = {}, realm = "dji4g", host = "127.0.0.1", port = 0, now = Date.now, logger = null } = {}) {
    this.auth = new SipDigestAuth({ users, realm, now });
    this.registrar = new SipRegistrar({ now });
    this.host = host;
    this.port = port;
    this.logger = logger;
    this.socket = null;
    this.realm = realm;
    this.now = now;
  }

  // A request is a Buffer/string; rinfo is the dgram remote address object.
  // Returns the response text, or null when the datagram must be ignored.
  handle(input, rinfo = { address: "127.0.0.1", port: 0 }) {
    const message = parseSipMessage(input);
    if (!message || message.type !== "request") return null;
    if (message.method === "OPTIONS") {
      return buildSipResponse(message, 200, { headers: { Allow: ALLOW, Accept: "application/sdp" } });
    }
    if (message.method !== "REGISTER") {
      return buildSipResponse(message, 405, { headers: { Allow: ALLOW } });
    }
    const username = sipUriUser(sipHeader(message, "to"));
    const verdict = this.auth.verify(message, username);
    if (!verdict.ok) {
      return buildSipResponse(message, 401, {
        headers: { "WWW-Authenticate": this.auth.challenge(verdict.status === "stale"), Allow: ALLOW },
      });
    }
    this.registrar.prune();
    const contacts = sipHeaders(message, "contact");
    if (contacts.length) {
      const expiresHeader = sipHeader(message, "expires");
      const requested = expiresHeader === "" ? NaN : Number(expiresHeader);
      for (const value of contacts) {
        const contact = parseContact(value);
        if (!contact) return buildSipResponse(message, 400, { headers: { Allow: ALLOW } });
        const seconds = Math.min(Math.max(contact.expires ?? (Number.isFinite(requested) ? requested : DEFAULT_EXPIRES), 0), 86400);
        this.registrar.put(verdict.username, contact, rinfo, seconds);
      }
    }
    const bound = this.registrar.get(verdict.username);
    return buildSipResponse(message, 200, {
      headers: { Allow: ALLOW, ...(bound ? { Contact: `<${bound.uri}>;expires=${Math.max(0, Math.round((bound.expiresAt - this.now()) / 1000))}` } : {}) },
    });
  }

  address() {
    if (!this.socket) return null;
    return this.socket.address();
  }

  start() {
    if (this.socket) return Promise.resolve(this.address());
    return new Promise((resolve, reject) => {
      const socket = dgram.createSocket("udp4");
      this.socket = socket;
      const cleanup = (error) => { this.socket = null; try { socket.close(); } catch {} reject(error); };
      socket.once("error", cleanup);
      socket.on("message", (buffer, rinfo) => {
        let reply;
        try { reply = this.handle(buffer, rinfo); }
        catch (error) { this.logger?.error?.("SIP handler error: " + error.message); return; }
        if (reply) socket.send(reply, rinfo.port, rinfo.address, (error) => { if (error) this.logger?.error?.("SIP reply failed: " + error.message); });
      });
      socket.bind(this.port, this.host, () => {
        socket.removeListener("error", cleanup);
        socket.on("error", (error) => this.logger?.error?.("SIP socket error: " + error.message));
        const address = socket.address();
        this.port = address.port;
        resolve(address);
      });
    });
  }

  stop() {
    const socket = this.socket;
    this.socket = null;
    if (!socket) return Promise.resolve();
    return new Promise((resolve) => { try { socket.close(resolve); } catch { resolve(); } });
  }
}

module.exports = { SipGatewayEndpoint, SipRegistrar, parseContact };
