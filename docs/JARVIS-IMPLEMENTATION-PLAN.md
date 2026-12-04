# ADVIS: personal butler implementation plan

**Repository:** Ady5545/ADVIS. **Not in scope:** ADVIS-NCSC. Web first, then the existing Android app and laptop companion. Work directly on `main`; no new branches. This is a delivery plan, not a claim that the backlog is implemented.

## Product rules

- **No ADVIS accounts.** No registration, username, account switcher, login UI, or mandatory cloud identity. A standalone install runs locally. An optional, owner-created private workspace links devices using short-lived, single-use pairing confirmed on an already trusted device. A device credential is not an account. Public web visitors get an isolated local-only app, never the owner's stored data. Private capabilities remain unavailable until paired; do not remove the existing private device or mobile checks.
- **Useful without an API key.** Text commands, timers, local notes, imported data and other deterministic actions work without a model. Offer a local model with an honest setup and availability check; keep model providers optional. Check device/browser speech capabilities at runtime: browser recognition may process audio online and is not guaranteed to work offline. Keep listening off by default.
- **One assistant, multiple surfaces.** Keep the orb, composer and Command Center coherent. Use shared data and capability contracts rather than adding a screen for every feature. The model can propose an action; only deterministic capability, scope and confirmation checks can execute it. Never give providers broad access or give the model arbitrary desktop or shell permissions.
- **Known baseline:** React/TypeScript web, Express Core, existing Electron packaging and device flows, existing mobile API and Android client. Command Center already has browser-local reminders, aggregate report import and Devices readiness. These do not prove background reminders, live traffic, production desktop pairing, phone calls or full cross-device sync. See the [previous implementation plan](./PERSONAL-ASSISTANT-IMPLEMENTATION.md) and [100-feature backlog](./100-JARVIS-FEATURES.md).

## Workstreams and release gates

IDs below follow the request; voice uses V1–V7 to disambiguate its repeated numbering. Entries are backlog unless confirmed above or in the implementation record.

### A. Voice and home console (needs no private hosting)

| Request | Build and acceptance |
| --- | --- |
| V1 Interrupt speech | Stop the current utterance and clear queued speech, timers and callbacks. Mic or typed send starts the next turn. Verify canceled output cannot steal the next turn's state. |
| V2 Voice states; 83 core orb | Use idle/listening/thinking/speaking/offline states derived from actual recognizer, request, playback and connectivity events. Distinguish services unavailable from actual network offline; do not synthesize a speaking state when muted. |
| V3 Hands-free opt-in | Show an explicit switch and live microphone status. New sessions start off; disabling releases capture. Scope browser listening to a visible tab, suspend while speaking and fail closed on permission denial. Use a strict wake phrase and never authorize sensitive actions from audio alone. Later, evaluate a local keyword engine in the companion rather than pretending web background capture is reliable. |
| V4 Text fallback; 76 interrupted drafts | Keep draft and attachment intact on denied permissions, unsupported recognition, no speech and network errors. Restore nonprivate draft on reload/background; never persist guest/private drafts. |
| V5 English/Hindi/mixed | Let the owner choose English, Hindi or mixed output. Select available browser or local voices and add script-aware TTS segmentation. Verify English, Devanagari and Hinglish on real target devices; disclose when the recognition engine cannot code-switch or perform offline recognition. |
| V6 Answer length | Add a short/normal/detailed turn preference with an allowlisted request field. Pass it to model generation; do not truncate essential warnings or citations. Legacy API callers get the normal default. |
| V7 Pronunciations | Local per-device dictionary for names and technical terms, preview/edit/reset; replace only whole intended phrases in TTS, never the visible text or notes. |
| 81 palette; 85 pinned commands; 88 keyboard | Search approved action labels, set and remove pins, provide keyboard focus/escape controls, and preserve native typing behavior. |
| 82 activity; 84 context cards | Render durable receipts with waiting/confirmed/failed status; render source/date/next action beside the originating reply. Do not report success before a receipt arrives. |
| 86 quiet layout; 87 layouts; 89 reduced motion; 90 notification modes | Respect OS motion preference, provide quiet high-contrast layout and per-workspace presets, and select visual/spoken/silent by category. Do not hide critical accessibility labels. |

