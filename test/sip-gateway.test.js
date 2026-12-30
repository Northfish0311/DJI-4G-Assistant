"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const dgram = require("node:dgram");
const {
  parseSipMessage, sipHeader, sipHeaders, buildSipResponse,
  parseDigestHeader, digestResponse, SipDigestAuth, sipUriUser,
} = require("../web/sip-message");
const { SipGatewayEndpoint } = require("../web/sip-gateway");
const { parseSdp, buildAudioAnswerSdp } = require("../web/sip-media");

function registerRequest({ user = "alice", contact = "<sip:alice@127.0.0.1:60000>", expires = 120, authorization = "" } = {}) {
  const lines = [
    "REGISTER sip:dji4g SIP/2.0",
    "Via: SIP/2.0/UDP 127.0.0.1:60001;branch=z9hG4bK-test-1",
    "Max-Forwards: 70",
    `From: <sip:${user}@dji4g>;tag=from1`,
    `To: <sip:${user}@dji4g>`,
    "Call-ID: call-test-1",
    "CSeq: 1 REGISTER",
    `Contact: ${contact}`,
    `Expires: ${expires}`,
  ];
  if (authorization) lines.push("Authorization: " + authorization);
  lines.push("Content-Length: 0", "", "");
  return lines.join("\r\n");
}

function digestAuthHeader(auth, method, uri, { username = "alice", password = "secret", nc = "00000001", cnonce = "c0ffee" } = {}) {
  const challenge = parseDigestHeader(auth.challenge());
  const response = digestResponse({ username, password, realm: auth.realm, nonce: challenge.nonce, method, uri, nc, cnonce });
  return `Digest username="${username}", realm="${auth.realm}", nonce="${challenge.nonce}", uri="${uri}", response="${response}", algorithm=MD5, qop=auth, nc=${nc}, cnonce="${cnonce}"`;
}

function inviteRequest({ number = "10086", authorization = "", branch = "z9hG4bK-invite-1", callId = "invite-call-1", cseq = 1, offerAddress = "198.51.100.7", offerPort = 41000 } = {}) {
  const body = buildAudioAnswerSdp({ address: offerAddress, port: offerPort });
  const lines = [
    `INVITE sip:${number}@dji4g SIP/2.0`,
    `Via: SIP/2.0/UDP 127.0.0.1:60001;branch=${branch}`,
    "Max-Forwards: 70",
    "From: <sip:alice@dji4g>;tag=from-inv",
    `To: <sip:${number}@dji4g>`,
    `Call-ID: ${callId}`,
    `CSeq: ${cseq} INVITE`,
    "Contact: <sip:alice@127.0.0.1:60001>",
    "Content-Type: application/sdp",
    `Content-Length: ${Buffer.byteLength(body)}`,
  ];
  if (authorization) lines.push("Authorization: " + authorization);
  lines.push("", body);
  return lines.join("\r\n");
}

function udpClient(t, gateway) {
  const client = dgram.createSocket("udp4");
  const queue = [], waiters = [];
  client.on("message", (buffer) => {
    const message = parseSipMessage(buffer.toString("utf8"));
    if (waiters.length) waiters.shift()(message); else queue.push(message);
  });
  t.after(() => new Promise((resolve) => client.close(resolve)));
  const ready = new Promise((resolve) => client.bind(0, "127.0.0.1", resolve));
  return {
    ready,
    address: () => client.address(),
    send: (text) => client.send(text, gateway.address().port, "127.0.0.1"),
    next: (timeoutMs = 1500) => new Promise((resolve, reject) => {
      if (queue.length) return resolve(queue.shift());
      const timer = setTimeout(() => reject(new Error("SIP reply timeout")), timeoutMs);
      waiters.push((message) => { clearTimeout(timer); resolve(message); });
    }),
  };
}

