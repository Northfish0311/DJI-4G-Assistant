const {contextBridge, ipcRenderer} = require("electron");
ipcRenderer.on("dongle:resume", () => window.dispatchEvent(new Event("dongle-resume")));
contextBridge.exposeInMainWorld("windowsVoice", {
  start: request => ipcRenderer.invoke("voice:wasapi", "start", request),
  levels: id => ipcRenderer.invoke("voice:wasapi", "levels", {id}),
  stop: id => ipcRenderer.invoke("voice:wasapi", "stop", {id}),
});
contextBridge.exposeInMainWorld("dongleRouting", {
  status: () => ipcRenderer.invoke("dongle:route-preference", "Status"),
  block: language => ipcRenderer.invoke("dongle:route-preference", "Block", language),
  unblock: language => ipcRenderer.invoke("dongle:route-preference", "Unblock", language),
  preferWifi: language => ipcRenderer.invoke("dongle:route-preference", "Prefer", language),
  restore: language => ipcRenderer.invoke("dongle:route-preference", "Restore", language),
});
contextBridge.exposeInMainWorld("lanAccess", {
  status: () => ipcRenderer.invoke("console:lan-access", "Status"),
  enable: language => ipcRenderer.invoke("console:lan-access", "Enable", language),
  disable: language => ipcRenderer.invoke("console:lan-access", "Disable", language),
  resetPassword: language => ipcRenderer.invoke("console:lan-access", "Reset", language),
});
