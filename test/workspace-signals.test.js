const test = require("node:test"), assert = require("node:assert/strict"), vm = require("node:vm");
const {readAppSource} = require("./helpers/app-source");
const source = readAppSource();
test("two signal monitors distinguish speech from silence and release both taps without recording", () => {
  const els = new Map(), document={querySelector(id) {
    if(!els.has(id)) els.set(id,{dataset:{}}); return els.get(id);
  }};
  let created=0, disconnected=0, closed=0, cleared=0, next;
  class FakeContext {
    state="running";
    createMediaStreamSource() { return {connect(){},disconnect(){disconnected++;}}; }
    createAnalyser(){const amplitude=created++ ? 0 : 0.2;return {getFloatTimeDomainData:a=>a.fill(amplitude),disconnect(){disconnected++;}};}
    resume(){return Promise.resolve();} close(){closed++;return Promise.resolve();}
  }
  const c=vm.createContext({document, AudioContext:FakeContext,t:key=>key,setInterval:f=>{next=f;return 1;},clearInterval:()=>{cleared++;}});
  vm.runInContext(source.slice(source.indexOf("function observeAudioSignals("),source.indexOf("async function prepareLocalCallAudio(")),c);
  const evidence={signals:[null,null],signal(i,on){this.signals[i] ||= on;}};
  const mic={active:true}, stop=c.observeAudioSignals(mic,{active:true},evidence);
  assert.deepEqual(evidence.signals,[true,false]);
  assert.equal(els.get("#micSignalValue").textContent,"audioSignal");assert.equal(els.get("#modemSignalValue").textContent,"audioQuiet");
  mic.active=false;next();assert.equal(els.get("#micSignalValue").textContent,"meterUnavailable");
  assert.deepEqual(evidence.signals,[true,false]);
  stop();assert.deepEqual([disconnected,closed,cleared],[4,1,1]);assert.equal(els.get("#audioSignals").hidden,true);
});
test("default IPv4 label does not guess when no route, read failure or equal priorities occur", () => {
  const details = {defaultRouteName6:{},routeTarget4:{},routeTarget6:{}};
  let text;const state={},c=vm.createContext({state,renderHeroStatus:()=>{},document:{getElementById:id=>details[id],querySelector:()=>({set textContent(v){text=v;}})},t:(k,p)=>k+(p?.names||"")});
  vm.runInContext(source.slice(source.indexOf("function renderDefaultRoute("),source.indexOf("function smsStatus(")),c);
  for(const [names,label] of [[undefined,"--"],[null,"routeUnavailable"],[[],"routeAbsent"],[["WLAN"],"WLAN"],[["USB","WLAN"],"routeTieUSB / WLAN"]]){
    state.routeNames=names;c.renderDefaultRoute();assert.equal(text,label);
  }
  state.routeKind="module";
  state.routeDetails={ipv6:{names:[]},target4:{names:["VPN"],kind:"vpn"},target6:{names:null}};
  c.renderDefaultRoute();
  assert.equal(text,"routeTieUSB / WLAN");
  assert.equal(details.defaultRouteName6.textContent,"routeAbsent");
  assert.equal(details.routeTarget4.textContent,"VPN · routeKindVpn");
  assert.equal(details.routeTarget6.textContent,"routeUnavailable");
});
