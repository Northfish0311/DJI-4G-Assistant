(() => {
  const stateEl = document.getElementById("sipGatewayState");
  if (!stateEl) return;
  const form = document.getElementById("sipGatewayForm");
  const formMessage = document.getElementById("sipGatewayFormMessage");
  const fields = {
    enabled: document.getElementById("sipGatewayEnabled"),
    user: document.getElementById("sipGatewayUser"),
    password: document.getElementById("sipGatewayPassword"),
    host: document.getElementById("sipGatewayHost"),
    port: document.getElementById("sipGatewayPort"),
    advertiseHost: document.getElementById("sipGatewayAdvertiseHost"),
    com: document.getElementById("sipGatewayCom"),
    rtpPort: document.getElementById("sipGatewayRtpPort"),
    audio: document.getElementById("sipGatewayAudio"),
    save: document.getElementById("sipGatewaySaveBtn"),
    quick: document.getElementById("sipGatewayQuickBtn"),
    stop: document.getElementById("sipGatewayStopBtn"),
  };
  let lastStatus = null;
  let formLoaded = false;
  let saving = false;
  let refreshing = false;

  function set(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  }

  function remember(data) {
    lastStatus = data;
  }

  function fillForm(data) {
    if (!fields.user || !data.configured) return;
    fields.user.value = data.user || "";
    fields.host.value = data.listenHost || "127.0.0.1";
    fields.port.value = String(data.sipPort ?? 5060);
    fields.advertiseHost.value = data.advertiseHost || "";
    fields.com.value = data.atPort || "";
    fields.rtpPort.value = String(data.rtpPort ?? 0);
    fields.audio.checked = data.audioEnabled !== false;
    fields.enabled.checked = Boolean(data.enabled);
    formLoaded = true;
  }

  function render(data) {
    if (!data || data.ok !== true) throw new Error("Invalid SIP gateway status response.");
    remember(data);
    set("sipGatewayEndpoint", "--");
    set("sipGatewayRegistrations", "--");
    set("sipGatewayCallState", "--");
    set("sipGatewayMessage", "");
    if (!data.enabled) {
      set("sipGatewayState", t("remoteSipNotEnabled"));
      set("sipGatewayMessage", t("remoteSipNotEnabledHint"));
    } else if (!data.configured) {
      set("sipGatewayState", t("remoteSipMissingConfig"));
      set("sipGatewayMessage", `${t("remoteSipConfigHint")} ${data.error || ""}`.trim());
    } else if (!data.running) {
      set("sipGatewayState", t("remoteSipStopped"));
    } else {
      set("sipGatewayState", t("remoteSipRunning"));
      set("sipGatewayEndpoint", `${data.sip?.address || "?"}:${data.sip?.port || "?"} / RTP ${data.rtp?.port || "?"}`);
      set("sipGatewayRegistrations", String(data.registrations?.length || 0));
      if (data.pendingInvite) set("sipGatewayCallState", `${t("outgoingCall")} · ${data.pendingInvite}`);
      else if (data.phoneInvite) set("sipGatewayCallState", `${t("incomingCall")} · ${data.phoneInvite}`);
      else set("sipGatewayCallState", t("remoteSipIdle"));
      const frames = data.audioFrames;
      if (data.audioEnabled === false) set("sipGatewayMessage", t("remoteSipSignalingOnly"));
      else if (data.audioState === "start_failed") set("sipGatewayMessage", t("remoteSipAudioFailed"));
      else if (data.audioState === "stop_failed") set("sipGatewayMessage", t("remoteSipAudioStopFailed"));
      else if (data.audioState === "disconnected") set("sipGatewayMessage", t("remoteSipAudioLost"));
      else if (data.audioState === "connected" && frames?.elapsedMs >= 5000) {
        const phone = frames.fromPhone.recent;
        const module = frames.fromModule.recent;
        if (!phone || !module) {
          set("sipGatewayMessage", t(!phone && !module ? "remoteSipNoFrames" : !phone ? "remoteSipNoPhone" : "remoteSipNoModule"));
        }
      }
    }
    if (!formLoaded && data.configured) fillForm(data);
    if (formMessage && !saving && !formMessage.textContent) {
      formMessage.textContent = data.enabled && data.configured && !data.running ? t("remoteSipStopped") : "";
    }
  }

  async function loadStatus() {
    try {
      const data = await fetchJson("/api/sip-gateway-status", 10000);
      render(data);
      return data;
    } catch {
      set("sipGatewayState", t("remoteSipStatusFailed"));
      return null;
    }
  }

  async function refresh() {
    if (refreshing || saving || document.hidden) return;
    if (document.querySelector(".view.active")?.id !== "calls") return;
    refreshing = true;
    try { await loadStatus(); } finally { refreshing = false; }
  }

  function setButtonsDisabled(disabled) {
    for (const control of [fields.save, fields.quick, fields.stop]) if (control) control.disabled = disabled;
  }

  function generatePassword() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  }

  function preferredLanAddress(addresses) {
    const list = Array.isArray(addresses) ? addresses : [];
    const privateLan = (address) => /^192\.168\./.test(address) || /^10\./.test(address) || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(address);
    const tailscale = (address) => /^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\./.test(address);
    return list.find(privateLan) || list.find(tailscale) || list[0] || "";
  }

  async function saveConfig(event = null) {
    event?.preventDefault?.();
    if (saving) return false;
    saving = true;
    setButtonsDisabled(true);
    if (formMessage) formMessage.textContent = t("remoteSipSaving");
    const body = {
      enabled: Boolean(fields.enabled?.checked),
      user: fields.user?.value.trim() || "",
      password: fields.password?.value || "",
      host: fields.host?.value.trim() || "127.0.0.1",
      port: Number(fields.port?.value),
      advertiseHost: fields.advertiseHost?.value.trim() || "",
      com: (fields.com?.value || "").trim().toUpperCase(),
      audioEnabled: Boolean(fields.audio?.checked),
      rtpPort: Number(fields.rtpPort?.value || 0),
    };
    try {
      const response = await fetch("/api/sip-gateway-config", {
        method: "POST", headers: apiHeaders({ "content-type": "application/json" }), body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok !== true) {
        if (formMessage) formMessage.textContent = data.error || t("remoteSipSaveFailed");
        return false;
      }
      fields.password.value = "";
      formLoaded = false;
      if (formMessage) formMessage.textContent = t("remoteSipSaved");
      await loadStatus();
      return true;
    } catch {
      if (formMessage) formMessage.textContent = t("remoteSipSaveFailed");
      return false;
    } finally {
      saving = false;
      if (fields.save) fields.save.disabled = false;
      if (fields.quick) fields.quick.disabled = false;
      if (fields.stop) fields.stop.disabled = false;
    }
  }

  async function quickEnable() {
    if (saving) return;
    const data = lastStatus || await loadStatus();
    if (!data) { if (formMessage) formMessage.textContent = t("remoteSipStatusFailed"); return; }
    const lan = preferredLanAddress(data.localAddresses);
    if (!lan) { if (formMessage) formMessage.textContent = t("remoteSipNoLanAddress"); return; }
    let com = (fields.com.value.trim() || data.detectedAtPort || document.getElementById("portInput")?.value.trim() || "").toUpperCase();
    if (!/^COM\d+$/.test(com)) {
      if (formMessage) formMessage.textContent = t("remoteSipFindingCom");
      try { const found = await fetchJson("/api/find-at", 60000); com = String(found?.port || "").trim().toUpperCase(); } catch {}
    }
    if (!/^COM\d+$/.test(com)) { if (formMessage) formMessage.textContent = t("remoteSipNoCom"); return; }
    const user = fields.user.value.trim() || "phone";
    const password = fields.password.value || generatePassword();
    const port = fields.port.value.trim() || "5060";
    fields.enabled.checked = true;
    fields.user.value = user;
    fields.password.value = password;
    fields.host.value = "0.0.0.0";
    fields.port.value = port;
    fields.advertiseHost.value = lan;
    fields.com.value = com;
    fields.rtpPort.value = "0";
    fields.audio.checked = true;
    const ok = await saveConfig();
    if (ok && formMessage) {
      formMessage.textContent = t("remoteSipQuickDone", { host: lan, port: fields.port.value, user, password });
    }
  }

  async function quickStop() {
    if (saving) return;
    fields.enabled.checked = false;
    const ok = await saveConfig();
    if (ok && formMessage) formMessage.textContent = t("remoteSipQuickStopped");
  }

  form?.addEventListener("submit", saveConfig);
  fields.quick?.addEventListener("click", quickEnable);
  fields.stop?.addEventListener("click", quickStop);
  window.setInterval(refresh, 5000);
  window.addEventListener("load", refresh, { once: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  loadStatus();
})();
