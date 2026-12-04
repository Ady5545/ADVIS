# ADVIS: personal butler implementation plan

**Repository:** Ady5545/ADVIS. **Not in scope:** ADVIS-NCSC. Web first, then the existing Android app and laptop companion. Work directly on `main`; no new branches. This is a delivery plan, not a claim that the backlog is implemented.

## Product rules

- **No ADVIS accounts.** No registration, username, account switcher, login UI, or mandatory cloud identity. A standalone install runs locally. An optional, owner-created private workspace links devices using short-lived, single-use pairing confirmed on an already trusted device. A device credential is not an account. Public web visitors get an isolated local-only app, never the owner's stored data. Private capabilities remain unavailable until paired; do not remove the existing private device or mobile checks.
- **Useful without an API key.** Text commands, timers, local notes, imported data and other deterministic actions work without a model. Offer a local model with an honest setup and availability check; keep model providers optional. Check device/browser speech capabilities at runtime: browser recognition may process audio online and is not guaranteed to work offline. Keep listening off by default.
- **One assistant, multiple surfaces.** Keep the orb, composer and Command Center coherent. Use shared data and capability contracts rather than adding a screen for every feature. The model can propose an action; only deterministic capability, scope and confirmation checks can execute it. Never give providers broad access or give the model arbitrary desktop or shell permissions.
- **Known baseline:** React/TypeScript web, Express Core, existing Electron packaging and device flows, existing mobile API and Android client. Command Center already has browser-local reminders, aggregate report import and Devices readiness. These do not prove background reminders, live traffic, production desktop pairing, phone calls or full cross-device sync. See the [previous implementation plan](./PERSONAL-ASSISTANT-IMPLEMENTATION.md) and [100-feature backlog](./100-JARVIS-FEATURES.md).

## Equal implementation batches

The plan is split into **7 batches of 13 items**: all **87 requested features** plus the **4 phone milestones**. Every item appears once. Batch size is equal by item count, not by engineering time; a real-device or telecom validation can take longer than a local UI change. Existing work counts toward its assigned batch and does not get redone.

**Built** means the listed scope works, not that a local feature is deployed or synced. **Partial** means there is a working or existing slice but the listed completion work remains. **Planned** means the full feature has not been verified; an existing scaffold is not a delivered feature. Use the gates below in sequence for shared dependencies. Independent items can be prepared early, but a live integration never skips its privacy, consent, or real-device gate. After this split, pick up Batch 1’s unfinished work and continue using the same 13-item ledger.

### Batch 1: Voice, composer and accessibility

| Item | Feature | Status | Current scope or next check |
| --- | --- | --- | --- |
| V1 | Interrupt speech | Partial | Stop button, Escape and dictation interrupt browser speech, including model narration. Chromium event fixtures pass; real audio still needs checking. |
| V2 | Voice states | Partial | States use microphone, speech and network events, with text fallback. Browser event tests pass; verify device audio. |
| V3 | Opt-in wake word | Partial | Opt-in foreground wake capture stages a reviewable draft and releases the mic on visibility loss; no automatic send. |
| V4 | Text fallback | Built | Denied or unsupported mic preserves the browser draft and attachment. |
| V5 | English, Hindi and mixed voice | Partial | Script-aware English/Hindi playback; separate input locale. Code-switch recognition depends on the browser; verify real voices. |
| V6 | Answer length | Partial | Short, normal and detailed are exercised through the generation adapter with a fake model. Verify live model results when configured. |
| V7 | Pronunciation settings | Partial | Browser-local aliases have a preview; browser voice events were tested, not actual pronunciations. |
| 81 | Command palette | Built | Searchable navigation-only web palette. |
| 83 | Core orb feedback | Built | Uses real conversation states and native synthesis events; the simulated waveform is gone. |
| 85 | Pinned commands | Built | Pins persist in the browser palette. |
| 86 | Quiet layout | Built | Persistent high-contrast console removes ambient visuals and keeps practical controls. |
| 88 | Keyboard-first controls | Partial | Composer, palette, speech stop and existing spatial shortcuts are keyboard-accessible; verify deeper tools on target devices. |
| 89 | Reduced motion | Built | System preference applies live; quiet mode also reduces motion. Ambient visuals become static, user-selected demos remain available. |

