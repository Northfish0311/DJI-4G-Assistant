"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createStaticCache } = require("../web/static-cache");

const entry = (data, extras = {}) => ({ data: Buffer.alloc(data), ...extras });

test("static cache evicts the least recently used entry at its entry limit", () => {
  const cache = createStaticCache({ maxEntries: 2, maxBytes: 100 });
  const first = entry(10), second = entry(10), third = entry(10);
  cache.set("first", first);
  cache.set("second", second);
  assert.equal(cache.get("first"), first);
  cache.set("third", third);

  assert.equal(cache.get("second"), undefined);
  assert.equal(cache.get("first"), first);
  assert.equal(cache.get("third"), third);
  assert.equal(cache.size, 2);
});

test("static cache accounts for compressed variants and evicts to its byte limit", () => {
  const cache = createStaticCache({ maxEntries: 8, maxBytes: 25 });
  const first = entry(10);
  cache.set("first", first);
  first.br = Buffer.alloc(10);
  assert.equal(cache.refresh("first"), true);
  assert.equal(cache.sizeBytes, 20);
  cache.set("second", entry(10));

  assert.equal(cache.size, 1);
  assert.equal(cache.get("first"), undefined);
  assert.equal(cache.get("second").data.length, 10);
  assert.equal(cache.sizeBytes, 10);
});

test("oversized individual files are served without entering the cache", () => {
  const cache = createStaticCache({ maxEntries: 8, maxBytes: 10 });
  assert.equal(cache.set("large", entry(11)), false);
  assert.equal(cache.size, 0);
  assert.equal(cache.sizeBytes, 0);
});

test("replacing and deleting cache entries keep byte accounting accurate", () => {
  const cache = createStaticCache({ maxEntries: 4, maxBytes: 100 });
  cache.set("asset", entry(12));
  cache.set("asset", entry(20));
  assert.equal(cache.sizeBytes, 20);
  assert.equal(cache.delete("asset"), true);
  assert.equal(cache.sizeBytes, 0);
  assert.equal(cache.delete("asset"), false);
});
