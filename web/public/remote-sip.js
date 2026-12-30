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
  };
  let formLoaded = false;
  let saving = false;
  let refreshing = false;

  function set(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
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
      if (data.audioEnabled === false) set("sipGatewayMessage", t("remoteSipSignalingOnly"));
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

  async function saveConfig(event) {
    event.preventDefault();
    if (saving) return;
    saving = true;
    if (fields.save) fields.save.disabled = true;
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
        return;
      }
      fields.password.value = "";
      formLoaded = false;
      if (formMessage) formMessage.textContent = t("remoteSipSaved");
      await loadStatus();
    } catch {
      if (formMessage) formMessage.textContent = t("remoteSipSaveFailed");
    } finally {
      saving = false;
      if (fields.save) fields.save.disabled = false;
    }
  }

  form?.addEventListener("submit", saveConfig);
  window.setInterval(refresh, 5000);
  window.addEventListener("load", refresh, { once: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  loadStatus();
})();
