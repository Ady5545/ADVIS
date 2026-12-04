import type { CSSProperties } from 'react';
import type { SystemState } from './App';

export function Background({ systemState, themeColor = '#22d3ee' }: {
  systemState: SystemState;
  themeColor?: string;
  reducedMotion?: boolean;
}) {
  const color = systemState === 'ERROR' ? '#fb7185' : systemState === 'OFFLINE' ? '#315b88' : themeColor;
  return <div aria-hidden="true" className="hud-background" style={{ '--hud-field-color': color } as CSSProperties}>
    <div className="hud-calibration-grid" />
    <svg className="hud-field-lines" viewBox="0 0 1440 900" preserveAspectRatio="none" fill="none">
      <path d="M0 170H78L110 202V670L78 702H0M1440 170H1362L1330 202V670L1362 702H1440" />
      <path d="M330 0V100L365 135H515M1110 0V100L1075 135H925M330 900V800L365 765H515M1110 900V800L1075 765H925" />
      <path d="M700 170H740M720 150V190M700 730H740M720 710V750" />
    </svg>
    <div className="hud-core-field" />
  </div>;
}