test("authenticated INVITE dials once: 100 Trying, then 180 Ringing; busy and missing call handler are rejected", async (t) => {
  const dialed = [];
  let dialResult = { ok: true };
  const gateway = new SipGatewayEndpoint({
    users: { alice: "secret" }, realm: "dji4g", host: "127.0.0.1", port: 0,
    callHandler: { dial: async (number) => { dialed.push(number); return dialResult; } },
  });
  await gateway.start();
  t.after(() => gateway.stop());
  const udp = udpClient(t, gateway);
  await udp.ready;

  udp.send(inviteRequest());
  const challenge = await udp.next();
  assert.equal(challenge.statusCode, 401);
  const digest = parseDigestHeader(sipHeader(challenge, "www-authenticate"));
  assert.ok(digest.nonce);

  const uri = "sip:10086@dji4g";
  const response = digestResponse({ username: "alice", password: "secret", realm: "dji4g", nonce: digest.nonce, method: "INVITE", uri, nc: "00000001", cnonce: "invite-cnonce" });
  const authorization = `Digest username="alice", realm="dji4g", nonce="${digest.nonce}", uri="${uri}", response="${response}", algorithm=MD5, qop=auth, nc=00000001, cnonce="invite-cnonce"`;
  const authorized = inviteRequest({ authorization, branch: "z9hG4bK-invite-auth" });
  udp.send(authorized);
  const trying = await udp.next();
  const ringing = await udp.next();
  assert.equal(trying.type, "response");
  assert.equal(trying.statusCode, 100);
  assert.equal(ringing.statusCode, 180);
  assert.match(sipHeader(ringing, "to"), /;tag=/);
  assert.deepEqual(dialed, ["10086"]);

  // A retransmitted INVITE on the same branch must not dial a second time.
  udp.send(authorized);
  assert.equal((await udp.next()).statusCode, 180);
  assert.deepEqual(dialed, ["10086"]);

  const startAuthorizedInvite = async (options) => {
    udp.send(inviteRequest(options));
    const challenged = await udp.next();
    assert.equal(challenged.statusCode, 401);
    const digest = parseDigestHeader(sipHeader(challenged, "www-authenticate"));
    const uri = `sip:${options.number || "10086"}@dji4g`;
    const response = digestResponse({ username: "alice", password: "secret", realm: "dji4g", nonce: digest.nonce, method: "INVITE", uri, nc: "00000001", cnonce: "retry-cnonce" });
    const authorization = `Digest username="alice", realm="dji4g", nonce="${digest.nonce}", uri="${uri}", response="${response}", algorithm=MD5, qop=auth, nc=00000001, cnonce="retry-cnonce"`;
    udp.send(inviteRequest({ ...options, authorization }));
  };

  // A second call while this one is ringing gets 486 Busy Here, without dialing.
  await startAuthorizedInvite({ branch: "z9hG4bK-invite-other", callId: "invite-call-2" });
  assert.equal((await udp.next()).statusCode, 486);
  assert.deepEqual(dialed, ["10086"]);

  // After the AT dial fails with BUSY, a fresh transaction maps to 486 and
  // releases the pending slot.
  gateway.pendingInvite = null;
  dialResult = { ok: false, code: "BUSY" };
  await startAuthorizedInvite({ branch: "z9hG4bK-invite-3", callId: "invite-call-3" });
  assert.equal((await udp.next()).statusCode, 100);
  assert.equal((await udp.next()).statusCode, 486);
  assert.equal(gateway.pendingInvite, null);
  assert.deepEqual(dialed, ["10086", "10086"]);
});

