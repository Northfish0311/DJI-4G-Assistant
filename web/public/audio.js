const moduleAudioPattern = /(quectel|qdc507|baiwang|ac interface|as interface)/i;
const localAudioBridgeHost = !nativeCompanion && ["127.0.0.1", "localhost", "::1"].includes(location.hostname);

function isModuleAudioDevice(device) {
  return moduleAudioPattern.test(String(device?.label || ""));
}

function fillAudioDeviceSelect(select, devices, storageKey, labelKey) {
  const preferred = select.value || localStorage.getItem(storageKey) || "default";
  select.replaceChildren();
  devices.forEach((device, index) => {
    const option = document.createElement("option");
    option.value = device.deviceId;
    option.textContent = device.label || t(labelKey, { index: index + 1 });
    select.appendChild(option);
  });
  const selected = devices.find((device) => device.deviceId === preferred)
    || devices.find((device) => device.deviceId === "default")
    || devices[0];
  select.value = selected?.deviceId || "";
  select.disabled = !localAudioBridgeHost || !selected || Boolean(state.audioBridge) || state.audioBridgeStarting;
  if (selected) localStorage.setItem(storageKey, selected.deviceId);
}

function renderAudioDeviceOptions(devices) {
  const systemInputs = devices.filter((device) => device.kind === "audioinput" && !isModuleAudioDevice(device));
  const systemOutputs = devices.filter((device) => device.kind === "audiooutput" && !isModuleAudioDevice(device));
  fillAudioDeviceSelect(document.querySelector("#callMicrophoneSelect"), systemInputs, "callMicrophoneId", "microphoneOption");
  fillAudioDeviceSelect(document.querySelector("#callSpeakerSelect"), systemOutputs, "callSpeakerId", "speakerOption");
  return { systemInputs, systemOutputs };
}

async function refreshAudioDeviceOptions(requestPermission = false) {
  if (!localAudioBridgeHost || !navigator.mediaDevices?.enumerateDevices) return [];
  let permissionStream = null;
  try {
    let devices = await navigator.mediaDevices.enumerateDevices();
    renderAudioDeviceOptions(devices);
    const labeledSystemInput = devices.some(device => device.kind === "audioinput" && device.label && !isModuleAudioDevice(device));
    if (requestPermission && !labeledSystemInput) {
      permissionStream = await openChosenMicrophone(devices);
      devices = await navigator.mediaDevices.enumerateDevices();
      renderAudioDeviceOptions(devices);
    }
    return devices;
  } finally {
    stopStream(permissionStream);
  }
}

async function refreshAudioDevicesFromButton() {
  try {
    await refreshAudioDeviceOptions(true);
    setCallFeedback(t("audioDevicesReady"), "success");
  } catch (error) {
    setCallFeedback(t("audioPermissionFailed"), "error");
    append(t("audioBridge"), error.message || String(error));
  }
  syncCallButtons();
}

function stopStream(stream) {
  for (const track of stream?.getTracks?.() || []) track.stop();
}

function stopAudioElement(element) {
  if (!element) return;
  element.pause();
  element.srcObject = null;
}

function stopModuleVoiceRoute(keepalive = false) {
  return fetch("/api/voice-route-stop", {
    method: "POST",
    headers: apiHeaders({ "content-type": "application/json" }),
    body: "{}",
    keepalive,
  }).catch(() => null);
}

function stopAudioBridge(messageKey = "audioNotConnected", notifyServer = true) {
  state.audioStartGeneration = (state.audioStartGeneration || 0) + 1;
  if (state.nativeStarting != null) {
    globalThis.windowsVoice?.stop(state.nativeStarting).catch(() => {});
    state.nativeStarting = null;
  }
  const bridge = state.audioBridge;
  if (bridge && state.callEvidence) state.callEvidence.mark("traceAudioStop");
  bridge?.stopSignals?.();
  stopStream(bridge?.moduleDownlink);
  stopStream(bridge?.microphoneStream);
  stopAudioElement(bridge?.downlinkAudio);
  stopAudioElement(bridge?.uplinkAudio);
  state.audioBridge = null;
  if (notifyServer && bridge?.moduleRouteStarted) stopModuleVoiceRoute();
  const label = document.querySelector("#audioBridgeState");
  if (label) label.textContent = t(messageKey);
  syncCallButtons();
}