**Exit gate:** A new voice and text turn works in supported browsers with no account, real microphone/playback confirmation, and keyboard/reduced-motion checks; unsupported behavior stays labeled.

### Batch 2: Accountless workspace, memory and local continuity

| Item | Feature | Status | Current scope or next check |
| --- | --- | --- | --- |
| 18 | Timers and stopwatch | Built | Named countdowns and stopwatch recover from browser refresh. |
| 21 | Explicit recall | Built | Explicit “Remember that…” drafts preserve wording and offer project confirmation. |
| 22 | Memory editor | Built | Edit and delete facts in the owner-gated browser editor. |
| 23 | Memory provenance | Partial | Preserves original wording, timestamp and a user-supplied source label; automatic file/conversation provenance remains. |
| 24 | Project-scoped context | Partial | Exact project filtering in the local memory editor and local owner model context; hosted paired sync remains open. |
| 25 | Private conversation mode | Partial | Private scratchpad is temporary with no model, history writes, or sync; full private AI conversation is not implemented. |
| 26 | Decision journal | Built | Record decision, reason and revisit date locally. |
| 27 | Preference expiry | Partial | Dated local preferences are excluded after expiry; reusable session-only AI preferences remain. |
| 28 | Conflicting memories | Built | Conflicting local entries are shown and excluded from the preview until resolved. |
| 29 | Context preview | Partial | Pick and exclude local memories in a preview; it is not sent to the model. |
| 30 | Memory export | Built | Readable export of the selected project’s browser-local memories. |
| 79 | Shared-device guest mode | Partial | Isolated scratchpad does not load storage or owner tools; lending-device security still needs browser/OS separation. |
| 87 | Saved workspace layouts | Built | Save or reset panel choices by active workspace in the paired browser. |

**Exit gate:** Finish the owner-only workspace foundation and device-pairing boundary without a login screen. Verify public visitors, guests, private turns and different projects cannot retrieve one another’s data.

### Batch 3: Reminders, routines and calendar

| Item | Feature | Status | Current scope or next check |
| --- | --- | --- | --- |
| 11 | Natural-language reminders | Partial | Editable local drafts cover today/tomorrow, explicit dates, and relative requests in either word order. Ambiguous times still need confirmation. |
| 12 | Recurring reminders | Partial | Private inbox supports fixed-zone daily, weekday, monthly and interval recurrence. Existing browser reminders remain separate and use device time. |
| 13 | Morning briefing | Partial | On-demand and routine-receipt briefings include local reminders, decision revisits and imported appointments. No task provider or automatic delivery. |
| 14 | Nightly wrap-up | Partial | A scheduled receipt can queue the wrap-up. Open it to see completed, carry-forward and tomorrow items; no automatic external delivery. |
| 15 | Snooze with context | Partial | Browser snooze preserves wording and recurrence. Inbox snooze creates one delayed copy with the same routine steps and leaves the original cadence intact. |
| 16 | Scheduled inbox | Partial | One-offs and recurring jobs have durable queued, recorded and cancelled states; external execution and its receipts remain open. |
| 17 | Quiet hours | Partial | New quiet hours retain the named time zone and hold private inbox receipts; no notification channel yet. |
| 19 | Routine builder | Partial | Queue ordered, allowlisted briefing and timeline steps in the private inbox. Steps run on click, not autonomously. |
| 20 | Pause-all switch | Partial | One switch pauses both inbox jobs and scheduled routine receipts. Browser timers are unaffected. |
| 41 | Calendar preview | Partial | Owner-tab .ics snapshot with today’s appointments and overlaps. Live provider is not connected. |
| 50 | Connection dashboard | Partial | Calendar shows its import time, read-only scope and removal control. Multi-provider sync and permissions UI are not implemented. |
| 77 | Offline essentials | Partial | Local tools and explicitly saved briefs work offline after open. No cold-start offline installation or sync. |
| 82 | Activity timeline | Partial | Scheduled Inbox shows upcoming items, timestamps and receipts. A cross-feature timeline remains open. |

