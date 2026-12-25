const path = require("node:path");
const {spawn} = require("node:child_process");
const {createInterface} = require("node:readline");
const {trustedSender} = require("./trusted-sender");

// Only Electron's main frame may open a local microphone. No HTTP endpoint
// starts this process. A dead page loses its lease even if Chromium hangs.
function voiceController({windowFor, origin, root, verify, launch = spawn, timeout = 5000}) {
  let current = null;
  const failure = {ok:false};
  function stop() {
    const session = current;
    if (!session || session.cancelled) return;
    session.cancelled = true;
    if (!session.child) { current = null; return; }
    session.child.stdin.end();
    session.child.kill();
  }
  async function handle(event, action, request) {
    const trusted = () => trustedSender(event, windowFor(), origin);
    if (!trusted() || !Number.isSafeInteger(request?.id) || request.id < 1) return failure;
    if (action === "stop") {
      if (current?.id === request.id) stop();
      return {ok:true};
    }
    if (action === "levels") {
      if (!current?.ready || current.cancelled || request.id !== current.id) return failure;
      if (Date.now() - current.lastData > 3500) {stop();return failure;}
      current.child.stdin.write("PING\n");
      return {ok:true, levels:current.levels};
    }
    if (action !== "start" || current) return failure;
    const selected = {};
    for (const key of ["Mic","Speaker","ModemIn","ModemOut"]) {
      const value = request.devices?.[key];
      if (typeof value !== "string" || !value.trim() || value.length > 512 || /[\x00-\x1f]/.test(value)) return failure;
      selected[key] = value;
    }
    const session = current = {id:request.id};
    try {
      if (!await verify(request) || !trusted() || current !== session) {
        if (session === current) current = null;
        return failure;
      }
    } catch {
      if (current === session) current = null;
      return failure;
    }
    return new Promise(resolve => {
      let child;
      try {
        child = launch(path.join(root,"tools","voice","VoiceBridge.exe"), ["--bridge"], {
          windowsHide:true, stdio:["pipe","pipe","ignore"],
        });
      } catch {
        current = null;
        return resolve({ok:false,fallback:true});
      }
      session.child = child;
      const timer = setTimeout(() => {
        if (current !== session) return;
        // Do not fall back while the old process may still own a microphone.
        stop();
        resolve(failure);
      }, timeout);
      child.stdin.on("error", () => { if (current === session) child.kill(); });
      child.on("error", () => { if (!child.pid) finish(); });
      function finish() {
        clearTimeout(timer);
        if (current === session) current = null;
        resolve({ok:false, fallback:!session.cancelled && !session.ready});
      }
      child.once("close", finish);
      createInterface({input:child.stdout}).on("line", line => {
        if (current !== session || session.cancelled) return;
        if (line === "READY") {
          if (!trusted()) {stop();return;}
          clearTimeout(timer);
          session.ready = true;
          session.lastData = Date.now();
          return resolve({ok:true});
        }
        if (!session.ready || !/^LEVEL( \d+){6}$/.test(line)) return;
        session.lastData = Date.now();
        session.levels = line.split(" ").slice(1).map(Number);
      });
      child.stdin.write(JSON.stringify(selected) + "\n");
    });
  }
  return {handle,stop};
}

module.exports = {voiceController};
