"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { validateSipGatewayConfig } = require("../web/server");

test("the Calls page ships an editable gateway settings form and loads its script after api.js", () => {
  const html = fs.readFileSync(path.join(__dirname, "../web/public/index.html"), "utf8");
  for (const id of ["sipGatewayForm", "sipGatewayEnabled", "sipGatewayUser", "sipGatewayPassword", "sipGatewayHost", "sipGatewayPort", "sipGatewayAdvertiseHost", "sipGatewayCom", "sipGatewayRtpPort", "sipGatewayAudio", "sipGatewaySaveBtn", "sipGatewayQuickBtn", "sipGatewayStopBtn"]) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.ok(html.indexOf('<script src="/api.js">') < html.indexOf('<script src="/remote-sip.js">'));
  assert.match(html, /id="sipGatewayPanel" open/);
  assert.match(html, /id="voiceSetupPanel" open/);
  assert.match(fs.readFileSync(path.join(__dirname, "../web/public/remote-sip.js"), "utf8"), /sip-gateway-config/);
});

function valid(overrides = {}) {
  return {
    enabled: true, user: "alice", password: "secret1", host: "127.0.0.1", port: 5060,
    advertiseHost: "", com: "com3", audioEnabled: true, rtpPort: 0, ...overrides,
  };
}

test("valid SIP gateway settings normalize COM/port and leave password untouched", () => {
  const result = validateSipGatewayConfig(valid({ password: " a b c d " }));
  assert.equal(result.ok, true);
  assert.equal(result.config.com, "COM3");
  assert.equal(result.config.port, 5060);
  assert.equal(result.config.password, " a b c d ");
  assert.equal(result.config.audioEnabled, true);
});

test("enabling the gateway requires a user, a 6+ character password, IPv4 host/port and COM port", () => {
  for (const [field, value, pattern] of [
    ["user", "", /username/i], ["user", "bad name", /username/i],
    ["password", "short", /password/i], ["host", "localhost", /listen host/i],
    ["port", 0, /port/i], ["port", 70000, /port/i], ["com", "", /COM/i],
    ["rtpPort", -1, /RTP/i], ["advertiseHost", "example.com", /Advertise/i],
  ]) {
    const result = validateSipGatewayConfig(valid({ [field]: value }));
    assert.equal(result.ok, false, field + "=" + value);
    assert.match(result.error, pattern);
  }
});

test("wildcard listen requires a reachable advertise host; disabled empty config is valid", () => {
  assert.match(validateSipGatewayConfig(valid({host: "0.0.0.0"})).error, /Advertise host/);
  assert.equal(validateSipGatewayConfig(valid({host: "0.0.0.0", advertiseHost: "100.64.0.2"})).ok, true);
  const off = validateSipGatewayConfig({enabled: false});
  assert.equal(off.ok, true);
  assert.equal(off.config.enabled, false);
  assert.equal(off.config.host, "127.0.0.1");
});