**Exit gate:** Use the accountless workspace boundary from Batch 2; verify recurrence, quiet hours, restart and duplicate suppression. Connect calendar only with authorized access and scope. Do not report an in-app receipt as a sent notification.

### Batch 4: Research, source evidence and meeting prep

| Item | Feature | Status | Current scope or next check |
| --- | --- | --- | --- |
| 31 | Source-backed answers | Partial | Research Desk retrieves and links public Wikipedia evidence without a key; source-backed synthesis is not implemented. |
| 32 | Project search | Partial | Paired owner search covers active, non-conflicting browser-local memory in the selected project only; files and conversation indexing remain planned. |
| 33 | PDF question answering | Planned | Return page references and uncertainty where needed. |
| 34 | Document diffs | Planned | Compare explicitly selected versions. |
| 35 | Image understanding | Partial | Existing model upload path is not verified end to end for this feature. |
| 36 | Meeting-note synthesis | Planned | Extract decisions, open questions and action items. |
| 37 | Comparisons | Planned | Show decision criteria, tradeoffs and evidence-backed recommendations. |
| 38 | Research watchlist | Planned | Notify on substantive verified changes only. |
| 39 | Saved source collections | Built | Browser-local project labels, links and notes, with no automatic fetching. |
| 40 | Offline file lookup | Planned | Use an explicitly authorized offline index. |
| 42 | Meeting prep | Planned | Use the authorized calendar from Batch 3 and evidence from this batch. |
| 44 | Task extraction | Planned | Draft proposed tasks without writing or sending them. |
| 84 | Context cards | Planned | Show dates, sources and next actions beside replies. |

**Exit gate:** Use authorized project data and show provenance and failures. Start with fixtures and locally selected files; do not give sources permission to initiate actions.

### Batch 5: Admission Pitara operations and reporting

| Item | Feature | Status | Current scope or next check |
| --- | --- | --- | --- |
| 45 | Task reconciliation | Planned | Flag duplicate task candidates; do not auto-merge. |
| 47 | File handoff | Planned | Package results and the permitted supporting sources. |
| 51 | Live traffic brief | Partial | Imported reports work; verified live integration is still required. |
| 52 | Freshness and metric labels | Partial | Imports show source, observation time and visitors vs sessions; verify live metadata. |
| 53 | Traffic anomalies | Planned | Compare equivalent windows with data-volume thresholds. |
| 54 | Acquisition breakdown | Planned | Read aggregate acquisition sources from verified inputs. |
| 55 | Top-page brief | Planned | Compare aggregate page performance. |
| 56 | Inquiry funnel | Planned | Report only measured aggregate funnel stages. |
| 57 | Form outage alert | Planned | Verify outages through an approved health path, not by generating leads. |
| 58 | Campaign digest | Planned | Use approved campaign tags and measured inquiry outcomes. |
| 59 | Admissions deadline watch | Planned | Track named authoritative sources and material changes. |
| 60 | Weekly operator report | Planned | Report verified metrics and next actions through the private inbox. |
| 90 | Accessible notifications | Planned | Offer visual, spoken or silent delivery per category. |

**Exit gate:** Verify a known live analytics window and metric definition using read-only aggregate access. Fixture or imported data never counts as live verification. No production test leads.

### Batch 6: Desktop, attended sessions and continuity

| Item | Feature | Status | Current scope or next check |
| --- | --- | --- | --- |
| 61 | Signed laptop installer | Partial | Packaging exists; signed install and upgrade are not verified. |
| 62 | Device readiness check | Partial | The roster distinguishes current, online, offline, and unsupported hosts; verify on real devices. |
| 63 | Private device list | Partial | Private enrolled roster includes offline devices and future owner-only revocation history; verify live. |
| 64 | Host-approved session | Partial | Implemented approval and explicit display selection in the browser and companion; real hardware verification remains. |
| 65 | Visible view-only mode | Partial | View-only receiver, on-screen host state, and Stop are implemented; real screen capture and cross-network media remain unverified. |
| 66 | Separate control grant | Planned | Native keyboard/pointer control is not supported by this view-only release. |
| 67 | Connection quality indicator | Planned | Use measured session quality. |
| 68 | Session timeout | Planned | Require fresh approval after idle or disconnect. |
| 69 | Device revocation | Planned | Invalidate the device and outstanding sessions. |
| 70 | Session history | Planned | Save minimal session metadata without video. |
| 71 | Continue on another device | Planned | Reconcile conversation state across owner-paired devices. |
| 72 | Consistent capability labels | Planned | Use the same availability and action states on every client. |
| 80 | Device sync status | Planned | Distinguish local-only, queued, synced and blocked. |

