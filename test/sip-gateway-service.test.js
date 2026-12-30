"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const dgram = require("node:dgram");
const { SipGatewayEndpoint } = require("../web/sip-gateway");
const { SipGatewayService } = require("../web/sip-gateway-service");
const { startSipGatewayIfConfigured, sipGatewayStatus } = require("../web/server");
const { SipRtpSession } = require("../web/sip-rtp");
const { parseSipMessage, sipHeader, parseDigestHeader, digestResponse, buildSipResponse } = require("../web/sip-message");
const { parseSdp, buildAudioAnswerSdp } = require("../web/sip-media");

function udpClient(t) {
  const client = dgram.createSocket("udp4");
  const queue = [], waiters = [];
  client.on("message", (buffer) => {
    const message = parseSipMessage(buffer.toString("utf8"));
    if (waiters.length) waiters.shift()(message); else queue.push(message);
  });
  t.after(() => new Promise((resolve) => client.close(resolve)));
  const ready = new Promise((resolve) => client.bind(0, "127.0.0.1", resolve));
  return {
    ready, address: () => client.address(),
    send: (text, port) => client.send(text, port, "127.0.0.1"),
    next: (timeoutMs = 1500) => new Promise((resolve, reject) => {
      if (queue.length) return resolve(queue.shift());
      const timer = setTimeout(() => reject(new Error("SIP reply timeout")), timeoutMs);
      waiters.push((message) => { clearTimeout(timer); resolve(message); });
    }),
  };
}

function fakeAudio() {
  const calls = [];
  return { calls, start: async () => { calls.push("start"); return true; }, stop: async () => { calls.push("stop"); return true; } };
}

function gatewayFixture(t, outbound = false) {
  const callHandler = { snapshot: async () => ({ ok: false }) };
  const endpoint = new SipGatewayEndpoint({ callHandler });
  const sent = [];
  endpoint.send = text => sent.push(parseSipMessage(text).method);
  const audio = fakeAudio();
  const rtp = { address: () => ({ port: 41000 }), setRemote: () => true, stop: async () => {} };
  const service = new SipGatewayService({ endpoint, rtp, audio });
  const tx = {
    state: "active", callId: "fixture", binding: { uri: "sip:test@localhost" },
    remoteMedia: { address: "127.0.0.1", port: 42000 }, rinfo: {}, branch: "fixture-branch",
    message: parseSipMessage(unsignedInvite()),
  };
  if (outbound) {
    endpoint.pendingInvite = tx;
    endpoint.inviteTransactions.set(tx.branch, tx);
  } else endpoint.phoneInvite = tx;
  const voice = { direction: outbound ? "outgoing" : "incoming", id: 1, state: "active", isVoice: true };
  const observe = (...voiceCalls) => service.applySnapshot({ ok: true, activity: 4, voiceCalls });
  t.after(() => service.stop());
  return { service, endpoint, audio, sent, voice, observe, tx };
}

const idle = { ok: true, activity: 0, voiceCalls: [] };
for (const outbound of [true, false]) {
  const direction = outbound ? "outgoing" : "incoming";
  test(direction + ": a missing CLCC row while CPAS is busy or unknown is not a hangup", async t => {
    const { service, sent, voice, observe, tx } = gatewayFixture(t, outbound);
    await observe(voice);
    for (const activity of [4, null, 3]) {
      await service.applySnapshot({ ...idle, activity });
      assert.equal(tx.state, "active");
      assert.deepEqual(sent, []);
      await observe(voice);
      assert.equal(service.audioOn, true);
    }
    assert.equal(await service.applySnapshot(idle), "bye");
  });

  test(direction + ": held or multiple calls pause audio; another call cannot inherit it", async t => {
    const { service, audio, voice, observe, sent } = gatewayFixture(t, outbound);
    await observe(voice);
    await observe({ ...voice, state: "held" });
    assert.equal(service.audioOn, false);
    await observe(voice);
    await observe(voice, { ...voice, id: 2, state: "waiting" });
    assert.equal(service.audioOn, false);
    await observe({ ...voice, id: 2 });
    assert.deepEqual(audio.calls, ["start", "stop", "start", "stop"]);
    assert.deepEqual(sent, ["BYE"]);
  });

  test(direction + ": lost BYE replies lead to bounded retries and release the call slot", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { service, endpoint, sent, voice, observe } = gatewayFixture(t, outbound);
    await observe(voice);
    await service.applySnapshot(idle);
    for (let i = 0; i < 70; i++) t.mock.timers.tick(500);
    assert.equal(endpoint.pendingInvite || endpoint.phoneInvite, null);
    assert.equal(endpoint.inviteTransactions.size, 0);
    assert.ok(sent.length > 1 && sent.length <= 12);
    const count = sent.length;
    t.mock.timers.tick(60000);
    assert.equal(sent.length, count);
    endpoint.registrar.put("next", { uri: "sip:next@localhost" }, { address: "127.0.0.1", port: 5061 }, 60);
    assert.equal(await observe({ ...voice, direction: "incoming", state: "incoming" }), "invite");
  });
}

