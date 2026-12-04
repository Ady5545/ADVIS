import React, { useEffect, useState } from 'react';
import { WeatherWidget } from './WeatherWidget';
import { coreStatusText, type CoreStatus } from './useCoreStatus';

function Panel({ title, children }: { title: string, children: React.ReactNode }) {
  return (
    <section aria-label={title} className="hud-instrument relative min-w-0 border-t border-[var(--advis-line)] py-3 text-[var(--advis-ink)] pointer-events-auto">
      <div className="hud-instrument-heading mb-3 flex items-center gap-2">
        <span aria-hidden="true" className="h-px w-3 shrink-0 bg-cyan-300" />
        <h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--advis-muted)]">{title}</h2>
      </div>
      <div className="hud-instrument-readings min-w-0">
        {children}
      </div>
    </section>
  );
}

import { HandTrackingData } from './useHandTracking';

export function SystemPanels({ side, coreStatus }: { side: 'left' | 'right', handTracking?: HandTrackingData, coreStatus: CoreStatus }) {
  const [time, setTime] = useState(new Date());
  const [batteryLevel, setBatteryLevel] = useState(100);
  const [downlink, setDownlink] = useState(0);
  const [rtt, setRtt] = useState(0);
  const [memUsage, setMemUsage] = useState<number | null>(null);
  const [cpuFake, setCpuFake] = useState(20);
  const [quantumState, setQuantumState] = useState(0.999);

  const [browserInfo, setBrowserInfo] = useState('');
  const [micStatus, setMicStatus] = useState<'INACTIVE' | 'ALLOWED' | 'DENIED'>('INACTIVE');
  const [isCharging, setIsCharging] = useState(false);
  const [coords, setCoords] = useState<{lat: number, lng: number} | null>(null);
  const [temp, setTemp] = useState<number | null>(null);

  useEffect(() => {
    // Get browser info
    const ua = navigator.userAgent;
    let browser = "UNKNOWN";
    if(ua.includes("Firefox")) browser = "FIREFOX";
    else if(ua.includes("Chrome")) browser = "CHROME";
    else if(ua.includes("Safari")) browser = "SAFARI";
    else if(ua.includes("Edge")) browser = "EDGE";
    setBrowserInfo(browser);

    const timer = setInterval(() => {
      setTime(new Date());
      
      const p = performance as any;
      if (p && p.memory) {
        setMemUsage(Math.round((p.memory.usedJSHeapSize / p.memory.jsHeapSizeLimit) * 100));
      }
    }, 1000);

    const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    if (conn) {
      setDownlink(conn.downlink || 0);
      setRtt(conn.rtt || 0);
      conn.addEventListener('change', () => {
        setDownlink(conn.downlink || 0);
        setRtt(conn.rtt || 0);
      });
    }

    if ('getBattery' in navigator) {
      (navigator as any).getBattery().then((battery: any) => {
        setBatteryLevel(battery.level * 100);
        setIsCharging(battery.charging);
        battery.addEventListener('levelchange', () => {
          setBatteryLevel(battery.level * 100);
        });
        battery.addEventListener('chargingchange', () => {
          setIsCharging(battery.charging);
        });
      });
    }
    
    // check mic permissions
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'microphone' as PermissionName }).then((permissionStatus) => {
        if(permissionStatus.state === 'granted') setMicStatus('ALLOWED');
        else if (permissionStatus.state === 'denied') setMicStatus('DENIED');
        else setMicStatus('INACTIVE');
        
        permissionStatus.onchange = () => {
           if(permissionStatus.state === 'granted') setMicStatus('ALLOWED');
           else if (permissionStatus.state === 'denied') setMicStatus('DENIED');
           else setMicStatus('INACTIVE');
        };
      }).catch(() => {
         setMicStatus('INACTIVE');
      });
    }

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;
          setCoords({ lat: latitude, lng: longitude });
          try {
            const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true`);
            const data = await res.json();
            if (data.current_weather) {
              setTemp(data.current_weather.temperature);
            }
          } catch (err) {
            console.warn("fetch warn:", (err as Error).message);
          }
        },
        (err) => console.warn("geo warn:", err.message)
      );
    }

    return () => clearInterval(timer);
  }, []);

  if (side === 'left') {
    return (
      <div className="hud-instrument-stack relative z-10 flex w-[220px] shrink-0 flex-col gap-4">
        <Panel title="Core / browser">
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <span className="hud-reading-label font-mono text-[11px] uppercase tracking-wide text-[var(--advis-muted)]">AI model</span>
              <span className={'text-sm leading-relaxed ' + (coreStatus === 'configured' ? 'text-cyan-200' : 'text-amber-200')}>{coreStatusText[coreStatus]}</span>
            </div>
            
            <div>
              <div className="hud-readout mb-2 flex items-center justify-between gap-2 font-mono text-[11px]">
                <span className="hud-reading-label text-[var(--advis-muted)]">BROWSER HEAP</span>
                <span className="hud-reading-value tabular-nums text-[var(--advis-ink)]">{memUsage === null ? 'UNAVAILABLE' : memUsage + '%'}</span>
              </div>
              {memUsage !== null && <div aria-hidden="true" className="h-px overflow-hidden bg-cyan-400/15">
                <div className="h-full bg-cyan-300 transition-[width] motion-reduce:transition-none" style={{ width: `${memUsage}%` }} />
              </div>}
            </div>
            
            <div className="hud-readout flex items-center justify-between gap-2 font-mono text-[11px]">
                 <span className="hud-reading-label text-[var(--advis-muted)]">MIC PERMISSION</span>
                 <span className={'hud-reading-value ' + (micStatus === 'ALLOWED' ? "text-emerald-300" : micStatus === 'DENIED' ? "text-red-300" : "text-amber-200")}>
                   {micStatus}
                 </span>
            </div>
          </div>
        </Panel>

        <Panel title="Local weather">
          <WeatherWidget />
        </Panel>
      </div>
    );
  }

  return (
    <div className="hud-instrument-stack relative z-10 flex w-[220px] shrink-0 flex-col gap-4">
      <Panel title="Local time">
        <div className="grid gap-3">
          <div className="flex items-baseline gap-2 font-mono tabular-nums">
          <time dateTime={time.toISOString()} className="text-[36px] leading-none tracking-[-0.04em] text-[var(--advis-ink)]">
            {time.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit' })}
          </time>
          <span className="text-base text-cyan-200">
            <span aria-hidden="true">:</span>{time.getSeconds().toString().padStart(2, '0')}
          </span>
          </div>
          <div className="font-mono text-[11px] leading-relaxed text-[var(--advis-muted)]">
            {time.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}
          </div>
        </div>
      </Panel>

      <Panel title="System">
        <dl className="grid gap-3 font-mono text-[11px] leading-relaxed">
          <div className="hud-readout flex items-center justify-between gap-3">
            <dt className="hud-reading-label text-[var(--advis-muted)]">PLATFORM</dt>
            <dd className="hud-reading-value max-w-[125px] truncate text-right text-[var(--advis-ink)]" title={navigator.platform}>
              {/* @ts-ignore */}
              {navigator.userAgentData?.platform || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 0 ? 'iPad' : navigator.platform === 'MacIntel' ? 'macOS (ARM/x86)' : navigator.platform)}
            </dd>
          </div>
          <div className="hud-readout flex items-center justify-between gap-3">
            <dt className="hud-reading-label text-[var(--advis-muted)]">BROWSER</dt>
            <dd className="hud-reading-value max-w-[125px] truncate text-right text-[var(--advis-ink)]">{browserInfo}</dd>
          </div>
          <div className="hud-readout grid gap-1">
            <dt className="hud-reading-label text-[var(--advis-muted)]">COORDINATES</dt>
            <dd className="hud-reading-value break-words tabular-nums text-[var(--advis-ink)]">
              {coords ? `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}` : 'LOCATING...'}
            </dd>
          </div>
          <div className="hud-readout flex items-center justify-between gap-3">
            <dt className="hud-reading-label text-[var(--advis-muted)]">LOCAL TEMP</dt>
            <dd className="hud-reading-value tabular-nums text-[var(--advis-ink)]">
              {temp !== null ? `${Math.round(temp)}°C` : 'SENSING...'}
            </dd>
          </div>
        </dl>
      </Panel>
      
      <Panel title="Battery">
        <div className="hud-readout flex items-baseline justify-between gap-3 font-mono">
          <span className="hud-reading-value text-[32px] leading-none tabular-nums text-[var(--advis-ink)]">
            {Math.round(batteryLevel)}<span className="ml-1 text-sm text-[var(--advis-muted)]">%</span>
          </span>
          <span className={'text-[11px] tracking-wide ' + (isCharging ? 'text-emerald-300' : 'text-[var(--advis-muted)]')}>
            {isCharging ? 'CHARGING' : 'CAPACITY'}
          </span>
        </div>
      </Panel>
    </div>
  );
}

