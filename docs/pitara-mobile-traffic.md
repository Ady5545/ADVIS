# Pitara Pulse for ADVIS Mobile

## Status

ADVIS Core exposes an optional authenticated read path. Admission Pitara still
needs its dedicated export before live data can appear. This integration does not
use any existing admin route, account credential, or admissions record.

## Transport

1. An owner-initiated Pitara Pulse request sends a GET to the linked, HTTPS ADVIS Core
   at /api/mobile/pitara using that phone's existing mobile bearer.
2. Core separately reads https://www.admissionpitara.com/api/integrations/advis/traffic
   using ADVIS_PITARA_EXPORT_TOKEN (a distinct random secret, 32–128 URL-safe characters).
   Only the server holds this token. There is no configuration on the phone for this token,
   no forwarding its mobile bearer, no user-provided upstream URL, no redirects, and no model call.
3. Core verifies the response and sends the aggregate only, without cache. Setup missing
   returns 503; unavailable or invalid upstream data returns 502. Neither response contains
   upstream text or credentials.

## Required Pitara export, version 1

- Require the dedicated bearer before any database read. Never accept an ADVIS mobile,
  analytics admin, or general API key as a substitute.
- Return application/json, no-store, at most 4 KiB and exactly the fields below.
- Use a half-open window of at most eight days, ending near request time, represented
  as UTC millisecond ISO-8601 timestamps. Count website page-view events only (as in
  Pitara's dashboard, do not include the separate school detail measurement).
- Count distinct nonblank browser visitor identifiers among those page-view events only
  when available; never include user IDs or describe the count as people. Return null
  if it cannot be measured. Return no identifiers, paths, referral URLs or names.
- latestEventAt must be the newest included page-view timestamp, not the time the
  API produced the response. Use null on a real zero-event result. A missing or
  unavailable database is an error, not zero. Do not return inquiry data yet.

Sample data (for illustration only):

    {
      "schemaVersion": 1,
      "measurement": "website_page_views",
      "windowStart": "2026-11-29T00:00:00.000Z",
      "windowEnd": "2026-12-05T05:00:00.000Z",
      "latestEventAt": "2026-12-05T04:52:00.000Z",
      "pageViews": 100,
      "uniqueVisitorIds": 42
    }

Core adds status: ok to a successful response. An older export window (more than
24 hours behind Core time) must not appear as newly fetched traffic.