test("stop fences an outstanding modem poll before it can restart audio", async t => {
  const { service, audio, voice, observe } = gatewayFixture(t);
  service.running = true;
  await observe(voice);
  let finish;
  service.callHandler.snapshot = () => new Promise(resolve => { finish = resolve; });
  const pending = service.pollOnce();
  await service.stop();
  finish({ ok: true, activity: 4, voiceCalls: [voice] });
  await pending;
  assert.deepEqual(audio.calls, ["start", "stop"]);
  assert.equal(service.audioOn, false);
});

test("an exited bridge is released before retrying, and only on the same active call", async t => {
  const { service, audio, voice, observe, sent } = gatewayFixture(t);
  await observe(voice);
  await service.audioTask;
  audio.disconnected = true;
  assert.equal(await observe(voice), "bridge_disconnected");
  await service.audioTask;
  assert.equal(service.audioState, "disconnected");
  audio.disconnected = false;
  await observe(voice);
  await service.audioTask;
  assert.equal(service.audioState, "connected");
  assert.deepEqual(audio.calls, ["start", "stop", "start"]);
  assert.deepEqual(sent, []);
  await observe({ ...voice, direction: "outgoing" });
  assert.equal(service.audioOn, false);
  assert.deepEqual(sent, ["BYE"]);
});

test("repeated calls clean up immediately after BYE, without old retry timers", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { service, endpoint, sent, voice, observe } = gatewayFixture(t);
  endpoint.registrar.put("test", { uri: "sip:test@localhost" }, { address: "127.0.0.1", port: 5061 }, 120);
  for (let i = 0; i < 10; i++) {
    if (i) {
      assert.equal(await observe({ ...voice, state: "incoming" }), "invite");
      endpoint.phoneInvite.state = "active";
      endpoint.phoneInvite.remoteMedia = { address: "127.0.0.1", port: 42000 };
    }
    await observe(voice);
    assert.equal(service.audioOn, true);
    const id = endpoint.phoneInvite.callId;
    await service.applySnapshot(idle);
    endpoint.handleResponse(parseSipMessage("SIP/2.0 200 OK\r\nCall-ID: " + id + "\r\nCSeq: 2 BYE\r\n\r\n"), {});
    assert.equal(endpoint.phoneInvite, null);
    assert.equal(service.audioOn, false);
  }
  t.mock.timers.tick(35000);
  assert.equal(sent.filter(method => method === "BYE").length, 10);
});

test("lost CANCEL final response expires; a late ringing response cannot reopen it", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { service, endpoint, tx } = gatewayFixture(t);
  tx.state = "ringing";
  await service.applySnapshot(idle);
  endpoint.handleResponse(parseSipMessage("SIP/2.0 180 Ringing\r\nCall-ID: fixture\r\nCSeq: 1 INVITE\r\n\r\n"), {});
  assert.equal(tx.state, "cancelling");
  for (let i = 0; i < 70; i++) t.mock.timers.tick(500);
  assert.equal(endpoint.phoneInvite, null);
});