function physicalSystemAudioDevice(devices, kind, preferred) {
  const physical = devices.filter(device => device.kind === kind && !isModuleAudioDevice(device) && !["default", "communications"].includes(device.deviceId));
  const selected = devices.find(device => device.kind === kind && device.deviceId === preferred && !isModuleAudioDevice(device));
  return physical.find(device => device.deviceId === preferred)
    || (selected?.groupId ? physical.find(device => device.groupId === selected.groupId) : null)
    || physical[0];
}

async function openChosenMicrophone(devices) {
  const { systemInputs } = renderAudioDeviceOptions(devices);
  const microphone = physicalSystemAudioDevice(systemInputs, "audioinput", document.querySelector("#callMicrophoneSelect").value);
  if (!microphone) throw new Error(t("audioEndpointMissing"));
  // A plugged-in modem can become Windows' default microphone before its route is ready.
  return navigator.mediaDevices.getUserMedia({ audio: {
    deviceId: { exact: microphone.deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true,
  } });
}

async function waitForModuleAudioDevices(checkCurrent) {
  const deadline = Date.now() + 8000;
  do {
    checkCurrent();
    const devices = await navigator.mediaDevices.enumerateDevices();
    const physical = devices.filter(device => !["default", "communications"].includes(device.deviceId));
    const moduleInput = physical.find(device => device.kind === "audioinput" && isModuleAudioDevice(device));
    const moduleOutput = physical.find(device => device.kind === "audiooutput" && isModuleAudioDevice(device));
    if (moduleInput && moduleOutput) return { devices, moduleInput, moduleOutput };
    await new Promise(resolve => setTimeout(resolve, 200));
  } while (Date.now() < deadline);
  throw new Error(t("audioEndpointMissing"));
}

function audioDeviceLost(bridge, evidence) {
  if (state.audioBridge !== bridge || state.callEvidence !== evidence) return;
  if (evidence) {
    evidence.fault();
    evidence.audio = "audioRouteFailed";
  }
  stopAudioBridge("audioBridgeUnavailable");
  setCallFeedback(t("traceAudioFault"), "error");
}

function watchNativeAudio(id, bridge, evidence) {
  const panel = document.querySelector("#audioSignals");
  const labels = ["#micSignalValue","#modemSignalValue"].map(key => document.querySelector(key));
  panel.hidden = false;
  let pending = false;
  let lastCounts = [0,0];
  const startedAt = Date.now();
  const poll = async () => {
    if (pending || state.audioBridge !== bridge) return;
    pending = true;
    try {
      // Stop the local microphone on prolonged AT loss. A single slow poll
      // is not a disconnect, and this does not issue a hangup command.
      if (Date.now() - Math.max(startedAt, evidence?.lastConfirmedAt || 0) > 12000) {
        return audioDeviceLost(bridge, evidence);
      }
      const result = await globalThis.windowsVoice.levels(id);
      if (state.audioBridge !== bridge) return;
      if (!result.ok) return audioDeviceLost(bridge,evidence);
      if (!result.levels) return;
      const levels = result.levels;
      labels.forEach((label,i) => {
        const sampled = levels[i+2] > lastCounts[i];
        const signal = levels[i] > 131;
        if (sampled) evidence?.signal(i,signal);
        label.dataset.signal = !sampled ? "meterUnavailable" : signal ? "audioSignal" : "audioQuiet";
        label.textContent = t(label.dataset.signal);
      });
      lastCounts = levels.slice(2,4);
      if (evidence && !evidence.overflow && (levels[4] || levels[5])) {
        evidence.overflow = true;
        evidence.mark("traceOverflow");
      }
    } catch { audioDeviceLost(bridge, evidence); }
    finally { pending = false; }
  };
  for (const label of labels) label.textContent = "--";
  const timer = setInterval(poll, 300);
  return () => {
    clearInterval(timer);
    panel.hidden = true;
    globalThis.windowsVoice.stop(id).catch(() => {});
  };
}

function singleActiveVoiceCall(snapshot) {
  const live = snapshot?.voiceCalls?.filter(call => call.state !== "disconnected") || [];
  return live.length === 1 && !snapshot.callStateUncertain && !live[0].statusPending && live[0].state === "active" ? live[0] : null;
}

async function startAudioBridge() {
  if (state.audioBridgeStarting || state.audioBridge) return Boolean(state.audioBridge);
  const call = singleActiveVoiceCall(state.callStatusData);
  if (!call) {
    append(t("audioBridge"), t("audioNeedsCall"));
    return false;
  }
  if (!localAudioBridgeHost || !navigator.mediaDevices?.getUserMedia || !navigator.mediaDevices?.enumerateDevices) {
    append(t("audioBridge"), t("audioBridgeUnavailable"));
    return false;
  }
  if (!state.callCapabilityData?.standardUsbAudio || !state.voiceRuntimeStatus?.runtime?.local?.downloaded) {
    append(t("audioBridge"), t("audioEndpointMissing"));
    setCallFeedback(t("audioEndpointMissing"), "error");
    return false;
  }

  state.audioBridgeStarting = true;
  const evidence = state.callEvidence;
  if (evidence) {
    evidence.audio = "callAudioConnecting";
    evidence.mark("traceAudioStart");
  }
  const generation = state.audioStartGeneration = (state.audioStartGeneration || 0) + 1;
  const epoch = state.cardEpoch;
  const portName = portInput.value.trim();
  const port = encodeURIComponent(portName);
  const matches = item => item != null && item.id === call.id && item.direction === call.direction;
  const current = () => generation === state.audioStartGeneration && epoch === state.cardEpoch && state.callEvidence === evidence &&
    portInput.value.trim() === portName && matches(singleActiveVoiceCall(state.callStatusData));
  const changed = () => Object.assign(new Error(t("audioCallChanged")), {code:"VOICE_CALL_CHANGED"});
  const checkCurrent = () => { if (!current()) throw changed(); };
  const verifyHandoff = async () => {
    checkCurrent();
    const response = await fetch("/api/call-status?brief=1&port=" + port, {
      headers:apiHeaders(), cache:"no-store", signal:AbortSignal.timeout(8000),
    });
    const snapshot = await response.json();
    checkCurrent();
    if (!response.ok || !snapshot.ok || !matches(singleActiveVoiceCall(snapshot))) throw changed();
  };
  syncCallButtons();
  let moduleRouteStarted = false;
  let moduleDownlink = null;
  let microphoneStream = null;
  let downlinkAudio = null;
  let uplinkAudio = null;

  try {
    checkCurrent();

    const routeResponse = await fetch("/api/voice-route-start?port=" + port, {
      method: "POST",
      headers: apiHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ confirm: "AUDIO", callId:call.id, direction:call.direction }),
      signal: AbortSignal.timeout(90000),
    });
    const routeData = await routeResponse.json();
    if (routeData.code === "VOICE_CALL_CHANGED") throw changed();
    if (!routeResponse.ok || routeData.ok === false) throw new Error(routeData.error || t("audioRouteFailed"));
    moduleRouteStarted = true;
    checkCurrent();
    evidence?.mark("traceRoute");

    const { devices, moduleInput, moduleOutput } = await waitForModuleAudioDevices(checkCurrent);
    checkCurrent();
    if (state.windowsVoiceEnabled && globalThis.windowsVoice && call.state === "active") {
      const {systemInputs,systemOutputs} = renderAudioDeviceOptions(devices);
      const mic = physicalSystemAudioDevice(systemInputs, "audioinput", document.querySelector("#callMicrophoneSelect").value);
      const speaker = physicalSystemAudioDevice(systemOutputs, "audiooutput", document.querySelector("#callSpeakerSelect").value);
      if (!mic || !speaker) throw new Error(t("audioEndpointMissing"));
      state.nativeStarting = generation;
      const native = await globalThis.windowsVoice.start({
        id:generation, port:portInput.value.trim(), callId:call.id, direction:call.direction,
        devices:{Mic:mic.label,Speaker:speaker.label,ModemIn:moduleInput.label,ModemOut:moduleOutput.label},
      });
      checkCurrent();
      if (native.ok) {
        await verifyHandoff();
        const bridge = {moduleRouteStarted, native:true};
        bridge.stopSignals = watchNativeAudio(generation, bridge, evidence);
        state.audioBridge = bridge;
        state.nativeStarting = null;
        if (evidence) {evidence.audio = "audioBridgeActive"; evidence.mark("traceNative");}
        document.querySelector("#audioBridgeState").textContent = t("traceNative");
        return true;
      }
      if (!native.fallback) throw new Error(t("audioRouteFailed"));
      state.nativeStarting = null;
      evidence?.mark("traceFallback");
      append(t("audioBridge"), t("traceFallback"));
    }
    microphoneStream = await openChosenMicrophone(devices);
    checkCurrent();
    const { systemOutputs } = renderAudioDeviceOptions(devices);
    const speakerId = document.querySelector("#callSpeakerSelect").value;
    const systemOutput = physicalSystemAudioDevice(systemOutputs, "audiooutput", speakerId);
    if (!systemOutput || microphoneStream.getTracks().some(track => track.readyState === "ended")) throw new Error(t("audioEndpointMissing"));
    checkCurrent();

    moduleDownlink = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: moduleInput.deviceId },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    checkCurrent();

    downlinkAudio = new Audio();
    downlinkAudio.autoplay = false;
    downlinkAudio.srcObject = moduleDownlink;
    if (typeof downlinkAudio.setSinkId === "function" && systemOutput?.deviceId && systemOutput.deviceId !== "default") {
      await downlinkAudio.setSinkId(systemOutput.deviceId);
    }

    uplinkAudio = new Audio();
    uplinkAudio.autoplay = false;
    uplinkAudio.srcObject = microphoneStream;
    if (typeof uplinkAudio.setSinkId !== "function") throw new Error(t("audioBridgeUnavailable"));
    await uplinkAudio.setSinkId(moduleOutput.deviceId);
    await verifyHandoff();
    await Promise.all([downlinkAudio.play(), uplinkAudio.play()]);
    checkCurrent();

    state.audioBridge = { moduleDownlink, microphoneStream, downlinkAudio, uplinkAudio, moduleRouteStarted };
    if (evidence) {evidence.audio = "audioBridgeActive"; evidence.mark("traceBrowser");}
    const bridge = state.audioBridge;
    for (const stream of [microphoneStream,moduleDownlink]) {
      for (const track of stream.getTracks()) track.addEventListener?.("ended", () => audioDeviceLost(bridge,evidence), {once:true});
    }
    state.audioBridge.stopSignals = observeAudioSignals(microphoneStream, moduleDownlink, evidence);
    document.querySelector("#audioBridgeState").textContent = t("audioBridgeActive");
    return true;
  } catch (error) {
    const mismatch = error.code === "VOICE_CALL_CHANGED";
    if (current() && !mismatch) evidence?.fault();
    if (state.nativeStarting === generation) {
      state.nativeStarting = null;
      await globalThis.windowsVoice.stop(generation).catch(() => {});
    }
    stopStream(moduleDownlink);
    stopStream(microphoneStream);
    stopAudioElement(downlinkAudio);
    stopAudioElement(uplinkAudio);
    if (moduleRouteStarted) await stopModuleVoiceRoute();
    document.querySelector("#audioBridgeState").textContent = t("audioBridgeUnavailable");
    const messageKey = mismatch ? "audioCallChanged" : ["NotAllowedError", "SecurityError"].includes(error.name) ? "audioPermissionFailed"
      : ["NotFoundError", "OverconstrainedError"].includes(error.name) ? "audioEndpointMissing" : "audioRouteFailed";
    if (evidence && current()) evidence.audio = messageKey;
    const detail = mismatch ? t(messageKey) : t(messageKey) + " " + (error.message || "");
    append(t("audioBridge"), detail);
    if (current()) setCallFeedback(detail, "error");
    return false;
  } finally {
    state.audioBridgeStarting = false;
    syncCallButtons();
  }
}

