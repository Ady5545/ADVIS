import { useId } from 'react';

/** Static fabrication detail for the real WebGL core, not a gauge or measured reading. */
export function CoreOptics() {
  const id = useId();
  const halo = id + "-halo";
  const glass = id + "-glass";
  return <svg className="advis-optical-grid" aria-hidden="true" viewBox="0 0 480 480" fill="none">
    <defs>
      <radialGradient id={halo}>
        <stop offset=".23" stopColor="currentColor" stopOpacity=".15" />
        <stop offset=".55" stopColor="currentColor" stopOpacity=".08" />
        <stop offset=".78" stopColor="currentColor" stopOpacity=".05" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={glass} cx=".42" cy=".40" r=".58">
        <stop offset="0" stopColor="#ecfbff" stopOpacity=".78" />
        <stop offset=".34" stopColor="#a8eaff" stopOpacity=".63" />
        <stop offset=".62" stopColor="currentColor" stopOpacity=".24" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </radialGradient>
    </defs>
    <circle cx="240" cy="240" r="239" fill={`url(#${halo})`} />
    <circle cx="240" cy="240" r="84" fill={`url(#${glass})`} />
    <g className="advis-optics-muted">
      <circle cx="240" cy="240" r="212" strokeDasharray="1 5" />
      <circle cx="240" cy="240" r="198" />
      <circle cx="240" cy="240" r="172" />
      <circle cx="240" cy="240" r="146" />
      <circle cx="240" cy="240" r="124" />
      <circle cx="240" cy="240" r="101" />
    </g>
    <g className="advis-optics-ticks">
      <circle cx="240" cy="240" r="185" pathLength="216" strokeDasharray=".8 2.2" />
      <circle cx="240" cy="240" r="158" pathLength="144" strokeDasharray=".6 2.4" />
      <circle cx="240" cy="240" r="109" pathLength="120" strokeDasharray=".5 2" />
    </g>
    <g className="advis-optics-segments">
      <circle cx="240" cy="240" r="196" pathLength="100" strokeDasharray="13 6 6 25" transform="rotate(-39 240 240)" />
      <circle cx="240" cy="240" r="144" pathLength="100" strokeDasharray="5.8 4.2" transform="rotate(-90 240 240)" />
      <circle cx="240" cy="240" r="133" pathLength="100" strokeDasharray="11 2 5 4 14 14" transform="rotate(-120 240 240)" />
    </g>
    <path className="advis-optics-rails" d="M240 12v28m0 400v28M12 240h28m400 0h28M90 90l14 14m272 272 14 14M90 390l14-14M376 104l14-14M30 204v-32l23-23m397 55v-32l-23-23M30 276v32l23 23m397-55v32l-23 23" />
    <g className="advis-optics-contact">
      <circle cx="240" cy="42" r="3" /><circle cx="240" cy="438" r="3" />
      <circle cx="42" cy="240" r="3" /><circle cx="438" cy="240" r="3" />
    </g>
  </svg>;
}