function signedInvite(port, challengeNonce) {
  const uri = "sip:10086@dji4g";
  const response = digestResponse({ username: "alice", password: "secret", realm: "dji4g", nonce: challengeNonce, method: "INVITE", uri, nc: "00000001", cnonce: "service-cnonce" });
  const authorization = `Digest username="alice", realm="dji4g", nonce="${challengeNonce}", uri="${uri}", response="${response}", algorithm=MD5, qop=auth, nc=00000001, cnonce="service-cnonce"`;
  const body = buildAudioAnswerSdp({ address: "198.51.100.7", port: 41000 });
  return [
    `INVITE ${uri} SIP/2.0`, "Via: SIP/2.0/UDP 127.0.0.1:60001;branch=z9hG4bK-service-out",
    "Max-Forwards: 70", "From: <sip:alice@dji4g>;tag=from-service", "To: <sip:10086@dji4g>",
    "Call-ID: service-call-1", "CSeq: 1 INVITE", "Contact: <sip:alice@127.0.0.1:60001>",
    "Content-Type: application/sdp", `Content-Length: ${Buffer.byteLength(body)}`, "Authorization: " + authorization,
    "", body,
  ].join("\r\n");
}

function unsignedInvite() {
  const body = buildAudioAnswerSdp({ address: "198.51.100.7", port: 41000 });
  return [
    "INVITE sip:10086@dji4g SIP/2.0", "Via: SIP/2.0/UDP 127.0.0.1:60001;branch=z9hG4bK-service-challenge",
    "Max-Forwards: 70", "From: <sip:alice@dji4g>;tag=from-service", "To: <sip:10086@dji4g>",
    "Call-ID: service-call-1", "CSeq: 1 INVITE", "Contact: <sip:alice@127.0.0.1:60001>",
    "Content-Type: application/sdp", `Content-Length: ${Buffer.byteLength(body)}`, "", body,
  ].join("\r\n");
}

test("service turns an incoming module call into a phone INVITE and feeds the answer's RTP address to the media session", async (t) => {
  let answers = 0;
  const callHandler = { answer: async () => { answers += 1; return { ok: true }; }, snapshot: async () => ({ ok: false }) };
  const endpoint = new SipGatewayEndpoint({ users: { alice: "secret" }, host: "127.0.0.1", port: 0, advertiseHost: "192.0.2.10", callHandler });
  const rtp = new SipRtpSession({ host: "127.0.0.1" });
  const audio = fakeAudio();
  const service = new SipGatewayService({ endpoint, callHandler, rtp, audio });
  await endpoint.start();
  await rtp.start();
  t.after(() => Promise.all([rtp.stop(), endpoint.stop()]));
  const phone = udpClient(t);
  await phone.ready;
  const address = phone.address();
  endpoint.registrar.put("alice", { uri: `sip:alice@127.0.0.1:${address.port}` }, { address: "127.0.0.1", port: address.port }, 120);

  const ringingSnapshot = { ok: true, activity: 3, voiceCalls: [{ id: 4, direction: "incoming", state: "incoming", number: "10086", isVoice: true }] };
  assert.equal(await service.applySnapshot(ringingSnapshot), "invite");
  const invite = await phone.next();
  assert.equal(invite.method, "INVITE");
  assert.equal(parseSdp(invite.body).port, rtp.address().port);
  assert.equal(await service.applySnapshot(ringingSnapshot), "incoming_wait", "the same ring does not re-invite the phone");

  phone.send(buildSipResponse(invite, 200, {
    toTag: "phone-service-tag", headers: { "Content-Type": "application/sdp", Contact: `<sip:alice@127.0.0.1:${address.port}>` },
    body: buildAudioAnswerSdp({ address: "127.0.0.1", port: 42000 }),
  }), endpoint.address().port);
  const ack = await phone.next();
  assert.equal(ack.method, "ACK");
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(answers, 1);

  assert.equal(await service.applySnapshot({ ...ringingSnapshot, activity: 4, voiceCalls: [{ ...ringingSnapshot.voiceCalls[0], state: "active" }] }), "incoming_wait");
  assert.deepEqual(rtp.remote, { address: "127.0.0.1", port: 42000 });
  assert.deepEqual(audio.calls, ["start"]);

  assert.equal(await service.applySnapshot({ ok: true, activity: 0, voiceCalls: [] }), "bye");
  assert.deepEqual(audio.calls, ["start", "stop"]);
  const bye = await phone.next();
  assert.equal(bye.method, "BYE");
  assert.equal(sipHeader(bye, "cseq"), "2 BYE");
  assert.match(sipHeader(bye, "to"), /phone-service-tag/);
  assert.equal(await service.applySnapshot({ ok: true, activity: 0, voiceCalls: [] }), "incoming_wait", "no duplicate BYE while the transaction is ending");
  phone.send(buildSipResponse(bye, 200), endpoint.address().port);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(endpoint.phoneInvite, null);
});

