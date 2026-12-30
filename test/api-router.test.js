"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { apiRouteCount, resolveApiRoute } = require("../web/server");

test("API endpoints are registered in one path lookup table", () => {
  assert.equal(apiRouteCount, 50);
  assert.equal(typeof resolveApiRoute("/api/module-status", "GET"), "function");
  assert.equal(typeof resolveApiRoute("/api/sms-list", "POST"), "function");
  assert.equal(typeof resolveApiRoute("/api/sms-send", "POST"), "function");
  assert.equal(resolveApiRoute("/api/sms-send", "GET"), undefined);
  assert.equal(typeof resolveApiRoute("/api/sip-gateway-status", "GET"), "function");
  assert.equal(typeof resolveApiRoute("/api/sip-gateway-config", "POST"), "function");
  assert.equal(resolveApiRoute("/api/sip-gateway-config", "GET"), undefined);
  assert.equal(resolveApiRoute("/api/unknown", "GET"), undefined);
});
