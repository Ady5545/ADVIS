# ADVIS: personal command center implementation plan

**Product:** Ady5545/ADVIS, the personal assistant and shared Core. ADVIS-NCSC is out of scope.  
**Delivery:** web first (React/TypeScript, existing Node/Express Core); an installable Electron companion on the target laptop; existing ADVIS Mobile remains its own client. Do not rewrite working clients or remove their routes. Keep the Core orb and cyan identity, but make useful assistant work the main interface.

## Definition of done

From the web, ask a question or start a one-turn voice session, inspect what ADVIS understood, see a sourced answer or a precise error, and hand off work that has an inspectable history. From Android, get the same briefing through the existing authenticated Core. From a separate browser, select your enrolled laptop, start an attended session, see the supported desktop display, use the controls the host allows, and stop the session from either end. Success means verified end-to-end runtime evidence, not just a successful build.

## P0: web foundation and first usable workflow

1. Keep the conversation composer always easy to reach. Separate input readiness, provider configuration, actual listening, thinking, speaking, and connection errors. Preserve keyboard access, narrow layouts, and reduced-motion behavior.
2. Add a workspace for reminders, traffic briefings and devices. Keep reminder actions local and deterministic before adding a scheduler. Save valid reminders in the browser, show pending/due/dismissed state, report storage failures and support delete. Label the boundary: while closed, this version delivers nothing; overdue items appear on return.
3. Give traffic a validated aggregate contract: source, measurement definition, time window, observation time, count and optional comparison measured on the same basis. Start with a user-supplied aggregate JSON for a genuine end-to-end rendering path without inventing a production feed. Never fabricate a value; mark stale reports and show the covered window. Place the real source adapter behind owner-approved access once its endpoint is verified.
4. Ship acceptance tests for missing or malformed data, overdue reminders after reload, narrow workspace, keyboard navigation, and unchanged web/mobile Core routes.

## P1: voice, memory and admission briefing

| Package | Implementation | Exit test |
| --- | --- | --- |
| Voice turns | One explicit action opens a turn. Show partial transcript, submit/cancel, clear errors, and an interrupt control during speech. Keep microphone-off and unsupported states truthful. | Verify a short command, denied permission, playback interruption, keyboard fallback and a real Android device. |
| Memory | Keep ordinary conversation distinct from saved preferences. Let users review, edit, remove, and clear specific facts; record visible provenance and time. Preserve the existing storage/access contract unless a separate migration is approved. | Correct one remembered preference, reload, ask for it again, then remove it and verify it is no longer retrieved as saved memory. |
| Live traffic | Identify the actual Admission Pitara analytics source. Agree on unique visitors vs. sessions, source time zone, retention and reporting credentials out-of-band. Add a read-only aggregate adapter with bounded fetch, caching, freshness and failure states. | Compare a known report window against the source, validate no-double-counting and retry without a provider key for unrelated features. |
| Briefings and alerts | Put the traffic briefing behind one typed/spoken command. Add scheduled jobs, an explicit delivery destination, deduplication, retry and disable controls. Use useful changes against baseline rather than one alert per visitor. | Read the same sourced results on Web and Android. Force an offline/restart scenario and verify at-most-once notification for the same report window. |
| Cross-device | Keep Web and Android API versions compatible. Add opt-in sync only after identity, reconciliation and export/delete are tested. | Start a thread on one device, resume it on another, and verify access isolation. |

## P2: desktop companion and attended device connection

The repo already contains Electron main/preload code, packaging targets, device listing, invitation flows, desktop capability reporting, and WebRTC/session code. The [existing desktop plan](./GLOBAL_REMOTE_DESKTOP_IMPLEMENTATION_PLAN.md) is the detailed source inventory. Do not rewrite it or assume it is production-verified.

1. **Package baseline:** run the existing desktop checks; produce OS-specific test installers. Start with the owner’s Mac, then Windows; keep unsupported capabilities explicit. Verify platform signing/notarization before general installation.
2. **Private directory:** show only profiles and laptops enrolled by the owner. Distinguish browser controllers from installable agents, and show platform, last seen, presence, and missing permissions. A browser on another device is a controller, not a host with OS access.
3. **Attended session:** require the host to opt into each session for this milestone. The host chooses the display, sees a persistent indicator, and has a local Stop. The controller also has Disconnect. Honor OS capture/input rules and refuse to show unsupported controls. Unattended control, hidden access, universal input, and shell execution are not part of this milestone.
4. **Prove it on two machines:** confirm both devices see only the same private directory; first verify view-only, then supported pointer and keyboard input on a harmless test screen. Test permission denial, disconnect from each end, browser closure and revocation. Verify the UI does not claim a session is live before there is a stream. Repeat over a second network with the configured relay. No OS security prompt or lock-screen automation.
5. **Release gate:** record actual installer versions, operating system and real run results. Don’t turn on access or connect to a real user device from automated tests. No deployment or live enrollment in a review branch.

## P3: reviewed actions, visual polish and operational reliability

- Define a small typed action registry. At first, “do something” means allowlisted actions. A model may propose an action, not grant itself permissions. Show target, expected result and irreversible effects before external changes; tie confirmation to that exact action and record the result.
- Introduce action receipts, cancel/retry controls and an activity history. Keep automation jobs separate from the web process and implement stop/expiry before increasing authority.
- Make the Home view a focused console: one input, relevant context, a clear activity state and a short list of useful actions. Retain purpose-built secondary views. Test desktop and phone screen widths and measure the startup bundle and renderer responsiveness before adding effects.

## Implementation record

- The website Command Center is available from the composer or by typing `/reminders` or `/briefing`. `/devices` opens the existing private Devices screen without starting a connection.
- Reminders persist in the same browser. Traffic reports are held only until reload; the briefing can be read aloud with browser speech. The traffic import accepts the aggregate fields documented below.
- Not claimed here: live Admission Pitara feed, background alert delivery, synced reminders, signed installers, or verified remote desktop sessions.


### Aggregate traffic import example

This is sample data, not real Admission Pitara analytics. Use an actual aggregate export with equivalent field names and its correct time window. All times must include an offset or UTC marker. If present, `comparisonCount` must measure the same metric over an equivalent comparison period.

```json
{
  "site": "admissionpitara.com",
  "source": "Example analytics export",
  "metric": "unique_visitors",
  "windowStart": "2026-12-04T00:00:00+05:30",
  "windowEnd": "2026-12-04T08:00:00+05:30",
  "observedAt": "2026-12-04T08:05:00+05:30",
  "count": 120,
  "comparisonCount": 100
}
```

`metric` can also be `sessions`. The briefing labels imported reports more than two hours old as stale. No request is sent to Admission Pitara or the ADVIS API during import.

### Verification of the web milestone

- Production build and all 37 automated tests passed. Chromium verified reminder creation and reload persistence, aggregate traffic import and comparison, and the handoff to Devices at a mobile viewport. The test traffic snapshot was synthetic. No desktop device was enrolled or controlled, and no existing API route was changed.

## Desktop readiness increment

- The selected device now shows a preflight result for desktop agent, browser-only sharing, missing host setup, stale directory, offline device, or existing session. The browser does not grant laptop permissions or mark a session live without a stream.
- Valid empty directory and command lists no longer look like malformed responses. The preflight does not change enrollment, OS capture, input capabilities, or the server’s authorization rules.
- The supported installer and the attended session still need a real Mac and a second controller. No live session was initiated during this change.
- The broader [100-feature backlog](./100-JARVIS-FEATURES.md) ranks the voice, traffic briefing, device, memory, and approval milestones.