test("service sends CANCEL to the phone when the module stops ringing before an answer", async (t) => {
  const callHandler = { answer: async () => ({ ok: true }), snapshot: async () => ({ ok: false }) };
  const endpoint = new SipGatewayEndpoint({ users: { alice: "secret" }, host: "127.0.0.1", port: 0, advertiseHost: "192.0.2.10", callHandler });
  const rtp = new SipRtpSession({ host: "127.0.0.1" });
  const service = new SipGatewayService({ endpoint, callHandler, rtp });
  await endpoint.start();
  await rtp.start();
  t.after(() => Promise.all([rtp.stop(), endpoint.stop()]));
  const phone = udpClient(t);
  await phone.ready;
  const address = phone.address();
  endpoint.registrar.put("alice", { uri: `sip:alice@127.0.0.1:${address.port}` }, { address: "127.0.0.1", port: address.port }, 120);

  const ring = { ok: true, activity: 3, voiceCalls: [{ id: 7, direction: "incoming", state: "incoming", number: "10086", isVoice: true }] };
  assert.equal(await service.applySnapshot(ring), "invite");
  const invite = await phone.next();
  assert.equal(invite.method, "INVITE");
  assert.equal(await service.applySnapshot({ ok: true, activity: 0, voiceCalls: [] }), "cancelled");
  const cancel = await phone.next();
  assert.equal(cancel.method, "CANCEL");
  assert.equal(sipHeader(cancel, "call-id"), sipHeader(invite, "call-id"));
  assert.equal(sipHeader(cancel, "via"), sipHeader(invite, "via"));
  assert.equal(sipHeader(cancel, "cseq"), "1 CANCEL");
  assert.equal(await service.applySnapshot({ ok: true, activity: 0, voiceCalls: [] }), "incoming_wait", "no duplicate CANCEL");

  phone.send(buildSipResponse(invite, 487, { toTag: "phone-cancel-tag" }), endpoint.address().port);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(endpoint.phoneInvite, null);
});

test("service accepts a ringing phone INVITE only once the module call is active, using our RTP port in SDP", async (t) => {
  let dialed = 0;
  const callHandler = { dial: async () => { dialed += 1; return { ok: true }; }, snapshot: async () => ({ ok: false }) };
  const endpoint = new SipGatewayEndpoint({ users: { alice: "secret" }, host: "127.0.0.1", port: 0, advertiseHost: "192.0.2.10", callHandler });
  const rtp = new SipRtpSession({ host: "127.0.0.1" });
  const audio = fakeAudio();
  const service = new SipGatewayService({ endpoint, callHandler, rtp, audio });
  await endpoint.start();
  await rtp.start();
  t.after(() => Promise.all([rtp.stop(), endpoint.stop()]));
  const phone = udpClient(t);
  await phone.ready;

  phone.send(unsignedInvite(), endpoint.address().port);
  const challenge = await phone.next();
  assert.equal(challenge.statusCode, 401);
  const digest = parseDigestHeader(sipHeader(challenge, "www-authenticate"));
  phone.send(signedInvite(endpoint.address().port, digest.nonce), endpoint.address().port);
  assert.equal((await phone.next()).statusCode, 100);
  assert.equal((await phone.next()).statusCode, 180);
  assert.equal(dialed, 1);
  assert.equal(endpoint.pendingInvite.state, "ringing");

  const active = { ok: true, activity: 4, voiceCalls: [{ id: 2, direction: "outgoing", state: "active", number: "10086", isVoice: true }] };
  assert.equal(await service.applySnapshot(active), "accept");
  const accepted = await phone.next();
  assert.equal(accepted.statusCode, 200);
  const answer = parseSdp(accepted.body);
  assert.deepEqual([answer.address, answer.port], ["192.0.2.10", rtp.address().port]);
  assert.deepEqual(rtp.remote, { address: "198.51.100.7", port: 41000 });
  assert.deepEqual(audio.calls, ["start"], "audio starts when the phone INVITE is accepted");
  assert.equal(await service.applySnapshot(active), "outbound_wait");

  assert.equal(await service.applySnapshot({ ok: true, activity: 0, voiceCalls: [] }), "bye");
  assert.deepEqual(audio.calls, ["start", "stop"]);
  const bye = await phone.next();
  assert.equal(bye.method, "BYE");
  assert.equal(sipHeader(bye, "cseq"), "2 BYE");
  assert.match(sipHeader(bye, "to"), /from-service/);
  phone.send(buildSipResponse(bye, 200), endpoint.address().port);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(endpoint.pendingInvite, null);
});