test("after ringing, a 200 OK carries the PCMU answer, ACK activates the dialog and BYE hangs up the module", async (t) => {
  let hangupCount = 0;
  const gateway = new SipGatewayEndpoint({
    users: { alice: "secret" }, host: "127.0.0.1", port: 0, advertiseHost: "192.0.2.10",
    callHandler: { dial: async () => ({ ok: true }), hangup: async () => { hangupCount += 1; return { ok: true }; } },
  });
  await gateway.start();
  t.after(() => gateway.stop());
  const udp = udpClient(t, gateway);
  await udp.ready;

  udp.send(inviteRequest());
  const challenged = await udp.next();
  const digest = parseDigestHeader(sipHeader(challenged, "www-authenticate"));
  const uri = "sip:10086@dji4g";
  const response = digestResponse({ username: "alice", password: "secret", realm: "dji4g", nonce: digest.nonce, method: "INVITE", uri, nc: "00000001", cnonce: "media-cnonce" });
  const authorization = `Digest username="alice", realm="dji4g", nonce="${digest.nonce}", uri="${uri}", response="${response}", algorithm=MD5, qop=auth, nc=00000001, cnonce="media-cnonce"`;
  udp.send(inviteRequest({ authorization, branch: "z9hG4bK-invite-media" }));
  assert.equal((await udp.next()).statusCode, 100);
  assert.equal((await udp.next()).statusCode, 180);

  assert.deepEqual(gateway.pendingInvite.remoteMedia, { address: "198.51.100.7", port: 41000 });
  assert.equal(gateway.acceptInvite({ localPort: 41234 }), true);
  const accepted = await udp.next();
  assert.equal(accepted.statusCode, 200);
  assert.equal(sipHeader(accepted, "content-type"), "application/sdp");
  const sdp = parseSdp(accepted.body);
  assert.deepEqual([sdp.address, sdp.port, sdp.pcmu], ["192.0.2.10", 41234, true], "answer advertises the local RTP port, not the offer's port");
  const to = sipHeader(accepted, "to"), from = sipHeader(accepted, "from");

  const ack = [
    "ACK sip:dji4g SIP/2.0", "Via: SIP/2.0/UDP 127.0.0.1:60001;branch=z9hG4bK-ack",
    `From: ${from}`, `To: ${to}`, "Call-ID: invite-call-1", "CSeq: 1 ACK", "Content-Length: 0", "", "",
  ].join("\r\n");
  udp.send(ack);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(gateway.pendingInvite.state, "active");
  assert.deepEqual(gateway.pendingInvite.remoteMedia, { address: "198.51.100.7", port: 41000 });
  assert.deepEqual(gateway.pendingInvite.localMedia, { address: "192.0.2.10", port: 41234 });

  const bye = [
    "BYE sip:dji4g SIP/2.0", "Via: SIP/2.0/UDP 127.0.0.1:60001;branch=z9hG4bK-bye",
    `From: ${from}`, `To: ${to}`, "Call-ID: invite-call-1", "CSeq: 2 BYE", "Content-Length: 0", "", "",
  ].join("\r\n");
  udp.send(bye);
  assert.equal((await udp.next()).statusCode, 200);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(hangupCount, 1);
  assert.equal(gateway.pendingInvite, null);
});

test("an incoming module call invites the registered phone, ACKs its 200 OK and calls AT answer", async (t) => {
  let answers = 0, hangups = 0;
  const gateway = new SipGatewayEndpoint({
    users: { alice: "secret" }, host: "127.0.0.1", port: 0, advertiseHost: "192.0.2.10",
    callHandler: { answer: async () => { answers += 1; return { ok: true }; }, hangup: async () => { hangups += 1; return { ok: true }; } },
  });
  await gateway.start();
  t.after(() => gateway.stop());
  const udp = udpClient(t, gateway);
  await udp.ready;
  const phone = udp.address();
  gateway.registrar.put("alice", { uri: `sip:alice@127.0.0.1:${phone.port}` }, { address: "127.0.0.1", port: phone.port }, 120);

  assert.equal(gateway.inviteRegistered({ number: "10086", mediaPort: 41000 }), true);
  const invite = await udp.next();
  assert.equal(invite.type, "request");
  assert.equal(invite.method, "INVITE");
  assert.equal(sipUriUser(sipHeader(invite, "to")), "alice");
  assert.match(sipHeader(invite, "from"), /;tag=/);
  const offer = parseSdp(invite.body);
  assert.deepEqual([offer.address, offer.port, offer.pcmu], ["192.0.2.10", 41000, true]);
  assert.equal(gateway.phoneInvite.state, "calling");

  udp.send(buildSipResponse(invite, 200, {
    toTag: "phone-tag", headers: { "Content-Type": "application/sdp", Contact: `<sip:alice@127.0.0.1:${phone.port}>` },
    body: buildAudioAnswerSdp({ address: "127.0.0.1", port: 42000 }),
  }));
  const ack = await udp.next();
  assert.equal(ack.type, "request");
  assert.equal(ack.method, "ACK");
  assert.match(sipHeader(ack, "to"), /phone-tag/);
  assert.equal(sipHeader(ack, "cseq"), "1 ACK");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(answers, 1);
  assert.equal(gateway.phoneInvite.state, "active");
  assert.deepEqual(gateway.phoneInvite.remoteMedia, { address: "127.0.0.1", port: 42000 });

  // The phone ends the incoming call: 200 OK back and hang up the module call.
  udp.send([
    "BYE sip:dji4g SIP/2.0", "Via: SIP/2.0/UDP 127.0.0.1:60001;branch=z9hG4bK-phone-bye",
    `From: ${sipHeader(ack, "to")}`, `To: ${sipHeader(ack, "from")}`, `Call-ID: ${sipHeader(ack, "call-id")}`,
    "CSeq: 2 BYE", "Content-Length: 0", "", "",
  ].join("\r\n"));
  assert.equal((await udp.next()).statusCode, 200);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(hangups, 1);
  assert.equal(gateway.phoneInvite, null);
});

