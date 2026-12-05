# ADVIS home: JARVIS-inspired spatial console

## Approved scope

The owner requested a substantially stronger JARVIS appearance for personal ADVIS's home after the first cosmetic pass. PR #7 is merged at `17bbefd`; continue directly on `main`, without creating another branch or pull request. Preserve all tools, commands, owner boundaries, voice controls, spatial object interaction and quiet/reduced-motion support. ADVIS-NCSC and the separate Flight Deck branch remain outside this work.

## Baseline and direction

The existing home has a pale solid sphere, separate rounded telemetry cards and a detached conversation at the top. The stronger direction is a single instrument console: luminous, segmented orbital geometry around a transparent core; aligned readout rails; a deliberate command surface; and precise typography. Existing conversation content stays available, with a compact presentation for the opening message and an accessible transcript for subsequent messages. All displayed status values come from existing application state.

| Axis | Decision |
| --- | --- |
| Subject | Ady's personal spatial operating console, centered on the ADVIS core and an explicit command. |
| Ground | Orbital instrument rings, aperture, inspection reticle, voice signal, environmental readouts, command surface. |
| Palette | Blue-black ground `#030b12`, transparent deep-blue surfaces `#081923`, primary ink `#e8f4f7`, secondary ink `#a3bbc5`, fine rules `#244958`, and the existing cyan accent `#22d3ee`. Ice-cyan emphasizes the core. Amber is reserved for real warnings. The prior verified primary/secondary contrast is preserved or increased against darker surfaces. |
| Type | System sans for conversation and commands; system monospace for the wordmark and instrument labels. Use 10–12 px metadata, 14–16 px content, and a 23 px desktop wordmark. No externally fetched font. |
| Space | 4–8 px within an instrument, 16 px between related instruments, 24–32 px around the main stage. Preserve 44 px controls and a compact phone composer. |
| Shape | Open instrument frames and fine rules replace heavy cards on the home; 4–6 px control corners. Circular geometry belongs to the core. Cyan light marks the core and selected actions, rather than outlining everything equally. |
| Motion | Retain frame-driven response to actual application/gesture/voice state. No invented audio or random performance values. Reduced motion has a stable complete pose; quiet layout removes decorative geometry. Spatial mode still yields the stage to the selected object. |
| Signature | A transparent luminous core surrounded by segmented orbital rings, clearly different from the previous solid grey sphere. |

## Preservation checks

Keep existing IDs, handlers and native dialog semantics. Verify typed commands, palette, voice/quiet controls, navigation, Intelligence Desk, spatial object open/close, offline status and keyboard focus. Inspect 1440/1280 desktop and 390/320 phones, with longer conversations and multiline drafts. Build, TypeScript and existing behavioral tests remain release gates. No new model capability is claimed by this visual change.

## Implemented

- A transparent Fresnel aperture, twelve-sector iris, segmented tracks, fine calibration marks and two inclined orbits replace the opaque nucleus. Voice response uses the existing audio signals; gesture transforms, spatial collapse and reduced-motion pose remain supported. Shared geometry/materials are reused and explicitly disposed.
- A static calibration field replaces the separate animated background canvas. The desktop masthead, compact module rail, open instrument panels and framed command surface share the same blue-black/cyan treatment. Existing browser, microphone, weather, clock and battery values and request behavior are preserved.
- The core caption sits in the command surface's normal flow, yielding space during draft entry, quiet mode and short desktop layouts. The conversation remains scrollable, starts at the opening message, and moves below reminder alerts on phones without losing reading height.
- Laptop navigation uses 48 px controls; taller desktop layouts use 64 px controls. Bounded scrolling remains available for shorter windows, and keyboard focus reveals its target. Forecast buttons close their popup on blur or Escape.

## Verification record — December 4, 2026

- Strict TypeScript, all 201 automated tests, the production build and diff-format checks pass. The existing application chunk-size warning remains.
- Browser inspection covered 1440×1000, 1440×900, 1280×1000, 1280×720, 1024×768, 390×844 and 320×740. Final short-desktop checks confirm all seven navigation items are visible without scrolling, with pointer and keyboard activation and visible focus.
- Ordinary motion, reduced motion, quiet desktop/phone layouts, voice controls, slash focus, command palette → Intelligence Desk, typed `/ask`, long transcripts, multiline drafts, due reminders and a real local `open v12 engine` → Exit lifecycle were exercised. The weather keyboard case used explicitly synthetic local fixtures. Final captures had no page or shader errors; no external requests were sent by the isolated test session.
- Independent review caught and corrected signed GLSL exponentiation, permission-color overrides, forecast keyboard dismissal and short-screen layout issues. The final phone check confirms an unscrolled, fully visible greeting and timestamp with and without a due reminder.
- Browser rendering used packaged Chromium with software WebGL. This verifies rendering and interactions, not real-device GPU performance. No live-model quality claim or new hosting deployment is part of this cosmetic change.

### Keyboard launch surface

The command palette now indexes Projects, Conversation history, Memory core, and
System status in addition to its existing tools and Intelligence Desk. On a
blank search, saved pins still appear first; when searching, the actual command
name outranks keyword-only matches. A typed slash can precede a search term.

Open with the on-screen Palette button or Ctrl/Cmd+K. Up or Down moves from the
search to command buttons; Home and End jump within results. Enter opens the
focused result or the best match from search. Tab still reaches each separate
pin control, and Escape closes the palette. Navigation never executes a tool
automatically. The keyboard behavior follows the [W3C APG keyboard guidance](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/).

### Local forecast instrument

The left instrument rail shows Today, Tomorrow and the Day after. Hovering the
instrument opens a three-day outlook; hovering a loaded day previews that day.
Click or use Enter for the full forecast with focus returned when it closes.
When the rails are hidden, the weather icon beside the command palette gives
the same three-day details, including on touch screens.

Nothing requests location on mount or on hover. Only **Use device location**
or **Refresh with device location** requests a browser reading, rounds it to
two decimal places and sends one [Open-Meteo forecast request](https://open-meteo.com/en/docs).
The right rail shares the temperature from that response rather than making
its own request. ADVIS does not store the coordinates. Missing days retain
their original slots, and a failed refresh keeps the previous snapshot with a
warning. Hover can be dismissed with Escape (including before the preview
appears), and quiet/reduced-motion settings skip the expansion animation.
