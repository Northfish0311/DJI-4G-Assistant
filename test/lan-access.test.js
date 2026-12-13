const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const pairing = require("../web/pairing");
const { lanAccessHandler } = require("../desktop/lan-access");

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "dji-lan-"));

test("LAN access is off until the user turns it on", () => {
  const root = temp();
  assert.equal(pairing.loadLanAccess(root), false);
  pairing.saveLanAccess(root, true);
  assert.equal(pairing.loadLanAccess(root), true);
  pairing.saveLanAccess(root, false);
  assert.equal(pairing.loadLanAccess(root), false);
});

test("resetting the pairing password replaces the stored one", () => {
  const root = temp();
  const before = pairing.loadOrCreateConsoleToken(root);
  const after = pairing.rotateConsoleToken(root);
  assert.notEqual(after, before);
  assert.equal(pairing.loadOrCreateConsoleToken(root), after);
});

test("only the app window can change LAN access, and only after confirmation", async () => {
  const frame = { url: "http://127.0.0.1:8787/" };
  const webContents = { mainFrame: frame };
  const win = { isDestroyed: () => false, webContents };
  const applied = [];
  let answer = false;
  const handler = lanAccessHandler({ windowFor: () => win, origin: "http://127.0.0.1:8787", confirm: async () => answer,
    load: () => false, apply: async (value) => applied.push(value), reset: async () => applied.push("reset"), currentToken: () => "t" });
  const event = { sender: webContents, senderFrame: frame };
  assert.equal((await handler({ sender: {}, senderFrame: frame }, "Enable")).ok, false);
  assert.equal((await handler(event, "toString")).ok, false);
  assert.equal((await handler(event, "Enable")).cancelled, true);
  assert.deepEqual(applied, []);
  answer = true;
  await handler(event, "Enable");
  await handler(event, "Reset");
  assert.deepEqual(applied, [true, "reset"]);
});

test("a running server rebinds on the same port and drops the old password", async () => {
  process.env.HOST = "127.0.0.1";
  process.env.PORT = "0";
  process.env.CONSOLE_TOKEN = "old-test-token";
  const { server, startServer, reconfigureServer, stopBonjour } = require("../web/server");
  try {
    await startServer();
    const port = server.address().port;
    const status = async (token) => (await fetch(`http://127.0.0.1:${port}/api/pairing`, { headers: { "x-console-token": token, connection: "close" } })).status;
    await reconfigureServer({ host: "0.0.0.0" });
    assert.equal(server.address().address, "0.0.0.0");
    assert.equal(server.address().port, port);
    await reconfigureServer({ token: "new-test-token" });
    assert.equal(await status("old-test-token"), 401);
    assert.notEqual(await status("new-test-token"), 401);
    await reconfigureServer({ host: "127.0.0.1" });
    assert.equal(server.address().address, "127.0.0.1");
    assert.equal(server.address().port, port);
  } finally {
    await stopBonjour();
    if (server.listening) await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  }
});
