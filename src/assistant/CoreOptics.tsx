/** An optical graticule for the live projection. No animation or telemetry is simulated. */
export function CoreOptics() {
  return <svg className="advis-optical-grid" aria-hidden="true" viewBox="0 0 360 360" fill="none">
    <circle className="advis-optics-muted" cx="180" cy="180" r="161" />
    <circle className="advis-optics-ticks" cx="180" cy="180" r="151" pathLength="144" strokeDasharray=".75 2.25" />
    <circle className="advis-optics-muted" cx="180" cy="180" r="125" />
    <path className="advis-optics-rails" d="M180 5v30m0 290v30M5 180h30m290 0h30M67 67l12 12m202 202 12 12M67 293l12-12M281 79l12-12" />
    <path className="advis-optics-signal" d="M55 132a134 134 0 0 1 77-77m173 173a134 134 0 0 1-77 77M152 25h56M152 335h56" />
    <path className="advis-optics-signal" d="M43 125V75l32-32h50m110 274h50l32-32v-50" opacity=".45" />
  </svg>;
}
