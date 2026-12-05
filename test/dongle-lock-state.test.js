const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// The network page reports whether dongle data is blocked. A wrong label here is worse than
// no label: it can tell someone their traffic is protected when it is not, so each state is
// asserted together with the buttons it must disable.
const SOURCE = fs.readFileSync(path.join(__dirname, "../web/public/init.js"), "utf8");

function extract(name) {
  const start = SOURCE.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `missing ${name}`);
  let depth = 0, began = false;
  for (let i = start; i < SOURCE.length; i += 1) {
    if (SOURCE[i] === "{") { depth += 1; began = true; }
    else if (SOURCE[i] === "}") {
      depth -= 1;
      if (began && depth === 0) return SOURCE.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated ${name}`);
}

function harness(initial) {
  const nodes = {
    "#dongleDataLockState": {dataset: {}, textContent: ""},
    "#blockDataBtn": {disabled: false},
    "#unblockDataBtn": {disabled: false},
  };
  const context = vm.createContext({
    state: {...initial},
    t: (key) => key,
    document: {querySelector: (selector) => nodes[selector] || null},
  });
  vm.runInContext(extract("renderDongleLockState"), context, {filename: "init.js"});
  return {context, nodes};
}

test("a blocked adapter says so and offers only Allow", () => {
  const {context, nodes} = harness({dongleLockState: true});
  context.renderDongleLockState();
  assert.equal(nodes["#dongleDataLockState"].dataset.i18n, "lockStatusBlocked");
  assert.equal(nodes["#dongleDataLockState"].textContent, "lockStatusBlocked");
  assert.equal(nodes["#blockDataBtn"].disabled, true);
  assert.equal(nodes["#unblockDataBtn"].disabled, false);
});

test("an allowed adapter offers only Block", () => {
  const {context, nodes} = harness({dongleLockState: false});
  context.renderDongleLockState();
  assert.equal(nodes["#dongleDataLockState"].dataset.i18n, "lockStatusAllowed");
  assert.equal(nodes["#blockDataBtn"].disabled, false);
  assert.equal(nodes["#unblockDataBtn"].disabled, true);
});

test("an absent module disables both actions", () => {
  const {context, nodes} = harness({dongleLockState: "absent"});
  context.renderDongleLockState();
  assert.equal(nodes["#dongleDataLockState"].dataset.i18n, "lockStatusAbsent");
  assert.equal(nodes["#blockDataBtn"].disabled, true);
  assert.equal(nodes["#unblockDataBtn"].disabled, true);
});

test("an unknown state never claims protection and leaves actions alone", () => {
  const {context, nodes} = harness({dongleLockState: null});
  context.renderDongleLockState();
  assert.equal(nodes["#dongleDataLockState"].dataset.i18n, "lockStatusUnknown");
  assert.equal(nodes["#blockDataBtn"].disabled, false);
  assert.equal(nodes["#unblockDataBtn"].disabled, false);
});

test("SMS serial check requires an OK response and distinguishes storage details", () => {
  const {context} = harness({});
  vm.runInContext(extract("smsPortCheckKey"), context, {filename: "init.js"});
  assert.equal(context.smsPortCheckKey({httpOk:true, data:{ok:true, stdout:'+CPMS: "MT",1,23\r\nOK'}}), "smsPortCheckReady");
  assert.equal(context.smsPortCheckKey({httpOk:true, data:{ok:true, stdout:"OK"}}), "smsPortCheckNoStorage");
  assert.equal(context.smsPortCheckKey({httpOk:false, data:{ok:true, stdout:'+CPMS: "MT",1,23'}}), "smsPortCheckFailed");
});

test("SMS serial check uses only the read-only CPMS query", () => {
  const source = extract("requestSmsPortCheck");
  assert.ok(source.includes('JSON.stringify({command:"AT+CPMS?"})'));
  assert.match(source, /AbortSignal\.timeout\(35000\)/);
  assert.doesNotMatch(source, /AT\+CMGL|AT\+CMGR|AT\+CMGD/);
});