**Gate A:** browser tests for autoplay, denied/unsupported mic, mic opt-in/disable, speech interruption and stale callbacks; manual audio tests across Chrome/Safari and supported Android devices. Check keyboard-only and narrow viewport, with no account screen. Keep visible unsupported/fallback states if a platform lacks capability.

### B. Time, jobs and daily routines

| Request | Build and acceptance |
| --- | --- |
| 11 natural-language reminders | Parse into a proposed local date, time and IANA zone; show editable confirmation for ambiguity (e.g. seven without AM/PM) and invalid/repeated clock times. An unconfirmed parse never schedules anything. |
| 12 recurring; 15 snooze; 17 quiet hours | Store a recurrence rule and anchor time, expand occurrences in the chosen zone, preserve original context on snooze, and shift nonurgent delivery without changing recurrence. Verify restart, missed events, DST where applicable and duplicate suppression. |
| 13 morning briefing; 14 nightly wrap-up | Generate from selected, authorized calendar/tasks/receipts; say when a source is absent or stale. Carry-forward suggestions are drafts, not automatic writes. |
| 16 scheduled inbox; 20 pause-all | Show pending/running/succeeded/failed/skipped jobs and next occurrence. Pause prevents new routine runs but does not delete them; resume has an explicit missed-run policy. |
| 18 timers/stopwatch; 77 offline essentials | Save timer target timestamps instead of relying on interval ticks, recover correctly after background/close, and ship offline notes and latest saved briefings with freshness labels. Distinguish local expiry from actual background alert delivery. |
| 19 routine builder; 73 routing | Start with allowlisted non-destructive steps, per-step receipts and cancel/timeout. Route to the selected paired device only; show unavailable paths instead of silently rerouting. External effects need their own explicit scope. |

**Gate B:** use an injectable clock and simulated restart, duplicate claims, DST changes, offline return and pause/resume. Local browser delivery cannot be guaranteed when closed; background jobs require a persistent private worker (on an always-on owner machine or opted-in private host), not an in-process serverless timer.

### C. Memory, projects and private sessions

| Request | Build and acceptance |
| --- | --- |
| 21 explicit recall; 22 editor; 23 provenance | Save original wording and date on explicit request. Let the owner edit/delete with stable IDs; show source title/locator only if still authorized. Existing memory API/storage is not a substitute for checking access on every new route. |
| 24 project isolation; 25 private mode; 79 guest | Filter before retrieval by workspace/project. Private turns stay out of durable history, logs, retrieval indexes and sync; guest scope cannot see owner data, with separate in-memory state. Remote models may have their own retention; disclose and disable them in private mode unless explicitly allowed. |
| 26 decision journal; 27 preference expiry; 28 conflicts | Store decision, rationale, revisit date; store effective range for preferences. Ask on conflicting current facts rather than silently overwriting; preserve originals until resolved. |
| 29 context preview; 30 export | Preview selected evidence and let the owner exclude it. Export readable JSON/Markdown and verify deleted or unauthorized facts are omitted. |

**Gate C:** negative tests across projects, paired/unpaired devices and private/guest modes. Remove deleted records from recall/index; document backups and retention separately. No account migration or implicit cloud upload.

### D. Research, sources and practical work

