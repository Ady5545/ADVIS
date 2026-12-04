const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const express = require('express');

const REG = /^[A-Za-z0-9_-]{43}$/;
const secret = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest();
const matches = (expected, input) => !!expected && typeof input === 'string' && REG.test(input) && timingSafeEqual(expected, digest(input));

function isLocalOwnerRequest(req) {
  const { headers, socket } = req;
  const host = '127.0.0.1' + (socket.localPort === 80 ? '' : ':' + socket.localPort);
  return socket.remoteAddress === '127.0.0.1' && headers.host === host &&
    (!Object.hasOwn(headers, 'origin') || headers.origin === 'http://' + host) &&
    !['forwarded', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-for'].some(key => Object.hasOwn(headers, key));
}

function createLocalOwnerWorkspace({ now = Date.now } = {}) {
  const setupSecret = secret();
  const expiry = now() + 10 * 60_000;
  let expectedSetup = digest(setupSecret);
  let activeOwner = null;
  return {
    setupSecret,
    pair(input) {
      if (now() >= expiry || !matches(expectedSetup, input)) return null;
      expectedSetup = null;
      const session = secret();
      activeOwner = digest(session);
      return session;
    },
    authorize(req) {
      return isLocalOwnerRequest(req) && matches(activeOwner, req.headers['x-advis-owner-session']);
    },
    revoke() { activeOwner = null; },
  };
}

function ownerWorkspaceRouter(workspace) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!workspace || !isLocalOwnerRequest(req) || req.get('x-advis-local') !== 'workspace-v1') {
      return res.status(404).json({ enabled: false });
    }
    next();
  });
  router.use(express.json({ limit: '1kb' }));
  router.get('/status', (req, res) => res.json({ enabled: true, paired: workspace.authorize(req) }));
  router.post('/pair', (req, res) => {
    const session = workspace.pair(req.body?.setup);
    if (!session) return res.status(403).json({ error: 'This setup link is expired, invalid, or already used.' });
    res.json({ session });
  });
  router.post('/unpair', (req, res) => {
    if (!workspace.authorize(req)) return res.status(403).json({ error: 'No active owner session.' });
    workspace.revoke();
    res.json({ paired: false });
  });
  router.use((_error, _req, res, _next) => res.status(400).json({ error: 'Invalid workspace request.' }));
  return router;
}

module.exports = { createLocalOwnerWorkspace, ownerWorkspaceRouter };
