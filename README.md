# ADVIS Core

This repository contains the ADVIS web interface and its Node/Express intelligence API.

## Run locally

Install dependencies, build the React app and bundled server, then start it:

```bash
npm ci --legacy-peer-deps
npm run build
npm start
```

The server listens on `process.env.PORT` when supplied by a hosting provider, and falls back to port 3000 for local use. `GET /health` returns a small deployment health response.

## Run the private owner workspace and Scheduled Inbox

After building, run `npm run start:private` on your computer and open the **one-time owner setup link** printed by that process. It binds only to IPv4 loopback (normally `127.0.0.1:3000`). The link expires in ten minutes or after use; it pairs that browser tab without an ADVIS account. The tab can reload while the process remains running. To pair a fresh tab, restart the process for a new link. Keep the terminal and setup link private. Use the address directly, not through a proxy or tunnel.

In Command Center you can use **Workspace memory**, **Workspace layout**, or **Scheduled Inbox**, and lock the owner tab. Typing `Remember that …` opens a local memory draft to review and save under a project. Workspace memory, layouts and the inbox do not require a model API key. A configured general answer model is still separate.

The **Private scratchpad** and **Guest scratchpad** open a separate screen with temporary notes only: no model calls, owner tools, or durable history. They are not browser or OS security boundaries. Before lending a computer, close or lock the owner tab and use a separate browser profile if you need protection from direct access to browser storage. Browser-local notes are not encrypted or synced by this feature.

The standard hosted browser cannot use owner memory, history, projects, or browser chat routes; local tools remain available. Hosted owner pairing and cross-device sync are not implemented. The separately authenticated Android API is unchanged.

The worker records one-off and recurring inbox items while the process is running, even with the page closed. Use **Scheduled Inbox → Routine builder** to attach ordered briefing, wrap-up, or timeline steps. The worker queues those steps for you to open from the receipt; it does not execute text, send push notifications, or act in other apps. **Pause all jobs**, **Quiet hours**, or **Snooze 10 min** control this inbox, not browser timers or reminders. After missed repeats, ADVIS records one due item and jumps to the next occurrence. Recurrence follows the named time zone shown when you schedule it.

