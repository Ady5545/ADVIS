const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("advisAgent", Object.freeze({
  getConfig: () => ipcRenderer.invoke("agent:config:get"),
  enroll: value => ipcRenderer.invoke("agent:network:enroll", value),
  networkRequest: value => ipcRenderer.invoke("agent:network:request", value),
  saveConfig: value => ipcRenderer.invoke("agent:config:save", value),
  listDisplays: () => ipcRenderer.invoke("agent:displays:list"),
  armCapture: displayId => ipcRenderer.sendSync("agent:capture:arm", displayId),
  stopSession: () => ipcRenderer.invoke("agent:session:stop"),
  setAutostart: value => ipcRenderer.invoke("agent:autostart:set", value),
  openPermissions: kind => ipcRenderer.invoke("agent:permissions:open", kind),
  quit: () => ipcRenderer.invoke("agent:quit"),
  onStatus: callback => { const listener = (_event, value) => callback(value); ipcRenderer.on("agent:status", listener); return () => ipcRenderer.removeListener("agent:status", listener); },
  onSessionStopped: callback => { const listener = () => callback(); ipcRenderer.on("agent:session-stopped", listener); return () => ipcRenderer.removeListener("agent:session-stopped", listener); }
}));