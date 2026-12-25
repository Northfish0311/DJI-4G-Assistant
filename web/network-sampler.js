function readItems(result) {
  if (!result?.ok) return null;
  try {
    const value = JSON.parse(String(result.stdout || ""));
    const items = Array.isArray(value) ? value : [value];
    return items.every(item => item && typeof item === "object" && !Array.isArray(item)) ? items : null;
  } catch { return null; }
}

function adapterId(item) {
  return String(item.interfaceId || "").replace(/[{}]/g, "").toLowerCase();
}

function mergeFastSample(details, sample) {
  const previous = readItems(details), current = readItems(sample);
  if (!previous || !current || previous.length !== current.length) return null;
  const byId = new Map(current.map(item => [adapterId(item), item]));
  if (byId.size !== current.length || byId.has("")) return null;
  const merged = [];
  for (const item of previous) {
    const fresh = byId.get(adapterId(item));
    // Any topology change requires a fresh driver/address query, not cached metadata.
    if (!fresh || fresh.description !== item.description || fresh.status !== item.status
      || !Array.isArray(fresh.ipv4Addresses) || !fresh.ipv4Addresses.includes(item.ipv4 || "")) return null;
    merged.push({...item, receivedBytes: fresh.receivedBytes, sentBytes: fresh.sentBytes,
      statisticsReliable: fresh.statisticsReliable, performanceCounters: fresh.performanceCounters,
      sampledAt: fresh.sampledAt});
  }
  return {...sample, stdout: JSON.stringify(merged)};
}

function createNetworkSampler({readFull, readFast, now = Date.now, refreshMs = 60000}) {
  let details = null, checkedAt = 0, pending = null, generation = 0;
  let pendingGeneration = -1, fullGeneration = -1, queuedRefresh = null;
  const invalidated = () => ({ok: false, code: null, stdout: "", stderr: "Network details changed during sampling. Refresh again."});
  async function full() {
    const startedGeneration = generation;
    fullGeneration = startedGeneration;
    const result = await readFull();
    if (generation !== startedGeneration) return invalidated();
    details = readItems(result) ? result : null;
    checkedAt = now();
    if (!details && result?.ok) {
      return {ok: false, code: null, stdout: "", stderr: "Windows network inventory returned invalid data."};
    }
    return result;
  }
  function queueFresh() {
    // Release the queue slot before starting the next read so another invalidation can queue again.
    if (!queuedRefresh) {
      const refresh = () => {
        queuedRefresh = null;
        return sample({refreshDetails: true});
      };
      queuedRefresh = pending.then(refresh, refresh);
    }
    return queuedRefresh;
  }
  function sample({refreshDetails = false} = {}) {
    if (pending && pendingGeneration !== generation) return queueFresh();
    if (refreshDetails) {
      if (pending) {
        if (fullGeneration === generation) return pending;
        return queueFresh();
      }
      generation++;
      details = null;
    }
    if (pending) return pending;
    pendingGeneration = generation;
    fullGeneration = -1;
    pending = (async () => {
      if (!details || now() - checkedAt >= refreshMs) return full();
      const fast = await readFast();
      if (pendingGeneration !== generation) return invalidated();
      if (!readItems(fast)) return full();
      return mergeFastSample(details, fast) || full();
    })().finally(() => { pending = null; });
    return pending;
  }
  return {
    sample,
    invalidate() { generation++; details = null; },
  };
}

module.exports = {createNetworkSampler, mergeFastSample};