function observeAudioSignals(mic, modem, evidence) {
  const panel = document.querySelector("#audioSignals");
  if (!panel) return;
  panel.hidden = false;
  const labels = ["#micSignalValue", "#modemSignalValue"].map(id => document.querySelector(id));
  let context, timer, stopped = false;
  const nodes = [];
  function status(el, key) {
    if (el.textContent !== t(key)) el.textContent = t(key);
    el.dataset.signal = key;
  }
  try {
    context = new AudioContext();
    // Measure the two existing streams without adding a playback path or recording.
    const channels = [mic, modem].map(stream => {
      const source = context.createMediaStreamSource(stream), analyser = context.createAnalyser();
      analyser.fftSize = 1024; source.connect(analyser); nodes.push(source, analyser);
      return {stream, analyser, samples:new Float32Array(analyser.fftSize)};
    });
    const sample = () => {
      if (stopped || document.hidden) return;
      channels.forEach(({stream, analyser, samples}, i) => {
        if (context.state !== "running" || !stream.active) return status(labels[i], "meterUnavailable");
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const n of samples) sum += n * n;
        const detected = sum / samples.length > 0.000016;
        // Keep only whether a signal was observed, never the audio samples.
        if (evidence) evidence.signal(i, detected);
        status(labels[i], detected ? "audioSignal" : "audioQuiet");
      });
    };
    context.resume().catch(() => {});
    sample(); timer = setInterval(sample, 250);
  } catch { labels.forEach(el => status(el, "meterUnavailable")); }
  return () => {
    stopped = true; clearInterval(timer);
    nodes.forEach(node => node.disconnect());
    if (context && context.state !== "closed") context.close().catch(() => {});
    panel.hidden = true;
  };
}

