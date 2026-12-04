import React, { useCallback, useEffect, useRef, useState } from "react";
import { handleWorkspaceSheetKey, useWorkspaceSheetFocus } from './assistant/useWorkspaceSheetFocus';
import './assistant/workspaceSurfaceMotion.css';
import { deviceKind } from './assistant/deviceReadiness';
import { attendedReadiness, displayScopeLabel, orderEnrolledDevices } from './assistant/attendedDeviceFlow';
import { Copy, Radio, RefreshCw, Send, ShieldCheck, Smartphone, Monitor, X, Check, AlertTriangle, MonitorPlay, Square, ChevronDown } from "lucide-react";

type Device = {
  id: string;
  name: string;
  platform: string;
  lastSeen: number;
  createdAt?: number;
  status: "ONLINE" | "OFFLINE";
  current?: boolean;
  role?: "OWNER" | "MEMBER";
  agentVersion?: string;
  capabilities?: string[];
  unattendedReady?: boolean;
  foreground?: boolean;
};

type ArchivedDevice = Pick<Device, "id" | "name" | "platform" | "lastSeen"> & { revokedAt: number };

type IncomingControl = {
  id: string;
  fromDeviceId: string;
  fromDeviceName: string;
  payload: { action: string; [key: string]: any };
  source?: "cloud" | "tab";
  fromTabId?: string;
  requestId?: string;
};

type LocalTab = {
  id: string;
  name: string;
  platform: string;
  lastSeen: number;
};

type RemoteSessionRequest = {
  sessionId: string;
  fromDeviceId: string;
  fromDeviceName: string;
  sdp: string;
};

const NETWORK_KEY = "advis_network_id";
const OWNER_TOKEN_KEY = "advis_network_owner_token";
const TOKEN_KEY = "advis_device_token";
const DEVICE_KEY = "advis_device_id";
const NAME_KEY = "advis_device_name";

function randomId() {
  return crypto.randomUUID().replace(/-/g, "");
}

function deviceLabel() {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return /Samsung/i.test(ua) ? "Samsung Android" : "Android device";
  if (/iPhone|iPad/i.test(ua)) return "Apple mobile device";
  if (/Windows/i.test(ua)) return "Windows PC";
  if (/Macintosh/i.test(ua)) return "Mac";
  if (/Linux/i.test(ua)) return "Linux device";
  return "ADVIS device";
}

async function readJson(response: Response) {
  const raw = await response.text();
  let data: any = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
  if (!response.ok) {
    const error = new Error(data?.error || `ADVIS API returned HTTP ${response.status}. Check the deployed API route.`);
    (error as any).status = response.status;
    const retryAfter = Number(response.headers.get("Retry-After") || 0);
    if (Number.isFinite(retryAfter) && retryAfter > 0) (error as any).retryAfterMs = retryAfter * 1000;
    throw error;
  }
  if (!raw || (!Array.isArray(data) && (!data || typeof data !== "object" || !Object.keys(data).length))) {
    throw new Error("ADVIS API returned an empty or non-JSON response. The server route may not be deployed.");
  }
  return data;
}

function waitForIceGatheringComplete(pc: RTCPeerConnection) {
  return new Promise<void>((resolve, reject) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const timeout = window.setTimeout(() => {
      cleanup();
      resolve();
    }, 9000);
    const check = () => {
      if (pc.iceGatheringState === "complete") {
        cleanup();
        resolve();
      }
    };
    const cleanup = () => {
      window.clearTimeout(timeout);
      pc.removeEventListener("icegatheringstatechange", check);
    };
    pc.addEventListener("icegatheringstatechange", check);
  });
}

