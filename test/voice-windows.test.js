const test = require("node:test");
const assert = require("node:assert/strict");
const {EventEmitter} = require("node:events");
const {PassThrough} = require("node:stream");
const {voiceController} = require("../desktop/voice");

function fixture(verify = async () => true, timeout = 1000) {
  const origin = "http://127.0.0.1:8787";
  const mainFrame = {url:origin + "/"};
  const win = {isDestroyed:()=>false,webContents:{mainFrame}};
  const event = {sender:win.webContents,senderFrame:mainFrame};
  const children = [];
  const controller = voiceController({
    verify, origin, timeout, root: "fixture", windowFor:()=>win,
    launch(file,args,options) {
      assert.match(file,/VoiceBridge\.exe$/);
      assert.deepEqual(args,["--bridge"]);
      assert.equal(options.windowsHide,true);
      const child = Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),killed:false});
      child.kill = () => {
        child.killed = true;
        child.stdout.end();
        child.emit("close",1);
      };
      children.push(child);
      return child;
    },
  });
  const devices = {Mic:"mic",Speaker:"speaker",ModemIn:"modem input",ModemOut:"modem output"};
  const run = (action,id=1) => controller.handle(event,action,{id,devices});
  return {controller,children,event,devices,run};
}

test("only the local main frame with a verified active session may launch WASAPI", async () => {
  for (const change of ["no call","frame","origin","device"]) {
    const f=fixture(async () => change !== "no call");
    if(change==="frame") f.event.senderFrame={...f.event.senderFrame};
    if(change==="origin") f.event.senderFrame.url="http://example.com/";
    if(change==="device") f.devices.Mic="bad\nPING";
    assert.equal((await f.run("start")).ok,false);
    assert.equal(f.children.length,0);
  }
});

test("closing the window during the AT check cancels without opening a microphone", async () => {
  let resolve;
  const f=fixture(()=>new Promise(done=>{resolve=done;}));
  const pending=f.run("start");
  f.controller.stop();
  resolve(true);
  assert.equal((await pending).ok,false);
  assert.equal(f.children.length,0);
});

test("WASAPI sends only endpoint labels over stdin and bounds one process per session", async () => {
  const f=fixture();
  const pending=f.run("start");
  await Promise.resolve();
  const child=f.children[0];
  assert.deepEqual(JSON.parse(child.stdin.read().toString()), f.devices);
  child.stdout.write("READY\nLEVEL 200 40 160 160 0 0\n");
  assert.equal((await pending).ok,true);
  assert.equal((await f.run("start",2)).ok,false);
  assert.deepEqual((await f.run("levels")).levels,[200,40,160,160,0,0]);
  assert.equal(child.stdin.read().toString(),"PING\n");
  await f.run("stop",2);
  assert.equal(child.killed,false);
  await f.run("stop");
  assert.equal(child.killed,true);
  assert.equal((await f.run("levels")).ok,false);
});

test("fallback is allowed only after the helper exits, never on cancellation", async () => {
  for(const cancelled of [true,false]) {
    const f=fixture();
    const pending=f.run("start");
    await Promise.resolve();
    if(cancelled) await f.run("stop");
    else f.children[0].kill();
    assert.deepEqual(await pending,{ok:false,fallback:!cancelled});
  }
});

test("an unresponsive native startup stops before a second session", async () => {
  const f=fixture(async()=>true,15);
  const result=await f.run("start");
  assert.equal(result.ok,false);
  assert.equal(f.children[0].killed,true);
});
