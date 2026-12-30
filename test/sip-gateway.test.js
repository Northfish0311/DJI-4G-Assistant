"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const dgram = require("node:dgram");
const {
  parseSipMessage, sipHeader, sipHeaders, buildSipResponse,
  parseDigestHeader, digestResponse, SipDigestAuth, sipUriUser,
} = require("../web/sip-message");
const { SipGatewayEndpoint } = require("../web/sip-gateway");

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
  const invite = parseSipMessage(options.raw.replace(/OPTIONS/g, "INVITE"));
  assert.equal(parseSipMessage(gateway.handle(invite.raw)).statusCode, 405);
  assert.equal(gateway.handle("not a sip packet"), null);
});