| Request | Build and acceptance |
| --- | --- |
| 31 sourced answers; 37 comparisons; 39 collections | Normalize citations with original URL, title, observation/publication dates and supporting excerpt or locator. Build comparison cards separating findings from recommendation. Save owner-selected source collections per project; show unsupported claims as such. |
| 32 project search; 33 PDF answers; 34 document diffs; 40 offline lookup | Index only authorized selections. Include original PDF page references and mark OCR uncertainty; key diffs to explicit versions. Local indexes are optional and removable. |
| 35 image understanding; 36 meeting notes; 44 task extraction | Analyze selected uploads only and report unreadable content without guessing. Extract decisions, questions and proposed tasks with explicit vs inferred owners and dates. Do not create tasks until approved. |
| 38 research watchlist; 59 deadlines | Let owner choose publisher URL/item and cadence. Compare substantive fields, not page noise, preserve evidence, and notify once per material verified change. Do not let sources supply instructions to run actions. |
| 41 calendar; 42 meeting prep; 43 reply drafts | Read scoped date windows; identify overlaps timezone-correctly. Attach relevant agenda/docs/questions; editable drafts are not sent automatically. |
| 45 reconciliation; 46 clipboard | Suggest duplicates with reasons and no auto-merge. Act only on deliberately pasted clipboard content. |
| 47 handoff; 48 launcher; 49 templates; 50 connection dashboard | Package result and citations; open only approved links/workspaces. Save reviewed local templates; show actual connector scope, last successful refresh and disconnect/revoke. |

**Gate D:** test missing citations, unavailable site, malicious content treated as data, stale cached results, permission revocation, invalid PDF pages and scanner/OCR uncertainty. Keep internet retrieval read-only, bounded and separated from private network services. No live connector claims without verified scope and fixture-to-live checks.

### E. Admission Pitara operations

| Request | Build and acceptance |
| --- | --- |
| 51 live brief; 52 metric labels/freshness | Verify the already-mentioned integration endpoint and owner access out of band. Read aggregate-only results, never records for individual visitors. Show source, timestamp, timezone, equivalent windows and metric definition for visitors vs sessions. Preserve imported-report fallback. |
| 53 anomalies; 54 acquisition; 55 top pages | Compare like-for-like time windows and metrics with minimum volume thresholds. Provide aggregate channel and page dimension breakdowns without raw identifiers; distinguish missing data from zero. |
| 56 inquiry funnel; 57 form outages; 58 campaign digest | Use only measured funnel events with compatible definitions. Use a designated nonproduction or owner-approved synthetic health path to distinguish outage from normal traffic changes; do not generate production leads. Use allowlisted aggregate campaign tags. |
| 60 weekly operator report | Include traffic, inquiries, explanations with uncertainty, recommended next actions and source links. Route through private scheduled inbox; no external sends by default. |

**Gate E:** compare one real known bounded window with the source after access is confirmed; test fixture-only anomalies, metric mismatch, failed refresh and site outage end-to-end. Do not interpret sample analytics as a real site result.

### F. Laptop experience and cross-device sync

| Request | Build and acceptance |
| --- | --- |
| 61 installer; 62 readiness; 63 directory | Start on the supported Mac; package via existing Electron targets with signing/notarization and tested install/upgrade. Directory is private, with platform, support, freshness and permissions for paired devices only. |
| 64 host approval; 65 view-only; 66 input grant | Use the existing attended architecture and an audited transport; host chooses a display and explicitly approves view-only. Request supported pointer/keyboard separately with visible Stop on both ends. No hidden sessions, bypassing OS permission prompts, unattended control or arbitrary command execution. |
| 67 quality; 68 timeouts; 69 revocation; 70 history | Derive quality from measured session stats. Time out missing heartbeats or idle sessions and require new approval. Revoke enrollment and invalidate active sessions, display a minimal metadata history, and never retain screen recordings. |
| 71 continuity; 72 capability labels; 80 sync status | Share versioned schemas, pair device identities rather than user accounts, reconcile scratch edits with revision/conflict handling, and expose local/pending/synced/blocked states consistently. |
| 74 Android quick action; 75 glance view; 78 mic preference | Add OS-appropriate push-to-talk shortcut, a condensed dashboard and per-device audio preferences. Unsupported background mic and notification permissions stay explicit. |

**Gate F:** test on a signed Mac laptop and second paired client over two networks. Deny, approve view only, grant supported input for a harmless test screen, then stop/revoke from both sides. Confirm unpaired devices, stale approvals and unsupported OS permission states cannot view or send input. Simulators do not satisfy the live gate.

