const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { generateKeyPairSync } = require("node:crypto");
const { createApp } = require("../server");
const { hashSecret } = require("../src/DeviceNetworkSecurity.cjs");

const NET = "archive_network_test_1";
const OWNER = "device_owner_test";
const MEMBER = "device_member_test";
const OWNER_TOKEN = "test-owner-token-".padEnd(43, "A");
const OWNER_SECRET = "test-owner-separate-secret-".padEnd(43, "B");
const MEMBER_TOKEN = "test-member-token-".padEnd(43, "C");
const COLLECTION = "advisPrivate/primary/networks/" + NET;
const DEVICES = COLLECTION + "/devices";
const ARCHIVE = COLLECTION + "/revokedDevices";
const RATE = COLLECTION + "/rateLimits/" + OWNER + "_list_revoked_devices";

function response(status, data) {
  return new Response(JSON.stringify(data), { status });
}

function document(value, updateTime = "initial-version") {
  return { fields: { payload: { stringValue: JSON.stringify(value) } }, updateTime };
}

async function withLocalArchiveFixture(run) {
  const before = {
    serviceAccount: process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
    projectId: process.env.FIREBASE_PROJECT_ID,
    nodeEnv: process.env.NODE_ENV,
    fetch: global.fetch,
  };
  const key = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: "advis-archive-test",
    client_email: "advis-fixture@example.test",
    private_key: key.export({ type: "pkcs8", format: "pem" }),
  });
  delete process.env.FIREBASE_PROJECT_ID;
  process.env.NODE_ENV = "production";
  let server;
  let writeVersion = 0;
  let breakArchive = false;
  let preventHeartbeatWrite = false;
  const operations = [];
  const member = {
    id: MEMBER, role: "MEMBER", name: "Test laptop", platform: "macOS", lastSeen: 1000,
    tokenHash: hashSecret(MEMBER_TOKEN), commands: [{ type: "fixture" }], ownerTokenHash: "not-history",
  };
  const store = new Map([
    [COLLECTION, document({ id: NET, ownerDeviceId: OWNER, ownerTokenHash: hashSecret(OWNER_SECRET) })],
    [DEVICES + "/" + OWNER, document({ id: OWNER, role: "OWNER", tokenHash: hashSecret(OWNER_TOKEN) })],
    [DEVICES + "/" + MEMBER, document(member)],
  ]);
  global.fetch = async (url, options = {}) => {
    const parsed = new URL(String(url));
    if (parsed.hostname === "oauth2.googleapis.com") return response(200, { access_token: "test-oauth", expires_in: 3600 });
    if (parsed.hostname !== "firestore.googleapis.com") throw new Error("Unexpected request outside the fixture.");
    const path = parsed.pathname.split("/documents/")[1];
    const method = options.method || "GET";
    operations.push({ method, path, orderBy: parsed.searchParams.get("orderBy"), pageSize: parsed.searchParams.get("pageSize"), version: parsed.searchParams.get("currentDocument.updateTime") });
    if (method === "GET") {
      if (path === COLLECTION + "/sessions" || path === ARCHIVE || path === DEVICES) {
        const documents = [...store.entries()].filter(([name]) => name.startsWith(path + "/") && !name.slice(path.length + 1).includes("/"))
          .sort(([a], [b]) => b.localeCompare(a)).map(([, doc]) => doc);
        return response(200, { documents });
      }
      return store.has(path) ? response(200, store.get(path)) : response(404, { error: { message: "not found" } });
    }
    if (method === "DELETE") {
      store.delete(path);
      return response(200, {});
    }
    if (method === "PATCH") {
      if (path.startsWith(ARCHIVE + "/") && breakArchive) return response(503, { error: { message: "offline" } });
      if (path === DEVICES + "/" + OWNER && preventHeartbeatWrite) {
        return response(400, { error: { status: "FAILED_PRECONDITION", message: "Version changed" } });
      }
      const next = { fields: JSON.parse(options.body).fields, updateTime: "write-" + (++writeVersion) };
      store.set(path, next);
      return response(200, next);
    }
    throw new Error("Unexpected fixture operation.");
  };
  try {
    const app = await createApp({ serveBuilt: true });
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const endpoint = "http://127.0.0.1:" + server.address().port;
    const request = (path, { method = "GET", device = OWNER, token = OWNER_TOKEN, ownerSecret = OWNER_SECRET } = {}) =>
      before.fetch(endpoint + "/api/network/" + path + "?networkId=" + NET + "&deviceId=" + device, {
        method,
        headers: { authorization: "Bearer " + token, "x-advis-owner-token": ownerSecret, ...(method === "POST" && { "Content-Type": "application/json" }) },
        ...(method === "POST" && { body: "{}" }),
      });
    await run({ request, store, operations, failArchive: () => { breakArchive = true; }, failHeartbeat: () => { preventHeartbeatWrite = true; } });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    for (const [name, value] of [
      ["FIREBASE_SERVICE_ACCOUNT_JSON", before.serviceAccount],
      ["FIREBASE_PROJECT_ID", before.projectId], ["NODE_ENV", before.nodeEnv],
    ]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    global.fetch = before.fetch;
  }
}

