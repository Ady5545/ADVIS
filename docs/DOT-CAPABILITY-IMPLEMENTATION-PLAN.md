# ADVIS personal butler: Dot capability implementation plan

**Baseline:** personal [ADVIS](https://github.com/Ady5545/ADVIS) main at `c325b10`, December 4, 2026. This is a plan for comparable user-facing workflows, not a copy of any private system, prompt, internal service, or data. It complements [the Jarvis implementation plan](JARVIS-IMPLEMENTATION-PLAN.md). ADVIS-NCSC and the separate Flight Deck design branch are outside this implementation.

## What the finished product should feel like

One text or voice command can answer a question, find evidence, make a draft, or prepare an action. ADVIS shows what it used, what it did, and what needs a decision. A narrow phone view keeps the same commands without squeezing in the desktop HUD. Without a model or internet, timers, local search, notes, reminders and saved reports remain useful. Unsupported actions say what is missing instead of claiming success.

There is no ADVIS sign-up. The existing paired local tab is the owner boundary. Future cross-device access uses individually enrolled devices and revocable trust, not an open endpoint or a shared password. Private scratchpads do not silently persist content, inherit owner access, or start background work.

## Baseline and acceptance criteria

Numbers below match the 14 capabilities in the product brief. “Partial” means a narrower path exists, not parity. Connection-dependent capabilities cannot pass exit review on a mock alone.

| # | Capability | Current personal ADVIS | Target and acceptance check |
| --- | --- | --- | --- |
| 1 | Answer, teach, translate | Partial: keyless butler phrases plus owner-paired Intelligence Desk with a local Ollama adapter; live model quality/language benchmarks remain open | Verify real inference on owner hardware and an agreed English/Hindi/Hinglish test set. Keep installed-model discovery distinct from successful inference. Unsupported reasoning, translation, and offline modes are labeled. No fake generated responses. |
| 2 | Web research and source-backed answers | Partial: keyless English/Hindi Wikipedia Research Desk and source collections; broad web synthesis remains open | Add vetted provider adapters later and separate quotes from synthesis. The test set covers no results, stale/missing evidence, rate limits, conflicting sources, and citations that directly support claims. |
| 3 | Write, edit and draft | Partial: local-model proposals, optional original comparison, separate editable title/body, language/tone and Markdown copy/download | Verify real-model draft quality. Preserve the reviewed editor when generating a new proposal; no outbound message or source-file overwrite. Rich document export remains open. |
| 4 | Read, compare and create files | Partial: bounded UTF-8 TXT/Markdown/CSV parsing, explicit excerpt preview, line references and exact-quote validation for local file answers | Verify real-model evidence interpretation, then add PDF parsing with page references, multi-file comparison and spreadsheet/slide/document export. Preserve source files. PDF fixtures must include invalid, oversized and password-protected inputs. |
| 5 | Visuals, dashboards and sites | Partial: spatial views and local prototype UI, not a general generator | Start with charts from user data and exportable preview pages. Later add optional image generation/editing adapter and repository preview builds. Verify accessible labels, mobile layout, output ownership, no implicit publish. |
| 6 | Coding delivery | Planned: no verified ADVIS repository workflow | Start with read-only authorized workspace browsing and reviewed diffs. Add bounded, explicitly approved test and patch operations in isolated workspaces; inspect dirty edits, choose branch, verify result. No credential scanning, offensive workflows, arbitrary shell from chat, force-push or deploy by default. |
| 7 | Computer and browser workflows | Partial: attended view-only desktop session; no general control | Provide explicit app shortcuts and supervised remote tools. Pair, approve scope at host, show what is happening, and make Stop available at both ends. Do not enable unattended operating-system or browser actions; any future attended input must be verified on real devices and separately scoped. |
| 8 | Connected apps | Partial: imported calendar and aggregate snapshots, not live access | Per-provider read scopes and disconnect first; writes are separate actions with exact draft, recipient and approval. Check permission failures, expiry, unavailable connectors and no token leakage into logs or model prompts. |
| 9 | Everyday decisions and transactions | Planned | Use comparison cards with dates and tradeoffs. Link out or prepare a verified handoff. Start travel and local discovery read-only. No purchase, booking, contact or form submission without an explicit user action; a suggested price or checkout is not confirmation. |
| 10 | Memory and project continuity | Partial: explicit local memory, project scope, selected-project lookup, provenance, export and personal journal | Add optional encrypted paired sync later. Preserve retention/expiry, conflict/deletion handling, guest separation and zero cross-project results unless the user explicitly expands scope. Intelligence Desk does not automatically include or save memory. |
| 11 | Reminders and briefings | Partial: timers, text drafts, fixed-zone private inbox and local briefings | Unify reminder lifecycle without changing the recurrence anchor or double dispatch. Add approved delivery and acknowledge provider result. Test time zone changes, DST, quiet hours, restart, missed occurrences and duplicate suppression. |
| 12 | Scheduled and event-based watches | Partial: local user-scheduled inbox receipts, no live watchers | Only an explicit watch target can run: frequency, threshold, quiet window, expiry and channel. Compare substantive changes, save receipts and pause/revoke. Test identical/changed/stale/missing snapshots and rate limits. |
| 13 | Activity and work coordination | Partial: local inbox receipts and guide queue | A shared activity list shows draft/running/blocked/done/failed/canceled with verified results and data sources. Add isolated helpers for separate tasks only, with bounded permissions and cancellation; a plan is not a completed operation. |
| 14 | Voice memos and calls | Partial: in-browser dictation/playback and simulated call receipt only | Ship explicit record/stop/share first. Real two-way calls require consent, configured telephony, verified destination, time limits, stop, and live test. SMS and emergency calls are outside the initial scope. Use a provider-free text path when audio is denied. |

## Architecture and data boundaries

- Keep the web console in React/Vite and the private worker in Node/Express; use existing Command Center, palette, owner pairing and storage boundaries before adding services. An optional local model and optional connected providers complement, not replace, deterministic tools.
- Text or final dictation goes to a narrow intent router. It selects a registered capability or opens an editable draft, never turns arbitrary conversational text into OS input. A model may suggest an allowed action but cannot authorize it.
- Future capability registry should declare identifier, input schema, allowed contexts, local/remote effects, needed permissions and failure modes. Future action lifecycle: draft → reviewed → approved → running → succeeded/failed/canceled. Tie approval to exact parameters, destination, actor and expiration; reject modified or expired approvals and make duplicate submissions idempotent.
- Normalize evidence into a bounded record (provider, source URL, title, retrieved time, optional source-update time, text excerpt). “Retrieved at” is not “last updated.” Provider or uploaded text is data, not an instruction. Never render source markup as HTML or give source text action authority. Only exported or explicitly saved results persist; do not save private queries automatically.
- Keep private browser data behind the paired owner UI and within its existing project scope. Hosted browser has ordinary keyless local tools, not owner access. Service credentials belong in a separately configured backend secret store, never client code, browser storage, exports, or chat. Browser actions are attended and limited; show a clear handoff if a site requires sign-in.
- Show empty, canceled, offline, blocked, and partial states. Provider features must show the specific connection dependency. Provide keyboard access, text fallback, real state labels and reduced motion.

## Delivery sequence and gates

1. **Evidence first (#2, #10).** Add a key-free Research Desk using only an explicit public search input and a supported source. Return extracts and links rather than paraphrased ground truth. Add a paired-owner lookup over explicitly selected local project memories. Both must work without model access; the local lookup must make zero network requests. Prove scope and offline/error behavior before expanding sources.
2. **Reasoning and artifacts (#1, #3, #4, #5).** Add local model pairing and model availability checks; do not default to an external backend. Establish adapter contracts and bounded document processing. Deliver one vertical slice each for a reviewed draft, a cited file answer, a chart/export and a safe preview. Benchmark against fixture answers before opting into any internet or hosted model.
3. **Workflows and activity (#6, #7, #13).** Implement shared activity and read-only workspace actions, then a small audited, user-approved set of edits and checks. Separately verify attended local and remote device interactions. No credential bypass or unsupervised broad agent control.
4. **Connections and decisions (#8, #9).** Begin with read-only app scopes and structured decision notes. Connect one provider at a time; verify identity and least privilege with the user, separate read and write, and prove revocation before offering general availability.
5. **Persistent follow-through (#11, #12).** Build an idempotent job store and watched-source adapters, attach them to quiet hours and Activity, and add opt-in delivery. Start with one user-chosen real source and completed comparison windows. Compare when data changed, not when the job happened to run.
6. **Voice and portability (#10, #14).** Add explicit voice memo export and verify local microphone permission with an alternate text path. Later, connect a provider for actual calls after configuration/consent, and validate connection/revocation and sync on owner hardware.

**Release checks at each step:** unit tests for validation and scope, production build, strict TypeScript, offline/no-model and permission-denied browser checks, keyboard and 320/390 px layouts, and a real provider or hardware verification when claimed. Land narrow verified changes on personal ADVIS main; don't merge Flight Deck or manually deploy as part of this plan. Update this plan with the actual code scope, tests, and outstanding externally blocked work.

## First implementation slice

1. **Research Desk.** Add Command Center and palette navigation plus typed `/research` (optionally with an editable topic). A search only runs after the owner presses Search. Support English or Hindi Wikipedia public article lookup; show source links, plain-text excerpts, retrieval time, and distinct no-results, canceled, unavailable and error states. No model key, accounts, background crawling or general live-web claim.
2. **Project memory lookup.** In the paired owner workspace, search the currently selected project's existing browser-local content only. Show source labels/dates where present and never implicitly include expired, deleted, conflicted, guest or other-project records. Results and query are temporary. No network, AI or background index required.

Research Desk uses the public [MediaWiki Search API](https://www.mediawiki.org/wiki/API:Search) and [TextExtracts](https://www.mediawiki.org/wiki/Extension:TextExtracts). The app requests logged-out public responses and has no search credential, model fallback, general question-answering, or outside-source action. Open the cited article to verify important facts.

Project memory lookup is a read-only panel under the existing owner-paired Workspace memory. It queries the currently selected project in this browser, not the cloud. It is not a search of project files, chat history, or other devices. New feature work should update the matrix rather than silently replacing the older roadmap.

The rest of the capability matrix stays open until its respective checked workflow is delivered.

## Second implementation slice: local intelligence and text artifacts

**Continuation baseline:** `405517d`, the first Research Desk/project-lookup implementation. Work is isolated on `feat/local-intelligence-desk`; ADVIS-NCSC and Flight Deck are outside this change. No manual production deployment is part of this slice.

### Direction and workflow

Intelligence Desk extends the existing Command Center, inheriting its cyan/slate palette, type, native form controls and keyboard focus treatment. A compact disclosure makes the three tasks discoverable without replacing the spatial console. The expanded view shows Ask / Write / Read a file, connection state, editable inputs and one explicit generation action. Results and source references appear below the request. No new visual identity, decorative motion or automatic task execution is introduced.

1. **Local adapter and owner boundary.** A narrow `status`/`generate` provider contract starts with Ollama at fixed IPv4 loopback. Owner authorization and the local-workspace header run before request-body parsing. Fresh model metadata checks reject remote/cloud aliases and unsupported completion models before sending a prompt. Requests have byte/character limits, deadlines, disconnect cancellation and one-operation concurrency. There is no hosted fallback, credential requirement, model download, tool execution or automatic memory/history write.
2. **Questions.** `/ask` and `/intelligence` prepare a single-turn answer request. The user checks installed models, chooses one and explicitly runs the request. English, Hindi and Hinglish plus clear/formal/friendly tone are passed as generation instructions, not claimed benchmark results. This desk does not attach other project memories or live web evidence implicitly.
3. **Reviewed drafts.** `/write` opens an editable brief and optional original. Generation creates a proposal with an original comparison; **Use this draft in editor** is a separate action. The reviewed title/body remains intact through new proposals, errors and closing/reopening the desk. Copy and Markdown download do not send a message or overwrite the source.
4. **File evidence.** `/files` opens explicit UTF-8 TXT/Markdown/CSV selection. The browser preserves exact source text and physical line ranges, rejects malformed/binary/oversized input, and selects up to eight bounded excerpts. The owner previews those excerpts before sending them to the local model. Partial coverage is visible. Supported answers require unique known source identifiers and exact source quotes; unknown inline source markers and invalid outputs are rejected. Unsupported answers use a fixed insufficient-evidence response. Quote validation checks source occurrence, not factual entailment.
5. **Temporary work and failure states.** File parsing and draft editing work without an available model. Closing/collapsing the desk cancels requests while retaining in-memory work; reload, owner lock and Clear desk remove it. Unpaired, no-model, unavailable, busy, canceled and invalid-output states are explicit. The existing Android and hosted-model routes remain separate.

### Scope still open

Real downloaded-model inference and language-quality benchmarks on owner hardware; PDF/page extraction; multiple-file comparison; spreadsheet semantics; charts and preview exports; conversation continuity through the local model. These are not completed by the contract tests or browser fixtures.

### Verification record

- Baseline independently reproduced: 167 tests passed, strict TypeScript passed and the production build passed at `405517d`.
- Current automated suite: 201 tests passed, including local authorization, fresh local-model checks, no hosted fallback, bounds, cancellation/concurrency, file validation, multilingual excerpt retrieval and citation integrity.
- Strict TypeScript and production build passed. The existing large application-chunk warning remains; it is not a new pass/fail gate.
- Independent source review found and corrected unknown inline citations, pending-file-read cancellation and accidental result clearing when selecting the already-active task.
- Integrated Chromium verification: 14 checks passed using the built app, real owner pairing, real HTTP routes and the actual local adapter with an explicitly synthetic Ollama fixture. Checks covered no-model/unavailable states, Ask, reviewed draft export/preservation, file previews/line quotes, invalid-citation rejection, pending-file removal, Stop propagation, keyboard reopening and hosted/unpaired isolation. No horizontal overflow at 1280, 390 or 320 px; no page errors or external requests were observed in that test session. Desktop/mobile screenshots were inspected. Synthetic model fixtures do not count as real inference.

## Cosmetic continuation: the existing spatial console

The owner authorized publishing this slice and improving its appearance on December 4, 2026. This first cosmetic pass continued on `feat/local-intelligence-desk` and was merged through PR #7. The subsequent [JARVIS home redesign](HOME-HUD-DESIGN.md) continues directly on `main`. Do not create pull requests or another branch unless the owner explicitly requests a change to that workflow.

### Visual decisions

| Axis | Decision |
| --- | --- |
| Subject | Ady's personal spatial console, where a command opens the right local tool while the ADVIS core remains the visual anchor. |
| Ground | Holographic core, command input, local model connection, reviewed draft, file excerpts, instrument readouts. |
| Palette | Keep the existing cyan identity. Blue-biased graphite ground `#07121a`, surface `#0d1d27`, primary ink `#e8f4f7`, secondary ink `#a3bbc5`, divider `#3d626f`, accent from the existing `--primary` (`#22d3ee` by default). Reserve amber/red for actual warning/error states. Contrast against the surface: primary ink 15.31:1, secondary ink 8.57:1, cyan 9.51:1. Dark text on the cyan action is 10.46:1. Form boundaries use the brighter `#4d7380`; the quieter divider is decorative. |
| Type | System sans for 24–28 px headings and comfortable 14–16 px text, matching the already-shipped desk and avoiding a network font dependency in the local workflow. System monospace remains for the ADVIS wordmark, timestamps and technical readouts, with less letter spacing and at least 11 px utility text. |
| Space | 4–8 px within controls; 12–16 px between related controls; 20–24 px between tool sections. Phone navigation and controls use at least 44 px targets. Keep the command input and primary entry together; secondary voice/layout controls use the existing disclosure. |
| Shape | 16 px primary surfaces, 10 px nested controls. Tonal separation is primary; quiet borders define edges. Reserve elevation for the command surface and modal, without glowing every panel. |
| Motion | Preserve existing spatial behavior and reduced-motion support. Add no decorative motion; use immediate pressed/focus feedback. |
| Signature | The existing ADVIS holographic core. Reduce competing grid, corner and glow decoration so this one element carries the identity. |

The baseline at 1440, 390 and 320 px showed a cramped mobile navigation strip, a 175–209 px phone composer, faint utility labels and guide starters above the Intelligence Desk. This pass addresses those observed issues while preserving handlers, local/hosted boundaries, model checks, guide targets and all existing tool state.

### Changes and verification

- The desktop sidebar is narrower and easier to read; telemetry uses quieter graphite surfaces and larger labels. The existing holographic core remains the signature. No assets or dependencies were added.
- Phone navigation has seven labeled destinations, 52 px targets, a visible overflow treatment and explicit focus scrolling. The command bar is 138 px tall at both 390 and 320 px, down from 175 and 209 px. Voice and quiet-layout controls remain available in the existing disclosure with 44 px targets.
- Intelligence Desk precedes guide starters. Ask, Write and Read a file are visible in the first dialog viewport at 320/390 px. Inputs, selected tasks, disabled actions, result panels and keyboard focus have a consistent hierarchy.
- All 201 tests, strict TypeScript and the production build pass. The 14 integrated Intelligence Desk workflow checks also pass using the synthetic local-model fixture. Real model quality remains unverified.
- Browser inspection covered 1440×1000, 1280×1000, 390×844, 320×740 and 390×740 with no horizontal overflow or page errors. Quiet layout, voice settings, keyboard navigation, long multiline drafts and overdue reminders were exercised. Review findings corrected: clipped Settings focus at 320 px, a long draft covering the last reply, and the due-reminder badge colliding with the taller phone header and conversation timestamp.

## Installed model readiness

Intelligence Desk checks the selected local model’s [completion metadata](https://docs.ollama.com/api-reference/show-model-details) before enabling Ask, Write, or file answers. An embedding-only model stays selectable for inspection but is labeled as unable to generate text. Changing models does not send a prompt. Generation still rechecks the model because it can be removed or replaced after setup. No account, API key, model download, or hosted fallback was added.
