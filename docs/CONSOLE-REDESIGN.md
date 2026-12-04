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
