const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readAppSource } = require("./helpers/app-source");

const source = readAppSource();

test("removing the SIM clears the old ICCID from the first-screen card status", () => {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, { textContent: "", hidden: false, value: "", dataset: {}, replaceChildren() {}, setAttribute() {} });
    return elements.get(id);
  };
  let state;
  const context = vm.createContext({
    Map, Set,
    localStorage: { getItem: () => "zh" }, navigator: { language: "zh" },
    document: { querySelector: element, getElementById: element },
    resetNetworkSnapshot() {}, setSmsFeedback() {}, renderLastCallReport() {}, stopAudioBridge() {},
    renderEuiccInventory(data) { state.euiccInventory = data.eids; }, setNativeSmsPane() {}, renderSms() {}, renderSummary() {},
  });
  vm.runInContext(require("./helpers/browser-state.cjs"), context);
  state = vm.runInContext("state", context);
  vm.runInContext(source.slice(source.indexOf("function parkCardDrafts()"), source.indexOf("function setBusy(")), context);
  vm.runInContext(source.slice(source.indexOf("function registrationLabel("), source.indexOf("function csqToDbm(")), context);

  state.iccid = "89852342022517257852";
  state.revealCardIds = true;
  state.activeEid = "E1";
  state.euiccInventory = [{ eid: "E1", profiles: [{ profileState: "enabled", serviceProviderName: "CMLINK" }] }];
  state.cardSignature = "old-card";
  assert.equal(context.heroCardLabel(), "CMLINK");

  context.clearCardView();

  assert.equal(state.iccid, "");
  assert.equal(state.euiccInventory.length, 0);
  assert.equal(state.cardSignature, null);
  assert.equal(context.heroCardLabel(), context.t("notDetected"));
});