Use **Calendar & Connections** to import a read-only `.ics` snapshot in the owner tab. The imported appointments appear in **Daily Briefing** along with local reminders and decision revisit dates. **Save briefing offline** stores one dated summary in this browser, excluding calendar details. Calendar is not synced and the browser app still needs to be opened before you go offline. See [Batch 3 behavior and limits](docs/JARVIS-IMPLEMENTATION-PLAN.md#batch-3-local-operations).

Keep one worker per data file; inbox data defaults to `.data/private-scheduler.json`, with an optional `ADVIS_PRIVATE_SCHEDULER_FILE` override. The inbox retains up to 200 items, retiring the oldest finished or cancelled receipts at capacity.

## Research without a model key

Open **Research Desk** in Command Center or enter `/research gyroscopes` to prepare a topic. Search sends the submitted topic to the selected public Wikipedia edition and returns linked excerpts. It is not a general web search or an AI-written answer, and ADVIS does not save the lookup. In the paired owner workspace, open a project under **Workspace memory → Find in this project** to look up active, non-conflicting browser-local entries. That search never contacts Wikipedia or a model. See the [Dot capability implementation plan](docs/DOT-CAPABILITY-IMPLEMENTATION-PLAN.md).

## Local Intelligence Desk

The paired owner tab can use a downloaded **Ollama** text model without a model API key. Run Ollama and ADVIS on the same computer, build ADVIS, then run `npm run start:private` and open the terminal's one-time owner setup link. Ollama must use its standard local endpoint, `127.0.0.1:11434`. See the [Ollama setup guide](https://docs.ollama.com/quickstart) for installation and downloading a model suitable for your hardware.

Open **Command Center → Intelligence Desk → Check local models**, then select a model. The check lists installed local models; ADVIS verifies text-completion support again before each generation. It does not download a model. Cloud names and remote model metadata are rejected, redirects are disabled, and these requests never fall back to the existing hosted model. No prompt or file content is sent during a connection check.

The command palette also finds **Intelligence Desk**. These commands prepare editable inputs; they do not start generation:

| Command | Workflow |
| --- | --- |
| `/ask Explain how a gyroscope works` | A single-turn local answer, with English, Hindi or Hinglish and a tone choice |
| `/write Draft a project update` | A proposed draft, optional original-text comparison, and a separate editable title/body |
| `/files Summarize this file` | Explicit text-file selection, excerpt preview, and an answer with source references |

In **Write**, choose **Use this draft in editor** after reviewing a proposal. Generating a new proposal never replaces the reviewed editor. Copy or download the reviewed draft when ready; this workflow does not send messages or overwrite source files. The editor also works without a model connection.

In **Read a file**, choose a UTF-8 `.txt`, `.md`, or `.csv` file up to 128 KiB, 100,000 decoded characters and 4,000 physical lines. Individual lines must fit within 1,800 characters. ADVIS preserves the source text and line references. CSV is treated as text; formulas and spreadsheet calculations are not executed. PDF, DOCX and XLSX parsing remain planned.

**Preview matching excerpts** runs entirely in the browser. Only the reviewed selection (at most eight excerpts and 12,000 characters), its source labels, and the question go to the local model when you press **Answer from these excerpts**. Partial coverage is labeled. File answers must return known source identifiers and quotes that occur exactly in the selected excerpts; invalid references fail instead of being displayed as a valid answer. Quote matching is not a factual-entailment check: review whether the quoted evidence supports the generated claim.

The desk keeps work only in the current tab's memory. Closing or collapsing it stops pending requests; reopening retains your inputs and reviewed draft. Reloading, locking, or **Clear desk** clears that work. Copy or download anything you want to keep. This workflow adds no history or automatic memory saving, no tool execution and no live web research. The hosted browser and guest/private scratchpads cannot use the local model route. The existing Android and hosted-model contracts remain separate; the console labels their indicator **Hosted model** to distinguish it from Intelligence Desk.

The automated tests exercise model contracts and the real local HTTP authorization path with synthetic upstream responses. They do not establish real model quality, Hindi/Hinglish proficiency, latency or hardware compatibility. A downloaded model needs a live run on the owner's computer before those can be claimed.

## Deploy the mobile Core endpoint

A `render.yaml` Blueprint is included for a Node web service. Import this repository into Render and supply both secrets in the service's environment settings:

- `GEMINI_API_KEY`: your Gemini API key. Keep it in the host's secret environment variables; never put it in the Android app or commit it.
- `ADVIS_MOBILE_API_TOKEN`: a separate random token of at least 32 characters for the Android client's authenticated API. This is not the Gemini key.

After deployment, verify `GET https://YOUR-SERVICE/health` reports `status: ok`. In the Android app, tap **LINK CORE**, enter the service root URL and the same `ADVIS_MOBILE_API_TOKEN` value, then use **Save & test**. The mobile client uses these protected routes:

- `GET /api/mobile/health` — verifies the mobile token without spending an AI request.
- `POST /api/mobile/advis` — forwards a prompt to the existing ADVIS turn-processing code.
- `GET /api/mobile/pitara` — optional authenticated website traffic aggregates. [Pitara Pulse integration contract](docs/pitara-mobile-traffic.md).

The browser endpoints `/api/advis` and `/api/jarvis` now require a paired local owner tab. Android continues to use the separate bearer-token endpoints, so the mobile contract does not depend on browser pairing or a Gemini key in the APK.

**Important:** The included host blueprint does not make the service live automatically. A hosting account must import the Blueprint and the required secrets must be entered in its environment settings. Free web services may sleep while idle, and local JSON persistence can be ephemeral on hosts without a persistent disk.