function deviceTimestamp(value?: number) {
  if (!value || !Number.isFinite(value) || Number.isNaN(new Date(value).getTime())) return "Not reported";
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function DeviceNetwork({ visible = false, onClose }: { visible?: boolean; onClose?: () => void }) {
  const deckSheetRef = useRef<HTMLDivElement>(null);
  useWorkspaceSheetFocus(deckSheetRef, visible);
  const [collapsedDevice, setCollapsedDevice] = useState<string | null>(null);
  const [networkId, setNetworkId] = useState(() => localStorage.getItem(NETWORK_KEY) || "");
  const [deviceToken, setDeviceToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [ownerToken, setOwnerToken] = useState(() => localStorage.getItem(OWNER_TOKEN_KEY) || "");
  const [inviteLink, setInviteLink] = useState("");
  const [deviceId, setDeviceId] = useState(() => localStorage.getItem(DEVICE_KEY) || randomId());
  const [deviceName, setDeviceName] = useState(() => localStorage.getItem(NAME_KEY) || deviceLabel());
  const [devices, setDevices] = useState<Device[]>([]);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archive, setArchive] = useState<ArchivedDevice[]>([]);
  const [archiveStatus, setArchiveStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [directoryNow, setDirectoryNow] = useState(Date.now);
  const selectedDevicePanel = useRef<HTMLDivElement | null>(null);
  // A fresh ID per open tab lets same-origin ADVIS tabs discover one another
  // without invitations, accounts, or shared localStorage credentials.
  const [tabId] = useState(() => randomId());
  const [localTabs, setLocalTabs] = useState<LocalTab[]>([]);
  const tabChannel = useRef<BroadcastChannel | null>(null);
  const [inviteInput, setInviteInput] = useState("");
  const [selectedDevice, setSelectedDevice] = useState("");
  const [message, setMessage] = useState("");
  const [controlAction, setControlAction] = useState("DISPLAY_MODEL");
  const [modelId, setModelId] = useState("v8_engine");
  const [spatialMode, setSpatialMode] = useState("INSPECTION");
  const [targetView, setTargetView] = useState("home");
  const [speakText, setSpeakText] = useState("");
  const [activity, setActivity] = useState<Array<{ id: string; title: string; detail: string; at: number }>>([]);
  const [incoming, setIncoming] = useState<IncomingControl | null>(null);
  const [remoteSessionRequest, setRemoteSessionRequest] = useState<RemoteSessionRequest | null>(null);
  const [remoteSessionStatus, setRemoteSessionStatus] = useState("");
  const [remoteSessionId, setRemoteSessionId] = useState("");
  const [remoteSessionMode, setRemoteSessionMode] = useState<"controller" | "sharing" | "">("");
  const [remoteSessionPeerId, setRemoteSessionPeerId] = useState("");
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remoteScope, setRemoteScope] = useState<unknown>(null);
  const activeSessionRef = useRef<{ id: string; peerId: string } | null>(null);
  const inboundRequestRef = useRef<RemoteSessionRequest | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const peerConnectionsRef = useRef(new Map<string, RTCPeerConnection>());
  const connectionTimeoutsRef = useRef(new Map<string, number>());
  const activeShareRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastSync, setLastSync] = useState(0);
  const [cloudNetworkStatus, setCloudNetworkStatus] = useState<{ configured: boolean; databaseConnected?: boolean; state?: string; missing?: string[]; reason?: string | null } | null>(null);
  const handled = useRef(new Set<string>());
  const autoNetworkStarted = useRef(false);



  useEffect(() => {
    localStorage.setItem(DEVICE_KEY, deviceId);
    localStorage.setItem(NAME_KEY, deviceName);
  }, [deviceId, deviceName]);

  useEffect(() => {
    let stopped = false;
    fetch("/api/network/status").then(readJson).then(status => {
      if (!stopped) setCloudNetworkStatus(status);
    }).catch(error => {
      if (!stopped) setCloudNetworkStatus({ configured: false, reason: error.message || "The ADVIS cloud directory could not be reached." });
    });
    return () => { stopped = true; };
  }, []);

  const authHeaders = useCallback(() => ({
    "Content-Type": "application/json",
    Authorization: "Bearer " + deviceToken
  }), [deviceToken]);

  const ownerHeaders = useCallback(() => ({
    ...authHeaders(),
    "x-advis-owner-token": ownerToken
  }), [authHeaders, ownerToken]);

  const addActivity = useCallback((title: string, detail: string) => {
    setActivity(prev => [{ id: randomId(), title, detail, at: Date.now() }, ...prev].slice(0, 12));
  }, []);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") {
      setError("This browser does not support automatic tab discovery. Try a current version of Chrome, Edge, or Firefox.");
      return;
    }
    const channel = new BroadcastChannel("advis-browser-tabs-v1");
    tabChannel.current = channel;
    const announce = () => channel.postMessage({
      type: "TAB_HEARTBEAT",
      tabId,
      name: deviceName + " · ADVIS tab",
      platform: navigator.userAgent,
      lastSeen: Date.now()
    });
    const onMessage = (event: MessageEvent) => {
      const data = event.data || {};
      if (!data || data.tabId === tabId || data.toTabId && data.toTabId !== tabId) return;
      if (data.type === "TAB_HEARTBEAT") {
        setLocalTabs(previous => {
          const next = previous.filter(tab => tab.id !== data.tabId);
          return [...next, {
            id: String(data.tabId),
            name: String(data.name || "ADVIS tab"),
            platform: String(data.platform || "Browser"),
            lastSeen: Number(data.lastSeen || Date.now())
          }];
        });
      } else if (data.type === "CONTROL_REQUEST") {
        const requestId = String(data.requestId || "");
        if (!requestId || handled.current.has(requestId)) return;
        handled.current.add(requestId);
        setIncoming({
          id: requestId,
          fromDeviceId: String(data.fromTabId || ""),
          fromDeviceName: String(data.fromTabName || "Another ADVIS tab"),
          payload: data.payload || {},
          source: "tab",
          fromTabId: String(data.fromTabId || ""),
          requestId
        });
        addActivity("TAB CONTROL REQUEST", String(data.fromTabName || "Another tab") + " requested " + String(data.payload?.action || "control"));
      } else if (data.type === "CONTROL_RESULT" && data.toTabId === tabId) {
        addActivity(
          data.status === "APPROVED" ? "TAB CONTROL APPROVED" : "TAB CONTROL REJECTED",
          data.status === "APPROVED" ? "The selected ADVIS tab accepted the control request." : "The selected ADVIS tab declined the request."
        );
      } else if (data.type === "TAB_GOODBYE") {
        setLocalTabs(previous => previous.filter(tab => tab.id !== data.tabId));
      }
    };
    channel.addEventListener("message", onMessage);
    announce();
    const heartbeat = window.setInterval(() => {
      announce();
      const cutoff = Date.now() - 7000;
      setLocalTabs(previous => previous.filter(tab => tab.lastSeen > cutoff));
    }, 2000);
    return () => {
      channel.postMessage({ type: "TAB_GOODBYE", tabId });
      window.clearInterval(heartbeat);
      channel.removeEventListener("message", onMessage);
      channel.close();
      tabChannel.current = null;
    };
  }, [tabId, deviceName, addActivity]);

  const saveCredentials = useCallback((id: string, token: string, ownerCapability = "") => {
    localStorage.setItem(NETWORK_KEY, id);
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.removeItem("advis_network_secret");
    if (ownerCapability) localStorage.setItem(OWNER_TOKEN_KEY, ownerCapability);
    else localStorage.removeItem(OWNER_TOKEN_KEY);
    setNetworkId(id);
    setDeviceToken(token);
    setOwnerToken(ownerCapability);
    setDevices([]);
    setLastSync(0);
    setArchive([]);
    setArchiveOpen(false);
    setSelectedDevice("");
  }, []);

  const loadIceServers = async (): Promise<RTCIceServer[]> => {
    const iceEndpoint = "/api/network/ice-config?networkId=" + encodeURIComponent(networkId) + "&deviceId=" + encodeURIComponent(deviceId);
    const config = await readJson(await fetch(iceEndpoint, { headers: authHeaders(), cache: "no-store" }));
    return Array.isArray(config.iceServers) && config.iceServers.length
      ? config.iceServers
      : [{ urls: "stun:stun.l.google.com:19302" }];
  };

  const createNetwork = async () => {
    setBusy(true);
    setError("");
    try {
      const id = randomId();
      const result = await readJson(await fetch("/api/network/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ networkId: id, deviceId, name: deviceName.trim() || deviceLabel(), platform: "ADVIS Browser Controller · " + navigator.userAgent })
      }));
      saveCredentials(id, result.deviceToken, result.ownerToken);
      addActivity("PRIVATE NETWORK CREATED", "This device is the owner. Generate a one-time invite for each additional device.");
    } catch (e: any) {
      setError("Network setup failed: " + (e.message || "Could not create the device network."));
    } finally {
      setBusy(false);
    }
  };
  
  // New enrollments use a single-use code generated by the enrolled owner device.
  useEffect(() => {
    if (networkId || deviceToken) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("advisNetwork") && url.searchParams.get("advisInvite")) {
      setInviteInput(window.location.href);
    }
  }, [networkId, deviceToken]);

  const joinNetwork = async (rawInvite: string) => {
    setBusy(true);
    setError("");
    try {
      let id = "";
      let code = "";
      const raw = rawInvite.trim();
      if (raw.startsWith("http://") || raw.startsWith("https://")) {
        const url = new URL(raw);
        id = url.searchParams.get("advisNetwork") || "";
        code = url.searchParams.get("advisInvite") || "";
      } else {
        const parts = raw.split(".");
        id = parts[0] || "";
        code = parts[1] || "";
      }
      if (!id || !code) throw new Error("Paste the complete single-use ADVIS invitation link or networkId.code.");
      const result = await readJson(await fetch("/api/network/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ networkId: id, invitationCode: code, deviceId, name: deviceName.trim() || deviceLabel(), platform: "ADVIS Browser Controller · " + navigator.userAgent })
      }));
      saveCredentials(id, result.deviceToken);
      setInviteInput("");
      setInviteLink("");
      addActivity("DEVICE ENROLLED", "This device joined the owner's private network using a one-time invitation.");
      const url = new URL(window.location.href);
      url.searchParams.delete("advisNetwork");
      url.searchParams.delete("advisInvite");
      url.searchParams.delete("advisSecret");
      window.history.replaceState({}, "", url.toString());
    } catch (e: any) {
      setError("Device enrollment failed: " + (e.message || "Could not join the ADVIS network."));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("advisNetwork") && url.searchParams.get("advisInvite") && !deviceToken) {
      setInviteInput(window.location.href);
    }
  }, [deviceToken]);

  const createInvite = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await readJson(await fetch("/api/network/invites", {
        method: "POST",
        headers: ownerHeaders(),
        body: JSON.stringify({ networkId, deviceId })
      }));
      const url = new URL(window.location.href);
      url.searchParams.set("advisNetwork", result.networkId);
      url.searchParams.set("advisInvite", result.invitationCode);
      setInviteLink(url.toString());
      addActivity("ONE-TIME INVITE CREATED", "This invitation expires in 10 minutes and can enroll one device.");
    } catch (e: any) {
      setError(e.message || "Could not create an invitation. Confirm this is the owner device.");
    } finally {
      setBusy(false);
    }
  };

  const revokeDevice = async (targetDeviceId: string) => {
    if (!ownerToken || !targetDeviceId || targetDeviceId === deviceId) return;
    try {
      await readJson(await fetch("/api/network/devices/" + encodeURIComponent(targetDeviceId) + "/revoke", {
        method: "POST",
        headers: ownerHeaders(),
        body: JSON.stringify({ networkId, deviceId })
      }));
      setDevices(previous => previous.filter(item => item.id !== targetDeviceId));
      if (selectedDevice === targetDeviceId) setSelectedDevice("");
      addActivity("DEVICE REVOKED", "The selected device's token was removed from the private network.");
    } catch (e: any) {
      setError(e.message || "Could not revoke that device.");
    }
  };

  const revokeThisBrowser = async () => {
    if (!networkId || !deviceToken || ownerToken) return;
    if (!window.confirm("Remove this browser's saved ADVIS authorization? You will need a fresh one-time invitation to use it again.")) return;
    setBusy(true);
    setError("");
    try {
      if (remoteSessionId) await stopRemoteSession();
      if (remoteSessionRequest) await rejectRemoteSession();
      await readJson(await fetch("/api/network/device/self-revoke", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ networkId, deviceId })
      }));
      localStorage.removeItem(NETWORK_KEY);
      localStorage.removeItem(OWNER_TOKEN_KEY);
      localStorage.removeItem(TOKEN_KEY);
      setNetworkId("");
      setDeviceToken("");
      setOwnerToken("");
      setDevices([]);
      setSelectedDevice("");
      setInviteInput("");
      setInviteLink("");
      setRemoteSessionId("");
      setRemoteSessionPeerId("");
      setRemoteSessionMode("");
      setRemoteSessionStatus("");
      setRemoteStream(null);
      addActivity("BROWSER ACCESS REVOKED", "This browser removed its own saved authorization from the ADVIS private network.");
    } catch (e: any) {
      setError(e.message || "Could not revoke this browser's saved authorization.");
    } finally {
      setBusy(false);
    }
  };

  const revokeAllMembers = async () => {
    if (!ownerToken) return;
    try {
      const result = await readJson(await fetch("/api/network/devices/revoke-all", {
        method: "POST",
        headers: ownerHeaders(),
        body: JSON.stringify({ networkId, deviceId })
      }));
      setDevices(previous => previous.filter(item => item.id === deviceId));
      setSelectedDevice("");
      addActivity("MEMBER DEVICES REVOKED", String(result.revokedCount) + " device(s) removed from this network.");
    } catch (e: any) {
      setError(e.message || "Could not revoke member devices.");
    }
  };

  const acknowledge = useCallback(async (commandId: string, status: string, result?: string) => {
    await fetch("/api/network/commands/" + encodeURIComponent(commandId) + "/ack", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ networkId, deviceId, status, result })
    }).then(readJson);
  }, [authHeaders, networkId, deviceId]);

  const sendCommand = useCallback(async (targetDeviceId: string, kind: string, payload: any, correlationId?: string) => {
    const result = await readJson(await fetch("/api/network/commands", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ networkId, deviceId, targetDeviceId, kind, payload, correlationId })
    }));
    return result;
  }, [authHeaders, networkId, deviceId]);

  const sendRtcSignal = useCallback((targetDeviceId: string, sessionId: string, type: string, extra: Record<string, any> = {}) =>
    sendCommand(targetDeviceId, "RTC_SIGNAL", { sessionId, type, ...extra }), [sendCommand]);

  const closeRemotePeer = useCallback((sessionId: string) => {
    if (inboundRequestRef.current?.sessionId === sessionId) {
      inboundRequestRef.current = null;
      setRemoteSessionRequest(null);
    }
    if (activeSessionRef.current?.id !== sessionId) return;
    activeSessionRef.current = null;
    const timeout = connectionTimeoutsRef.current.get(sessionId);
    if (timeout !== undefined) {
      window.clearTimeout(timeout);
      connectionTimeoutsRef.current.delete(sessionId);
    }
    const peer = peerConnectionsRef.current.get(sessionId);
    if (peer) {
      peer.ontrack = peer.ondatachannel = peer.onconnectionstatechange = null;
      peer.close();
      peerConnectionsRef.current.delete(sessionId);
    }
    if (activeShareRef.current) {
      activeShareRef.current.getTracks().forEach(track => track.stop());
      activeShareRef.current = null;
    }
    setRemoteStream(null);
    setRemoteScope(null);
    setRemoteSessionId("");
    setRemoteSessionPeerId("");
    setRemoteSessionMode("");
    setRemoteSessionStatus("");
  }, []);

  useEffect(() => () => {
    // A browser may leave or switch its private network while the component is still mounted.
    const active = activeSessionRef.current;
    if (active) closeRemotePeer(active.id);
    const request = inboundRequestRef.current;
    if (request) closeRemotePeer(request.sessionId);
  }, [networkId, deviceToken, closeRemotePeer]);

  useEffect(() => {
    if (!visible) return;
    const refresh = () => setDirectoryNow(Date.now());
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => window.clearInterval(timer);
  }, [visible]);

  useEffect(() => {
    if (!visible || !archiveOpen || !networkId || !deviceToken || !ownerToken) return;
    const controller = new AbortController();
    setArchive([]);
    setArchiveStatus("loading");
    fetch("/api/network/devices/archive?networkId=" + encodeURIComponent(networkId) + "&deviceId=" + encodeURIComponent(deviceId),
      { headers: ownerHeaders(), signal: controller.signal, cache: "no-store" })
      .then(readJson)
      .then(records => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(records)) { setArchiveStatus("unavailable"); return; }
        setArchive(records.filter(record => record && typeof record.id === "string" &&
          typeof record.name === "string" && typeof record.platform === "string" &&
          Number.isFinite(record.revokedAt)).sort((a, b) => b.revokedAt - a.revokedAt));
        setArchiveStatus("ready");
      })
      .catch(() => { if (!controller.signal.aborted) setArchiveStatus("unavailable"); });
    return () => controller.abort();
  }, [visible, archiveOpen, networkId, deviceToken, ownerToken, deviceId, ownerHeaders]);

  useEffect(() => {
    const video = remoteVideoRef.current;
    if (!video) return;
    video.srcObject = remoteStream;
    if (remoteStream) void video.play().catch(() => {});
  }, [remoteStream, visible]);

  useEffect(() => {
    if (!networkId || !deviceToken) return;
    let stopped = false;
    let timer: number | null = null;
    let retryDelay = 3000;
    const sync = async () => {
      try {
        await fetch("/api/network/heartbeat", {
          method: "POST", headers: authHeaders(),
          body: JSON.stringify({
            networkId, deviceId, name: deviceName.trim() || deviceLabel(), platform: navigator.userAgent,
            agentVersion: "web", capabilities: ["MESSAGE", "ADVIS_CONTROL", "BROWSER_TAB",
              typeof navigator.mediaDevices?.getDisplayMedia === "function" ? "ATTENDED_SCREEN_CAPTURE" : "SCREEN_CAPTURE_UNAVAILABLE"],
            unattendedReady: false, foreground: document.visibilityState === "visible"
          })
        }).then(readJson);
        const list = await readJson(await fetch(
          "/api/network/devices?networkId=" + encodeURIComponent(networkId) + "&deviceId=" + encodeURIComponent(deviceId),
          { headers: authHeaders(), cache: "no-store" }
        ));
        if (!Array.isArray(list)) throw new Error("The private device directory returned an invalid response.");
        if (!stopped) {
          setDevices(list.filter(item => item && typeof item.id === "string" && typeof item.name === "string" &&
            typeof item.platform === "string" && (item.status === "ONLINE" || item.status === "OFFLINE")));
          setLastSync(Date.now());
          retryDelay = 3000;
        }

        const commands = await readJson(await fetch(
          "/api/network/commands?networkId=" + encodeURIComponent(networkId) + "&deviceId=" + encodeURIComponent(deviceId),
          { headers: authHeaders() }
        ));
        for (const command of commands as any[]) {
          if (stopped || handled.current.has(command.id)) continue;
          handled.current.add(command.id);
          if (command.kind === "PROMPT") {
            const respond = async (reply: string) => {
              try {
                await sendCommand(command.fromDeviceId, "PROMPT_REPLY", { text: String(reply || "No response received.") }, command.correlationId);
                await acknowledge(command.id, "COMPLETED", "Prompt processed.");
              } catch (e: any) {
                await acknowledge(command.id, "FAILED", e.message || "Reply failed.");
              }
            };
            window.dispatchEvent(new CustomEvent("advis-remote-prompt", {
              detail: { text: String(command.payload?.text || ""), fromDeviceName: command.fromDeviceName, respond }
            }));
            addActivity("REMOTE MESSAGE", "Prompt received from " + command.fromDeviceName);
            await acknowledge(command.id, "DELIVERED");
          } else if (command.kind === "PROMPT_REPLY") {
            const reply = String(command.payload?.text || "");
            window.dispatchEvent(new CustomEvent("advis-remote-reply", { detail: { text: reply, fromDeviceName: command.fromDeviceName } }));
            addActivity("REMOTE REPLY", reply.slice(0, 110));
            await acknowledge(command.id, "COMPLETED");
          } else if (command.kind === "CONTROL") {
            setIncoming({
              id: command.id,
              fromDeviceId: command.fromDeviceId,
              fromDeviceName: command.fromDeviceName,
              payload: command.payload || {}
            });
            addActivity("CONTROL REQUEST", command.fromDeviceName + " requested " + String(command.payload?.action || "an action"));
            await acknowledge(command.id, "DELIVERED");
          } else if (command.kind === "RTC_SIGNAL") {
            const signal = command.payload || {};
            const sessionId = String(signal.sessionId || "");
            if (signal.type === "OFFER" && sessionId && signal.sdp) {
              if (activeSessionRef.current || inboundRequestRef.current) {
                await sendRtcSignal(command.fromDeviceId, sessionId, "END", { reason: "Another request or session is already open." }).catch(() => {});
              } else {
                const request = {
                  sessionId, fromDeviceId: command.fromDeviceId, fromDeviceName: command.fromDeviceName, sdp: String(signal.sdp),
                };
                inboundRequestRef.current = request;
                setRemoteSessionRequest(request);
                addActivity("SCREEN VIEW REQUEST", command.fromDeviceName + " asked to view a screen you choose.");
              }
            } else if (signal.type === "ANSWER" && sessionId && signal.sdp) {
              const peer = peerConnectionsRef.current.get(sessionId);
              if (activeSessionRef.current?.id === sessionId && peer && !peer.remoteDescription) {
                setRemoteScope(signal.displaySurface);
                setRemoteSessionStatus("Accepted by host · waiting for video");
                await peer.setRemoteDescription({ type: "answer", sdp: String(signal.sdp) });
                addActivity("SCREEN VIEW ACCEPTED", "The host accepted the request; waiting for a display stream.");
              }
            } else if (signal.type === "END" && sessionId) {
              if (activeSessionRef.current?.id === sessionId || inboundRequestRef.current?.sessionId === sessionId) {
                closeRemotePeer(sessionId);
                setError("The other device ended or declined the screen request.");
                addActivity("REMOTE SESSION ENDED", "The other device ended or declined the session.");
              }
            }
            await acknowledge(command.id, "COMPLETED", "Remote signal processed.");
          }
        }
      } catch (e: any) {
        if (!stopped && Number(e?.status) === 410) {
          setError((e.message || "This network uses the legacy invitation format.") + " Use DISCONNECT THIS DEVICE, then create a new private network and re-enroll the other devices with one-time invites.");
          setDevices([]);
          stopped = true;
          if (timer !== null) window.clearTimeout(timer);
          addActivity("SECURITY UPGRADE REQUIRED", "Legacy shared-secret network stopped; re-enrol on the owner-managed protocol.");
        } else if (!stopped) {
          if (Number(e?.status) === 401 || Number(e?.status) === 403) {
            setDevices([]);
            setLastSync(0);
            setArchive([]);
            const active = activeSessionRef.current;
            if (active) closeRemotePeer(active.id);
            const request = inboundRequestRef.current;
            if (request) closeRemotePeer(request.sessionId);
          }
          setError(e.message || "Device network temporarily unavailable.");
          const serverDelay = Number(e?.retryAfterMs || 0);
          retryDelay = Math.min(60_000, Math.max(serverDelay, retryDelay * 2, 3000));
        }
      } finally {
        if (!stopped) timer = window.setTimeout(sync, retryDelay);
      }
    };
    void sync();
    return () => { stopped = true; if (timer !== null) window.clearTimeout(timer); };
  }, [networkId, deviceToken, deviceId, deviceName, authHeaders, sendCommand, sendRtcSignal, acknowledge, addActivity, closeRemotePeer]);

  const sendPrompt = async () => {
    if (!connectedTarget || !message.trim()) return;
    const text = message.trim();
    const correlationId = randomId();
    setMessage("");
    try {
      await sendCommand(selectedDevice, "PROMPT", { text }, correlationId);
      addActivity("MESSAGE SENT", "Sent to " + (devices.find(d => d.id === selectedDevice)?.name || "ADVIS device"));
    } catch (e: any) {
      setError(e.message || "Message could not be sent.");
    }
  };

  const directory = orderEnrolledDevices(devices, deviceId);
  const selectedTarget = directory.find(item => item.id === selectedDevice);
  const selectedDetailsExpanded = !selectedTarget || collapsedDevice !== selectedTarget.id;
  const freshDirectory = lastSync > 0 && directoryNow - lastSync < 35000;
  const connectedTarget = Boolean(selectedTarget && !selectedTarget.current && selectedTarget.id !== deviceId
    && selectedTarget.status === "ONLINE" && freshDirectory);
  const getConnectionReadiness = (now: number) => attendedReadiness({
    selected: selectedTarget,
    selectedId: selectedDevice,
    controllerId: deviceId,
    lastDirectorySync: lastSync,
    now,
    rtcAvailable: typeof RTCPeerConnection === "function",
    sessionActive: Boolean(activeSessionRef.current || inboundRequestRef.current),
  });
  const connectionReadiness = getConnectionReadiness(directoryNow);

  const startRemoteSession = async () => {
    const readiness = getConnectionReadiness(Date.now());
    if (!readiness.ready || busy || !selectedTarget) {
      if (!busy) setError(readiness.detail);
      return;
    }
    const sessionId = "sess_" + randomId();
    const peerId = selectedTarget.id;
    activeSessionRef.current = { id: sessionId, peerId };
    setRemoteSessionId(sessionId);
    setRemoteSessionPeerId(peerId);
    setRemoteSessionMode("controller");
    setRemoteSessionStatus("Requesting a screen view…");
    setBusy(true);
    setError("");
    const isCurrent = () => activeSessionRef.current?.id === sessionId;
    try {
      const iceServers = await loadIceServers();
      if (!isCurrent()) return;
      const peer = new RTCPeerConnection({ iceServers });
      peerConnectionsRef.current.set(sessionId, peer);
      // A view-only offer needs a video media section and deliberately no input channel.
      peer.addTransceiver("video", { direction: "recvonly" });
      peer.ontrack = event => {
        if (!isCurrent() || event.track.kind !== "video") return;
        setRemoteStream(event.streams[0] || new MediaStream([event.track]));
        event.track.addEventListener("ended", () => {
          if (!isCurrent()) return;
          closeRemotePeer(sessionId);
          setError("The other device stopped sharing its screen.");
          void sendRtcSignal(peerId, sessionId, "END").catch(() => {});
        }, { once: true });
      };
      peer.onconnectionstatechange = () => {
        if (!isCurrent()) return;
        if (peer.connectionState === "failed" || peer.connectionState === "closed") {
          closeRemotePeer(sessionId);
          setError("The screen connection failed. The two browsers may need a configured TURN relay.");
          void sendRtcSignal(peerId, sessionId, "END").catch(() => {});
        } else if (peer.connectionState === "disconnected") {
          setRemoteSessionStatus("Connection interrupted · attempting recovery");
        }
      };
      const timeout = window.setTimeout(() => {
        if (!isCurrent()) return;
        closeRemotePeer(sessionId);
        setError("No video arrived within 45 seconds. The target may not have approved sharing or the network may need a relay.");
        addActivity("SCREEN VIEW TIMED OUT", "No display stream arrived before the connection deadline.");
        void sendRtcSignal(peerId, sessionId, "END").catch(() => {});
      }, 45000);
      connectionTimeoutsRef.current.set(sessionId, timeout);
      await peer.setLocalDescription(await peer.createOffer());
      await waitForIceGatheringComplete(peer);
      if (!isCurrent()) return;
      setRemoteSessionStatus("Waiting for the other device to approve");
      await sendRtcSignal(peerId, sessionId, "OFFER", { sdp: peer.localDescription?.sdp || "", scope: "VIEW_ONLY" });
      if (!isCurrent()) {
        void sendRtcSignal(peerId, sessionId, "END").catch(() => {});
        return;
      }
      addActivity("SCREEN VIEW REQUESTED", "Waiting for " + selectedTarget.name + " to approve.");
    } catch (e: any) {
      if (isCurrent()) {
        closeRemotePeer(sessionId);
        setError(e.message || "Could not request a screen view.");
      }
    } finally {
      setBusy(false);
    }
  };

  const approveRemoteSession = async () => {
    const request = inboundRequestRef.current;
    if (!request || activeSessionRef.current) return;
    const { sessionId, fromDeviceId } = request;
    activeSessionRef.current = { id: sessionId, peerId: fromDeviceId };
    const isCurrent = () => activeSessionRef.current?.id === sessionId;
    setRemoteSessionId(sessionId);
    setRemoteSessionMode("sharing");
    setRemoteSessionPeerId(fromDeviceId);
    setRemoteSessionStatus("Choose what to share in this browser");
    setBusy(true);
    setError("");
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error("This browser cannot share a screen. Open ADVIS in a current browser over HTTPS.");
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      if (!isCurrent()) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      activeShareRef.current = stream;
      const video = stream.getVideoTracks()[0];
      if (!video) throw new Error("The browser did not supply a video display.");
      const displaySurface = video.getSettings().displaySurface;
      const iceServers = await loadIceServers();
      if (!isCurrent()) return;
      const peer = new RTCPeerConnection({ iceServers });
      peerConnectionsRef.current.set(sessionId, peer);
      peer.addTrack(video, stream);
      video.addEventListener("ended", () => {
        if (!isCurrent()) return;
        closeRemotePeer(sessionId);
        void sendRtcSignal(fromDeviceId, sessionId, "END").catch(() => {});
      }, { once: true });
      peer.ondatachannel = event => event.channel.close();
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === "failed" || peer.connectionState === "closed") {
          closeRemotePeer(sessionId);
          void sendRtcSignal(fromDeviceId, sessionId, "END").catch(() => {});
        }
      };
      await peer.setRemoteDescription({ type: "offer", sdp: request.sdp });
      await peer.setLocalDescription(await peer.createAnswer());
      await waitForIceGatheringComplete(peer);
      if (!isCurrent()) return;
      await sendRtcSignal(fromDeviceId, sessionId, "ANSWER", {
        sdp: peer.localDescription?.sdp || "", displaySurface, scope: "VIEW_ONLY",
      });
      if (!isCurrent()) return;
      inboundRequestRef.current = null;
      setRemoteSessionRequest(null);
      setRemoteSessionStatus("Sharing: " + displayScopeLabel(displaySurface));
      addActivity("SCREEN SHARE APPROVED", "You approved a view-only share. Stop sharing at any time.");
    } catch (e: any) {
      if (isCurrent()) {
        closeRemotePeer(sessionId);
        setError(e.message || "Screen sharing was not started.");
        void sendRtcSignal(fromDeviceId, sessionId, "END").catch(() => {});
      }
    } finally {
      setBusy(false);
    }
  };

  const rejectRemoteSession = () => {
    const request = inboundRequestRef.current;
    if (!request) return;
    closeRemotePeer(request.sessionId);
    void sendRtcSignal(request.fromDeviceId, request.sessionId, "END").catch(() => {});
    addActivity("SCREEN VIEW DECLINED", request.fromDeviceName);
  };

  const stopRemoteSession = () => {
    const session = activeSessionRef.current;
    if (!session) return;
    closeRemotePeer(session.id);
    void sendRtcSignal(session.peerId, session.id, "END").catch(() => {});
    addActivity("SCREEN SESSION STOPPED", "This browser ended the screen session.");
  };

  const sendTabControl = () => {
    const targetTabId = selectedDevice.startsWith("tab:") ? selectedDevice.slice(4) : "";
    if (!targetTabId || !tabChannel.current) return;
    const payload = controlAction === "DISPLAY_MODEL"
      ? { action: controlAction, modelId }
      : controlAction === "SET_MODE"
        ? { action: controlAction, mode: spatialMode }
        : controlAction === "OPEN_VIEW"
          ? { action: controlAction, view: targetView }
          : controlAction === "SPEAK"
            ? { action: controlAction, text: speakText.slice(0, 500) }
            : { action: controlAction };
    const requestId = randomId();
    tabChannel.current.postMessage({
      type: "CONTROL_REQUEST",
      toTabId: targetTabId,
      fromTabId: tabId,
      fromTabName: deviceName + " · ADVIS tab",
      requestId,
      payload
    });
    addActivity("CONTROL REQUEST SENT", controlAction.replace(/_/g, " ") + " → " + (localTabs.find(tab => tab.id === targetTabId)?.name || "ADVIS tab"));
  };

  const sendControl = async () => {
    if (!selectedDevice) return;
    if (selectedDevice.startsWith("tab:")) {
      sendTabControl();
      return;
    }
    if (!connectedTarget) return;
    const payload = controlAction === "DISPLAY_MODEL"
      ? { action: controlAction, modelId }
      : controlAction === "SET_MODE"
        ? { action: controlAction, mode: spatialMode }
        : controlAction === "OPEN_VIEW"
          ? { action: controlAction, view: targetView }
          : controlAction === "SPEAK"
            ? { action: controlAction, text: speakText.slice(0, 500) }
            : { action: controlAction };
    try {
      await sendCommand(selectedDevice, "CONTROL", payload);
      addActivity("CONTROL SENT", controlAction.replace(/_/g, " ") + " → " + (devices.find(d => d.id === selectedDevice)?.name || "device"));
    } catch (e: any) {
      setError(e.message || "Control request could not be sent.");
    }
  };

  const approveControl = async (approved: boolean) => {
    if (!incoming) return;
    try {
      if (incoming.source === "tab") {
        // The receiving tab executes the approved action locally. The requester
        // receives only the approval result, never a command to execute on itself.
        if (approved) {
          window.dispatchEvent(new CustomEvent("advis-remote-control-approved", { detail: incoming.payload }));
        }
        tabChannel.current?.postMessage({
          type: "CONTROL_RESULT",
          toTabId: incoming.fromTabId,
          requestId: incoming.requestId,
          status: approved ? "APPROVED" : "REJECTED"
        });
        addActivity(approved ? "TAB CONTROL ALLOWED" : "TAB CONTROL REJECTED", incoming.fromDeviceName);
      } else if (approved) {
        window.dispatchEvent(new CustomEvent("advis-remote-control-approved", { detail: incoming.payload }));
        await acknowledge(incoming.id, "COMPLETED", "Approved by the device owner.");
        addActivity("CONTROL APPROVED", incoming.payload.action.replace(/_/g, " "));
      } else {
        await acknowledge(incoming.id, "REJECTED", "Rejected on the target device.");
        addActivity("CONTROL REJECTED", incoming.fromDeviceName);
      }
    } catch (e: any) {
      setError(e.message || "Could not record the control decision.");
    } finally {
      setIncoming(null);
    }
  };

  const disconnect = () => {
    stopRemoteSession();
    const request = inboundRequestRef.current;
    if (request) closeRemotePeer(request.sessionId);
    setLastSync(0);
    setArchive([]);
    setArchiveOpen(false);
    setSelectedDevice("");
    localStorage.removeItem(NETWORK_KEY);
    localStorage.removeItem("advis_network_secret");
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(OWNER_TOKEN_KEY);
    setNetworkId(""); setDeviceToken(""); setOwnerToken(""); setDevices([]);
    setInviteLink("");
    addActivity("DEVICE DISCONNECTED", "This browser has removed its local network credentials. The owner should revoke it to invalidate the server token.");
  };

  const incomingViewRequest = remoteSessionRequest && (
    <section aria-label="Incoming screen view request" className="grid gap-3 rounded-xl border border-amber-400/40 bg-slate-950 p-4">
      <h4 className="flex items-center gap-2 font-semibold text-amber-200"><MonitorPlay size={17} aria-hidden="true" /> Incoming screen view</h4>
      <p className="text-sm text-slate-100">{remoteSessionRequest.fromDeviceName} can view only what you choose to share. The browser will ask you to select a screen, window, or tab.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={approveRemoteSession} className="min-h-11 rounded border border-green-400/40 bg-green-500/15 px-3 text-sm text-green-100 disabled:opacity-50">Choose screen to share</button>
        <button type="button" disabled={busy} onClick={rejectRemoteSession} className="min-h-11 rounded border border-red-400/40 px-3 text-sm text-red-100 disabled:opacity-50">Decline</button>
      </div>
    </section>
  );
  const sessionStatusPanel = remoteSessionStatus && (remoteSessionMode !== "controller" || !remoteStream || !visible) && (
    <section aria-label="Screen session status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/40 bg-slate-950 p-3">
      <span role="status" className="text-sm text-cyan-50">{remoteSessionStatus}</span>
      {remoteSessionMode && <button type="button" onClick={stopRemoteSession} className="min-h-10 rounded border border-red-400/40 px-3 text-sm text-red-100">
        {remoteSessionMode === "sharing" ? "Stop sharing" : "Cancel / stop viewing"}
      </button>}
    </section>
  );

  if (!visible) return incomingViewRequest || sessionStatusPanel ? (
    <aside aria-label="ADVIS screen sharing" className="pointer-events-auto fixed right-3 top-16 z-50 grid w-[min(24rem,calc(100vw-1.5rem))] gap-2">
      {incomingViewRequest}
      {sessionStatusPanel}
    </aside>
  ) : null;

  return (
    <div className="advis-device-scrim fixed inset-0 z-50 bg-[#050a0bde] flex items-center justify-center p-2.5 sm:p-5 pointer-events-auto">
      <div ref={deckSheetRef} role="dialog" aria-modal="true" aria-labelledby="advis-devices-title" tabIndex={-1}
        onKeyDown={event => handleWorkspaceSheetKey(event, onClose, Boolean(remoteStream || remoteSessionRequest || incoming || activeSessionRef.current))}
        data-advis-motion-panel="workspace" data-advis-surface="devices"
        className="advis-sheet advis-workspace-sheet advis-device-sheet w-full max-w-5xl max-h-[94dvh] overflow-y-auto p-3 sm:p-5 custom-scrollbar">
    <div className="flex flex-col gap-5 text-cyan-100">
      <div className="advis-device-heading flex justify-between">
        <div>
          <h2 id="advis-devices-title" className="advis-sheet-title">Devices</h2>
          <p className="text-sm text-slate-300 mt-1">Private device directory · attended screen viewing</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className={networkId && deviceToken ? "text-green-300 text-[10px] border border-green-400/30 bg-green-400/10 px-2 py-1 rounded" : "text-amber-300 text-[10px] border border-amber-400/30 bg-amber-400/10 px-2 py-1 rounded"}>
            {networkId && deviceToken ? "NETWORK LINKED" : "NOT CONNECTED"}
          </span>
          {onClose && <button data-advis-sheet-initial type="button" className="advis-icon-button" onClick={onClose} aria-label="Close devices">
            <X size={20} aria-hidden="true" />
          </button>}
        </div>
      </div>

      <div className="bg-black/40 border border-cyan-500/20 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2">
        <label htmlFor="advis-device-name" className="text-[10px] tracking-widest text-cyan-400 shrink-0">THIS DEVICE NAME</label>
        <input id="advis-device-name" value={deviceName} onChange={event => setDeviceName(event.target.value.slice(0, 48))} onBlur={() => setDeviceName(value => value.trim() || deviceLabel())} maxLength={48} placeholder="Give this device a name" className="flex-1 min-w-0 bg-slate-950 border border-cyan-500/30 rounded-lg px-3 py-2 text-xs text-cyan-100 outline-none focus:border-cyan-300"/>
        <span className="text-[10px] text-cyan-500/60">Auto-saved · synced to your trusted devices</span>
      </div>

      {cloudNetworkStatus && (!cloudNetworkStatus.configured || cloudNetworkStatus.databaseConnected === false) && (
        <div className="p-3 rounded border border-amber-400/30 bg-amber-950/30 text-amber-100 text-xs">
          <div className="font-semibold tracking-wider mb-1">CLOUD DEVICE DIRECTORY NOT CONFIGURED</div>
          <p>{cloudNetworkStatus.reason || "The cloud device service is unavailable."}</p>
          {cloudNetworkStatus.missing?.length ? <p className="mt-2 text-[10px] text-amber-200/70">Missing server settings: {cloudNetworkStatus.missing.join(", ")}</p> : null}
          <p className="mt-2 text-[10px] text-amber-200/70">Configure these in the ADVIS Vercel project's Production Environment Variables, then redeploy. Do not paste service-account credentials into this chat.</p>
        </div>
      )}
      {error && <div className="p-3 rounded border border-red-400/30 bg-red-950/40 text-red-200 text-xs flex gap-2"><AlertTriangle size={16}/>{error}<button className="ml-auto" onClick={() => setError("")}><X size={14}/></button></div>}

      {networkId && deviceToken ? <section aria-labelledby="advis-private-device-list" className="rounded-xl border border-cyan-500/30 bg-black/50 p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h4 id="advis-private-device-list" className="text-sm font-semibold text-cyan-100">Enrolled devices</h4>
          <span className="text-xs text-cyan-100/75">{freshDirectory
            ? `${directory.filter(device => device.status === "ONLINE").length} online · ${directory.filter(device => device.status === "OFFLINE").length} offline`
            : lastSync ? "Directory needs a refresh" : "Checking private directory…"}</span>
        </div>
        <p className="mb-3 text-xs text-slate-300">Choose a device to view its options. Previously seen devices stay here while they are enrolled, even when offline.</p>
        <div className="grid items-start gap-3 md:grid-cols-2">
          {directory.length ? <ul aria-label="Private device directory" className="space-y-2">
            {directory.map(device => {
              const isCurrent = device.current || device.id === deviceId;
              const kind = deviceKind(device);
              return <li key={device.id} className={"advis-device-row flex min-w-0 items-center gap-2 rounded-lg border " +
                (selectedDevice === device.id ? "border-cyan-300/60 bg-cyan-500/10" : "border-cyan-500/20 bg-slate-950/70")}>
                <button type="button" aria-controls="advis-selected-device" aria-pressed={selectedDevice === device.id} onClick={() => {
                  setSelectedDevice(device.id);
                  setCollapsedDevice(null);
                  if (window.matchMedia("(max-width: 767px)").matches) {
                    requestAnimationFrame(() => selectedDevicePanel.current?.scrollIntoView({ block: "nearest" }));
                  }
                }} className="flex min-h-16 min-w-0 flex-1 items-center gap-2 rounded-lg p-3 text-left focus-visible:outline-2 focus-visible:outline-cyan-300">
                  {/Android|iPhone|iPad/i.test(device.platform) ? <Smartphone size={18} aria-hidden="true" className="shrink-0 text-cyan-300" /> :
                    <Monitor size={18} aria-hidden="true" className="shrink-0 text-cyan-300" />}
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-medium text-cyan-50">{device.name}{isCurrent ? " (this browser)" : ""}</span>
                    <span className="block text-xs text-slate-300">{kind === "desktop" ? "Desktop Agent" : kind === "tab" ? "ADVIS browser" : "ADVIS device"} · Last seen: {deviceTimestamp(device.lastSeen)}</span>
                  </span>
                  <span className={freshDirectory && device.status === "ONLINE" ? "shrink-0 text-xs text-green-300" : "shrink-0 text-xs text-slate-300"}>
                    {freshDirectory ? (device.status === "ONLINE" ? "Online" : "Offline") : "Not verified"}
                  </span>
                </button>
                {ownerToken && !isCurrent && <button type="button" aria-label={"Revoke " + device.name}
                  disabled={busy} onClick={() => revokeDevice(device.id)}
                  className="mr-2 min-h-10 shrink-0 rounded border border-red-400/30 px-2 text-xs text-red-200 hover:bg-red-500/10 disabled:opacity-40">Revoke</button>}
              </li>;
            })}
          </ul> : <p className="rounded-lg border border-cyan-500/20 p-3 text-sm text-slate-300">
            {lastSync ? "No devices were returned for this private network." : "Waiting for the authenticated device list."}</p>}
          <div ref={selectedDevicePanel} id="advis-selected-device" aria-label="Selected device" className="advis-device-selection">
            {selectedTarget ? <button type="button" className="advis-device-selection-toggle" aria-expanded={selectedDetailsExpanded}
              aria-controls="advis-selected-device-details" onClick={() => setCollapsedDevice(selectedDetailsExpanded ? selectedTarget.id : null)}>
              <span>{selectedTarget.name}</span><ChevronDown size={17} aria-hidden="true" />
            </button> : <p className="p-3 font-semibold">No device selected</p>}
            <div id="advis-selected-device-details" className="advis-workspace-disclosure" inert={!selectedDetailsExpanded} aria-hidden={!selectedDetailsExpanded}>
              <div><div className="advis-device-selection-body">
                <div key={selectedTarget?.id ?? 'empty'} className="advis-device-selection-content">
                  {selectedTarget && <p className="break-words text-xs text-slate-300">{selectedTarget.platform} · Enrolled: {deviceTimestamp(selectedTarget.createdAt)}</p>}
                  <p className="mt-2 text-sm font-medium text-cyan-100">{connectionReadiness.label}</p>
                  <p id="advis-connection-readiness" className="mt-1 text-xs text-slate-200">{connectionReadiness.detail}</p>
                </div>
                <button type="button" aria-describedby="advis-connection-readiness" onClick={startRemoteSession}
                  disabled={!connectionReadiness.ready || busy}
                  className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-cyan-300/50 bg-cyan-500/20 px-3 py-2 text-sm font-medium text-cyan-50 focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50">
                  <MonitorPlay size={16} aria-hidden="true" /> Request screen view
                </button>
              </div></div>
            </div>
          </div>
        </div>
        {ownerToken && <details onToggle={event => setArchiveOpen(event.currentTarget.open)} className="mt-4 rounded-lg border border-cyan-500/20 p-3">
          <summary className="cursor-pointer text-sm font-medium text-cyan-100">Previously revoked devices</summary>
          <p className="mt-2 text-xs text-slate-300">This history includes revocations recorded after archiving was enabled. These devices cannot be selected or connected.</p>
          {archiveOpen && (archiveStatus === "loading" ? <p role="status" className="mt-2 text-xs text-slate-300">Checking owner-only history…</p> :
            archiveStatus === "unavailable" ? <p className="mt-2 text-xs text-slate-300">Revoked-device history is unavailable on this deployment.</p> :
            archive.length ? <ul aria-label="Revoked device history" className="mt-2 space-y-2">
              {archive.map(device => <li key={device.id + ":" + device.revokedAt} className="border-t border-cyan-500/15 pt-2">
                <span className="block break-words text-sm text-slate-100">{device.name} · Revoked</span>
                <span className="block break-words text-xs text-slate-300">{device.platform} · Last seen: {deviceTimestamp(device.lastSeen)} · Revoked: {deviceTimestamp(device.revokedAt)}</span>
              </li>)}
            </ul> : <p className="mt-2 text-xs text-slate-300">No archived revocations.</p>)}
        </details>}
        {ownerToken && directory.some(device => !device.current && device.id !== deviceId) &&
          <button onClick={revokeAllMembers} className="mt-3 rounded border border-red-400/30 px-3 py-2 text-xs text-red-200">Revoke all member devices</button>}
        {!ownerToken && <div className="mt-3">
          <button onClick={revokeThisBrowser} disabled={busy} className="rounded border border-red-400/30 px-3 py-2 text-xs text-red-200 disabled:opacity-50">Remove this browser from my network</button>
          <p className="mt-1 text-xs text-slate-300">Use this before leaving a shared computer to revoke its saved authorization.</p>
        </div>}
      </section> : <section className="rounded-xl border border-cyan-500/30 bg-black/50 p-4">
        <h4 className="text-sm font-semibold text-cyan-100">Enrolled devices</h4>
        <p className="mt-1 text-xs text-slate-300">This browser is not enrolled. Join your private device network below to see its current and offline devices.</p>
      </section>}

      {!networkId || !deviceToken ? (
        <div className="bg-black/50 border border-cyan-500/20 rounded-xl p-5 flex flex-col gap-3">
          {inviteInput ? (
            <>
              <div className="flex items-center gap-2 text-cyan-300"><ShieldCheck size={18}/> JOIN A TRUSTED ADVIS NETWORK</div>
              <p className="text-xs text-cyan-100/70 leading-relaxed">This is a browser-only controller setup. No Tailscale or remote-control software is installed on this computer, and no ADVIS account sign-in is required. The one-time invitation enrolls this browser in your private device network. Only join on a browser profile you control; on a shared computer, revoke this browser afterward.</p>
              <button disabled={busy} onClick={() => joinNetwork(inviteInput)} className="bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 rounded p-3 text-xs tracking-widest disabled:opacity-40">{busy ? "CONNECTING SECURELY..." : "JOIN TRUSTED NETWORK"}</button>
              <button onClick={() => setInviteInput("")} className="text-[10px] text-cyan-500/60 hover:text-cyan-300">CANCEL INVITATION</button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-cyan-300"><Radio size={18}/> CONNECT THIS ADVIS DEVICE</div>
              <p className="text-xs text-cyan-100/80 leading-relaxed">Enroll this browser with a one-time invitation from your owner device to see your private device list. If this is your first device, create a private network. No ADVIS account is needed.</p>
              <input value={inviteInput} onChange={event => setInviteInput(event.target.value)} placeholder="Paste your trusted ADVIS invitation link here" className="bg-slate-950 border border-cyan-500/30 rounded-lg p-3 text-xs outline-none focus:border-cyan-300"/>
              <div className="grid sm:grid-cols-2 gap-2">
                <button disabled={busy || !inviteInput.trim()} onClick={() => joinNetwork(inviteInput)} className="bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 rounded p-3 text-xs tracking-widest disabled:opacity-40">{busy ? "CONNECTING..." : "ENROLL THIS BROWSER"}</button>
                <button disabled={busy} onClick={createNetwork} className="bg-slate-900 border border-cyan-500/25 rounded p-3 text-xs tracking-widest disabled:opacity-40">{busy ? "INITIALISING..." : "CREATE FIRST NETWORK"}</button>
              </div>
            </>
          )}
          {error && <p className="text-[10px] text-red-300">{error}</p>}
        </div>
      ) : (
        <>

          <div className="bg-black/50 border border-cyan-500/20 rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-cyan-300"><ShieldCheck size={18}/> PRIVATE DEVICE ENROLLMENT</div>
              {ownerToken ? (
                <button disabled={busy} onClick={createInvite} className="text-[10px] border border-cyan-400/30 rounded px-3 py-1.5 hover:bg-cyan-500/10 disabled:opacity-40">CREATE ONE-TIME INVITE</button>
              ) : <span className="text-[10px] text-amber-300">MEMBER DEVICE</span>}
            </div>
            {inviteLink ? (
              <>
                <p className="text-[11px] text-cyan-100/60 break-all">{inviteLink}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <button onClick={() => navigator.clipboard.writeText(inviteLink)} className="flex gap-2 items-center text-[10px] border border-cyan-400/30 rounded px-3 py-1.5 hover:bg-cyan-500/10"><Copy size={13}/> COPY LINK</button>
                  <span className="text-[10px] text-amber-300/80">Single-use · expires in 10 minutes</span>
                </div>
              </>
            ) : <p className="text-[10px] text-cyan-500/60">{ownerToken ? "Generate a fresh single-use invite when you are ready to enroll another device." : "Only the owner device can create enrollment invitations."}</p>}
            <p className="text-[10px] text-amber-300/80">Each link enrolls one device once. It cannot be reused after enrollment or expiry.</p>
            <div className="border-t border-cyan-500/15 pt-3 flex flex-col sm:flex-row gap-2">
              <input value={inviteInput} onChange={event => setInviteInput(event.target.value)} placeholder="Move this device to another trusted network" className="flex-1 min-w-0 bg-slate-950 border border-cyan-500/25 rounded p-2 text-[10px] outline-none focus:border-cyan-300"/>
              <button disabled={busy || !inviteInput.trim()} onClick={() => joinNetwork(inviteInput)} className="border border-cyan-400/30 rounded px-3 py-2 text-[10px] disabled:opacity-40">JOIN OTHER NETWORK</button>
            </div>
            <div className="flex justify-between items-center text-[10px] text-cyan-500/60">
              <span>LAST SYNC: {lastSync ? new Date(lastSync).toLocaleTimeString() : "SYNCING..."}</span>
              <button onClick={disconnect} className="text-red-300 hover:text-red-200">DISCONNECT THIS DEVICE</button>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-black/50 border border-cyan-500/20 rounded-xl p-4 flex flex-col gap-3">
              <h4 className="text-cyan-300 text-xs tracking-widest">SEND A MESSAGE</h4>
              <select value={selectedDevice} onChange={e => setSelectedDevice(e.target.value)} className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs">
                <option value="">Select another device</option>
                {devices.filter(d => d.id !== deviceId && d.status === "ONLINE").map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <textarea value={message} onChange={e => setMessage(e.target.value)} rows={3} placeholder="Ask the other ADVIS instance to do something..." className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs resize-y outline-none focus:border-cyan-300"/>
              <button onClick={sendPrompt} disabled={!connectedTarget || !message.trim()} className="flex justify-center items-center gap-2 bg-cyan-500/15 border border-cyan-400/40 rounded p-2 text-xs disabled:opacity-40"><Send size={14}/> SEND TO DEVICE</button>
            </div>
            <div className="bg-black/50 border border-cyan-500/20 rounded-xl p-4 flex flex-col gap-3">
              <h4 className="text-cyan-300 text-xs tracking-widest">REMOTE ADVIS CONTROL</h4>
              <select value={controlAction} onChange={e => setControlAction(e.target.value)} className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs">
                <option value="DISPLAY_MODEL">Display a 3D model</option>
                <option value="CLOSE_MODEL">Close current model</option>
                <option value="SET_MODE">Set spatial mode</option>
                <option value="OPEN_VIEW">Open an ADVIS panel</option>
                <option value="SPEAK">Speak a message</option>
              </select>
              {controlAction === "DISPLAY_MODEL" && <input value={modelId} onChange={e => setModelId(e.target.value)} placeholder="Model ID (e.g. v8_engine)" className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs"/>}
              {controlAction === "SET_MODE" && <select value={spatialMode} onChange={e => setSpatialMode(e.target.value)} className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs"><option>INSPECTION</option><option>SHOWCASE</option><option>DEMO</option><option>EXPLODED</option></select>}
              {controlAction === "OPEN_VIEW" && <select value={targetView} onChange={e => setTargetView(e.target.value)} className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs"><option value="home">Home</option><option value="memory">Memory</option><option value="history">History</option><option value="projects">Projects</option><option value="devices">Devices</option><option value="status">System Status</option><option value="settings">Settings</option></select>}
              {controlAction === "SPEAK" && <input value={speakText} onChange={e => setSpeakText(e.target.value)} maxLength={500} placeholder="Text for the other device to speak" className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs"/>}
              <button onClick={sendControl} disabled={!connectedTarget} className="bg-cyan-500/15 border border-cyan-400/40 rounded p-2 text-xs disabled:opacity-40">REQUEST REMOTE ACTION</button>
              <p className="text-[10px] text-cyan-500/60">The receiving device must approve each ADVIS action before it executes.</p>
            </div>
          </div>
        </>
      )}

      <details className="rounded-xl border border-cyan-500/20 bg-black/50 p-4">
        <summary className="cursor-pointer text-sm font-medium text-cyan-100">Browser tab shortcuts ({localTabs.length})</summary>
        <div className="mt-3 grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-cyan-300 text-xs tracking-widest">OPEN ADVIS BROWSER TABS</h4>
            <p className="text-[10px] text-cyan-500/60 mt-1">Tabs on this browser and this ADVIS address appear automatically.</p>
          </div>
          <span className="text-[10px] text-green-300">{localTabs.length} ONLINE</span>
        </div>
        <div className="space-y-2">
          {localTabs.map(tab => (
            <button key={tab.id} onClick={() => setSelectedDevice("tab:" + tab.id)} className={"w-full flex items-center justify-between gap-3 p-3 rounded border text-left " + (selectedDevice === "tab:" + tab.id ? "border-cyan-300/60 bg-cyan-500/10" : "border-cyan-500/15 bg-slate-950/60")}>
              <span className="flex items-center gap-3 min-w-0">
                <Monitor size={18} className="text-cyan-300"/>
                <span className="min-w-0">
                  <span className="block text-xs text-cyan-100 truncate">{tab.name}</span>
                  <span className="block text-[10px] text-cyan-500/60">Same browser · ADVIS tab</span>
                </span>
              </span>
              <span className="text-[9px] text-green-300">ONLINE</span>
            </button>
          ))}
          {!localTabs.length && <p className="text-xs text-cyan-500/60">No other ADVIS tabs detected. Open ADVIS in another tab to see it here.</p>}
        </div>
        <div className="grid md:grid-cols-2 gap-3">
          <select value={controlAction} onChange={e => setControlAction(e.target.value)} className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs">
            <option value="DISPLAY_MODEL">Display a 3D model</option>
            <option value="CLOSE_MODEL">Close current model</option>
            <option value="SET_MODE">Set spatial mode</option>
            <option value="OPEN_VIEW">Open an ADVIS panel</option>
            <option value="SPEAK">Speak a message</option>
          </select>
          {controlAction === "DISPLAY_MODEL" && <input value={modelId} onChange={e => setModelId(e.target.value)} placeholder="Model ID (e.g. v8_engine)" className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs"/>}
          {controlAction === "SET_MODE" && <select value={spatialMode} onChange={e => setSpatialMode(e.target.value)} className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs"><option>INSPECTION</option><option>SHOWCASE</option><option>DEMO</option><option>EXPLODED</option></select>}
          {controlAction === "OPEN_VIEW" && <select value={targetView} onChange={e => setTargetView(e.target.value)} className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs"><option value="home">Home</option><option value="memory">Memory</option><option value="history">History</option><option value="projects">Projects</option><option value="devices">Devices</option><option value="status">System Status</option><option value="settings">Settings</option></select>}
          {controlAction === "SPEAK" && <input value={speakText} onChange={e => setSpeakText(e.target.value)} maxLength={500} placeholder="Text for the other tab to speak" className="bg-slate-950 border border-cyan-500/30 rounded p-2 text-xs"/>}
          <button onClick={sendControl} disabled={!selectedDevice.startsWith("tab:")} className="bg-cyan-500/15 border border-cyan-400/40 rounded p-2 text-xs disabled:opacity-40">REQUEST TAB CONTROL</button>
        </div>
        <p className="text-[10px] text-cyan-500/60">The other tab must approve before its ADVIS interface responds. This first stage controls ADVIS inside the tab, not the browser chrome or the whole operating system.</p>
      </div>
      </details>

      {incomingViewRequest}
      {sessionStatusPanel}
      {remoteStream && remoteSessionMode === "controller" && (
        <section aria-label="Live screen viewer" className="fixed inset-0 z-[9999] flex flex-col gap-3 bg-slate-950 p-3 text-cyan-50 md:p-5">
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-cyan-400/20 pb-3">
            <div className="min-w-0">
              <h4 className="break-words text-base font-semibold">{devices.find(item => item.id === remoteSessionPeerId)?.name || "Trusted device"}</h4>
              <p className="text-sm text-slate-200">{displayScopeLabel(remoteScope)}</p>
              <p role="status" className="text-xs text-slate-300">{remoteSessionStatus}</p>
            </div>
            <button type="button" onClick={stopRemoteSession} className="flex min-h-11 items-center gap-2 rounded-lg border border-red-400/50 bg-red-500/10 px-4 text-sm text-red-100">
              <X size={16} aria-hidden="true" /> Stop viewing
            </button>
          </header>
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-cyan-400/30 bg-black">
            <video ref={remoteVideoRef} autoPlay playsInline muted aria-label="Shared screen video"
              className="absolute inset-0 h-full w-full bg-black object-contain"
              onPlaying={() => {
                const active = activeSessionRef.current;
                if (!active || active.id !== remoteSessionId) return;
                const timeout = connectionTimeoutsRef.current.get(active.id);
                if (timeout !== undefined) {
                  window.clearTimeout(timeout);
                  connectionTimeoutsRef.current.delete(active.id);
                  addActivity("SCREEN VIEW LIVE", "Video is playing. This session has no keyboard or pointer access.");
                }
                setRemoteSessionStatus("Live video");
              }} />
          </div>
          <p className="text-xs text-slate-300">The host can stop sharing at any time. Keyboard and mouse input are not sent.</p>
        </section>
      )}

      {incoming && (
        <div className="bg-amber-950/30 border border-amber-400/40 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2 text-amber-200"><AlertTriangle size={17}/> REMOTE CONTROL APPROVAL</div>
          <p className="text-xs text-amber-100/80">{incoming.fromDeviceName} requests: <strong>{incoming.payload.action.replace(/_/g, " ")}</strong></p>
          <div className="flex gap-2">
            <button onClick={() => approveControl(true)} className="flex-1 flex items-center justify-center gap-2 bg-green-500/15 border border-green-400/40 rounded p-2 text-xs"><Check size={14}/> ALLOW ONCE</button>
            <button onClick={() => approveControl(false)} className="flex-1 flex items-center justify-center gap-2 bg-red-500/10 border border-red-400/30 rounded p-2 text-xs"><X size={14}/> REJECT</button>
          </div>
        </div>
      )}

      <div className="bg-black/40 border border-cyan-500/15 rounded-xl p-4">
        <div className="flex items-center gap-2 text-cyan-300 text-xs tracking-widest mb-3"><RefreshCw size={14}/> NETWORK ACTIVITY</div>
        <div className="space-y-2 max-h-44 overflow-y-auto">
          {activity.map(item => <div key={item.id} className="flex justify-between gap-3 text-[10px] border-b border-cyan-500/10 pb-2"><div><span className="text-cyan-200">{item.title}</span><div className="text-cyan-500/60 mt-0.5">{item.detail}</div></div><span className="text-cyan-500/40 shrink-0">{new Date(item.at).toLocaleTimeString()}</span></div>)}
          {!activity.length && <p className="text-[10px] text-cyan-500/50">No network activity yet.</p>}
        </div>
      </div>
    </div>
      </div>
    </div>
  );
}
