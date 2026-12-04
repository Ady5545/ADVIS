import { useEffect, useState } from 'react';
import { CalendarDays, Compass, ListChecks } from 'lucide-react';
import { WeatherExpansion } from './WeatherExpansion';

function LocalClock({ quiet }: { quiet: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    function sync() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const next = new Date();
      setNow(next);
      timer = window.setTimeout(sync, 60_000 - next.getTime() % 60_000);
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  const minute = now.getMinutes();
  const hourAngle = 30 * (now.getHours() % 12 + minute / 60);
  const minuteAngle = minute * 6;
  return <section className="advis-time-instrument" aria-label="Local time">
    {!quiet && <svg className="advis-time-dial" aria-hidden="true" viewBox="0 0 120 120" fill="none">
      <circle className="advis-time-track" cx="60" cy="60" r="54" pathLength="60" strokeDasharray=".26 .74" />
      {Array.from({ length: 12 }, (_, hour) => <path key={hour}
        d={hour % 3 === 0 ? 'M60 10v9' : 'M60 12v5'} transform={`rotate(${hour * 30} 60 60)`} />)}
      <path className="advis-hour-hand" d="M60 64V34" transform={`rotate(${hourAngle} 60 60)`} />
      <path className="advis-minute-hand" d="M60 66V22" transform={`rotate(${minuteAngle} 60 60)`} />
      <circle cx="60" cy="60" r="2.7" fill="currentColor" />
    </svg>}
    <div className="advis-time-readout">
      <span className="advis-instrument-label">Local time</span>
      <time dateTime={now.toISOString()}>{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}</time>
      <span className="advis-time-date">{now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</span>
    </div>
  </section>;
}

export function FlightDeckWidgets({ quiet }: { quiet: boolean }) {
  return <>
    <LocalClock quiet={quiet} />
    <section className="advis-weather-instrument" aria-label="Weather">
      <span className="advis-instrument-label" aria-hidden="true">Atmosphere</span>
      <WeatherExpansion instrument />
    </section>
  </>;
}

export function FlightDeckToday({ onOpen }: { onOpen: (section: string) => void }) {
  return <nav className="advis-deck-today" aria-label="Quick access">
    <button type="button" onClick={() => onOpen('daily')}><ListChecks size={17} aria-hidden="true" />Daily Briefing</button>
    <button type="button" onClick={() => onOpen('reminders')}><CalendarDays size={17} aria-hidden="true" />Reminders</button>
    <button type="button" onClick={() => onOpen('guide')}><Compass size={17} aria-hidden="true" />Jarvis Guide</button>
  </nav>;
}
