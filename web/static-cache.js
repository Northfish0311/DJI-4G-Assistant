"use strict";

function createStaticCache({ maxEntries = 64, maxBytes = 32 * 1024 * 1024 } = {}) {
  const entries = new Map();
  const weights = new Map();
  let sizeBytes = 0;

  function entryBytes(entry) {
    return [entry.data, entry.br, entry.gzip]
      .reduce((total, value) => total + (Buffer.isBuffer(value) ? value.length : 0), 0);
  }

  function remove(key) {
    const entry = entries.get(key);
    if (!entry) return false;
    sizeBytes -= weights.get(key) || 0;
    weights.delete(key);
    entries.delete(key);
    return true;
  }

  function evict() {
    while (entries.size > maxEntries || sizeBytes > maxBytes) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      remove(oldest);
    }
  }

  return {
    get size() { return entries.size; },
    get sizeBytes() { return sizeBytes; },
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      entries.delete(key);
      entries.set(key, entry);
      return entry;
    },
    set(key, entry) {
      remove(key);
      const bytes = entryBytes(entry);
      if (maxEntries < 1 || bytes > maxBytes) return false;
      entries.set(key, entry);
      weights.set(key, bytes);
      sizeBytes += bytes;
      evict();
      return entries.has(key);
    },
    refresh(key) {
      const entry = entries.get(key);
      if (!entry) return false;
      const previousBytes = weights.get(key) || 0;
      const nextBytes = entryBytes(entry);
      weights.set(key, nextBytes);
      sizeBytes += nextBytes - previousBytes;
      evict();
      return entries.has(key);
    },
    delete: remove,
  };
}

module.exports = { createStaticCache };
