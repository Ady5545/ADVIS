# ADVIS personal assistant: audit and next milestones

Scope: **Ady5545/ADVIS** is Aadyant’s personal assistant and the shared Core behind its clients. The experience should feel like one always-available command center, with typed and spoken interaction, memory, and trustworthy activity indicators. ADVIS-NCSC is a separate product; do not import its science workstation roadmap. Existing visualization remains available without making it the main interaction.

## First pass

| Area | Observed in this pass | What still needs verification |
| --- | --- | --- |
| Web HUD, chat and service | Built the production client and server. Local Core health worked. The dashboard previously hard-coded a connected AI and showed placeholder heap data. The revised Core indicator reports configuration or an unreachable Core, not live provider health. The keyboard shortcut no longer takes Enter away from another control. | Live provider responses and delays; reconnect/retry UX; sustained browser performance. |
| Voice and gestures | Read the recognition, speech and input paths. Added accessible names to the web composer controls and distinguished microphone permission from listening. No changes to activation permissions or voice behavior. | Real microphone/speaker and camera tests, with explicit hardware access; compare web voice states with the Android experience. |
| Memory, history and projects | Read the local JSON and optional Firestore persistence paths and route boundaries. This increment does not change access or storage. | End-to-end persistence with a dedicated test account and synthetic data; test find, edit, remove, and recovery. |
| ADVIS Mobile | Confirmed the documented Android companion is separate and uses the mobile Core paths. Tested the authenticated health response with a synthetic token on loopback. | Android install, real voice, account setup, device reconnect, and an end-to-end remote command with a configured test Core. |
| Admission Pitara | Owner identifies Admission Pitara as a Core client for visitor monitoring and updates. Preserving existing Core routes. No analytics data queried or notification created. | Confirm the actual event source, traffic definitions, service/API contract, report destinations and current alert behavior before modifying it. |
| Desktop agent | Reviewed architecture and existing tests without pairing, enabling remote access, or sending device commands. | On a designated test device, verify pairing UX, visible activity and cancellation. |
| Deployment | Built locally. Existing `/health`, chat, memory, and client routes were left in place. Added only a web status endpoint. | Verify the review changes in a release candidate before any deployment. |

## Build order

1. **Command experience:** make the main console text-and-voice-first. Keep a recognizable Core orb, but use it to indicate idle, listening, thinking, speaking, or unavailable rather than as decoration. Make repeated commands, partial transcripts, cancellation and recovery visible.
2. **Trusted continuity:** improve recall, browse recent tasks and conversations, show useful context with source/project labels, and keep data boundaries that match the owner’s intended deployment.
3. **Admission Pitara briefing:** agree on what counts as a visitor, how fresh the count is and what changes deserve a notification. Use a read-only aggregate first, showing the time window and last sync, then verify scheduled digests or spike alerts without duplicates.
4. **Cross-device assistant:** keep Web and Android contracts stable; define common voice and status states and verify them on real hardware. Verify desktop capabilities separately rather than assuming parity.
5. **Visual and performance polish:** preserve the cyan HUD identity, reduce competing cards, make one clear place to act, check contrast, reduced motion and responsive layouts, and track startup budget before adding heavier visuals.