async function prepareLocalCallAudio(purpose) {
  if (!localAudioBridgeHost || !state.voiceRuntimeEnabled || state.automaticCallAudioEnabled === false) return;
  const epoch = state.cardEpoch;
  const port = portInput.value.trim();
  const stillCurrent = () => state.cardEpoch === epoch && port === portInput.value.trim();
  if (!state.callCapabilityData?.ok) await refreshVoiceSetup();
  if (!stillCurrent()) throw new Error(t("cardChangedRetry"));
  if (!state.callCapabilityData?.ok) throw new Error(t("callReadFailed"));
  if (!state.callCapabilityData.standardUsbAudio || !state.voiceRuntimeStatus?.runtime?.local?.downloaded) return;
  setCallFeedback(t("callAudioPreparing"), "working");
  await refreshAudioDeviceOptions(false);
  if (!stillCurrent()) throw new Error(t("cardChangedRetry"));
  // A cached UI flag can outlive the modem's temporary drivers.
  const runtime = state.voiceRuntimeStatus.runtime;
  runtime.prepared = false;
  const response = await fetch("/api/voice-runtime-prepare?port=" + encodeURIComponent(port), {
    method: "POST", headers: apiHeaders({ "content-type": "application/json" }), body: JSON.stringify({ confirm: "PREPAREVOICE", purpose }), signal: AbortSignal.timeout(90000),
  });
  const result = await response.json();
  if (!stillCurrent()) throw new Error(t("cardChangedRetry"));
  if (result.voiceNetwork) renderVoiceNetwork(result.voiceNetwork);
  if (!response.ok || result.ok !== true || result.prepared !== true) throw new Error(result.error || t("audioRouteFailed"));
  runtime.prepared = true;
}

