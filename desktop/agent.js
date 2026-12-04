(() => {
  const $ = id => document.getElementById(id);
  const api = window.advisAgent;
  const statusBox = $("status");
  const endpoint = $("endpoint");
  const name = $("name");
  const invite = $("invite");
  const displaySelect = $("display");
  const approveButton = $("approve");
  const requestPanel = $("request");
  const stopButton = $("stop");
  let config = null;
  let pollTimer = null;
  let heartbeatTimer = null;
  let sessionState = null;
  let captureInFlight = false;
  let displayCount = 0;
  let loopsRunning = false;
  const REQUEST_TTL = 30000;
  const SESSION_TTL = 15 * 60 * 1000;
  const handledCommands = new Set();
  function status(message, state = "info") { statusBox.textContent = message; statusBox.className = "status " + state; }
  function safeEndpoint(raw) {
    const url = new URL(String(raw).trim());
    if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost","127.0.0.1"].includes(url.hostname))) throw new Error("ADVIS server must use HTTPS. HTTP is allowed only for local development.");
    return url.origin;
  }
  async function apiJson(route, options = {}) {
    if (!config?.enrolled) throw new Error("Enroll this computer first.");
    const response = await api.networkRequest({ route, method: options.method || "GET", body: options.body ? JSON.parse(options.body) : null });
    if (response.status < 200 || response.status >= 300) {
      const error = new Error(response.data.error || ("ADVIS server returned HTTP " + response.status));
      error.status = response.status;
      throw error;
    }
    return response.data;
  }
  async function persist(next) {
    config = await api.saveConfig({ ...config, ...next });
    endpoint.value = config.endpoint;
    name.value = config.deviceName;
    return config;
  }
  async function refreshDisplays() {
    const screens = await api.listDisplays();
    displayCount = screens.length;
    displaySelect.replaceChildren(new Option("Choose a display", ""));
    for (const display of screens) displaySelect.add(new Option(display.name, display.id));
    approveButton.disabled = true;
  }
  async function enroll() {
    if (sessionState || captureInFlight) return;
    try {
      status("Validating one-time invitation…");
      const base = safeEndpoint(endpoint.value);
      const raw = invite.value.trim();
      let networkId = "", invitationCode = "";
      if (raw.startsWith("https://") || raw.startsWith("http://")) {
        const url = new URL(raw);
        if (url.origin !== base) throw new Error("The invitation is for a different ADVIS server. Check the server address.");
        networkId = url.searchParams.get("advisNetwork") || "";
        invitationCode = url.searchParams.get("advisInvite") || "";
      } else { const parts = raw.split("."); networkId = parts[0] || ""; invitationCode = parts[1] || ""; }
      config = await api.enroll({ endpoint: base, networkId, invitationCode, name: name.value });
      invite.value = ""; endpoint.value = config.endpoint; name.value = config.deviceName;
      startLoops();
      status("Enrolled successfully. Open this window to receive requests, and approve each display separately.", "good");
    } catch (error) { status(error.message || "Enrollment failed.", "danger"); }
  }
  async function saveSettings() {
    if (sessionState || captureInFlight) return;
    try {
      const base = safeEndpoint(endpoint.value);
      if (config.enrolled && base !== config.endpoint) throw new Error("Use a new invitation to move this device to a different server.");
      await persist({ endpoint: base, deviceName: String(name.value || config.deviceName).slice(0, 48) });
      status("Device settings saved.", "good");
      if (config.enrolled) startLoops();
    } catch (error) { status(error.message || "Could not save settings.", "danger"); }
  }
  async function sendSignal(targetDeviceId, sessionId, type, extra = {}) {
    await apiJson("/api/network/commands", { method: "POST", body: JSON.stringify({ targetDeviceId, kind: "RTC_SIGNAL", payload: { sessionId, type, ...extra } }) });
  }
  async function acknowledge(commandId, state, result) {
    await apiJson("/api/network/commands/" + encodeURIComponent(commandId) + "/ack", { method: "POST", body: JSON.stringify({ status: state, result: result || "" }) });
  }
  async function waitForIce(peer) {
    if (peer.iceGatheringState === "complete") return;
    await new Promise(resolve => {
      const done = () => { clearTimeout(timer); peer.removeEventListener("icegatheringstatechange", onChange); resolve(); };
      const onChange = () => { if (peer.iceGatheringState === "complete") done(); };
      const timer = setTimeout(done, 8000);
      peer.addEventListener("icegatheringstatechange", onChange);
    });
  }
  async function rejectOffer(command, message) {
    const sessionId = command.payload?.sessionId;
    await Promise.allSettled([
      ...(sessionId ? [sendSignal(command.fromDeviceId, sessionId, "END", { reason: message })] : []),
      acknowledge(command.id, "REJECTED", message),
    ]);
  }
  function closeSession(reason, notifyPeer = true) {
    const old = sessionState;
    sessionState = null; // invalidate work while an approval/capture is in flight
    requestPanel.hidden = true;
    approveButton.disabled = true;
    stopButton.disabled = true;
    if (!old) return;
    clearTimeout(old.timer);
    old.stream?.getTracks().forEach(track => track.stop());
    old.peer?.close();
    void api.stopSession().catch(() => {});
    status(reason, "good");
    if (!notifyPeer) return;
    if (old.stage === "pending") void rejectOffer(old.command, reason);
    else void sendSignal(old.command.fromDeviceId, old.sessionId, "END", { reason }).catch(() => {});
  }
  function validPending(offer) {
    return sessionState === offer && Date.now() < offer.deadline && document.visibilityState === "visible";
  }
  async function showOffer(command) {
    const signal = command.payload || {};
    const now = Date.now();
    const deadline = Math.min(now + REQUEST_TTL, Number(command.createdAt) + 45000, Number(command.expiresAt));
    const snapshot = await api.getConfig();
    if (signal.scope !== "VIEW_ONLY" || !signal.sessionId || typeof signal.sdp !== "string" ||
        !Number.isFinite(deadline) || deadline - Date.now() < 8000 || sessionState || captureInFlight ||
        !snapshot.foreground || document.visibilityState !== "visible" || !snapshot.attendedCaptureSupported ||
        (snapshot.platform === "darwin" && snapshot.screenPermission !== "granted") ||
        !displayCount || typeof RTCPeerConnection !== "function" || !navigator.mediaDevices?.getDisplayMedia) {
      return rejectOffer(command, "Open the supported ADVIS Desktop Agent on the host, allow screen recording, refresh displays, then request a new view-only session.");
    }
    const offer = { command, sessionId: String(signal.sessionId), stage: "pending", deadline };
    sessionState = offer;
    offer.timer = setTimeout(() => closeSession("Display request expired."), deadline - Date.now());
    displaySelect.selectedIndex = 0; // a new explicit choice is required every time
    approveButton.disabled = true;
    $("requestedBy").textContent = String(command.fromDeviceName || "An enrolled device") + " requests view-only access.";
    requestPanel.hidden = false;
    status("Waiting for your local approval. Nothing is being shared.", "warn");
    void acknowledge(command.id, "DELIVERED", "Waiting for local approval.").catch(() => {});
  }
  async function approveOffer(event) {
    const offer = sessionState;
    if (!event.isTrusted || !offer || offer.stage !== "pending" || !validPending(offer) || !document.hasFocus() ||
        !displaySelect.value || captureInFlight) return;
    if (!api.armCapture(displaySelect.value)) {
      closeSession("Screen capture was not permitted. Check Screen Recording settings and try a new request.");
      return;
    }
    const command = offer.command;
    captureInFlight = true;
    offer.stage = "connecting";
    requestPanel.hidden = true;
    stopButton.disabled = false;
    status("Opening the selected display · view only", "warn");
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 24 }, audio: false });
      if (!validPending(offer)) {
        stream.getTracks().forEach(track => track.stop());
        if (sessionState === offer) closeSession("Display request expired before sharing started.");
        return;
      }
      offer.stream = stream;
      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState !== "live" || stream.getTracks().length !== 1) throw new Error("No live view-only display was selected.");
      track.addEventListener("ended", () => { if (sessionState === offer) closeSession("Screen capture ended."); }, { once: true });

      const iceConfig = await apiJson("/api/network/ice-config");
      if (!validPending(offer)) return;
      const peer = new RTCPeerConnection({ iceServers: iceConfig.iceServers || [] });
      offer.peer = peer;
      peer.ondatachannel = event => event.channel.close();
      peer.onconnectionstatechange = () => {
        if (sessionState !== offer) return;
        if (["failed", "closed", "disconnected"].includes(peer.connectionState)) closeSession("The other device disconnected.");
        else if (peer.connectionState === "connected") {
          clearTimeout(offer.timer);
          offer.stage = "sharing";
          offer.timer = setTimeout(() => closeSession("Display sharing reached its 15-minute limit."), SESSION_TTL);
          status("SHARING DISPLAY · VIEW ONLY · " + String(command.fromDeviceName || "enrolled device"), "good");
        }
      };
      await peer.setRemoteDescription({ type: "offer", sdp: command.payload.sdp });
      if (!validPending(offer)) return;
      const transceivers = peer.getTransceivers();
      if (transceivers.length !== 1 || transceivers[0].receiver.track.kind !== "video") throw new Error("Request must use a single video stream.");
      const sender = peer.addTrack(track, stream);
      if (sender !== transceivers[0].sender) throw new Error("Request was not a compatible view-only video offer.");
      transceivers[0].direction = "sendonly";
      const answer = await peer.createAnswer();
      if (!validPending(offer)) return;
      await peer.setLocalDescription(answer);
      await waitForIce(peer);
      if (!validPending(offer)) return;
      await sendSignal(command.fromDeviceId, offer.sessionId, "ANSWER", { sdp: peer.localDescription?.sdp || "", scope: "VIEW_ONLY", displaySurface: "monitor" });
      if (sessionState !== offer) return;
      await acknowledge(command.id, "COMPLETED", "The host approved a view-only display session.");
    } catch (error) {
      if (sessionState !== offer) return;
      closeSession("Could not start view-only sharing: " + String(error.message || "Unknown error."));
      void acknowledge(command.id, "FAILED", "View-only session setup failed.").catch(() => {});
    } finally {
      captureInFlight = false;
      if (sessionState === offer && offer.stage === "connecting" && !validPending(offer)) closeSession("Display request expired before sharing started.");
    }
  }
  async function handleCommand(command) {
    if (handledCommands.has(command.id)) return;
    // Expiry is checked by the API as well; retain only a bounded recent set.
    handledCommands.add(command.id);
    if (handledCommands.size > 500) handledCommands.delete(handledCommands.values().next().value);
    if (command.kind !== "RTC_SIGNAL") return acknowledge(command.id, "REJECTED", "Desktop agent accepts only view-only session signaling.");
    const signal = command.payload || {};
    if (signal.type === "OFFER") return showOffer(command);
    if (signal.type === "END" && sessionState?.sessionId === signal.sessionId &&
        sessionState.command.fromDeviceId === command.fromDeviceId) closeSession("The other device ended the request or session.", false);
    await acknowledge(command.id, "COMPLETED", "Signal checked.");
  }
  async function heartbeat() {
    if (!config?.enrolled) return;
    const snapshot = await api.getConfig();
    const supported = snapshot.attendedCaptureSupported && displayCount > 0 &&
      (snapshot.platform !== "darwin" || snapshot.screenPermission === "granted") &&
      typeof RTCPeerConnection === "function" && Boolean(navigator.mediaDevices?.getDisplayMedia);
    await apiJson("/api/network/heartbeat", { method: "POST", body: JSON.stringify({
      name: config.deviceName, platform: "ADVIS Desktop Agent · " + config.platform + " " + config.architecture,
      agentVersion: config.agentVersion || "unknown",
      capabilities: supported ? ["FULL_DESKTOP_CAPTURE", "ATTENDED_DESKTOP_CAPTURE"] : [],
      unattendedReady: false, foreground: snapshot.foreground
    }) });
  }
  async function pollCommands() {
    if (!config?.enrolled) return;
    const commands = await apiJson("/api/network/commands");
    for (const command of commands) await handleCommand(command);
  }
  function startLoops() {
    if (!config?.enrolled || loopsRunning) return;
    loopsRunning = true;
    let stopped = false;
    let pollDelay = 1800;
    let heartbeatDelay = 5000;
    const stopLoops = () => {
      stopped = true;
      loopsRunning = false;
      if (pollTimer) clearTimeout(pollTimer);
      if (heartbeatTimer) clearTimeout(heartbeatTimer);
      pollTimer = null;
      heartbeatTimer = null;
    };
    const handleFailure = async (error, lane) => {
      const statusCode = Number(error.status);
      if (statusCode === 401 || statusCode === 410 || statusCode === 403) {
        stopLoops();
        closeSession("Network access is no longer valid.", false);
        status("This device's network access was revoked or is no longer valid. The desktop session has been stopped. Re-enrol with a fresh owner invitation.", "danger");
        return;
      }
      if (sessionState) closeSession("Display sharing stopped because the trusted network could not be reached.");
      if (lane === "poll") pollDelay = Math.min(30000, Math.max(1800, pollDelay * 2));
      else heartbeatDelay = Math.min(60000, Math.max(5000, heartbeatDelay * 2));
      status("Cloud sync issue: " + (error.message || "Network unavailable.") + " · retrying automatically.", "warn");
    };
    const runPoll = async () => {
      if (stopped) return;
      try { await pollCommands(); pollDelay = 1800; }
      catch (error) { await handleFailure(error, "poll"); }
      if (!stopped) pollTimer = setTimeout(runPoll, pollDelay);
    };
    const runHeartbeat = async () => {
      if (stopped) return;
      try { await heartbeat(); heartbeatDelay = 5000; }
      catch (error) { await handleFailure(error, "heartbeat"); }
      if (!stopped) heartbeatTimer = setTimeout(runHeartbeat, heartbeatDelay);
    };
    void runPoll();
    void runHeartbeat();
  }
  async function init() {
    try {
      config = await api.getConfig();
      endpoint.value = config.endpoint; name.value = config.deviceName;
      if (config.attendedCaptureSupported && (config.platform !== "darwin" || config.screenPermission === "granted")) await refreshDisplays().catch(() => {});
      $("permissions").hidden = config.platform !== "darwin";
      if (config.enrolled) startLoops();
      status((config.enrolled ? "ENROLLED · " : "NOT ENROLLED · ") + config.platform + " " + config.architecture +
        "\nScreen permission: " + config.screenPermission +
        (config.attendedCaptureSupported ? "\nView-only: approve each request from this open window." : "\nThis desktop platform is not supported for the attended pilot."));
    } catch (error) { status(error.message || "Agent initialisation failed.", "danger"); }
  }
  $("enroll").addEventListener("click", enroll);
  $("save").addEventListener("click", saveSettings);
  $("refreshScreens").addEventListener("click", async () => {
    if (sessionState && sessionState.stage !== "pending") return;
    try { await refreshDisplays(); await heartbeat(); }
    catch (error) { status(error.message || "Could not refresh displays.", "warn"); }
  });
  displaySelect.addEventListener("change", () => {
    approveButton.disabled = !displaySelect.value || sessionState?.stage !== "pending";
  });
  approveButton.addEventListener("click", approveOffer);
  $("deny").addEventListener("click", () => closeSession("You denied the display request."));
  stopButton.addEventListener("click", () => closeSession("You stopped sharing."));
  $("permissions").addEventListener("click", async () => { await api.openPermissions("screen"); });
  $("autostart").addEventListener("click", async () => { if (sessionState || captureInFlight) return; try { config = await api.setAutostart(true); status("ADVIS Desktop Agent will launch when you sign in. Screen sharing is never automatic.", "good"); } catch (error) { status(error.message || "Could not enable launch at login.", "warn"); } });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") closeSession("Display sharing stopped because the agent window is hidden.");
  });
  api.onSessionStopped(() => closeSession("Display sharing stopped locally."));
  init();
})();