test("phone CANCEL while ringing: 200 OK for CANCEL, 487 for the INVITE, and hang up the module", async (t) => {
  let hangups = 0;
  const gateway = new SipGatewayEndpoint({
    users: { alice: "secret" }, host: "127.0.0.1", port: 0, advertiseHost: "192.0.2.10",
    callHandler: { dial: async () => ({ ok: true }), hangup: async () => { hangups += 1; return { ok: true }; } },
  });
  await gateway.start();
  t.after(() => gateway.stop());
  const udp = udpClient(t, gateway);
  await udp.ready;

  udp.send(inviteRequest());
  const challenge = await udp.next();
  const digest = parseDigestHeader(sipHeader(challenge, "www-authenticate"));
  const uri = "sip:10086@dji4g";
  const response = digestResponse({ username: "alice", password: "secret", realm: "dji4g", nonce: digest.nonce, method: "INVITE", uri, nc: "00000001", cnonce: "cancel-cnonce" });
  const authorization = `Digest username="alice", realm="dji4g", nonce="${digest.nonce}", uri="${uri}", response="${response}", algorithm=MD5, qop=auth, nc=00000001, cnonce="cancel-cnonce"`;
  const signed = inviteRequest({ authorization, branch: "z9hG4bK-cancel-invite" });
  udp.send(signed);
  assert.equal((await udp.next()).statusCode, 100);
  assert.equal((await udp.next()).statusCode, 180);
  const invite = parseSipMessage(signed);

  udp.send([
    "CANCEL sip:10086@dji4g SIP/2.0", `Via: ${sipHeader(invite, "via")}`,
    `From: ${sipHeader(invite, "from")}`, `To: ${sipHeader(invite, "to")}`,
    `Call-ID: ${sipHeader(invite, "call-id")}`, "CSeq: 1 CANCEL", "Content-Length: 0", "", "",
  ].join("\r\n"));
  const codes = [(await udp.next()).statusCode, (await udp.next()).statusCode].sort();
  assert.deepEqual(codes, [200, 487]);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(hangups, 1);
  assert.equal(gateway.pendingInvite, null);
});