function setAutomaticCallAudio(enabled) {
  state.automaticCallAudioEnabled = Boolean(enabled);
  state.automaticCallAudio = null;
  try { localStorage.setItem("callAutomaticAudio", enabled ? "1" : "0"); }
  catch (error) { append(t("audioBridge"), error.message); }
  syncCallButtons();
}

function armAutomaticCallAudio(action) {
  state.callEndReadGeneration = (state.callEndReadGeneration || 0) + 1;
  state.automaticCallAudio = localAudioBridgeHost && state.automaticCallAudioEnabled !== false ? {
    epoch: state.cardEpoch, direction: action === "answer" ? "incoming" : "outgoing",
    id: action === "answer" ? state.callStatusData?.voiceCalls?.[0]?.id : null, attempted: false, createdAt: Date.now(),
  } : null;
}

async function connectAutomaticCallAudio(call) {
  const intent = state.automaticCallAudio;
  if (intent && Date.now() - intent.createdAt > 90000 && intent.id === null) { state.automaticCallAudio = null; return; }
  if (state.automaticCallAudioEnabled === false || !intent || intent.attempted || state.audioBridgeStarting || state.audioBridge ||
      intent.epoch !== state.cardEpoch || call?.state !== "active" || call.direction !== intent.direction ||
      (intent.id !== null && intent.id !== call.id) || (state.busy && !state.callActionInFlight)) return;
  intent.id = call.id;
  intent.attempted = true;
  setCallFeedback(t("callAudioConnecting"), "working");
  await startAudioBridge();
}

