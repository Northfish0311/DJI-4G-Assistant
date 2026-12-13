const test = require("node:test");
const assert = require("node:assert/strict");

const TOKEN = "static-serving-test-token-0123456789";
process.env.HOST = "127.0.0.1";
process.env.PORT = "0";
process.env.CONSOLE_TOKEN = TOKEN;
const { server, startServer, stopBonjour } = require("../web/server");

let base;
test.before(async () => { await startServer(); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => {
  await stopBonjour();
  await new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
});

const get = (path, headers = {}) => fetch(base + path, { headers: { connection: "close", ...headers }, redirect: "manual" });

test("pages are compressed, revalidated by ETag and carry security headers", async () => {
  const plain = await get("/core.js", { "accept-encoding": "identity" });
  const source = await plain.text();
  const etag = plain.headers.get("etag");
  assert.ok(etag && source.length > 1000);
  assert.equal(plain.headers.get("cache-control"), "no-cache");
  const gzip = await get("/core.js", { "accept-encoding": "gzip" });
  assert.equal(gzip.headers.get("content-encoding"), "gzip");
  // fetch decodes the body itself, so equality with the plain copy proves the round trip.
  assert.equal(await gzip.text(), source);
  const again = await get("/core.js", { "if-none-match": etag });
  assert.equal(again.status, 304);
  const html = await get("/");
  const policy = html.headers.get("content-security-policy");
  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.equal(html.headers.get("x-content-type-options"), "nosniff");
  assert.equal(html.headers.get("x-frame-options"), "DENY");
  assert.equal((await get("/missing.js")).status, 404);
  assert.equal((await get("/../package.json")).status, 404);
});

test("the password is only accepted in a header", async () => {
  assert.equal((await get(`/api/pairing?token=${TOKEN}`)).status, 401);
  assert.notEqual((await get("/api/pairing", { "x-console-token": TOKEN })).status, 401);
});

test("repeated wrong passwords are throttled without locking out the owner", async () => {
  for (let i = 0; i < 20; i += 1) await get("/api/pairing", { "x-console-token": "wrong" + i });
  const stillWrong = await get("/api/pairing", { "x-console-token": "wrong-final" });
  assert.equal(stillWrong.status, 429);
  assert.ok(stillWrong.headers.get("retry-after"));
  // The lockout slows guessing; it must not make the owner wait after a few typos.
  assert.notEqual((await get("/api/pairing", { "x-console-token": TOKEN })).status, 429);
  // A successful login clears the counter, so the next mistake is a plain 401 again.
  assert.equal((await get("/api/pairing", { "x-console-token": "wrong-again" })).status, 401);
});

test("health stays readable without the password but hides the machine details", async () => {
  const anonymous = await (await get("/api/health")).json();
  assert.equal(anonymous.ok, true);
  assert.equal(anonymous.authRequired, true);
  assert.equal(anonymous.host, undefined);
  assert.equal(anonymous.primaryUrl, undefined);
  assert.equal(anonymous.urls, undefined);

  const authorized = await (await get("/api/health", { "x-console-token": TOKEN })).json();
  assert.equal(typeof authorized.host, "string");
  assert.ok(Array.isArray(authorized.urls));
});
