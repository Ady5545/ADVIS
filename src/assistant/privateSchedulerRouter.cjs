const express = require('express');

const statusByCode = {
  INVALID_INPUT: 400,
  JOB_NOT_FOUND: 404,
  JOB_NOT_QUEUED: 409,
  JOB_NOT_RECORDED: 409,
  QUEUE_FULL: 409,
};

function privateSchedulerRouter(scheduler, authorize = () => false) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const host = '127.0.0.1:' + req.socket.localPort;
    if (!scheduler || !authorize(req) || req.socket.remoteAddress !== '127.0.0.1' ||
        req.headers.host !== host || req.headers['x-advis-local'] !== 'scheduler-v1' ||
        (req.headers.origin !== undefined && req.headers.origin !== 'http://' + host) ||
        ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto'].some(key => req.headers[key] !== undefined)) {
      return res.status(404).json({ error: 'Private scheduler is not available on this connection.' });
    }
    if (req.method === 'POST' && !req.is('application/json')) {
      return res.status(415).json({ error: 'Use a JSON request.' });
    }
    next();
  });
  router.use(express.json({ limit: '8kb' }));
  const run = (operation) => (req, res) => {
    try { res.json(operation(req)); }
    catch (error) {
      const status = Object.hasOwn(statusByCode, error?.code) ? statusByCode[error.code] : undefined;
      res.status(status ?? 503).json({ error: status ? error.message : 'The scheduler could not read or save its local inbox.' });
    }
  };
  router.get('/', run(() => scheduler.snapshot()));
  router.post('/jobs', run(req => scheduler.schedule(req.body)));
  router.post('/pause', run(req => scheduler.setPaused(req.body?.paused)));
  router.post('/quiet-hours', run(req => scheduler.setQuietHours(req.body?.quietHours)));
  router.post('/jobs/:id/snooze', run(req => scheduler.snooze(req.params.id)));
  router.post('/jobs/:id/cancel', run(req => scheduler.cancel(req.params.id)));
  router.use((_req, res) => res.status(404).json({ error: 'Unknown scheduler action.' }));
  router.use((error, _req, res, _next) => {
    const status = error.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? 'Scheduler request is too large.' : 'Invalid JSON request.' });
  });
  return router;
}

module.exports = { privateSchedulerRouter };
