"use strict";

// UDP SIP signaling and registration. The gateway service owns the media path.

const dgram = require("node:dgram");
const crypto = require("node:crypto");
const { parseSipMessage, sipHeader, sipHeaders, sipUriUser, buildSipResponse, buildSipRequest, SipDigestAuth } = require("./sip-message");
const { buildAudioAnswerSdp, parseSdp } = require("./sip-media");

const ALLOW = "REGISTER, INVITE, ACK, CANCEL, BYE, OPTIONS";
const DEFAULT_EXPIRES = 3600;
const TEARDOWN_TIMEOUT_MS = 32000;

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
  constructor({ users = {}, realm = "dji4g", host = "127.0.0.1", port = 0, now = Date.now, logger = null, callHandler = null, advertiseHost = "" } = {}) {
    this.auth = new SipDigestAuth({ users, realm, now });
    this.registrar = new SipRegistrar({ now });
    this.host = host;
    this.port = port;
    this.logger = logger;
    this.advertiseHost = advertiseHost || host;
    this.socket = null;
    this.realm = realm;
    this.now = now;
    this.callHandler = callHandler;
    this.pendingInvite = null; // phone -> module outbound call
    this.phoneInvite = null; // module -> phone incoming call we initiated
    this.inviteTransactions = new Map(); // Via branch -> transaction, retransmit coalescing
  }

  send(text, rinfo) {
    if (!this.socket) return false;
    this.socket.send(text, rinfo.port, rinfo.address, (error) => { if (error) this.logger?.error?.("SIP reply failed: " + error.message); });
    return true;
  }

  releaseDialog(transaction) {
    clearTimeout(transaction.retryTimer);
    clearTimeout(transaction.expiryTimer);
    if (this.pendingInvite === transaction) this.pendingInvite = null;
    if (this.phoneInvite === transaction) this.phoneInvite = null;
    if (transaction.branch && this.inviteTransactions.get(transaction.branch) === transaction) {
      this.inviteTransactions.delete(transaction.branch);
    }
    transaction.state = "ended";
    this.onDialogReleased?.(transaction);
  }

  // UDP replies can be lost. Retry only the original SIP request, never an AT
  // command. A missing final response must not reserve the single slot forever.
  sendTeardown(transaction, text) {
    clearTimeout(transaction.retryTimer);
    clearTimeout(transaction.expiryTimer);
    const current = () => this.phoneInvite === transaction || this.pendingInvite === transaction;
    const retry = (delay) => {
      transaction.retryTimer = setTimeout(() => {
        if (!current()) return;
        this.send(text, transaction.rinfo);
        retry(Math.min(4000, delay * 2));
      }, delay);
      transaction.retryTimer.unref?.();
    };
    transaction.expiryTimer = setTimeout(() => {
      if (!current()) return;
      this.logger?.warn?.("SIP teardown timed out: " + transaction.state);
      this.releaseDialog(transaction);
    }, TEARDOWN_TIMEOUT_MS);
    transaction.expiryTimer.unref?.();
    retry(500);
    this.send(text, transaction.rinfo);
  }

  // Authenticated INVITE from the phone = an outbound call through the module.
  // The phone gets 100 Trying immediately, then 180 Ringing once the AT dial
  // command was accepted, or a 4xx/5xx if dialing did not start. The 200 OK +
  // SDP answer and ACK/BYE come with the media session in M3.
  handleInvite(message, rinfo) {
    const branch = (/\bbranch=([^;,\s]+)/i.exec(sipHeader(message, "via")) || [])[1] || "";
    const previous = branch ? this.inviteTransactions.get(branch) : null;
    if (previous) return previous.latest;
    const caller = sipUriUser(sipHeader(message, "from"));
    const verdict = this.auth.verify(message, caller);
    if (!verdict.ok) {
      return buildSipResponse(message, 401, { headers: { "WWW-Authenticate": this.auth.challenge(verdict.status === "stale"), Allow: ALLOW } });
    }
    const number = sipUriUser(message.uri);
    if (!/^\+?[0-9*#]{3,24}$/.test(number)) return buildSipResponse(message, 404, { headers: { Allow: ALLOW } });
    const offer = parseSdp(message.body);
    if (!offer || !offer.pcmu) return buildSipResponse(message, 488, { headers: { Allow: ALLOW } });
    if (!this.callHandler || typeof this.callHandler.dial !== "function") return buildSipResponse(message, 503, { headers: { Allow: ALLOW } });
    if (this.pendingInvite || this.phoneInvite) return buildSipResponse(message, 486, { headers: { Allow: ALLOW } });
    const toTag = crypto.randomBytes(8).toString("hex");
    const transaction = { latest: "", message, rinfo, number, toTag, branch, state: "trying", remoteMedia: { address: offer.address, port: offer.port } };
    transaction.latest = buildSipResponse(message, 100);
    if (branch) this.inviteTransactions.set(branch, transaction);
    this.pendingInvite = transaction;
    Promise.resolve().then(() => this.callHandler.dial(number)).then((result) => {
      if (this.pendingInvite !== transaction) return;
      if (result?.ok) {
        transaction.state = "ringing";
        transaction.latest = buildSipResponse(message, 180, { toTag });
      } else {
        this.pendingInvite = null;
        transaction.state = "failed";
        transaction.latest = buildSipResponse(message, result?.code === "BUSY" ? 486 : 480, { toTag, headers: { Allow: ALLOW } });
      }
      this.send(transaction.latest, rinfo);
    }).catch((error) => {
      if (this.pendingInvite !== transaction) return;
      this.pendingInvite = null;
      transaction.state = "failed";
      transaction.latest = buildSipResponse(message, 500, { toTag, headers: { Allow: ALLOW } });
      this.logger?.error?.("SIP dial failed: " + error.message);
      this.send(transaction.latest, rinfo);
    });
    return transaction.latest;
  }

  // Send an INVITE (with a PCMU offer) to the most recently registered phone.
  // The call-status loop calls this when AT+CLCC reports an incoming voice call.
  inviteRegistered({ number = "", mediaPort, mediaAddress = this.advertiseHost } = {}) {
    if (this.pendingInvite || this.phoneInvite) return false;
    if (!Number.isInteger(mediaPort) || mediaPort < 1 || mediaPort > 65535) return false;
    const bindings = this.registrar.list();
    const binding = bindings[bindings.length - 1];
    if (!binding) return false;
    const host = mediaAddress || this.host;
    const callId = crypto.randomBytes(12).toString("hex") + "@" + host;
    const localTag = crypto.randomBytes(8).toString("hex");
    const branch = "z9hG4bK" + crypto.randomBytes(8).toString("hex");
    const body = buildAudioAnswerSdp({ address: host, port: mediaPort, sessionId: crypto.randomBytes(4).readUInt32BE(0) });
    const text = buildSipRequest({
      method: "INVITE", uri: binding.uri,
      headers: {
        Via: `SIP/2.0/UDP ${host}:${this.port};branch=${branch}`, "Max-Forwards": "70",
        From: `<sip:gateway@${host}>;tag=${localTag}`, To: `<${binding.uri}>`, "Call-ID": callId,
        CSeq: "1 INVITE", Contact: `<sip:gateway@${host}:${this.port}>`, Allow: ALLOW,
        "Content-Type": "application/sdp",
      },
      body,
    });
    this.phoneInvite = {
      callId, localHost: host, localTag, branch, cseq: 1, number, binding: { ...binding },
      rinfo: { address: binding.remoteAddress, port: binding.remotePort },
      localMedia: { address: host, port: mediaPort }, state: "calling", lastAck: null,
    };
    this.send(text, { address: binding.remoteAddress, port: binding.remotePort });
    return true;
  }

  // Handle the phone's response to our INVITE. A 200 OK carries the phone's
  // SDP; we ACK it and ask the AT adapter to answer the module call. The media
  // addresses are kept on phoneInvite.remoteMedia for the RTP session.
  handleResponse(message, rinfo) {
    const cseq = sipHeader(message, "cseq").trim();
    const pending = this.pendingInvite;
    if (pending && pending.state === "ending" && sipHeader(message, "call-id") === sipHeader(pending.message, "call-id") && /\sBYE$/i.test(cseq)) {
      if (message.statusCode >= 200) {
        this.releaseDialog(pending);
      }
      return;
    }
    const transaction = this.phoneInvite;
    if (!transaction || sipHeader(message, "call-id") !== transaction.callId) return;
    if (/\sBYE$/i.test(cseq)) {
      if (transaction.state === "ending" && message.statusCode >= 200) this.releaseDialog(transaction);
      return;
    }
    if (transaction.state === "cancelling" && /\sCANCEL$/i.test(cseq) && message.statusCode >= 200) {
      clearTimeout(transaction.retryTimer); // Still wait for the final INVITE response.
      return;
    }
    if (!/^1\s+INVITE$/i.test(cseq)) return;
    const code = message.statusCode;
    if (transaction.state === "ending" || transaction.state === "active") {
      if (code >= 200 && code < 300 && transaction.lastAck) this.send(transaction.lastAck, rinfo);
      return;
    }
    const cancelling = transaction.state === "cancelling";
    if (cancelling && code < 200) return;
    if (code >= 100 && code < 200) { if (code !== 100) transaction.state = "ringing"; return; }
    if (code >= 200 && code < 300) {
      const sdp = parseSdp(message.body);
      if (!sdp || !sdp.pcmu) {
        this.logger?.error?.("SIP incoming answer had no PCMU/8000 SDP.");
        transaction.state = "failed";
        this.releaseDialog(transaction);
        return;
      }
      transaction.remoteMedia = { address: sdp.address, port: sdp.port };
      const to = sipHeader(message, "to");
      transaction.to = to;
      transaction.rinfo = rinfo;
      transaction.toTag = (/\btag=([^;]+)/i.exec(to) || [])[1] || "";
      transaction.lastAck = buildSipRequest({
        method: "ACK", uri: transaction.binding.uri,
        headers: {
          Via: `SIP/2.0/UDP ${transaction.localHost || this.advertiseHost}:${this.port};branch=z9hG4bK${crypto.randomBytes(8).toString("hex")}`,
          "Max-Forwards": "70", From: `<sip:gateway@${transaction.localHost || this.advertiseHost}>;tag=${transaction.localTag}`,
          To: to, "Call-ID": transaction.callId, CSeq: "1 ACK",
        },
      });
      transaction.state = "active";
      this.send(transaction.lastAck, rinfo);
      // A 200 INVITE can cross our CANCEL. Close that SIP leg only.
      if (cancelling) { this.endIncomingByModule(); return; }
      if (typeof this.callHandler?.answer === "function") {
        Promise.resolve().then(() => this.callHandler.answer()).then((result) => {
          if (result?.ok === false) this.logger?.error?.("SIP incoming answer failed: " + (result.error || result.code || "unknown"));
        }).catch((error) => this.logger?.error?.("SIP incoming answer failed: " + error.message));
      }
      return;
    }
    if (code >= 300) {
      if (cancelling) { this.releaseDialog(transaction); return; }
      transaction.state = "rejected";
      this.phoneInvite = null;
      if (typeof this.callHandler?.hangup === "function") Promise.resolve().then(() => this.callHandler.hangup()).catch(() => {});
    }
  }

  // Module stopped ringing before the phone answered: CANCEL our outgoing
  // INVITE with the same Via branch and CSeq, while the dialog is still early.
  cancelPhoneInvite() {
    const transaction = this.phoneInvite;
    if (!transaction || !["calling", "ringing"].includes(transaction.state)) return false;
    const host = transaction.localHost || this.advertiseHost;
    const text = buildSipRequest({
      method: "CANCEL", uri: transaction.binding.uri,
      headers: {
        Via: `SIP/2.0/UDP ${host}:${this.port};branch=${transaction.branch}`,
        "Max-Forwards": "70", From: `<sip:gateway@${host}>;tag=${transaction.localTag}`,
        To: `<${transaction.binding.uri}>`, "Call-ID": transaction.callId, CSeq: "1 CANCEL",
      },
    });
    transaction.state = "cancelling";
    this.sendTeardown(transaction, text);
    return true;
  }

  // Phone cancelled its outgoing INVITE before the module call was answered.
  handleCancel(message) {
    const pending = this.pendingInvite;
    const pendingNumber = pending ? sipHeader(pending.message, "cseq").trim().split(/\s+/)[0] : "";
    if (!pending || !["trying", "ringing"].includes(pending.state) ||
        sipHeader(message, "call-id") !== sipHeader(pending.message, "call-id") ||
        sipHeader(message, "cseq").trim().split(/\s+/)[0] !== pendingNumber) {
      return buildSipResponse(message, 481, { headers: { Allow: ALLOW } });
    }
    if (pending.branch) this.inviteTransactions.delete(pending.branch);
    pending.state = "cancelled";
    this.pendingInvite = null;
    this.send(buildSipResponse(pending.message, 487, { toTag: pending.toTag, headers: { Allow: ALLOW } }), pending.rinfo);
    this.hangupModuleFromSip();
    return buildSipResponse(message, 200);
  }

  // Called by the call-status loop once the outgoing module call becomes active.
  // Sends the SDP answer (PCMU/8000) on the still-pending INVITE transaction.
  acceptInvite({ localAddress = this.advertiseHost, localPort } = {}) {
    const transaction = this.pendingInvite;
    if (!transaction || transaction.state !== "ringing") return false;
    if (!transaction.remoteMedia) return false;
    if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) return false;
    const mediaHost = localAddress || this.host;
    transaction.localMedia = { address: mediaHost, port: localPort };
    transaction.state = "accepted";
    transaction.latest = buildSipResponse(transaction.message, 200, {
      toTag: transaction.toTag,
      headers: { "Content-Type": "application/sdp", Contact: `<sip:gateway@${mediaHost}:${this.port}>` },
      body: buildAudioAnswerSdp({ address: mediaHost, port: localPort, sessionId: crypto.randomBytes(4).readUInt32BE(0) }),
    });
    this.send(transaction.latest, transaction.rinfo);
    return true;
  }

  handleAck(message) {
    const transaction = this.pendingInvite;
    if (transaction?.state === "accepted" && sipHeader(message, "call-id") === sipHeader(transaction.message, "call-id")) transaction.state = "active";
    return null;
  }

  // The module call ended before the phone answered our 180 Ringing. Send a
  // final failure on the original INVITE and free the single-call slot.
  abortPendingInvite(code = 480) {
    const transaction = this.pendingInvite;
    if (!transaction || !["trying", "ringing"].includes(transaction.state)) return false;
    if (transaction.branch) this.inviteTransactions.delete(transaction.branch);
    transaction.state = "ended";
    this.pendingInvite = null;
    this.send(buildSipResponse(transaction.message, code, { toTag: transaction.toTag, headers: { Allow: ALLOW } }), transaction.rinfo);
    return true;
  }

  hangupModuleFromSip() {
    if (typeof this.callHandler?.hangup !== "function") return;
    Promise.resolve().then(() => this.callHandler.hangup()).then((result) => {
      if (result && result.ok === false) this.logger?.error?.("SIP BYE hangup failed: " + (result.error || result.code || "unknown"));
    }).catch((error) => this.logger?.error?.("SIP BYE hangup failed: " + error.message));
  }

  handleBye(message) {
    const callId = sipHeader(message, "call-id");
    const pending = this.pendingInvite;
    if (pending && callId === sipHeader(pending.message, "call-id")) {
      const ending = pending.state === "ending";
      this.releaseDialog(pending);
      if (!ending) this.hangupModuleFromSip();
      return buildSipResponse(message, 200);
    }
    const incoming = this.phoneInvite;
    if (incoming && callId === incoming.callId) {
      const ending = ["ending", "cancelling"].includes(incoming.state);
      this.releaseDialog(incoming);
      if (!ending) this.hangupModuleFromSip();
      return buildSipResponse(message, 200);
    }
    return buildSipResponse(message, 481, { headers: { Allow: ALLOW } });
  }

  // Module side ended an answered outbound call: BYE the phone (we were UAS).
  endOutboundByModule() {
    const transaction = this.pendingInvite;
    if (!transaction || !["accepted", "active"].includes(transaction.state)) return false;
    const request = transaction.message;
    const phoneFrom = sipHeader(request, "from");
    const localTo = sipHeader(request, "to");
    const from = /;\s*tag=/i.test(localTo) ? localTo : `${localTo};tag=${transaction.toTag}`;
    const contact = sipHeader(request, "contact");
    const target = (/<([^>]+)>/.exec(contact) || [])[1] || `sip:${sipUriUser(phoneFrom)}@${transaction.rinfo.address}:${transaction.rinfo.port}`;
    const cseq = Number(sipHeader(request, "cseq").trim().split(/\s+/)[0]) + 1;
    transaction.byeCseq = cseq;
    transaction.state = "ending";
    const text = buildSipRequest({
      method: "BYE", uri: target,
      headers: {
        Via: `SIP/2.0/UDP ${this.advertiseHost}:${this.port};branch=z9hG4bK${crypto.randomBytes(8).toString("hex")}`,
        "Max-Forwards": "70", From: from, To: phoneFrom, "Call-ID": sipHeader(request, "call-id"), CSeq: `${cseq} BYE`,
      },
    });
    this.sendTeardown(transaction, text);
    return true;
  }

  // Module side ended an answered incoming call: BYE the phone (we were UAC).
  endIncomingByModule() {
    const transaction = this.phoneInvite;
    if (!transaction || transaction.state !== "active" || !transaction.rinfo) return false;
    const host = transaction.localHost || this.advertiseHost;
    const to = transaction.to || `<${transaction.binding.uri}>;tag=${transaction.toTag}`;
    transaction.state = "ending";
    const text = buildSipRequest({
      method: "BYE", uri: transaction.binding.uri,
      headers: {
        Via: `SIP/2.0/UDP ${host}:${this.port};branch=z9hG4bK${crypto.randomBytes(8).toString("hex")}`,
        "Max-Forwards": "70", From: `<sip:gateway@${host}>;tag=${transaction.localTag}`, To: to,
        "Call-ID": transaction.callId, CSeq: "2 BYE",
      },
    });
    this.sendTeardown(transaction, text);
    return true;
  }

  // A request is a Buffer/string; rinfo is the dgram remote address object.
  // Returns the response text, or null when the datagram must be ignored.
  handle(input, rinfo = { address: "127.0.0.1", port: 0 }) {
    const message = parseSipMessage(input);
    if (!message) return null;
    if (message.type === "response") { this.handleResponse(message, rinfo); return null; }
    if (message.method === "OPTIONS") {
      return buildSipResponse(message, 200, { headers: { Allow: ALLOW, Accept: "application/sdp" } });
    }
    if (message.method === "INVITE") return this.handleInvite(message, rinfo);
    if (message.method === "ACK") return this.handleAck(message);
    if (message.method === "CANCEL") return this.handleCancel(message);
    if (message.method === "BYE") return this.handleBye(message);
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
    if (this.pendingInvite) this.releaseDialog(this.pendingInvite);
    if (this.phoneInvite) this.releaseDialog(this.phoneInvite);
    this.inviteTransactions.clear();
    this.registrar.clear();
    const socket = this.socket;
    this.socket = null;
    if (!socket) return Promise.resolve();
    return new Promise((resolve) => { try { socket.close(resolve); } catch { resolve(); } });
  }
}

module.exports = { SipGatewayEndpoint, SipRegistrar, parseContact };
