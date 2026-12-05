const {contextBridge, ipcRenderer} = require("electron");
contextBridge.exposeInMainWorld("dongleRouting", {
  status: () => ipcRenderer.invoke("dongle:route-preference", "Status"),
  block: language => ipcRenderer.invoke("dongle:route-preference", "Block", language),
  unblock: language => ipcRenderer.invoke("dongle:route-preference", "Unblock", language),
  preferWifi: language => ipcRenderer.invoke("dongle:route-preference", "Prefer", language),
  restore: language => ipcRenderer.invoke("dongle:route-preference", "Restore", language),
});