test("gateway startup is opt-in and refuses missing credentials without starting a service", async () => {
  const keys = ["ALLOW_SIP_GATEWAY", "ALLOW_CALL_ACTIONS", "SIP_GATEWAY_COM", "SIP_GATEWAY_USER", "SIP_GATEWAY_PASSWORD"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const savedError = console.error;
  console.error = () => {};
  try {
    delete process.env.ALLOW_SIP_GATEWAY;
    assert.equal(await startSipGatewayIfConfigured(), null);
    process.env.ALLOW_SIP_GATEWAY = "1";
    process.env.ALLOW_CALL_ACTIONS = "1";
    process.env.SIP_GATEWAY_COM = "COM3";
    delete process.env.SIP_GATEWAY_USER;
    delete process.env.SIP_GATEWAY_PASSWORD;
    assert.equal(await startSipGatewayIfConfigured(), null);
    assert.equal(sipGatewayStatus().running, false);
  } finally {
    console.error = savedError;
    for (const key of keys) if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
  }
});

test("service sends 480 to a ringing phone after the module call has disappeared for two polls", async (t) => {
  const callHandler = { dial: async () => ({ ok: true }), snapshot: async () => ({ ok: false }) };
  const endpoint = new SipGatewayEndpoint({ users: { alice: "secret" }, host: "127.0.0.1", port: 0, advertiseHost: "192.0.2.10", callHandler });
  const rtp = new SipRtpSession({ host: "127.0.0.1" });
  const service = new SipGatewayService({ endpoint, callHandler, rtp });
  await endpoint.start();
  await rtp.start();
  t.after(() => Promise.all([rtp.stop(), endpoint.stop()]));
  const phone = udpClient(t);
  await phone.ready;

  phone.send(unsignedInvite(), endpoint.address().port);
  const challenge = await phone.next();
  assert.equal(challenge.statusCode, 401);
  const digest = parseDigestHeader(sipHeader(challenge, "www-authenticate"));
  phone.send(signedInvite(endpoint.address().port, digest.nonce), endpoint.address().port);
  assert.equal((await phone.next()).statusCode, 100);
  assert.equal((await phone.next()).statusCode, 180);
  assert.equal(endpoint.pendingInvite.state, "ringing");

  const empty = { ok: true, activity: 0, voiceCalls: [] };
  const alerting = { ok: true, activity: 3, voiceCalls: [{ id: 2, direction: "outgoing", state: "alerting", isVoice: true }] };
  assert.equal(await service.applySnapshot(empty), "outbound_wait");
  assert.equal(await service.applySnapshot(alerting), "outbound_wait", "an alerting call resets the miss counter");
  assert.equal(await service.applySnapshot(empty), "outbound_wait");
  assert.equal(await service.applySnapshot(empty), "terminated");
  const reply = await phone.next();
  assert.equal(reply.statusCode, 480);
  assert.equal(endpoint.pendingInvite, null);
});

test("service start binds both sockets and stop also stops active call audio", async () => {
  const callHandler = { snapshot: async () => ({ ok: false }) };
  const endpoint = new SipGatewayEndpoint({ users: { alice: "secret" }, host: "127.0.0.1", port: 0, callHandler });
  const rtp = new SipRtpSession({ host: "127.0.0.1" });
  const audio = fakeAudio();
  const service = new SipGatewayService({ endpoint, callHandler, rtp, audio, pollIntervalMs: 60000 });
  await service.start();
  assert.ok(endpoint.socket);
  assert.ok(rtp.socket);
  assert.equal(service.running, true);
  service.ensureAudio(true);
  await Promise.resolve();
  assert.deepEqual(audio.calls, ["start"]);
  await service.stop();
  assert.equal(service.running, false);
  assert.equal(endpoint.socket, null);
  assert.equal(rtp.socket, null);
  assert.deepEqual(audio.calls, ["start", "stop"]);
});