test("INVITE without a call handler is 503 and invalid destination numbers are 404", async (t) => {
  const gateway = new SipGatewayEndpoint({ users: { alice: "secret" }, host: "127.0.0.1", port: 0 });
  await gateway.start();
  t.after(() => gateway.stop());
  const udp = udpClient(t, gateway);
  await udp.ready;

  const first = inviteRequest();
  udp.send(first);
  const challenge = await udp.next();
  const digest = parseDigestHeader(sipHeader(challenge, "www-authenticate"));
  const sign = (uri) => {
    const response = digestResponse({ username: "alice", password: "secret", realm: "dji4g", nonce: digest.nonce, method: "INVITE", uri, nc: "00000001", cnonce: "no-handler" });
    return `Digest username="alice", realm="dji4g", nonce="${digest.nonce}", uri="${uri}", response="${response}", algorithm=MD5, qop=auth, nc=00000001, cnonce="no-handler"`;
  };
  udp.send(inviteRequest({ authorization: sign("sip:10086@dji4g"), branch: "z9hG4bK-nohandler" }));
  assert.equal((await udp.next()).statusCode, 503);

  const noNumber = inviteRequest({ number: "abc", branch: "z9hG4bK-badnumber" });
  // A fresh challenge is needed because the previous nonce count was consumed.
  udp.send(noNumber);
  const secondChallenge = await udp.next();
  const second = parseDigestHeader(sipHeader(secondChallenge, "www-authenticate"));
  const uri = "sip:abc@dji4g";
  const response = digestResponse({ username: "alice", password: "secret", realm: "dji4g", nonce: second.nonce, method: "INVITE", uri, nc: "00000001", cnonce: "bad-number" });
  const authorization = `Digest username="alice", realm="dji4g", nonce="${second.nonce}", uri="${uri}", response="${response}", algorithm=MD5, qop=auth, nc=00000001, cnonce="bad-number"`;
  udp.send(inviteRequest({ number: "abc", branch: "z9hG4bK-badnumber-2", authorization }));
  assert.equal((await udp.next()).statusCode, 404);
});

test("parses SIP requests, folded headers and replies, and ignores garbage", () => {
  const raw = [
    "REGISTER sip:dji4g SIP/2.0",
    "Via: SIP/2.0/UDP 127.0.0.1:60001;branch=z9hG4bK-1",
    "From: <sip:alice@dji4g>;tag=a",
    "To: <sip:alice@dji4g>",
    "Call-ID: c1",
    "CSeq: 1 REGISTER",
    "Contact: <sip:alice@127.0.0.1:60000>",
    " ;expires=120",
    "content-length: 4",
    "",
    "body",
  ].join("\r\n");
  const message = parseSipMessage(raw);
  assert.equal(message.type, "request");
  assert.equal(message.method, "REGISTER");
  assert.equal(message.uri, "sip:dji4g");
  assert.match(sipHeader(message, "contact"), /expires=120/);
  assert.equal(message.body, "body");
  assert.equal(sipHeader(message, "content-length"), "4");
  assert.equal(sipUriUser(sipHeader(message, "to")), "alice");
  assert.equal(parseSipMessage(""), null);
  assert.equal(parseSipMessage("hello"), null);

  const response = parseSipMessage(buildSipResponse(message, 401, { headers: { "WWW-Authenticate": "Digest realm=\"dji4g\"" }, body: "oops" }));
  assert.equal(response.type, "response");
  assert.equal(response.statusCode, 401);
  assert.equal(sipHeader(response, "content-length"), "4");
  assert.equal(response.body, "oops");
  assert.deepEqual(sipHeaders(response, "via"), sipHeaders(message, "via"));
  assert.match(sipHeader(response, "to"), /;tag=/);

  const trying = parseSipMessage(buildSipResponse(message, 100));
  assert.equal(sipHeader(trying, "to"), sipHeader(message, "to"));
});

test("Digest auth accepts a valid REGISTER and rejects missing, wrong and replayed credentials", () => {
  let now = Date.UTC(2026, 11, 30, 12, 0, 0);
  const auth = new SipDigestAuth({ users: { alice: "secret" }, realm: "dji4g", now: () => now });
  const uri = "sip:dji4g";
  const noAuth = parseSipMessage(registerRequest());
  assert.equal(auth.verify(noAuth, "alice").status, "missing");

  const validMessage = parseSipMessage(registerRequest({ authorization: digestAuthHeader(auth, "REGISTER", uri) }));
  const valid = auth.verify(validMessage, "alice");
  assert.deepEqual([valid.ok, valid.status, valid.username], [true, "ok", "alice"]);
  assert.equal(auth.verify(validMessage, "alice").status, "invalid", "same nonce count is a replay");

  const wrongPass = parseSipMessage(registerRequest({ authorization: digestAuthHeader(auth, "REGISTER", uri, { password: "nope", nc: "00000002", cnonce: "wrong" }) }));
  assert.equal(auth.verify(wrongPass, "alice").status, "invalid");

  const wrongUser = parseSipMessage(registerRequest({ authorization: digestAuthHeader(auth, "REGISTER", uri, { nc: "00000003", cnonce: "other" }), user: "bob" }));
  assert.equal(auth.verify(wrongUser, "bob").status, "invalid");
});

