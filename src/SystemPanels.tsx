import React, { useEffect, useState } from 'react';
import { WeatherWidget } from './WeatherWidget';
import { coreStatusText, type CoreStatus } from './useCoreStatus';

function Panel({ title, children }: { title: string, children: React.ReactNode }) {
  return (
    <section aria-label={title} className="w-60 overflow-hidden rounded-xl border border-[var(--advis-line)] bg-[var(--advis-surface)] p-4 text-[var(--advis-ink)] pointer-events-auto">
      <div className="mb-4 flex items-center gap-2">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
        <h2 className="text-xs font-semibold text-[var(--advis-ink)]">{title}</h2>
      </div>
      <div className="min-w-0">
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
      <div className="flex flex-col gap-4 z-10 shrink-0">
        <Panel title="Core Processing">
          <div className="flex flex-col gap-4">
            <div>
              <div className="grid gap-1 text-xs leading-relaxed">
                <span className="text-[var(--advis-muted)]">AI model</span>
                <span className={coreStatus === 'configured' ? "text-cyan-200" : "text-amber-200"}>{coreStatusText[coreStatus]}</span>
              </div>
            </div>
            
            <div>
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--advis-muted)]">Browser heap</span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--advis-ink)]">{memUsage === null ? 'UNAVAILABLE' : memUsage + '%'}</span>
              </div>
              {memUsage !== null && <div className="h-1.5 overflow-hidden rounded-full bg-cyan-400/10">
                <div className="h-full rounded-full bg-cyan-300/80 transition-[width] motion-reduce:transition-none" style={{ width: `${memUsage}%` }} />
              </div>}
            </div>
            
            <div className="border-t border-[var(--advis-line)] pt-3">
               <div className="flex items-center justify-between gap-2 text-xs">
                 <span className="text-[var(--advis-muted)]">Mic permission</span>
                 <span className={'font-mono text-[11px] ' + (micStatus === 'ALLOWED' ? "text-emerald-300" : micStatus === 'DENIED' ? "text-red-300" : "text-amber-200")}>
                   {micStatus}
                 </span>
               </div>
            </div>
          </div>
        </Panel>

        <Panel title="Atmospherics">
          <WeatherWidget />
        </Panel>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 z-10 shrink-0">
      <Panel title="Chronos Sync">
        <div className="flex flex-col items-center py-2">
          <div className="font-mono text-[32px] leading-none tracking-[0.08em] tabular-nums text-[var(--advis-ink)]">
            {time.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit' })}
          </div>
          <div className="mt-2 font-mono text-xs tracking-[0.16em] tabular-nums text-cyan-300">
            {time.getSeconds().toString().padStart(2, '0')}
          </div>
          <div className="mt-3 w-full border-t border-[var(--advis-line)] pt-3 text-center text-[11px] leading-relaxed text-[var(--advis-muted)]">
            {time.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}
          </div>
        </div>
      </Panel>

      <Panel title="System Status">
        <div className="flex flex-col gap-3 py-1">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-[var(--advis-muted)]">Framework</span>
            <span className="max-w-[115px] truncate text-right font-mono text-[11px] text-[var(--advis-ink)]" title={navigator.platform}>
              {/* @ts-ignore */}
              {navigator.userAgentData?.platform || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 0 ? 'iPad' : navigator.platform === 'MacIntel' ? 'macOS (ARM/x86)' : navigator.platform)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-[var(--advis-muted)]">Browser</span>
            <span className="max-w-[115px] truncate text-right font-mono text-[11px] text-[var(--advis-ink)]">{browserInfo}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
            <span className="text-[var(--advis-muted)]">Coordinates</span>
            <span className="font-mono text-[11px] tabular-nums text-[var(--advis-ink)]">
              {coords ? `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}` : 'LOCATING...'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-[var(--advis-muted)]">Local temp</span>
            <span className="font-mono text-[11px] tabular-nums text-[var(--advis-ink)]">
              {temp !== null ? `${Math.round(temp)}°C` : 'SENSING...'}
            </span>
          </div>
        </div>
      </Panel>
      
      <Panel title="Energy Matrix">
        <div className="relative mx-auto my-1 h-28 w-28">
          <svg aria-hidden="true" viewBox="0 0 128 128" className="h-full w-full -rotate-90">
            <circle cx="64" cy="64" r="50" fill="none" stroke="var(--advis-line)" strokeWidth="5" />
            <circle 
              cx="64" 
              cy="64" 
              r="50" 
              fill="none" 
              stroke={isCharging ? '#72d3ad' : 'var(--primary)'}
              strokeWidth="5"
              strokeDasharray="314.15" 
              strokeDashoffset={314.15 - (314.15 * batteryLevel) / 100} 
              strokeLinecap="round"
              className="transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-2xl tabular-nums text-[var(--advis-ink)]">
              {Math.round(batteryLevel)}<span className="text-sm text-[var(--advis-muted)]">%</span>
            </span>
            <span className="mt-1 text-[11px] text-[var(--advis-muted)]">
              {isCharging ? 'CHARGING' : 'CAPACITY'}
            </span>
          </div>
        </div>
      </Panel>
    </div>
  );
}

