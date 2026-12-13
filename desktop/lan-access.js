const { trustedSender } = require("./trusted-sender");

const messages = {
  Enable: {
    zh: ["允许手机和平板连接这台电脑？", "同一局域网内持有配对密码的设备可以收发短信、拨号和管理套餐。连接使用未加密的 HTTP，请只在可信网络开启。Windows 防火墙可能会询问是否放行。"],
    en: ["Allow phones and tablets to connect to this PC?", "Devices on this network that have the pairing password can use SMS, calls and eSIM profiles. The connection is unencrypted HTTP, so only enable this on a trusted network. Windows Firewall may ask for permission."],
  },
  Disable: {
    zh: ["关闭局域网访问？", "已连接的手机和平板会立即断开。"],
    en: ["Turn off LAN access?", "Connected phones and tablets will be disconnected."],
  },
  Reset: {
    zh: ["重置配对密码？", "所有已配对的手机和平板都需要重新配对。"],
    en: ["Reset the pairing password?", "Every paired phone and tablet will need to pair again."],
  },
};

function lanAccessHandler({ windowFor, origin, confirm, load, apply, reset, currentToken }) {
  let running = false;
  return async (event, action, language) => {
    const trusted = () => trustedSender(event, windowFor(), origin);
    if (!trusted() || !(action === "Status" || Object.hasOwn(messages, action))) return { ok: false };
    if (action === "Status") return { ok: true, enabled: load() };
    if (running) return { ok: false };
    running = true;
    try {
      const [message, detail] = messages[action][language === "zh" ? "zh" : "en"];
      if (!await confirm(windowFor(), message, detail, language === "zh") || !trusted()) {
        return { ok: true, enabled: load(), cancelled: true };
      }
      if (action === "Reset") await reset();
      else await apply(action === "Enable");
      return { ok: true, enabled: load(), token: currentToken() };
    } catch {
      return { ok: false, enabled: load() };
    } finally { running = false; }
  };
}

module.exports = { lanAccessHandler };