**Exit gate:** Requires Batch 2 private pairing and a signed supported laptop plus a second paired client. Test denial, view only, separate input approval, Stop, timeouts and revocation on real hardware. No unattended control.

### Batch 7: Mobile workbench and phone calling

| Item | Feature | Status | Current scope or next check |
| --- | --- | --- | --- |
| 43 | Reply drafts | Planned | Draft messages for review without sending. |
| 46 | Clipboard utility | Partial | User-pasted text formatting works; summarize and translate remain. |
| 48 | Workspace launcher | Planned | Open only owner-selected documents and pages. |
| 49 | Reusable templates | Built | Saved web templates load into a draft without sending. |
| 73 | Device-aware routing | Planned | Deliver only to selected paired devices with explicit fallback. |
| 74 | Android quick action | Planned | Add and test a supported platform shortcut. |
| 75 | Small-screen glance view | Planned | Show the briefing headline, task and next reminder. |
| 76 | Resume interrupted drafts | Partial | Draft is preserved during active browser use and mic errors; durable recovery remains. |
| 78 | Per-device microphone preference | Planned | Set and verify distinct microphone choices on each supported device. |
| G0 | Phone simulation | Built | Offline test harness only. Cannot dial or contact anyone. |
| G1 | Approved owner test call | Planned | Configure one verified destination and test a short announcement after approval. |
| G2 | Opt-in routine calls | Planned | Use approved jobs, quiet hours and duplicate suppression. |
| G3 | Two-way phone conversation | Planned | Validate interactive audio, interruption, and consent on the chosen transport. |

