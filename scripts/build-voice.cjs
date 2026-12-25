const {spawnSync} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const local = path.join(root, ".local", "go", "bin", "go.exe");
const go = fs.existsSync(local) ? local : "go";
const output = path.join(root, "tools", "voice", "VoiceBridge.exe");
const env = {...process.env, GOOS:"windows", GOARCH:"amd64", CGO_ENABLED:"0", GOPROXY:"off", GOTOOLCHAIN:"local"};
if (go === local) env.GOCACHE = path.join(root, ".local", "go-cache");
function run(command, args) {
  const result = spawnSync(command, args, {cwd:path.join(root,"native","voice"), env, stdio:"inherit", windowsHide:true});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run(go, ["test","-count=1","./..."]);
fs.mkdirSync(path.dirname(output), {recursive:true});
run(go, ["build","-buildvcs=false","-trimpath","-ldflags=-s -w","-o",output,"."]);
run(output, ["--version"]);