test("an expired Digest nonce is reported as stale, not silently accepted", () => {
  let now = Date.UTC(2026, 11, 30, 12, 0, 0);
  const auth = new SipDigestAuth({ users: { alice: "secret" }, realm: "dji4g", now: () => now, nonceTtlMs: 1000 });
  const message = parseSipMessage(registerRequest({ authorization: digestAuthHeader(auth, "REGISTER", "sip:dji4g") }));
  now += 2000;
  assert.equal(auth.verify(message, "alice").status, "stale");
});

test("UDP loopback: 401 challenge, authenticated REGISTER is stored, and a replayed nonce is rejected", async (t) => {
  const gateway = new SipGatewayEndpoint({ users: { alice: "secret" }, realm: "dji4g", host: "127.0.0.1", port: 0 });
  await gateway.start();
  t.after(() => gateway.stop());
  const client = dgram.createSocket("udp4");
  await new Promise((resolve) => client.bind(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => client.close(resolve)));
  const port = gateway.address().port;

  const exchange = (text) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { client.removeListener("message", onMessage); reject(new Error("SIP reply timeout")); }, 2000);
    const onMessage = (buffer) => { clearTimeout(timer); client.removeListener("message", onMessage); resolve(parseSipMessage(buffer.toString("utf8"))); };
    client.on("message", onMessage);
    client.send(text, port, "127.0.0.1");
  });

  const challenge = await exchange(registerRequest());
  assert.equal(challenge.type, "response");
  assert.equal(challenge.statusCode, 401);
  const challengeHeader = parseDigestHeader(sipHeader(challenge, "www-authenticate"));
  assert.equal(challengeHeader.qop, "auth");
  assert.equal(challengeHeader.realm, "dji4g");

  const uri = "sip:dji4g", nc = "00000001", cnonce = "abc123";
  const response = digestResponse({ username: "alice", password: "secret", realm: "dji4g", nonce: challengeHeader.nonce, method: "REGISTER", uri, nc, cnonce });
  const authorization = `Digest username="alice", realm="dji4g", nonce="${challengeHeader.nonce}", uri="${uri}", response="${response}", algorithm=MD5, qop=auth, nc=${nc}, cnonce="${cnonce}"`;
  const ok = await exchange(registerRequest({ authorization }));
  assert.equal(ok.statusCode, 200);
  assert.equal(gateway.registrar.get("alice").uri, "sip:alice@127.0.0.1:60000");

  const replay = await exchange(registerRequest({ authorization }));
  assert.equal(replay.statusCode, 401, "reusing the same nonce count is rejected");
  assert.equal(gateway.registrar.get("alice").uri, "sip:alice@127.0.0.1:60000");
});

test("OPTIONS answers without auth; unknown methods get 405; malformed datagrams are ignored", () => {
  const gateway = new SipGatewayEndpoint({ users: { alice: "secret" } });
  const options = parseSipMessage([
    "OPTIONS sip:dji4g SIP/2.0", "Via: SIP/2.0/UDP 127.0.0.1:60001;branch=z9hG4bK-o",
    "From: <sip:alice@dji4g>;tag=1", "To: <sip:alice@dji4g>", "Call-ID: o1", "CSeq: 1 OPTIONS",
    "Content-Length: 0", "", "",
  ].join("\r\n"));
  assert.equal(parseSipMessage(gateway.handle(options.raw)).statusCode, 200);
  const message = parseSipMessage(options.raw.replace(/OPTIONS/g, "MESSAGE"));
  assert.equal(parseSipMessage(gateway.handle(message.raw)).statusCode, 405);
  assert.equal(gateway.handle("not a sip packet"), null);
});