**Exit gate:** Finish device routing using verified Batch 6 pairing. After local G0, obtain a configured telecom or SIP connection and an approved, verified owner destination before G1; G2 follows G1 and the scheduler, and G3 follows a stable G2.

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
- **Sequence:** Use the [equal implementation batches](#equal-implementation-batches) as the execution order. The lettered workstreams describe technical acceptance, not additional batches. Private workspace isolation precedes sync and wider retrieval; Admission Pitara needs verified sources; laptop sessions need real hardware. Phone G0 can run in simulation, while G1–G3 retain the live approval, scheduler, and media gates.
- **Release:** favor small reversible increments. Use fixtures in CI, environment-specific feature flags defaulting off for new external effects, and write local/hosted/hardware verification separately. Do not run live requests against unrelated projects or assume deployment follows a commit; verify release state independently. Roll back by disabling the new capability first and retaining readable local data on compatible schema versions.

## First web implementation

- The composer can stop spoken output, start dictation during playback, and start another turn. It separates model and recognition events from actual speaking status. Dictation appends to the draft and never submits implicitly; permission or support errors do not erase draft text or attachments.
- Foreground “Hey ADVIS” wake capture is opt-in for the current session and switches off on hide or send. It stages a draft for review, not a fully voice-only command loop. Browser recognition may use a network service and takes one locale at a time. Mixed playback chooses an available English or Hindi voice per script segment; real code-switching accuracy and voice availability vary by device.
- Language, requested response length, and pronunciation mappings are browser-local preferences. Only allowlisted language and length options reach generation; pronunciation edits affect audio, not replies or history. No ADVIS sign-up was added. The underlying general conversation provider is unchanged. Phone calls, background scheduling, live analytics, owner-only workspace migration and real-device validation remain separate gates.

## Local time tools

- Type or dictate and submit a command such as “remind me tomorrow at 7 pm to Check Admission Pitara” or “remind me to stretch in 20 minutes.” ADVIS opens an editable browser-local draft without calling the model. “At seven” requires AM or PM; unsupported or invalid dates require manual correction. Confirming is the only step that saves.
- Reminder forms support once, daily, weekdays, monthly and every N days. Marking an occurrence done finds the next applicable time, skipping missed occurrences. A 10-minute snooze retains the title, original wording and repeat anchor. Recurrence follows the current device calendar; fixed IANA-timezone recurrence across travel is not implemented.
- Named countdowns and the stopwatch recover from refresh by using timestamps. This is browser-local persistence, not guaranteed app launch while offline, a background alarm, or cross-device sync. These browser reminders are separate from the newer private worker and its inbox and quiet hours. Cross-device delivery is still pending.

## Local decision journal

- Command Center can record a decision, its reasons and an optional revisit date, then display or remove the entry. It stays in the current browser and does not call the model. The date is a reference, not a scheduled alert; project-scoped access, private/guest isolation and cross-device sync are not implemented by this feature.

## Private scheduler, navigation and phone simulation

- **#16, #17, #20 (original local worker, extended below):** Command Center’s Scheduled Inbox is available from the explicit [private launch mode](../README.md#run-the-private-owner-workspace-and-scheduled-inbox). The persistent worker records one-off local inbox items with cancel, pause/resume and host-local quiet hours. Overdue items are recorded once after restart or resume. This does not migrate browser reminders, execute the item’s text, send push notifications, run arbitrary routines or expose a cloud scheduler. Full job states, fixed-zone recurrence and paired-device delivery remain open.
- **#49:** Reusable prompts can be created, edited, previewed, removed and loaded into the composer in the current browser. Loading preserves line breaks and appends to an existing draft; only you can send it.
- **#81, #85, #88 (command palette):** Ctrl/Cmd+K or the command-palette button opens a searchable list of approved navigation actions. Pin actions locally and use the keyboard to open a tool. The palette never runs model commands or external effects.
- **Phone G0:** A test-only fake provider exercises owner-verification status, one-time approval, quiet-time and pause checks, duplicate suppression and redacted simulated receipts. It has no network or API route and cannot place any call. G1–G3 still require a verified owner destination, a configured provider, and an approved real test.

## Daily brief and local research tools

- **#13–14 (local, on demand):** Open Daily Briefing in Command Center or enter `/daily-brief`. Brief Me reads due and upcoming browser reminders and decision revisit dates. Wrap Up Today also shows one-off reminders marked done, items to carry forward and tomorrow’s plans. The snapshot shows when it was collected and which local source was unavailable, if any. The following Batch 3 update adds imported appointments, optional read-aloud and explicit offline saves. Live task/calendar providers and automatic delivery remain open.
- **#39:** Save HTTP(S) links with titles and notes in browser-local project collections. Filtering does not query the internet or send the URL for indexing. Project labels organize saved sources; they are not access-control or tenant boundaries.
- **#46 (formatting slice):** Paste text deliberately, preview local spacing and list cleanup, then copy the result or put it in the composer without sending. The tool does not auto-read the clipboard, retain the text after the app is closed, or summarize/translate yet.

## Batch 1 verification record

- Quiet Layout is browser-local and keeps Command Center, the composer, and explicitly opened visualizations available. OS reduced-motion changes take effect live. Demo-specific motion can still be deliberately opened.
- Speech interruption works from the stop control, Escape outside dialogs, or starting dictation. Replies are available in full as text without a fake typing or audio animation. Wake mode stays off until explicitly armed and never sends a draft automatically.
- Mixed reply audio chooses English/Hindi speech segments; the recorder uses a separately selectable single browser locale. Preview pronunciation uses the selected reply voices. Voice availability, exact pronunciation and recognition accuracy depend on the actual browser and device.
- Chromium was exercised with simulated microphone and playback events; provider-request checks used a fake model. Physical microphone/audio output and a configured live model remain the final verification gates.

## Batch 2 verification record

- The local ADVIS process issues a short-lived, one-use owner setup link, kept out of HTTP URLs and cleared from the address bar. Owner authorization is limited to the paired local tab. Public browser requests cannot access legacy owner memory, projects, history, browser conversation routes, or the private scheduler. Existing authenticated mobile endpoints are separate.
- The owner browser can save original wording, source labels and dated preferences by project, inspect or resolve conflicts, build a selective preview and export the selected project. The new browser editor does not inject its records into chat. The legacy local model path uses only the selected project's legacy memory and conversation scope and no longer infers durable facts from owner turns. Indirect device prompt relay cannot inherit the owner tab's authority.
- Private and Guest open a temporary scratchpad that does not mount the owner app or call the model, memory, or device APIs. It is not a full private AI conversation or a replacement for a separate browser profile on a shared device. Remote owner pairing and cross-device memory sync remain open. No production data or real paired laptop was used in verification.

The added Devices work follows [Devices and attended screen sharing](./ATTENDED-DEVICE-SESSIONS.md). It does not complete the rest of Batch 6.

## Jarvis Guide: hands-on walkthroughs

Open **Jarvis Guide** in Command Center, use its command-palette entry, or type `/guide`, `/guide reminder`, `/guide timer`, `/guide sources`, or `/guide devices`. It has four local starter walkthroughs for reminders, timers, source collections, and finding the trusted device list.

**Show me** scrolls and points to the registered control inside ADVIS. You still enter the information and press the actual action button. Next and Finish advance the walkthrough, not the action. The tray shows the current step, the next step, and queued walkthroughs. Where browser speech is available, Read step narrates the current instructions only when pressed. Pause hides the pointer; Stop or Escape clears the queue. Closing Command Center also clears the guide. No model, screen-sharing permission, history access, or credentials are needed.

This release does not capture your screen, guide you through other apps, operate the mouse, or auto-send anything. The external desktop and real phone pathways in the roadmap remain separate.


## Batch 3: Local operations

1. Build ADVIS, run `npm run start:private`, and open the one-time URL printed by the process. There is no ADVIS account or model key needed for this workflow.
2. In **Scheduled Inbox**, set the first time and cadence. The current browser zone is captured when you save. Monthly repeats use the original day or the last valid day of shorter months; weekday repeats begin on the next weekday if the first date is a weekend. Daylight-saving gaps shift the affected occurrence forward, and repeated wall times use the first occurrence.
3. Optionally add steps under **Routine builder** in the order you want them. A due item writes a receipt; open its briefing or timeline steps yourself. A paused or stopped worker catches up once per series rather than producing a backlog. Snoozing once makes a separate copy for ten minutes later, retaining the steps without changing the next scheduled repeat.
4. **Calendar & Connections** accepts explicit UTC or supported named-zone timed .ics events and all-day entries. Recurring series, floating times, unsupported custom zones, cancelled entries and unsupported event bounds are omitted and counted. It stores only the fields needed to show appointments in the local browser. No ICS content is uploaded or written back. Removing the import clears the calendar snapshot and the current rendered briefing; calendar details are never included in the saved offline summary.
5. Open **Daily Briefing** to read or hear an on-demand summary with local reminders, decision revisits and imported appointments. The offline save is a manually captured snapshot (up to eight items per section) that replaces the previous one. It works without internet while the app is already loaded, not as an offline app install.

This slice has no live calendar or task connector, unattended external routine actions, push or phone delivery, or multi-device job sync. In-app receipts are not sent notifications. The activity timeline is for this inbox only. On-disk scheduler state belongs to one local process; calendar and offline briefing data belong to the browser profile.

## ADVIS butler personality

**Voice settings → Butler tone** offers Composed, Dry wit (default), and Playful. The choice is stored in this browser and applies to supported local replies and configured model chat. ADVIS greets according to the browser clock when the console opens or a new conversation starts. Replies respect the chosen English, Hindi, or mixed-language setting.

Try **“Hi ADVIS,” “Tell me a joke,” “I had a rough day,”** or **“Do you have feelings?”** These exact social turns work without a model key and never interrupt a reminder or other actual task. Wit is optional and stays out of serious, sensitive, or failed operations. Personality is an expressive interface, not subjective feelings. The greeting is text only on startup; explicitly requested replies use the existing speech preference. No new account, analytics, or persistent emotional profile.

**Adaptive tone** is an opt-in fourth choice. Each message is considered separately: clear light banter can get Playful, an ordinary greeting can get Dry wit, and ambiguous, urgent, or serious turns stay Composed. For example, “Thanks lol” invites a cheekier acknowledgment than “Thanks.” There is no stored mood or background listening: Adaptive uses the current text or dictation transcript only, not the sound of your voice. A fixed tone remains available in the same menu.
