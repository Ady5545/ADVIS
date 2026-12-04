# ADVIS console redesign

This branch reworks the web console presentation. It does not add or enable an AI provider, camera, network enrollment, or unattended device access.

## Navigation and workspace

- On desktop, the navigation rail, central ADVIS Core stage, and separate conversation pane stay visible at once. Live/read-only local system panels sit beside or below the stage on wide screens.
- On smaller displays, navigation becomes a horizontally scrollable labeled rail above the stage and conversation. The composer stays in its own row, rather than overlaying the newest message. Swipe the rail to see the remaining destinations.
- Reminders, Daily Briefing, and Jarvis Guide are direct workspace shortcuts. The existing Command Center, command palette, focus shortcut, dictation, attachment, and speech controls remain available.
- The idle canvas follows the stage aperture; entering the Spatial Workspace or a lesson restores the full-area projection. The idle console is inert while the spatial experience is active.
- Command Center, command palette, workspace panels, settings, device views and private/guest scratchpads share the new presentation. Devices has a visible close control that does not disconnect or revoke the device.
- Quiet layout still removes decorative effects, and operating-system reduced-motion preferences are honored.

## Verify locally

Run `npm run build`, `npx tsc --noEmit`, then `npm run start:private`. Open the loopback site and check narrow mobile and wide desktop. Start a local conversation; cycle through settings and devices; open the palette and choose Timers; open Voice settings; toggle Quiet layout; confirm the composer stays outside the transcript. Use the one-time local owner link only when checking private workspace features. The standalone guest route should still have its own scratchpad and no assistant tools.

## Optical console refinement

The ADVIS Core stage frames the existing live projection with a vector graticule and restrained optical rails. The state marker uses the console's real listening, speaking, working, standby, and connectivity states; it is not a separate service or a simulated health readout. The sharper blue-black chrome carries through the navigation, conversation, composer, and command surfaces, while the selected theme color remains the primary accent.

Quiet mode removes the projection and graticule but keeps the status in text. The only new motion is brief opacity feedback on a live state change, disabled with reduced motion. Active spatial models keep the original full-area projection.

## Flight Deck direction

Two alternatives were rejected: a dense dashboard of equal-sized metric tiles would compete with the assistant and suggest telemetry it cannot report; a borderless conversational layout would preserve simplicity but lose the physical cockpit and hierarchy of the references. The selected Flight Deck uses three zones: a narrow navigation/instrument bay, the largest area for the live reactor, and a right mission/conversation bay. On small screens these stack with the live core above the mission strip; the composer remains anchored below the transcript.

The original vector reactor fabrication details are anchored to the real WebGL aperture, never shown as measured gauges, and use no reference artwork. Angled etched lines bring depth without a second animation loop. Mission controls retain the same reminders, briefing, and guide actions. The command rail keeps the same voice, attachment, settings, Command Center and palette handlers. Model status and reactor state remain actual app signals. The quiet layout still removes both decorative projection layers; reduced motion disables feedback animations without changing layout or capability. The active spatial viewer continues to use its original full viewport.

## Motion across the app

The reference is how a weather card becomes a focused panel: the destination appears in the direction of the control that opened it, then settles without blocking interaction. That shared arrival applies to Command Center, command palette, and standalone workspace sheets. Device and workspace tools retain their real state and permissions. Frequent controls get short pressed/focus feedback, not full-screen transitions. Learn sessions have responsive disclosure trays, readable step changes and a stable Previous/Replay/Next rail; Engineer and spatial panels use short reveals without animating the camera from the UI layer. Guest/Private scratchpad notes use the same restrained entrance while remaining temporary.

The shared launch motion does not grant control, move focus, or delay opening content. Weather can visibly collapse back to its launch control before restoring focus. Native dialog behavior and existing permission gates still apply. Quiet layout and reduced motion omit movement while leaving the functionality intact. Device assistance remains attended. Weather preview only uses already loaded forecast data and can be opened through keyboard, tap, or the palette; nothing requests location until Use device location is selected. System status shows browser-reported signals, and applications never present a missing measurement as real. The sensitive-action confirmation no longer pretends to perform a fingerprint scan. This work targets the ADVIS web console and shared web entry points, not the Electron shell or Android-native screens.

## Soft glass and the original console

The polish deliberately borrows the original console’s open navigation, cyan-on-near-black hex canopy, hairline instrumentation and floating composer without returning to its low-contrast labels. The Flight Deck stage keeps its live reactor but loses the redundant rectangular targeting-style corners and second background grid. The navigation is open, telemetry is separated with hairlines, and mission actions use a simple list treatment.

Material depth is reserved for the composer and foreground sheets. The floating pieces have the largest radius, with smaller insets and controls. Only the foreground surface samples the backdrop. The blur is static and is removed from the dock when a sheet is open, and from Command Center when weather details are on top. Quiet mode, reduced transparency, forced colors, and browsers with no supported blur or transparency preference all get solid surfaces. The live stage, keyboard actions, dialog behavior and styling preference meanings are unchanged.

### Open Flight Deck: on-screen instruments

Home navigation is horizontal, and the reactor, local-time dial, and interactive
weather instrument share an unframed projection area. On narrower screens the
instruments move under the reactor. Today, Tomorrow and Day after each have a
forecast tile with a cached hover preview or a full detail view on click or tap.
Daily Briefing, Reminders and Jarvis Guide sit directly under the projection.
The conversation no longer has an outer card. The frosted command dock and
expanded weather still use the existing glass and accessibility fallbacks.

Command Center → Workspace → Workspace layout → **Show Flight Deck widgets** keeps the previous
panel-visibility preference, now applied to the clock and weather. Quiet layout
shows the clock as text. Model, microphone, battery and browser diagnostics
remain in System Status. The main-screen widgets add no background weather
requests or microphone access; the forecast still needs explicit location consent.

Hovering over the main weather instrument on desktop opens a three-day outlook
without taking keyboard focus or requesting location. Move into the outlook to
keep it open, or dismiss it by moving away or pressing Escape. Click, touch,
and keyboard activation still open the full weather details and location controls.

### At a glance

The oversized center wordmark is gone. The ADVIS wordmark stays in the top bar
and the reactor keeps its state indicator. The open instrument rail below it
groups Next Up, Activity Beacon, Project Orbit, Pitara Pulse, and Device
Constellation, with a refresh action. On narrow screens, swipe across the rail;
all instruments also work with the keyboard. The weather and clock are separate
from the rail. **Show Flight Deck widgets** hides both groups.

The instruments read existing local data and paired workspace summaries; they
don't stage operations, grant device access, or simulate successful work.
Pitara Pulse reflects the latest analytics snapshot imported in this tab via
Command Center. It is not a live analytics connection.
The import may also include an aggregate `inquiries` count and up to five
`topPages` entries (for example, `{"path":"/schools","views":120}`) for the
same window. Include only public paths, without query strings. Missing fields
are not interpreted as zero; page views are distinct from visitors and sessions.
