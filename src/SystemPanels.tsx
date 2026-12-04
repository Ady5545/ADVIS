import React, { useEffect, useState } from 'react';
import { WeatherWidget } from './WeatherWidget';
import { coreStatusText, type CoreStatus } from './useCoreStatus';

function Panel({ title, children }: { title: string, children: React.ReactNode }) {
  return (
    <section className="advis-system-tile" aria-label={title}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

import { HandTrackingData } from './useHandTracking';

export function SystemPanels({ side, coreStatus }: { side: 'left' | 'right', handTracking?: HandTrackingData, coreStatus: CoreStatus }) {
  const [time, setTime] = useState(new Date());
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [downlink, setDownlink] = useState(0);
  const [rtt, setRtt] = useState(0);
  const [memUsage, setMemUsage] = useState<number | null>(null);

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
      const used = p?.memory?.usedJSHeapSize;
      const limit = p?.memory?.jsHeapSizeLimit;
      setMemUsage(Number.isFinite(used) && Number.isFinite(limit) && used >= 0 && limit > 0
        ? Math.round(Math.min(1, used / limit) * 100)
        : null);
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
      }).catch(() => setBatteryLevel(null));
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
      <div className="advis-system-stack">
        <Panel title="Core & microphone">
          <div className="flex flex-col gap-4">
            <div>
              <div className="flex justify-between text-[10px] text-cyan-200 font-mono mb-1.5 tracking-wider">
                <span>AI MODEL</span>
                <span className={coreStatus === 'configured' ? "text-cyan-200" : "text-amber-300"}>{coreStatusText[coreStatus]}</span>
              </div>
            </div>
            
            <div>
              <div className="flex justify-between text-[10px] text-cyan-200 font-mono mb-1.5 tracking-wider">
                <span>BROWSER HEAP</span>
                <span className="text-cyan-400">{memUsage === null ? 'UNAVAILABLE' : memUsage + '%'}</span>
              </div>
              {memUsage !== null && <div className="h-1.5 bg-cyan-950/50 rounded-full overflow-hidden border border-cyan-500/20">
                <div className="h-full bg-cyan-400 transition-[width] motion-reduce:transition-none" style={{ width: `${memUsage}%` }} />
              </div>}
            </div>
            
            <div className="pt-2 border-t border-cyan-500/20">
               <div className="flex justify-between text-[10px] text-cyan-200 font-mono tracking-wider">
                 <span>MIC PERMISSION</span>
                 <span className={micStatus === 'ALLOWED' ? "text-green-400" : micStatus === 'DENIED' ? "text-red-400" : "text-yellow-400"}>
                   {micStatus}
                 </span>
               </div>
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
    <div className="advis-system-stack">
      <Panel title="Local time">
        <div className="flex flex-col items-center py-2">
          <div className="advis-clock">
            {time.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit' })}
          </div>
          <div className="text-sm text-cyan-400 font-mono tracking-[0.3em] mt-1">
            {time.getSeconds().toString().padStart(2, '0')}
          </div>
          <div className="text-[10px] text-cyan-500/70 font-mono tracking-widest mt-3 uppercase border-t border-cyan-500/20 pt-2 w-full text-center">
            {time.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}
          </div>
        </div>
      </Panel>

      <Panel title="System Status">
        <div className="flex flex-col gap-3 py-1">
          <div className="flex items-center justify-between text-[10px] font-mono tracking-wider">
            <span className="text-cyan-500/80">FRAMEWORK</span>
            <span className="text-cyan-200 truncate max-w-[100px] text-right" title={navigator.platform}>
              {/* @ts-ignore */}
              {navigator.userAgentData?.platform || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 0 ? 'iPad' : navigator.platform === 'MacIntel' ? 'macOS (ARM/x86)' : navigator.platform)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono tracking-wider">
            <span className="text-cyan-500/80">BROWSER</span>
            <span className="text-cyan-200 truncate max-w-[100px] text-right">{browserInfo}</span>
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono tracking-wider">
            <span className="text-cyan-500/80">COORDINATES</span>
            <span className="text-cyan-200">
              {coords ? `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}` : 'LOCATING...'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono tracking-wider">
            <span className="text-cyan-500/80">LOCAL TEMP</span>
            <span className="text-cyan-200">
              {temp !== null ? `${Math.round(temp)}°C` : 'SENSING...'}
            </span>
          </div>
        </div>
      </Panel>
      
      <Panel title="Device power">
        {batteryLevel === null ? <p className="text-xs text-slate-300">Battery reading unavailable.</p> : <div className="advis-battery">
          <svg aria-hidden="true" viewBox="0 0 128 128" className="w-full h-full transform -rotate-90">
            <circle cx="64" cy="64" r="50" fill="none" stroke="rgba(0,255,255,0.05)" strokeWidth="6" />
            <circle 
              cx="64" 
              cy="64" 
              r="50" 
              fill="none" 
              stroke="url(#gradient)" 
              strokeWidth="6" 
              strokeDasharray="314.15" 
              strokeDashoffset={314.15 - (314.15 * batteryLevel) / 100} 
              strokeLinecap="round"
              className="drop-shadow-[0_0_8px_rgba(0,255,255,0.8)] transition-all duration-1000" 
            />
            <defs>
              <linearGradient id="gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={isCharging ? "#4ade80" : "#00ffff"} />
                <stop offset="100%" stopColor={isCharging ? "#22c55e" : "#0066ff"} />
              </linearGradient>
            </defs>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl text-white font-mono drop-shadow-[0_0_8px_rgba(255,255,255,0.8)]">
              {Math.round(batteryLevel)}<span className="text-sm text-cyan-400">%</span>
            </span>
            <span className="text-[8px] text-cyan-500 font-mono tracking-widest mt-1">
              {isCharging ? 'CHARGING' : 'CAPACITY'}
            </span>
          </div>
        </div>}
      </Panel>
    </div>
  );
}

