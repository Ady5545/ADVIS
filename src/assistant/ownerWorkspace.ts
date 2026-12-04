const sessionKey = 'advis.owner.local-session.v1';
const secretPattern = /^[A-Za-z0-9_-]{43}$/;
let session = '';

export function ownerWorkspaceFetch(path: string, init: RequestInit = {}) {
  if (!/^\/api\/(?:owner|memory|projects|history|advis|jarvis|private\/(?:scheduler|intelligence))(?:[/?]|$)/.test(path)) {
    throw new Error('Not an owner workspace endpoint.');
  }
  const headers = new Headers(init.headers);
  if (session) headers.set('X-ADVIS-Owner-Session', session);
  return fetch(path, { ...init, headers, cache: 'no-store', redirect: 'error' });
}

function save(value: string) {
  session = value;
  try {
    if (value) sessionStorage.setItem(sessionKey, value);
    else sessionStorage.removeItem(sessionKey);
  } catch { /* The current tab can still operate if browser storage is unavailable. */ }
}

export async function initializeOwnerWorkspace(setup: string): Promise<{ paired: boolean; error?: string }> {
  if (location.hostname !== '127.0.0.1' || location.protocol !== 'http:') return { paired: false };
  const headers = { 'X-ADVIS-Local': 'workspace-v1' };
  try {
    if (setup) {
      if (!secretPattern.test(setup)) return { paired: false, error: 'The owner setup link is invalid.' };
      const paired = await ownerWorkspaceFetch('/api/owner/pair', {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ setup }), signal: AbortSignal.timeout(5000),
      });
      if (!paired.ok) return { paired: false, error: 'The owner setup link is unavailable, expired, or already used.' };
      const result = await paired.json();
      if (typeof result.session !== 'string' || !secretPattern.test(result.session)) return { paired: false, error: 'Invalid owner setup response.' };
      save(result.session);
      return { paired: true };
    }
    try { session = sessionStorage.getItem(sessionKey) || ''; } catch { /* No stored session. */ }
    if (!secretPattern.test(session)) return { paired: false };
    const status = await ownerWorkspaceFetch('/api/owner/status', { headers, signal: AbortSignal.timeout(5000) });
    if (!status.ok || (await status.json()).paired !== true) { save(''); return { paired: false }; }
    return { paired: true };
  } catch {
    return { paired: false, ...(setup ? { error: 'Could not reach the private ADVIS process.' } : {}) };
  }
}

export async function lockOwnerWorkspace() {
  try {
    await ownerWorkspaceFetch('/api/owner/unpair', { method: 'POST', headers: { 'X-ADVIS-Local': 'workspace-v1' }, signal: AbortSignal.timeout(3000) });
  } finally {
    save('');
    location.replace('/');
  }
}
