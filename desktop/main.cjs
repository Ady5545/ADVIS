const { app, BrowserWindow, ipcMain, desktopCapturer, session, safeStorage, systemPreferences, shell, Tray, Menu, nativeImage, powerMonitor, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

let mainWindow = null;
let tray = null;
let sessionActive = false;
let captureArm = null;
let captureEpoch = 0;
let isQuitting = false;
const canCapture = process.platform === "darwin" || process.platform === "win32";
let config = { endpoint: "https://advis-ebon.vercel.app", deviceId: "", deviceName: os.hostname() || "ADVIS Desktop", networkId: "", deviceToken: "", startAtLogin: false };

function configPath() { return path.join(app.getPath("userData"), "trusted-device.json"); }
function configFields(stored) {
  return Object.fromEntries(Object.keys(config).map(key => [key, stored[key] ?? config[key]]));
}
function loadConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(configPath(), "utf8"));
    if (saved?.encrypted && safeStorage.isEncryptionAvailable()) {
      config = configFields(JSON.parse(safeStorage.decryptString(Buffer.from(saved.encrypted, "base64"))));
    }
  } catch (error) { if (error.code !== "ENOENT") console.error("[ADVIS Agent] Settings load failed:", error.message); }
}
function screenPermission() {
  if (process.platform === "darwin") {
    try { return systemPreferences.getMediaAccessStatus("screen"); } catch (_) { return "unknown"; }
  }
  return canCapture ? "managed-by-operating-system" : "unsupported";
}
function visibleWindow() {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized());
}
function publicConfig() {
  return { endpoint: config.endpoint, deviceId: config.deviceId, deviceName: config.deviceName,
    networkId: config.networkId, enrolled: Boolean(config.networkId && config.deviceToken), startAtLogin: config.startAtLogin === true,
    secureStorageAvailable: safeStorage.isEncryptionAvailable(), screenPermission: screenPermission(),
    attendedCaptureSupported: canCapture, sessionActive, foreground: visibleWindow(),
    agentVersion: app.getVersion(), platform: process.platform, architecture: process.arch };
}
function saveConfig(next) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error("OS secure storage is unavailable.");
  const allowed = configFields({
    endpoint: String(next.endpoint || config.endpoint), deviceId: String(next.deviceId || config.deviceId),
    deviceName: String(next.deviceName || config.deviceName).slice(0, 48), networkId: String(next.networkId || config.networkId),
    deviceToken: String(next.deviceToken || config.deviceToken), startAtLogin: next.startAtLogin === true
  });
  const encrypted = safeStorage.encryptString(JSON.stringify(allowed)).toString("base64");
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify({ encrypted }), { mode: 0o600 });
  config = allowed;
  if (process.platform !== "linux") app.setLoginItemSettings({ openAtLogin: allowed.startAtLogin, args: ["--autostart"] });
  return publicConfig();
}
async function listDisplays() {
  if (!canCapture || !visibleWindow()) return [];
  const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } });
  return sources.map((source, index) => ({ id: source.id, name: source.name || ("Display " + (index + 1)) }));
}
function agentFrame(frame) {
  const current = visibleWindow() ? mainWindow.webContents.mainFrame : null;
  return Boolean(frame && current && frame.processId === current.processId && frame.routingId === current.routingId);
}
function updateTray() {
  if (!tray) return;
  tray.setToolTip(sessionActive ? "ADVIS Desktop Agent · DISPLAY SHARING ACTIVE" : "ADVIS Desktop Agent · idle");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open ADVIS Desktop Agent", click: () => mainWindow?.show() },
    { label: sessionActive ? "View-only display sharing active" : "No display is being shared", enabled: false },
    { label: "Stop display sharing", enabled: sessionActive, click: () => stopAgentSession() },
    { type: "separator" }, { label: "Quit ADVIS Desktop Agent", click: () => app.quit() }
  ]));
}
function createTray() {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="13" fill="#061522" stroke="#36c5f0" stroke-width="2"/></svg>';
  tray = new Tray(nativeImage.createFromDataURL("data:image/svg+xml;base64," + Buffer.from(svg).toString("base64")));
  updateTray();
  tray.on("double-click", () => mainWindow?.show());
}
function stopAgentSession(notify = true) {
  sessionActive = false;
  captureArm = null;
  captureEpoch++;
  if (mainWindow && !mainWindow.isDestroyed() && notify) mainWindow.webContents.send("agent:session-stopped");
  updateTray();
}
function installDisplayCaptureHandler() {
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    if (!agentFrame(request.frame) || !request.userGesture || !request.videoRequested ||
        request.audioRequested || !mainWindow.isFocused() || !captureArm) return callback(null);
    const arm = captureArm;
    captureArm = null; // consume the grant before any async work
    if (arm.expiresAt <= Date.now()) return callback(null);
    try {
      const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } });
      const source = sources.find(item => item.id === arm.displayId);
      if (!source || !agentFrame(request.frame) || arm.epoch !== captureEpoch ||
          arm.expiresAt <= Date.now() || screenPermission() !== arm.permission) return callback(null);
      sessionActive = true;
      updateTray();
      return callback({ video: source }); // no audio or fallback display
    } catch (error) { console.error("[ADVIS Agent] Capture source lookup failed:", error.message); return callback(null); }
  }, { useSystemPicker: false });
}
function createWindow() {
  mainWindow = new BrowserWindow({ width: 820, height: 760, minWidth: 560, minHeight: 500, title: "ADVIS Desktop Agent", webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true } });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", event => event.preventDefault());
  mainWindow.webContents.on("render-process-gone", () => stopAgentSession(false));
  mainWindow.loadFile(path.join(__dirname, "agent.html"));
  mainWindow.on("hide", () => stopAgentSession());
  mainWindow.on("minimize", () => stopAgentSession());
  mainWindow.on("close", event => { if (!isQuitting) { event.preventDefault(); mainWindow.hide(); } });
}
function safeServer(raw) {
  const url = new URL(String(raw ?? "").trim());
  if (url.username || url.password || (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname)))) {
    throw new Error("Use an HTTPS ADVIS server, or HTTP on this computer only.");
  }
  return url.origin;
}
async function requestNetwork(target, route, method, body, token = "") {
  const response = await fetch(target + route, { method, redirect: "error", signal: AbortSignal.timeout(6000),
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}
ipcMain.handle("agent:config:get", () => publicConfig());
ipcMain.handle("agent:config:save", (event, next) => {
  if (!agentFrame(event.senderFrame) || sessionActive || captureArm) throw new Error("Stop display sharing first.");
  const endpoint = safeServer(next?.endpoint);
  if (config.deviceToken && endpoint !== config.endpoint) throw new Error("Use a new invitation to change servers.");
  return saveConfig({ ...config, endpoint, deviceName: next?.deviceName });
});
ipcMain.handle("agent:network:enroll", async (event, request) => {
  if (!agentFrame(event.senderFrame) || sessionActive || captureArm) throw new Error("Stop display sharing first.");
  if (!safeStorage.isEncryptionAvailable()) throw new Error("OS secure storage is unavailable.");
  const endpoint = safeServer(request?.endpoint);
  const { networkId, invitationCode } = request || {};
  if (!/^[a-zA-Z0-9_-]{8,120}$/.test(networkId || "") || !/^[a-zA-Z0-9_-]{24,256}$/.test(invitationCode || "")) {
    throw new Error("Paste a complete owner-generated single-use invitation.");
  }
  const deviceId = config.deviceId || crypto.randomUUID().replace(/-/g, "");
  const deviceName = String(request?.name || config.deviceName).slice(0, 48);
  const result = await requestNetwork(endpoint, "/api/network/join", "POST", {
    networkId, deviceId, invitationCode, name: deviceName, platform: "ADVIS Desktop Agent · " + process.platform
  });
  if (result.status < 200 || result.status >= 300 || typeof result.data.deviceToken !== "string" || result.data.deviceToken.length < 32) {
    throw new Error(result.data.error || "Device enrollment failed.");
  }
  return saveConfig({ ...config, endpoint, networkId, deviceId, deviceName, deviceToken: result.data.deviceToken });
});
ipcMain.handle("agent:network:request", async (event, request) => {
  const frame = event.senderFrame;
  const current = mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.mainFrame;
  // Background polling is allowed, but never capture, while the agent is hidden.
  if (!frame || !current || frame.routingId !== current.routingId || frame.processId !== current.processId ||
      !config.deviceToken || !config.networkId || !config.deviceId) throw new Error("No enrolled ADVIS device.");
  const identifier = { networkId: config.networkId, deviceId: config.deviceId };
  const route = String(request?.route || "").split("?")[0];
  const method = request?.method === "POST" ? "POST" : "GET";
  const payload = request?.body;
  let outbound;
  if (method === "GET" && ["/api/network/ice-config", "/api/network/commands"].includes(route)) {
    return requestNetwork(safeServer(config.endpoint), route + "?" + new URLSearchParams(identifier), method, null, config.deviceToken);
  }
  if (method === "POST" && route === "/api/network/heartbeat") {
    outbound = { name: config.deviceName, platform: payload?.platform, agentVersion: app.getVersion(),
      capabilities: Array.isArray(payload?.capabilities) && payload.capabilities.includes("ATTENDED_DESKTOP_CAPTURE") && canCapture
        ? ["FULL_DESKTOP_CAPTURE", "ATTENDED_DESKTOP_CAPTURE"] : [],
      unattendedReady: false, foreground: visibleWindow() };
  } else if (method === "POST" && route === "/api/network/commands") {
    const { type, sessionId, sdp, reason } = payload?.payload || {};
    if (payload?.kind !== "RTC_SIGNAL" || !["ANSWER", "END"].includes(type) ||
        !/^[a-zA-Z0-9_-]{8,150}$/.test(sessionId || "") ||
        !/^[a-zA-Z0-9_-]{8,120}$/.test(payload.targetDeviceId || "") ||
        (type === "ANSWER" && (!sessionActive || typeof sdp !== "string" || sdp.length > 160000))) {
      throw new Error("Only signals for an approved view-only session can be sent.");
    }
    outbound = { kind: "RTC_SIGNAL", targetDeviceId: payload.targetDeviceId, payload: {
      type, sessionId, ...(type === "ANSWER" ? { sdp, scope: "VIEW_ONLY", displaySurface: "monitor" } : { reason: String(reason || "").slice(0, 300) })
    } };
  } else if (method === "POST" && /^\/api\/network\/commands\/cmd_[a-zA-Z0-9_-]{8,100}\/ack$/.test(route) &&
      ["DELIVERED", "COMPLETED", "REJECTED", "FAILED"].includes(payload?.status)) {
    outbound = { status: payload.status, result: String(payload?.result || "").slice(0, 300) };
  } else throw new Error("Unsupported desktop network operation.");
  return requestNetwork(safeServer(config.endpoint), route, method, { ...outbound, ...identifier }, config.deviceToken);
});
ipcMain.handle("agent:displays:list", () => listDisplays());
// This small synchronous grant keeps getDisplayMedia inside the trusted local
// click's activation. The display handler separately checks that gesture.
ipcMain.on("agent:capture:arm", (event, displayId) => {
  const permission = screenPermission();
  if (!canCapture || !config.deviceToken || !agentFrame(event.senderFrame) || !mainWindow.isFocused() ||
      sessionActive || captureArm && captureArm.expiresAt > Date.now() ||
      (process.platform === "darwin" && permission !== "granted") ||
      typeof displayId !== "string" || !displayId || displayId.length > 128) {
    event.returnValue = false;
    return;
  }
  captureArm = { displayId, permission, epoch: ++captureEpoch, expiresAt: Date.now() + 8000 };
  event.returnValue = true;
});
ipcMain.handle("agent:session:stop", () => { stopAgentSession(false); return publicConfig(); });
ipcMain.handle("agent:autostart:set", (_event, enabled) => {
  if (process.platform === "linux") throw new Error("Automatic launch is not configured for this Linux desktop session.");
  return saveConfig({ ...config, startAtLogin: enabled === true });
});
ipcMain.handle("agent:permissions:open", async () => {
  if (process.platform !== "darwin") return false;
  await shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture");
  return true;
});
ipcMain.handle("agent:quit", () => app.quit());
app.whenReady().then(() => {
  loadConfig();
  installDisplayCaptureHandler();
  createTray();
  createWindow();
  powerMonitor.on("lock-screen", () => stopAgentSession());
  powerMonitor.on("suspend", () => stopAgentSession());
  screen.on("display-removed", () => stopAgentSession());
  if (process.platform !== "linux" && config.startAtLogin) app.setLoginItemSettings({ openAtLogin: true, args: ["--autostart"] });
});
app.on("before-quit", () => { isQuitting = true; stopAgentSession(); });
app.on("window-all-closed", () => {});
