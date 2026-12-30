(() => {
  const stateEl = document.getElementById("sipGatewayState");
  if (!stateEl) return;
  let inFlight = false;

  function set(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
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
      return;
    }
    if (!data.configured) {
      set("sipGatewayState", t("remoteSipMissingConfig"));
      set("sipGatewayMessage", `${t("remoteSipConfigHint")} ${data.error || ""}`.trim());
      return;
    }
    if (!data.running) {
      set("sipGatewayState", t("remoteSipStopped"));
      return;
    }
    set("sipGatewayState", t("remoteSipRunning"));
    set("sipGatewayEndpoint", `${data.sip?.address || "?"}:${data.sip?.port || "?"} / RTP ${data.rtp?.port || "?"}`);
    set("sipGatewayRegistrations", String(data.registrations?.length || 0));
    if (data.pendingInvite) set("sipGatewayCallState", `${t("outgoingCall")} · ${data.pendingInvite}`);
    else if (data.phoneInvite) set("sipGatewayCallState", `${t("incomingCall")} · ${data.phoneInvite}`);
    else set("sipGatewayCallState", t("remoteSipIdle"));
    if (data.audioEnabled === false) set("sipGatewayMessage", t("remoteSipSignalingOnly"));
  }

  async function refresh() {
    if (inFlight || document.hidden) return;
    if (document.querySelector(".view.active")?.id !== "calls") return;
    inFlight = true;
    try {
      render(await fetchJson("/api/sip-gateway-status", 10000));
    } catch {
      set("sipGatewayState", t("remoteSipStatusFailed"));
    } finally {
      inFlight = false;
    }
  }

  window.setInterval(refresh, 5000);
  window.addEventListener("load", refresh, { once: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
})();
