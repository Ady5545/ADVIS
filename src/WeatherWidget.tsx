import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Sun, Cloud, CloudRain, CloudLightning, CloudSnow, Wind, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface WeatherData {
  temperature: number;
  weathercode: number;
  windspeed: number;
  forecast?: {
    time: string[];
    weathercode: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
  };
}

export function WeatherWidget() {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [hoverRect, setHoverRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    // We only fetch weather on mount
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            const { latitude, longitude } = position.coords;
            const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current_weather=true&daily=weathercode,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=4`);
            const data = await res.json();
            if (data.current_weather) {
              setWeather({
                ...data.current_weather,
                forecast: data.daily
              });
            } else {
              setError('NO DATA');
            }
          } catch (err) {
            setError('API ERR');
          } finally {
            setLoading(false);
          }
        },
        (err) => {
          setError('LOC DENIED');
          setLoading(false);
        }
      );
    } else {
      setError('NO GEO');
      setLoading(false);
    }
  }, []);

  const getWeatherIcon = (code: number, size: number = 32) => {
    // WMO Weather interpretation codes
    if (code === 0) return <Sun aria-hidden="true" className="text-cyan-100" size={size} />;
    if (code >= 1 && code <= 3) return <Cloud aria-hidden="true" className="text-cyan-200" size={size} />;
    if (code >= 51 && code <= 67) return <CloudRain aria-hidden="true" className="text-blue-300" size={size} />;
    if (code >= 71 && code <= 77) return <CloudSnow aria-hidden="true" className="text-slate-100" size={size} />;
    if (code >= 95 && code <= 99) return <CloudLightning aria-hidden="true" className="text-cyan-100" size={size} />;
    return <Cloud aria-hidden="true" className="text-cyan-200" size={size} />;
  };

  const getStatusText = (code: number) => {
    if (code === 0) return 'CLEAR';
    if (code >= 1 && code <= 3) return 'CLOUDY';
    if (code >= 51 && code <= 67) return 'PRECIPITATION';
    if (code >= 71 && code <= 77) return 'SNOWFALL';
    if (code >= 95 && code <= 99) return 'STORM';
    return 'ATMOSPHERE';
  };

  return (
    <div className="hud-weather flex min-w-0 flex-col gap-3">
      {loading ? (
        <div role="status" className="hud-weather-status flex min-h-12 items-center gap-2 text-sm leading-relaxed text-[var(--advis-muted)]">
          <Loader2 aria-hidden="true" className="shrink-0 animate-spin text-cyan-200 motion-reduce:animate-none" size={16} />
          <span>Loading weather…</span>
        </div>
      ) : error ? (
        <div role="status" className="hud-weather-status grid min-h-12 content-center gap-1.5">
          <span className="text-sm leading-relaxed text-[var(--advis-muted)]">Weather unavailable</span>
          <span className="font-mono text-[11px] tracking-wide text-amber-200">{error}</span>
        </div>
      ) : weather ? (
        <>
          <div className="hud-readout flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-2">
              <span className="hud-reading-value font-mono text-[36px] leading-none tabular-nums text-[var(--advis-ink)]">
                {Math.round(weather.temperature)}°
              </span>
              <span className="hud-reading-label font-mono text-[11px] tracking-wide text-[var(--advis-muted)]">
                {getStatusText(weather.weathercode)}
              </span>
            </div>
            <div className="shrink-0">
              {getWeatherIcon(weather.weathercode, 32)}
            </div>
          </div>
          
          {weather.forecast && weather.forecast.time && (
            <div className="hud-weather-forecast mt-1 grid grid-cols-3 gap-1.5 border-t border-[var(--advis-line)] pt-3">
              {[1, 2, 3].map(i => {
                const date = new Date(weather.forecast!.time[i] + 'T12:00:00');
                const dayName = date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
                const isHovered = hoveredDay === i;
                const deltaX = hoverRect ? (hoverRect.left + hoverRect.width / 2) - window.innerWidth / 2 : 0;
                const deltaY = hoverRect ? (hoverRect.top + hoverRect.height / 2) - window.innerHeight / 2 : 300;
                
                return (
                  <button
                    type="button"
                    key={i} 
                    aria-expanded={isHovered}
                    aria-label={date.toLocaleDateString('en-US', { weekday: 'long' }) + ', ' + getStatusText(weather.forecast!.weathercode[i]) + ', high ' + Math.round(weather.forecast!.temperature_2m_max[i]) + ' degrees, low ' + Math.round(weather.forecast!.temperature_2m_min[i]) + ' degrees'}
                    className="relative flex min-h-[84px] min-w-0 flex-col items-center justify-center gap-2 border-l border-[var(--advis-line)] px-1 py-1.5 first:border-l-0 hover:bg-cyan-400/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-200"
                    onMouseEnter={(e) => {
                      setHoveredDay(i);
                      setHoverRect(e.currentTarget.getBoundingClientRect());
                    }}
                    onMouseLeave={() => {
                      setHoveredDay(null);
                    }}
                    onBlur={() => {
                      if (hoveredDay === i) setHoveredDay(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape' || hoveredDay !== i) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setHoveredDay(null);
                    }}
                    onClick={(e) => {
                      if (hoveredDay === i) {
                        setHoveredDay(null);
                      } else {
                        setHoveredDay(i);
                        setHoverRect(e.currentTarget.getBoundingClientRect());
                      }
                    }}
                  >
                    <span className="font-mono text-[11px] tracking-wide text-[var(--advis-muted)]">{dayName}</span>
                    {getWeatherIcon(weather.forecast!.weathercode[i], 16)}
                    <span className="flex gap-1 font-mono text-[11px] tabular-nums">
                      <span className="text-[var(--advis-ink)]">{Math.round(weather.forecast!.temperature_2m_max[i])}°</span>
                      <span className="text-[var(--advis-muted)]">{Math.round(weather.forecast!.temperature_2m_min[i])}°</span>
                    </span>

                    {createPortal(
                      <AnimatePresence>
                        {isHovered && (
                          <div className="fixed inset-0 z-[9999] pointer-events-none flex items-center justify-center">
                            <motion.div
                              initial={{ opacity: 0, scaleY: 0.1, scaleX: 0.1, x: deltaX, y: deltaY, filter: 'blur(20px)', borderRadius: '100%' }}
                              animate={{ opacity: 1, scaleY: 1, scaleX: 1, x: 0, y: 0, filter: 'blur(0px)', borderRadius: '4px' }}
                              exit={{ opacity: 0, scaleY: 0.1, scaleX: 0.1, x: deltaX, y: deltaY, filter: 'blur(20px)', borderRadius: '100%' }}
                              transition={{ type: "spring", stiffness: 200, damping: 20, mass: 1 }}
                              className="hud-weather-detail relative flex max-h-[80dvh] w-[min(22rem,88vw)] flex-col items-center justify-center overflow-auto border border-cyan-300/50 bg-[#071822] p-6 font-mono text-cyan-100 shadow-2xl"
                            >
                              <span className="mb-2 text-center text-xl font-medium tracking-wide text-cyan-50">
                                {date.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase()}
                              </span>
                              <span className="mb-5 text-xs tracking-wide text-[var(--advis-muted)]">
                                {getStatusText(weather.forecast!.weathercode[i])}
                              </span>
                              
                              {getWeatherIcon(weather.forecast!.weathercode[i], 48)}
                              
                              <div className="mt-5 flex w-full justify-center gap-10 border-t border-cyan-400/20 pt-4">
                                <div className="flex flex-col items-center">
                                  <span className="mb-1 text-[11px] text-[var(--advis-muted)]">HIGH</span>
                                  <span className="text-3xl tabular-nums text-cyan-50">{Math.round(weather.forecast!.temperature_2m_max[i])}°</span>
                                </div>
                                <div className="flex flex-col items-center">
                                  <span className="mb-1 text-[11px] text-[var(--advis-muted)]">LOW</span>
                                  <span className="text-3xl tabular-nums text-cyan-200">{Math.round(weather.forecast!.temperature_2m_min[i])}°</span>
                                </div>
                              </div>
                            </motion.div>
                          </div>
                        )}
                      </AnimatePresence>,
                      document.body
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="hud-readout mt-1 flex items-center justify-between gap-2 border-t border-[var(--advis-line)] pt-3 font-mono text-[11px] text-[var(--advis-muted)]">
            <div className="flex items-center gap-1.5 text-cyan-100">
              <Wind aria-hidden="true" size={14} />
              <span>{weather.windspeed} KM/H</span>
            </div>
            <span>LOCAL ENV</span>
          </div>
        </>
      ) : null}
    </div>
  );
}