test("owner-only revoke archive lists redacted records after the live credential is removed", async () => {
  await withLocalArchiveFixture(async ({ request, store, operations }) => {
    const notOwner = await request("devices/archive", { device: MEMBER, token: MEMBER_TOKEN });
    assert.equal(notOwner.status, 403);
    const first = await request("devices/archive");
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("cache-control"), "no-store");
    assert.deepEqual(await first.json(), []);

    const revoked = await request("devices/" + MEMBER + "/revoke", { method: "POST" });
    assert.equal(revoked.status, 200);
    const { revokedAt } = await revoked.json();
    assert.equal(store.has(DEVICES + "/" + MEMBER), false);
    const archiveRow = [...store.entries()].find(([key]) => key.startsWith(ARCHIVE + "/"));
    assert.ok(archiveRow);
    const expected = { id: MEMBER, name: "Test laptop", platform: "macOS", lastSeen: 1000, revokedAt };
    assert.deepEqual(JSON.parse(archiveRow[1].fields.payload.stringValue), expected);
    assert.deepEqual(await (await request("devices/archive")).json(), [expected]);
    const afterRevoke = await request("devices", { device: MEMBER, token: MEMBER_TOKEN });
    assert.equal(afterRevoke.status, 401);

    const deletion = operations.findIndex(op => op.method === "DELETE" && op.path === DEVICES + "/" + MEMBER);
    const archival = operations.findIndex(op => op.method === "PATCH" && op.path.startsWith(ARCHIVE + "/"));
    assert.ok(deletion >= 0 && archival > deletion);
    const read = operations.find(op => op.method === "GET" && op.path === ARCHIVE);
    assert.equal(read.orderBy, "__name__ desc");
    assert.equal(read.pageSize, "100");
    assert.ok(store.has(RATE));
  });
});

test("archive write failure does not fail self-revocation or restore live credentials", async () => {
  await withLocalArchiveFixture(async ({ request, store, failArchive }) => {
    failArchive();
    const revoked = await request("device/self-revoke", { method: "POST", device: MEMBER, token: MEMBER_TOKEN, ownerSecret: "" });
    assert.equal(revoked.status, 200);
    assert.equal((await revoked.json()).revokedDeviceId, MEMBER);
    assert.equal(store.has(DEVICES + "/" + MEMBER), false);
    assert.deepEqual(await (await request("devices/archive")).json(), []);
  });
});

test("authenticated owner heartbeat only writes against the enrollment version it checked", async () => {
  await withLocalArchiveFixture(async ({ request, store, operations, failHeartbeat }) => {
    const first = await request("heartbeat", { method: "POST" });
    assert.equal(first.status, 200);
    const path = DEVICES + "/" + OWNER;
    const row = store.get(path);
    const write = operations.find(op => op.method === "PATCH" && op.path === path);
    assert.equal(write.version, "initial-version");
    const payload = JSON.parse(row.fields.payload.stringValue);
    assert.equal(payload.tokenHash, hashSecret(OWNER_TOKEN));
    assert.equal(Object.hasOwn(payload, "_updateTime"), false);
    failHeartbeat();
    const conflict = await request("heartbeat", { method: "POST" });
    assert.equal(conflict.status, 409);
    assert.equal(store.get(path), row);
  });
});
