const express = require('express');
const { createOllamaProvider, validateGenerationInput, validateModelCheck, LocalIntelligenceError } = require('./localIntelligence.cjs');

const errorStatus = {
  INVALID_INPUT: 400, REMOTE_MODEL: 400, MODEL_UNAVAILABLE: 409, UNSUPPORTED_MODEL: 400,
  INVALID_RESPONSE: 502, UNAVAILABLE: 503, TIMEOUT: 504, CANCELLED: 409, BUSY: 409,
};

function localIntelligenceRouter({ authorize, provider = createOllamaProvider() } = {}) {
  const router = express.Router();
  let active = false;
  // Mount before the application's general body parser: no unauthorized text is parsed or sent upstream.
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (typeof authorize !== 'function' || req.get('X-ADVIS-Local') !== 'intelligence-v1' || !authorize(req)) {
      return res.status(404).json({ code: 'UNAVAILABLE', error: 'Local intelligence is available only in the paired owner workspace.' });
    }
    if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({ code: 'INVALID_INPUT', error: 'Use a JSON request.' });
    next();
  });
  router.use(express.json({ limit: '128kb', inflate: false }));

  function run(operation) {
    return async (req, res) => {
      let input;
      try {
        if (operation === 'generate') input = validateGenerationInput(req.body);
        if (operation === 'checkModel') input = validateModelCheck(req.body);
      }
      catch (error) { return fail(res, error); }
      if (active) return fail(res, new LocalIntelligenceError('BUSY'));
      active = true;
      const controller = new AbortController();
      const disconnected = () => { if (!res.writableEnded) controller.abort(); };
      req.on('aborted', disconnected);
      res.on('close', disconnected);
      try {
        const options = { signal: controller.signal };
        const result = operation === 'status'
          ? await provider.status(options)
          : await provider[operation](input, options);
        if (!controller.signal.aborted && !res.destroyed) {
          if (!authorize(req)) return res.status(404).json({ code: 'UNAVAILABLE', error: 'The owner workspace is no longer paired.' });
          res.json(result);
        }
      } catch (error) {
        if (!controller.signal.aborted && !res.destroyed) fail(res, error);
      } finally {
        active = false;
        req.off('aborted', disconnected);
        res.off('close', disconnected);
      }
    };
  }
  function fail(res, error) {
    const known = error instanceof LocalIntelligenceError && Object.hasOwn(errorStatus, error.code);
    const safe = new LocalIntelligenceError(known ? error.code : 'UNAVAILABLE');
    return res.status(errorStatus[safe.code]).json({ code: safe.code, error: safe.message });
  }
  router.get('/status', run('status'));
  router.post('/check-model', run('checkModel'));
  router.post('/generate', run('generate'));
  router.use((_req, res) => res.status(404).json({ code: 'INVALID_INPUT', error: 'Unknown local intelligence action.' }));
  router.use((error, _req, res, _next) => {
    const status = error.status === 413 ? 413 : error.status === 415 ? 415 : 400;
    res.status(status).json({ code: 'INVALID_INPUT', error: status === 413 ? 'Local intelligence request is too large.' :
      status === 415 ? 'Use uncompressed JSON.' : 'Invalid JSON request.' });
  });
  return router;
}

module.exports = { localIntelligenceRouter };