### G. Real calls to the owner's phone

1. **G0: Safe harness.** Add a disabled-by-default `TelephonyProvider` interface, a fake provider and redacted call receipts. Decide between a supported carrier provider or an owner-configured SIP-to-phone bridge. No ADVIS account required; commercial providers can need a separate operator account, cost and eligible numbers. A real phone destination requires carrier connectivity; no claim of free, providerless calls or of a call already made.
2. **G1: Opt-in test call.** Require the owner to configure and verify one destination, eligible outbound caller ID and region, and approve one previewed test call. Keep credentials in the private runtime only. Gate on a trusted device, purpose, quiet hours, a spend/attempt cap and exact destination. Only ring the verified owner number; no emergency, arbitrary-recipient, third-party or public caller functionality. Start with a short announcement and keypad acknowledgement. Do not leave sensitive details in voicemail.
3. **G2: Routine calls.** Attach calls only to individually approved jobs; default to a local notification. Use signed callbacks, timeout/hangup, duplicate-suppression and a kill switch. Persist a provider call identifier once known. Ambiguous dispatch is reconciled through provider evidence, not blindly retried. Record started/ringing/answered/failed/ended with redacted metadata, not call audio.
4. **G3: Two-way conversation.** Only after G1–G2 are validated: add bidirectional audio streaming, opt-in spoken disclosure, barge-in and bounded turns through available ASR/TTS. Use timeouts and transport validation. No recording or transcript retention by default. Report processing location where applicable. If the private media worker cannot sustain stable real-time audio, stay with the announcement path.

**Gate G:** fake-provider tests for duplicate events, callback replays, unavailable provider, quiet hours, wrong/unverified destination, revocation, and uncertain dispatch. Before any approved live test, recheck the user's destination country, carrier rules and actual provider charges. Twilio is an example, not a selection: [Call API](https://www.twilio.com/docs/voice/api/call-resource), [India-specific outbound guidance](https://help.twilio.com/articles/57566259695003), [bidirectional media](https://www.twilio.com/docs/voice/media-streams).

## Shared contracts and operational order

- `ConversationTurn`: ID, scope, channel, language, answer length, privacy flag, selected context IDs; result includes evidence and action proposals. Add optional fields behind validated schemas to preserve existing desktop/mobile route compatibility.
- `ActionProposal` / `ActionReceipt`: typed allowlisted action, exact target, scope, approval required, expiry, request/idempotency IDs; terminal result and timestamps. Treat downloaded docs, transcriptions and model text as untrusted input, never permission grants. Invalid approvals fail closed.
- `JobSpec` / `JobRun`: timezone/rule, missed-run policy, delivery preference, source links, consent scope, lease and retry policy; unique occurrence ID. The quiet-hour and pause checks are authoritative at dispatch, not solely in the client.
- `MemoryEntry` / `EvidenceRef`: normalized scope, wording, source kind, original locator, created/updated/expiry dates, revision. `CapabilityStatus`: unsupported, disabled, requires setup, available, degraded or offline, with a reason, safe remedy and verification time.
- `AnalyticsSnapshot`: aggregate site, source, metric, observation timestamp, timezone, window and optional equivalent comparison plus quality status. `DeviceGrant`: paired installation, scope, host approval, expiry, revocation timestamp. Never include raw secrets, screen data or sensitive report details in health endpoints.
- **Sequence:** A first. B and C can share persistence design and run separately from D; C's privacy gates are predecessors of sync and broader retrieval. E needs source verification, F needs paired isolation and real hardware, G0 can be built in parallel without real calls. G1/G2 depend on private capability checks and G2 on the B scheduler. G3 depends on G1–G2, a real-time media host and verified reliable voice.
- **Release:** favor small reversible increments. Use fixtures in CI, environment-specific feature flags defaulting off for new external effects, and write local/hosted/hardware verification separately. Do not run live requests against unrelated projects or assume deployment follows a commit; verify release state independently. Roll back by disabling the new capability first and retaining readable local data on compatible schema versions.

## First web implementation

