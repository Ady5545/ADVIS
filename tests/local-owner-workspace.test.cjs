const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { once } = require('node:events');
const { createLocalOwnerWorkspace } = require('../src/assistant/localOwnerWorkspace.cjs');
const { selectOwnerContext } = require('../src/assistant/ownerContext.cjs');
const { createApp } = require('../server');

const localHeader = { 'X-ADVIS-Local': 'workspace-v1', 'Content-Type': 'application/json' };
async function withFixture(workspace, run) {
  const home = mkdtempSync(join(tmpdir(), 'advis-owner-fixture-'));
  const api = await createApp({ ownerWorkspace: workspace, serveBuilt: true, dataDirectory: home,
    privateScheduler: { snapshot: () => ({ jobs: ['fixture-job'] }) } });
  const server = api.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const request = (path, init={}) => fetch('http://127.0.0.1:' + server.address().port + path, init);
  try { await run(request); }
  finally { await new Promise(resolve => server.close(resolve)); rmSync(home, { recursive:true, force:true }); }
}

test('standard server has no browser owner workspace or scheduler', async () => {
  await withFixture(null, async request => {
    for (const path of ['/api/history?mode=list','/api/memory','/api/projects']) {
      assert.equal((await request(path)).status,403);
    }
    assert.equal((await request('/api/advis',{method:'POST'})).status,403);
    assert.equal((await request('/api/jarvis',{method:'POST'})).status,403);
    assert.equal((await request('/api/owner/status',{headers:localHeader})).status,404);
    assert.equal((await request('/api/private/scheduler',{headers:{'X-ADVIS-Local':'scheduler-v1'}})).status,404);
    assert.equal((await request('/health')).status,200);
  });
});

test('one-use owner setup, browser authorization, and revoke stay local', async () => {
  const ws = createLocalOwnerWorkspace();
  await withFixture(ws, async request => {
    const pair = (more={}) => request('/api/owner/pair',{
      method:'POST',headers:{...localHeader,...more},body:JSON.stringify({setup:ws.setupSecret}),
    });
    assert.equal((await request('/api/memory')).status,403);
    assert.equal((await pair({Origin:'https://fixture.invalid'})).status,404);
    const result = await pair();
    assert.equal(result.status,200);
    assert.equal(result.headers.get('cache-control'),'no-store');
    const {session}=await result.json();
    assert.equal((await pair()).status,403);
    const headers = {...localHeader,'X-ADVIS-Owner-Session':session};
    const memory = await request('/api/memory',{method:'POST',headers,body:JSON.stringify({content:'owner fixture only'})});
    assert.equal(memory.status,200);
    assert.equal((await request('/api/memory')).status,403);
    const allowed = await request('/api/memory',{headers});
    assert.equal((await allowed.json())[0].content,'owner fixture only');
    const jobs = await request('/api/private/scheduler',{headers:{...headers,'X-ADVIS-Local':'scheduler-v1'}});
    assert.deepEqual(await jobs.json(),{jobs:['fixture-job']});
    const lock = await request('/api/owner/unpair',{method:'POST',headers,body:'{}'});
    assert.equal(lock.status,200);
    assert.equal((await request('/api/memory',{headers})).status,403);
  });
});
test('expired terminal pairing secret is not accepted', () => {
  let now=0;
  const owner=createLocalOwnerWorkspace({now:()=>now});
  now=600000;
  assert.equal(owner.pair(owner.setupSecret),null);
});
test('project context filters memories and never reuses the other project’s conversation key', () => {
  const histories={};
  const params={
    memories:[{projectId:null,content:'personal'},{projectId:'a',content:'one'},{projectId:'b',content:'two'}],
    projects:[{id:'a'},{id:'b'}],histories,conversationId:'conv-shared-id',
  };
  const a=selectOwnerContext({...params,requestedProject:'a'});
  histories[a.key]=[{content:'Project A transcript'}];
  assert.deepEqual(a.memories.map(m=>m.content),['one']);
  assert.deepEqual(selectOwnerContext({...params,requestedProject:'a',conversationId:a.key}).recent,histories[a.key]);
  assert.deepEqual(selectOwnerContext({...params,requestedProject:'b',conversationId:a.key}).recent,[]);
  const personal=selectOwnerContext({...params,conversationId:a.key});
  assert.deepEqual(personal.recent,[]);
  assert.deepEqual(personal.memories.map(m=>m.content),['personal']);
  assert.deepEqual(selectOwnerContext({...params,requestedProject:'removed'}).memories,[]);
});
