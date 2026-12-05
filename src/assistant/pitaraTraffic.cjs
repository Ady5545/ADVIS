'use strict';

const EXPORT_URL = 'https://www.admissionpitara.com/api/integrations/advis/traffic';
const MAX_BYTES = 4096;
const MAX_EVENTS = 1_000_000_000;
const DAY_MS = 86_400_000;
const properties = new Set(['schemaVersion', 'measurement', 'windowStart', 'windowEnd', 'latestEventAt', 'pageViews', 'uniqueVisitorIds']);
const measurement = 'website_page_views';
const safeToken = /^[A-Za-z0-9_-]{32,128}$/;

function timeMillis(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return NaN;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value ? parsed : NaN;
}

function validateTraffic(value, now) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !properties.has(key)) ||
      value.schemaVersion !== 1 || value.measurement !== measurement) return null;
  const start = timeMillis(value.windowStart);
  const end = timeMillis(value.windowEnd);
  const latest = value.latestEventAt === null ? null : timeMillis(value.latestEventAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start ||
      end - start > 8 * DAY_MS || end > now + 5 * 60_000 || end < now - DAY_MS) return null;
  const views = value.pageViews;
  const visitors = value.uniqueVisitorIds;
  if (!Number.isSafeInteger(views) || views < 0 || views > MAX_EVENTS ||
      (visitors !== null && (!Number.isSafeInteger(visitors) || visitors < 0 || visitors > views))) return null;
  if (views === 0 ? latest !== null : !Number.isFinite(latest) || latest < start || latest >= end) return null;
  return {
    schemaVersion: 1, measurement, windowStart: value.windowStart, windowEnd: value.windowEnd,
    latestEventAt: value.latestEventAt, pageViews: views, uniqueVisitorIds: visitors,
  };
}

async function readSmallJson(response) {
  if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '') || !response.body) return null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let body = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode());
      size += value.byteLength;
      if (size > MAX_BYTES) return null;
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

/** Only exact authenticated mobile GETs enter this handler. No model or admin API is involved. */
function createPitaraTrafficHandler({ fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  return async (_req, res) => {
    const token = process.env.ADVIS_PITARA_EXPORT_TOKEN ?? '';
    if (!safeToken.test(token) || token === process.env.ADVIS_MOBILE_API_TOKEN) {
      return res.status(503).json({ status: 'not_configured' });
    }
    try {
      const response = await fetchImpl(EXPORT_URL, {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
      });
      if (response.status !== 200) {
        void response.body?.cancel().catch(() => {});
        return res.status(502).json({ status: 'unavailable' });
      }
      const traffic = validateTraffic(await readSmallJson(response), now());
      if (!traffic) return res.status(502).json({ status: 'unavailable' });
      return res.json({ status: 'ok', ...traffic });
    } catch {
      return res.status(502).json({ status: 'unavailable' });
    }
  };
}

module.exports = { createPitaraTrafficHandler };
