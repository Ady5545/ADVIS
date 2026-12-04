/**
 * ADVIS Firebase Firestore persistence adapter.
 *
 * Uses Google's service-account JWT OAuth flow and the Firestore REST API.
 * No browser Firebase Admin credentials are ever exposed to the client, and
 * no extra runtime package is required on Vercel.
 *
 * All records are scoped below advisPrivate/primary. Firestore's Admin
 * credentials bypass client security rules; keep the service-account JSON
 * only in server-side environment variables.
 */
const crypto = require("crypto");
const { safeDeviceId, constantTimeHexEqual } = require("./DeviceNetworkSecurity.cjs");

function revokedDeviceSummary(id, device, revokedAt) {
  if (!device || typeof id !== "string" || !safeDeviceId(id) ||
      !Number.isSafeInteger(revokedAt) || revokedAt <= 0) return null;
  const label = (value, limit, fallback) => (typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, limit) : "") || fallback;
  return {
    id,
    name: label(device.name, 64, "ADVIS Device"),
    platform: label(device.platform, 80, "Unknown"),
    lastSeen: Number.isSafeInteger(device.lastSeen) && device.lastSeen > 0 && device.lastSeen <= revokedAt ? device.lastSeen : null,
    revokedAt
  };
}

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

function createFirebaseMemoryStore() {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawServiceAccount) return null;

  let serviceAccount;
  try {
    const normalized = rawServiceAccount.trim();
    const json = normalized.startsWith("{")
      ? normalized
      : Buffer.from(normalized, "base64").toString("utf8");
    serviceAccount = JSON.parse(json);
  } catch (error) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must contain valid service-account JSON (raw JSON or base64-encoded JSON).");
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id;
  const clientEmail = serviceAccount.client_email;
  const privateKey = String(serviceAccount.private_key || "").replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Firebase service account is missing project_id, client_email, or private_key.");
  }

  const apiRoot = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  let cachedToken = null;
  let tokenExpiresAt = 0;
  let tokenRequest = null;

  async function getAccessToken() {
    if (cachedToken && Date.now() < tokenExpiresAt - 60_000) return cachedToken;
    if (tokenRequest) return tokenRequest;

    tokenRequest = (async () => {
      const now = Math.floor(Date.now() / 1000);
      const unsigned = [
        base64url(JSON.stringify({ alg: "RS256", typ: "JWT" })),
        base64url(JSON.stringify({
          iss: clientEmail,
          scope: "https://www.googleapis.com/auth/datastore",
          aud: "https://oauth2.googleapis.com/token",
          iat: now,
          exp: now + 3600
        }))
      ].join(".");
      const signer = crypto.createSign("RSA-SHA256");
      signer.update(unsigned);
      signer.end();
      const assertion = unsigned + "." + signer.sign(privateKey).toString("base64url");

      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.access_token) {
        throw new Error("Firebase OAuth token request failed: " + (result.error_description || result.error || response.status));
      }
      cachedToken = result.access_token;
      tokenExpiresAt = Date.now() + (Number(result.expires_in) || 3600) * 1000;
      return cachedToken;
    })();

    try {
      return await tokenRequest;
    } finally {
      tokenRequest = null;
    }
  }

  async function request(path, options = {}) {
    const token = await getAccessToken();
    const response = await fetch(apiRoot + "/" + path, {
      ...options,
      headers: {
        Authorization: "Bearer " + token,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      },
      signal: options.signal ?? AbortSignal.timeout(15_000)
    });
    const text = await response.text();
    const body = text ? (() => { try { return JSON.parse(text); } catch (_) { return { raw: text }; } })() : null;
    if (!response.ok) {
      const message = body?.error?.message || body?.message || response.statusText;
      const error = new Error("Firestore request failed (" + response.status + "): " + message);
      error.status = response.status;
      error.firestoreStatus = body?.error?.status;
      throw error;
    }
    return body;
  }

  function safeDocumentId(id) {
    const value = String(id || "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120);
    return value || crypto.randomUUID();
  }

  function decodeDocument(document) {
    try {
      const serialized = document?.fields?.payload?.stringValue;
      if (!serialized) return null;
      return JSON.parse(serialized);
    } catch (_) {
      return null;
    }
  }

  async function listCollection(collectionPath) {
    const output = [];
    let pageToken = "";
    do {
      const query = new URLSearchParams({ pageSize: "1000" });
      if (pageToken) query.set("pageToken", pageToken);
      const result = await request(collectionPath + "?" + query.toString());
      for (const document of result?.documents || []) {
        const value = decodeDocument(document);
        if (value) output.push(value);
      }
      pageToken = result?.nextPageToken || "";
    } while (pageToken);
    return output;
  }

  async function setDocument(documentPath, value) {
    const serialized = JSON.stringify(value);
    if (Buffer.byteLength(serialized, "utf8") > 900_000) {
      throw new Error("A single ADVIS memory record exceeds Firestore's safe document-size budget.");
    }
    await request(documentPath + "?updateMask.fieldPaths=payload", {
      method: "PATCH",
      body: JSON.stringify({ fields: { payload: { stringValue: serialized } } })
    });
  }

  async function deleteDocument(documentPath) {
    try {
      await request(documentPath, { method: "DELETE" });
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }

  async function syncCollection(collectionPath, records) {
    const normalized = (records || []).filter(Boolean);
    const desired = new Map(normalized.map(record => [safeDocumentId(record.id), record]));
    const existingRecords = await listCollection(collectionPath);
    const existingById = new Map(existingRecords.map(record => [safeDocumentId(record.id), JSON.stringify(record)]));

    // Upsert changed records only. Deletion is explicit per document, avoiding
    // broad collection replacement races between two paired devices.
    const writes = Array.from(desired.entries()).filter(([id, record]) =>
      existingById.get(id) !== JSON.stringify(record)
    );
    for (let i = 0; i < writes.length; i += 8) {
      await Promise.all(writes.slice(i, i + 8).map(([id, record]) => setDocument(collectionPath + "/" + id, record)));
    }
  }

  const ownerRoot = "advisPrivate/primary";
  const memoryCollection = ownerRoot + "/memories";
  const projectCollection = ownerRoot + "/projects";
  const historyDocument = ownerRoot + "/history/primary";

  async function loadState() {
    const [memories, projects, historyResult] = await Promise.all([
      listCollection(memoryCollection),
      listCollection(projectCollection),
      request(historyDocument).catch(error => error.status === 404 ? null : Promise.reject(error))
    ]);
    return {
      memories,
      projects,
      history: (decodeDocument(historyResult)?.messages || [])
    };
  }

  async function saveState(state) {
    const history = Array.isArray(state.history) ? state.history.slice(-2000) : [];
    await Promise.all([
      syncCollection(memoryCollection, state.memories || []),
      syncCollection(projectCollection, state.projects || []),
      setDocument(historyDocument, { id: "primary", messages: history })
    ]);
  }

  // Global, owner-scoped device network records. Each installation receives
  // its own token; the invitation secret is used only once to enroll a device.
  const networkCollection = ownerRoot + "/networks";

  function networkDocument(networkId) {
    return networkCollection + "/" + safeDocumentId(networkId);
  }

  function deviceCollection(networkId) {
    return networkDocument(networkId) + "/devices";
  }

  function commandCollection(networkId, deviceId) {
    // Commands live beneath their recipient device. Polling one device must not
    // scan every command ever sent across the entire private network.
    return deviceCollection(networkId) + "/" + safeDocumentId(deviceId) + "/commands";
  }

  function rateLimitCollection(networkId) {
    return networkDocument(networkId) + "/rateLimits";
  }

  async function consumeNetworkRateLimit(networkId, deviceId, action, limit, windowMs, now = Date.now()) {
    const path = rateLimitCollection(networkId) + "/" + safeDocumentId(deviceId + "_" + action);
    const maximum = Math.max(1, Math.min(10000, Number(limit) || 1));
    const duration = Math.max(1000, Math.min(24 * 60 * 60 * 1000, Number(windowMs) || 60000));

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const document = await request(path).catch(error => {
        if (error.status === 404) return null;
        throw error;
      });

      if (!document) {
        const initial = { id: deviceId + "_" + action, windowStart: now, count: 1 };
        try {
          await request(path + "?currentDocument.exists=false", {
            method: "PATCH",
            body: JSON.stringify({ fields: { payload: { stringValue: JSON.stringify(initial) } } })
          });
          return { allowed: true, remaining: maximum - 1, retryAfterMs: duration };
        } catch (error) {
          if (error.status === 409 || error.status === 400) continue;
          throw error;
        }
      }

      const current = decodeDocument(document) || {};
      const previousStart = Number(current.windowStart || 0);
      const reset = !previousStart || now < previousStart || now - previousStart >= duration;
      const windowStart = reset ? now : previousStart;
      const count = reset ? 0 : Math.max(0, Number(current.count) || 0);
      if (count >= maximum) {
        return { allowed: false, remaining: 0, retryAfterMs: Math.max(0, duration - (now - windowStart)) };
      }
      if (!document.updateTime) throw new Error("Rate-limit record is missing its Firestore version.");
      const next = { id: deviceId + "_" + action, windowStart, count: count + 1 };
      const query = new URLSearchParams({
        "updateMask.fieldPaths": "payload",
        "currentDocument.updateTime": document.updateTime
      });
      try {
        await request(path + "?" + query.toString(), {
          method: "PATCH",
          body: JSON.stringify({ fields: { payload: { stringValue: JSON.stringify(next) } } })
        });
        return { allowed: true, remaining: maximum - next.count, retryAfterMs: duration - (now - windowStart) };
      } catch (error) {
        if (error.status === 409 || error.status === 400) continue;
        throw error;
      }
    }
    throw new Error("Could not reserve a distributed ADVIS rate-limit slot after concurrent updates.");
  }

  function sessionCollection(networkId) {
    return networkDocument(networkId) + "/sessions";
  }

  async function getNetworkSession(networkId, sessionId) {
    const result = await request(sessionCollection(networkId) + "/" + safeDocumentId(sessionId)).catch(error => {
      if (error.status === 404) return null;
      throw error;
    });
    const session = decodeDocument(result);
    return session ? { ...session, _updateTime: result.updateTime || "" } : null;
  }

  async function createNetworkSession(networkId, session) {
    const path = sessionCollection(networkId) + "/" + safeDocumentId(session.id);
    await request(path + "?currentDocument.exists=false", {
      method: "PATCH",
      body: JSON.stringify({ fields: { payload: { stringValue: JSON.stringify(session) } } })
    });
    return session;
  }

  async function updateNetworkSession(networkId, session) {
    const { _updateTime, ...storedSession } = session || {};
    if (!_updateTime) throw new Error("Remote session update is missing its Firestore version.");
    const path = sessionCollection(networkId) + "/" + safeDocumentId(storedSession.id);
    const query = new URLSearchParams({
      "updateMask.fieldPaths": "payload",
      "currentDocument.updateTime": _updateTime
    });
    await request(path + "?" + query.toString(), {
      method: "PATCH",
      body: JSON.stringify({ fields: { payload: { stringValue: JSON.stringify(storedSession) } } })
    });
    return storedSession;
  }

  async function listNetworkSessions(networkId) {
    return listCollection(sessionCollection(networkId));
  }

  async function getNetwork(networkId) {
    const result = await request(networkDocument(networkId)).catch(error => {
      if (error.status === 404) return null;
      throw error;
    });
    return decodeDocument(result);
  }

  async function createNetwork(network) {
    const serialized = JSON.stringify(network);
    await request(networkDocument(network.id) + "?currentDocument.exists=false", {
      method: "PATCH",
      body: JSON.stringify({ fields: { payload: { stringValue: serialized } } })
    });
    return network;
  }

  async function getNetworkDevice(networkId, deviceId, { includeVersion = false } = {}) {
    const result = await request(deviceCollection(networkId) + "/" + safeDocumentId(deviceId)).catch(error => {
      if (error.status === 404) return null;
      throw error;
    });
    const device = decodeDocument(result);
    return device && includeVersion ? { ...device, _updateTime: result.updateTime || "" } : device;
  }

  async function setNetworkDevice(networkId, device) {
    await setDocument(deviceCollection(networkId) + "/" + safeDocumentId(device.id), device);
    return device;
  }

  async function updateNetworkDeviceHeartbeat(networkId, deviceId, snapshot, tokenHash) {
    const { _updateTime, ...device } = snapshot;
    if (device.id !== deviceId || !_updateTime || !constantTimeHexEqual(device.tokenHash, tokenHash)) {
      const error = new Error("Could not verify the enrolled device version.");
      error.firestoreStatus = "FAILED_PRECONDITION";
      throw error;
    }
    // Only enrollment can create device records. Do not allow a heartbeat
    // that started before a delete or a new enrollment to change their outcome.
    const query = new URLSearchParams({
      "updateMask.fieldPaths": "payload",
      "currentDocument.updateTime": _updateTime
    });
    await request(deviceCollection(networkId) + "/" + safeDocumentId(deviceId) + "?" + query.toString(), {
      method: "PATCH",
      body: JSON.stringify({ fields: { payload: { stringValue: JSON.stringify(device) } } })
    });
  }

  async function listNetworkDevices(networkId) {
    return listCollection(deviceCollection(networkId));
  }

  function revokedDeviceCollection(networkId) {
    return networkDocument(networkId) + "/revokedDevices";
  }

  async function archiveRevokedNetworkDevice(networkId, deviceId, device, revokedAt) {
    const payload = revokedDeviceSummary(deviceId, device, revokedAt);
    if (!payload) throw new Error("Invalid revoked device archive data.");
    // Timestamp prefix allows a recent, bounded lookup without indexing or
    // keeping the previous device authorization document. UUID keeps re-revocations separate.
    const archiveId = String(revokedAt).padStart(16, "0") + "_" + crypto.randomUUID();
    await request(revokedDeviceCollection(networkId) + "/" + archiveId + "?currentDocument.exists=false", {
      method: "PATCH",
      signal: AbortSignal.timeout(2000),
      body: JSON.stringify({ fields: { payload: { stringValue: JSON.stringify(payload) } } })
    });
    return payload;
  }

  async function listRevokedNetworkDevices(networkId) {
    const query = new URLSearchParams({ pageSize: "100", orderBy: "__name__ desc" });
    const result = await request(revokedDeviceCollection(networkId) + "?" + query.toString());
    return (result?.documents || []).slice(0, 100).map(document => {
      const row = decodeDocument(document);
      return revokedDeviceSummary(row?.id, row, row?.revokedAt);
    }).filter(Boolean).sort((left, right) => right.revokedAt - left.revokedAt);
  }

  async function createNetworkCommand(networkId, deviceId, command) {
    await setDocument(commandCollection(networkId, deviceId) + "/" + safeDocumentId(command.id), command);
    return command;
  }

  async function getNetworkCommand(networkId, deviceId, commandId) {
    const result = await request(commandCollection(networkId, deviceId) + "/" + safeDocumentId(commandId)).catch(error => {
      if (error.status === 404) return null;
      throw error;
    });
    return decodeDocument(result);
  }

  async function listNetworkCommands(networkId, deviceId) {
    const collection = commandCollection(networkId, deviceId);
    const commands = await listCollection(collection);
    const now = Date.now();
    const active = commands.filter(command => Number(command.expiresAt || 0) > now);
    const expired = commands.filter(command => Number(command.expiresAt || 0) <= now);
    // Opportunistically remove expired queue entries so the per-device queue
    // remains bounded even when a recipient has been offline for a while.
    await Promise.all(expired.map(command =>
      deleteDocument(collection + "/" + safeDocumentId(command.id))
    ));
    return active;
  }

  function inviteCollection(networkId) {
    return networkDocument(networkId) + "/invites";
  }

  async function createNetworkInvite(networkId, invite) {
    const path = inviteCollection(networkId) + "/" + safeDocumentId(invite.id);
    await request(path + "?currentDocument.exists=false", {
      method: "PATCH",
      body: JSON.stringify({ fields: { payload: { stringValue: JSON.stringify(invite) } } })
    });
    return invite;
  }

  async function consumeNetworkInvite(networkId, inviteId, now = Date.now()) {
    const path = inviteCollection(networkId) + "/" + safeDocumentId(inviteId);
    const document = await request(path).catch(error => {
      if (error.status === 404) return null;
      throw error;
    });
    const invite = decodeDocument(document);
    if (!document?.updateTime || !invite || invite.usedAt || Number(invite.expiresAt || 0) <= now) {
      return false;
    }
    const updated = { ...invite, usedAt: now };
    const query = new URLSearchParams({
      "updateMask.fieldPaths": "payload",
      "currentDocument.updateTime": document.updateTime
    });
    try {
      await request(path + "?" + query.toString(), {
        method: "PATCH",
        body: JSON.stringify({ fields: { payload: { stringValue: JSON.stringify(updated) } } })
      });
      return true;
    } catch (error) {
      // Firestore's update-time precondition makes invite consumption single-use
      // even when two devices attempt to redeem the same code simultaneously.
      if (error.status === 409 || error.status === 400) return false;
      throw error;
    }
  }

  async function deleteNetworkDevice(networkId, deviceId) {
    await deleteDocument(deviceCollection(networkId) + "/" + safeDocumentId(deviceId));
    return true;
  }

  // A real health probe: fetch an OAuth access token and perform a harmless
  // Firestore read. Merely checking that adapter methods exist does not prove
  // the production service account or database is usable.
  async function checkConnection() {
    await request(networkCollection + "?pageSize=1");
    return { ok: true, checkedAt: Date.now() };
  }

  return {
    projectId,
    loadState,
    saveState,
    deleteMemory: id => deleteDocument(memoryCollection + "/" + safeDocumentId(id)),
    deleteProject: id => deleteDocument(projectCollection + "/" + safeDocumentId(id)),
    getNetwork,
    createNetwork,
    getNetworkDevice,
    setNetworkDevice,
    updateNetworkDeviceHeartbeat,
    listNetworkDevices,
    archiveRevokedNetworkDevice,
    listRevokedNetworkDevices,
    createNetworkCommand,
    getNetworkCommand,
    listNetworkCommands,
    createNetworkInvite,
    consumeNetworkInvite,
    deleteNetworkDevice,
    consumeNetworkRateLimit,
    getNetworkSession,
    createNetworkSession,
    updateNetworkSession,
    listNetworkSessions,
    checkConnection
  };
}

module.exports = { createFirebaseMemoryStore };