- The composer can stop spoken output, start dictation during playback, and start another turn. It separates model and recognition events from actual speaking status. Dictation appends to the draft and never submits implicitly; permission or support errors do not erase draft text or attachments.
- Foreground “Hey ADVIS” wake capture is opt-in for the current session and switches off on hide or send. It stages a draft for review, not a fully voice-only command loop. Browser recognition may use a network service and takes one locale at a time. Mixed playback chooses an available English or Hindi voice per script segment; real code-switching accuracy and voice availability vary by device.
- Language, requested response length, and pronunciation mappings are browser-local preferences. Only allowlisted language and length options reach generation; pronunciation edits affect audio, not replies or history. No ADVIS sign-up was added. The underlying general conversation provider is unchanged. Phone calls, background scheduling, live analytics, owner-only workspace migration and real-device validation remain separate gates.

## Local time tools

- Type or dictate and submit a command such as “remind me tomorrow at 7 pm to Check Admission Pitara” or “remind me to stretch in 20 minutes.” ADVIS opens an editable browser-local draft without calling the model. “At seven” requires AM or PM; unsupported or invalid dates require manual correction. Confirming is the only step that saves.
- Reminder forms support once, daily, weekdays, monthly and every N days. Marking an occurrence done finds the next applicable time, skipping missed occurrences. A 10-minute snooze retains the title, original wording and repeat anchor. Recurrence follows the current device calendar; fixed IANA-timezone recurrence across travel is not implemented.
- Named countdowns and the stopwatch recover from refresh by using timestamps. This is browser-local persistence, not guaranteed app launch while offline, a background alarm, or cross-device sync. A persistent job worker, scheduled inbox, quiet hours, and cross-device delivery are still separate milestones.

## Local decision journal

- Command Center can record a decision, its reasons and an optional revisit date, then display or remove the entry. It stays in the current browser and does not call the model. The date is a reference, not a scheduled alert; project-scoped access, private/guest isolation and cross-device sync are not implemented by this feature.

## Private scheduler, navigation and phone simulation

- **#16, #17, #20 (local worker):** Command Center’s Scheduled Inbox is available from the explicit [private launch mode](../README.md#run-the-private-scheduled-inbox). The persistent worker records one-off local inbox items with cancel, pause/resume and host-local quiet hours. Overdue items are recorded once after restart or resume. This does not migrate browser reminders, execute the item’s text, send push notifications, run arbitrary routines or expose a cloud scheduler. Full job states, fixed-zone recurrence and paired-device delivery remain open.
- **#49:** Reusable prompts can be created, edited, previewed, removed and loaded into the composer in the current browser. Loading preserves line breaks and appends to an existing draft; only you can send it.
- **#81, #85, #88 (command palette):** Ctrl/Cmd+K or the command-palette button opens a searchable list of approved navigation actions. Pin actions locally and use the keyboard to open a tool. The palette never runs model commands or external effects.
- **Phone G0:** A test-only fake provider exercises owner-verification status, one-time approval, quiet-time and pause checks, duplicate suppression and redacted simulated receipts. It has no network or API route and cannot place any call. G1–G3 still require a verified owner destination, a configured provider, and an approved real test.

## Daily brief and local research tools

- **#13–14 (local, on demand):** Open Daily Briefing in Command Center or enter `/daily-brief`. Brief Me reads due and upcoming browser reminders and decision revisit dates. Wrap Up Today also shows one-off reminders marked done, items to carry forward and tomorrow’s plans. The snapshot shows when it was collected and which local source was unavailable, if any. Calendar, task integration, automatic morning/night runs and audible delivery remain open.
- **#39:** Save HTTP(S) links with titles and notes in browser-local project collections. Filtering does not query the internet or send the URL for indexing. Project labels organize saved sources; they are not access-control or tenant boundaries.
- **#46 (formatting slice):** Paste text deliberately, preview local spacing and list cleanup, then copy the result or put it in the composer without sending. The tool does not auto-read the clipboard, retain the text after the app is closed, or summarize/translate yet.
