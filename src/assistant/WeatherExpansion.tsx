import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, MapPin, Sun, X } from 'lucide-react';
import { anchoredPreview, dashboardForecast, originTransform, parseWeatherSnapshot, weatherForecastUrl, type WeatherDay, type WeatherSnapshot } from './weatherExpansionModel';
import './weatherExpansion.css';

type WeatherState = {
  stage: 'idle' | 'locating' | 'loading' | 'ready' | 'error';
  snapshot?: WeatherSnapshot;
  message?: string;
};
const untouched: WeatherState = { stage: 'idle' };
let weather = untouched;
const listeners = new Set<() => void>();
const readWeather = () => weather;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
function publish(next: WeatherState) {
  weather = next;
  listeners.forEach(listener => listener());
}
export function useLocalWeather() {
  return useSyncExternalStore(subscribe, readWeather, () => untouched);
}

function requestLocationWeather() {
  if (weather.stage === 'locating' || weather.stage === 'loading') return;
  const { snapshot } = weather;
  const fail = (message: string) => publish({ stage: 'error', snapshot, message });
  if (!navigator.geolocation) { fail('This browser cannot share a device location.'); return; }
  publish({ stage: 'locating', snapshot });
  try {
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      publish({ stage: 'loading', snapshot });
      const abort = new AbortController();
      const timer = window.setTimeout(() => abort.abort(), 10000);
      try {
        const response = await fetch(weatherForecastUrl(coords.latitude, coords.longitude), {
          signal: abort.signal, credentials: 'omit', referrerPolicy: 'no-referrer',
        });
        if (!response.ok) throw new Error('Weather service failed.');
        const next = parseWeatherSnapshot(await response.json());
        if (!next) { fail('Open-Meteo did not return usable weather for this location.'); return; }
        publish({ stage: 'ready', snapshot: next });
      } catch {
        fail('Could not load weather from Open-Meteo. Check your connection and try again.');
      } finally { window.clearTimeout(timer); }
    }, error => fail(error.code === 1 ? 'Location permission was not granted.' : 'Could not get a device location.'), {
      enableHighAccuracy: false, timeout: 12000, maximumAge: 300000,
    });
  } catch { fail('The browser could not open location access.'); }
}

const longDay = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const fromDay = (date: string) => new Date(date + 'T12:00:00Z');
const degrees = (value: number) => Math.round(value) + '°C';

function condition(code: number | null) {
  if (code === 0) return { label: 'Clear sky', Icon: Sun };
  if (code === 1 || code === 2) return { label: 'Partly cloudy', Icon: Cloud };
  if (code === 3) return { label: 'Overcast', Icon: Cloud };
  if (code === 45 || code === 48) return { label: 'Fog', Icon: CloudFog };
  if ([51, 53, 55, 56, 57].includes(code ?? -1)) return { label: 'Drizzle', Icon: CloudRain };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code ?? -1)) return { label: 'Rain', Icon: CloudRain };
  if ([71, 73, 75, 77, 85, 86].includes(code ?? -1)) return { label: 'Snow', Icon: CloudSnow };
  if ([95, 96, 99].includes(code ?? -1)) return { label: 'Thunderstorms', Icon: CloudLightning };
  return { label: 'Condition not reported', Icon: Cloud };
}

const quietMotion = (anchor?: HTMLElement | null) =>
  Boolean(anchor?.closest("[data-advis-quiet='true'], [data-advis-reduced='true']")) ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const easing = 'cubic-bezier(0.23, 1, 0.32, 1)';
const transformed = (rect: NonNullable<ReturnType<typeof originTransform>>) =>
  'translate(' + rect.x + 'px,' + rect.y + 'px) scale(' + rect.scaleX + ',' + rect.scaleY + ')';

function DayDetails({ day }: { day: WeatherDay }) {
  const { label, Icon } = condition(day.code);
  return <>
    <p className="advis-weather-condition"><Icon size={18} aria-hidden="true" />{label}</p>
    <dl className="advis-weather-metrics">
      <div><dt>High</dt><dd>{degrees(day.high)}</dd></div>
      <div><dt>Low</dt><dd>{degrees(day.low)}</dd></div>
    </dl>
  </>;
}

type WeatherPeek = { day: WeatherDay | null; anchor: HTMLButtonElement; still: boolean };

export function WeatherExpansion({ compact = false, instrument = false }: { compact?: boolean; instrument?: boolean }) {
  const state = useLocalWeather();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const openedFrom = useRef<DOMRect | null>(null);
  const animation = useRef<Animation | null>(null);
  const closing = useRef(false);
  const peekTimer = useRef<number | undefined>(undefined);
  const peekPanel = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState<WeatherPeek | null>(null);
  const [view, setView] = useState<{ date: string | null } | null>(null);

  const current = state.snapshot?.current;
  const days = state.snapshot?.days ?? [];
  const currentDate = current?.at?.slice(0, 10);
  const forecastCards = instrument ? dashboardForecast(state.snapshot)
    : (currentDate ? days.filter(day => day.date > currentDate) : days).slice(0, 3)
      .map(day => ({ label: shortDay.format(fromDay(day.date)), day }));
  const selected = view?.date ? days.find(day => day.date === view.date) : null;
  const { label: summary, Icon: SummaryIcon } = condition(current?.code ?? null);
  const pending = state.stage === 'locating' || state.stage === 'loading';

  function clearPeek() {
    window.clearTimeout(peekTimer.current);
    setPeek(null);
  }
  function hoverWeather(day: WeatherDay | null, event: PointerEvent<HTMLButtonElement>) {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    if (event.pointerType !== 'mouse' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches || view) return;
    const anchor = event.currentTarget;
    window.clearTimeout(peekTimer.current);
    if (peek?.anchor === anchor) return;
    peekTimer.current = window.setTimeout(() => {
      if (!anchor.isConnected || !anchor.matches(':hover') || document.querySelector('dialog[open]')) return;
      setPeek({ day, anchor, still: quietMotion(anchor) });
    }, day ? 320 : 200);
  }
  function leavePeek() {
    window.clearTimeout(peekTimer.current);
    if (peekPanel.current?.contains(document.activeElement)) return;
    peekTimer.current = window.setTimeout(() => setPeek(null), 220);
  }
  useLayoutEffect(() => {
    const panel = peekPanel.current;
    if (!peek || !panel) return;
    const place = () => {
      const pos = anchoredPreview(peek.anchor.getBoundingClientRect(),
        { width: window.innerWidth, height: window.innerHeight },
        { width: panel.offsetWidth, height: panel.offsetHeight }, 0);
      panel.style.left = pos.left + 'px';
      panel.style.top = pos.top + 'px';
    };
    place();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place);
    observer?.observe(panel);
    return () => observer?.disconnect();
  }, [peek]);
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (peek && peekPanel.current?.contains(document.activeElement)) peek.anchor.focus({ preventScroll: true });
      clearPeek();
    };
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && peekPanel.current?.contains(event.target)) return;
      clearPeek();
    };
    window.addEventListener('keydown', dismiss);
    window.addEventListener('resize', clearPeek);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', dismiss);
      window.removeEventListener('resize', clearPeek);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [peek]);
  useEffect(() => () => { window.clearTimeout(peekTimer.current); animation.current?.cancel(); }, []);

  function openDetails(date: string | null, anchor: HTMLButtonElement) {
    clearPeek();
    trigger.current = anchor;
    openedFrom.current = anchor.getBoundingClientRect();
    closing.current = false;
    setView({ date });
  }

  function finishClose() {
    dialog.current?.close();
    animation.current?.cancel();
    animation.current = null;
    closing.current = false;
    setView(null);
    const anchor = trigger.current;
    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
  }

  function closeDetails() {
    const el = dialog.current;
    const anchor = trigger.current;
    if (!el?.open || closing.current) return;
    if (!anchor?.isConnected || quietMotion(anchor) || typeof el.animate !== 'function') { finishClose(); return; }
    const currentTransform = getComputedStyle(el).transform;
    const currentOpacity = getComputedStyle(el).opacity;
    animation.current?.cancel();
    const offset = originTransform(anchor.getBoundingClientRect(), el.getBoundingClientRect());
    if (!offset) { finishClose(); return; }
    closing.current = true;
    const next = el.animate([
      { transform: currentTransform, opacity: currentOpacity },
      { transform: transformed(offset), opacity: 0 },
    ], { duration: 180, easing, fill: 'forwards' });
    animation.current = next;
    void next.finished.then(() => { if (animation.current === next) finishClose(); }, () => {});
  }

  useLayoutEffect(() => {
    const el = dialog.current;
    if (!view || !el || el.open) return;
    el.showModal();
    closeButton.current?.focus({ preventScroll: true });
    const source = openedFrom.current;
    if (source && !quietMotion(trigger.current) && typeof el.animate === 'function') {
      const offset = originTransform(source, el.getBoundingClientRect());
      if (offset) animation.current = el.animate([
        { transform: transformed(offset), opacity: 0.1 }, { transform: 'none', opacity: 1 },
      ], { duration: 240, easing });
    }
  }, [view]);

  return <div className="advis-weather" data-weather-instrument={instrument || undefined} data-weather-compact={compact || undefined}>
    <button type="button" aria-haspopup="dialog" aria-controls={id + '-dialog'}
      aria-label="Open local weather" title={compact ? "Local weather" : undefined} className="advis-weather-open"
      onPointerOver={instrument ? event => hoverWeather(null, event) : undefined}
      onPointerLeave={instrument ? leavePeek : undefined}
      onClick={event => openDetails(null, event.currentTarget)}>
      <SummaryIcon size={25} aria-hidden="true" />
      {!compact && <><span>{current ? <strong>{degrees(current.temperature)}</strong> : <strong>{instrument ? 'Weather' : 'Local weather'}</strong>}
        <small>{current ? summary : pending ? 'Loading weather…' : instrument ? 'View forecast' : 'View conditions and forecast'}</small></span>
      <ChevronRight size={17} aria-hidden="true" /></>}
    </button>
    {!compact && forecastCards.length > 0 && <ul className="advis-weather-days" aria-label="Forecast days">
      {forecastCards.map(({ day, label: dayLabel }) => {
        const { Icon, label } = condition(day?.code ?? null);
        return <li key={instrument ? dayLabel : day?.date ?? dayLabel}><button type="button" aria-haspopup="dialog" aria-controls={id + '-dialog'}
          aria-label={day ? 'Open weather for ' + (instrument ? dayLabel + ', ' : '')
            + longDay.format(fromDay(day.date)) + ', ' + label : 'Open local weather for ' + dayLabel}
          onPointerOver={day ? event => hoverWeather(day, event) : undefined} onPointerLeave={leavePeek}
          onClick={event => openDetails(day?.date ?? null, event.currentTarget)}>
          {day ? <time dateTime={day.date}>{dayLabel}</time> : <span>{dayLabel}</span>}
          <Icon size={15} aria-hidden="true" />
          <span>{day ? `${Math.round(day.high)}° / ${Math.round(day.low)}°` : 'Not loaded'}</span>
        </button></li>;
      })}
    </ul>}
    {!compact && current?.wind != null && <p className="advis-weather-muted">{Math.round(current.wind)} km/h wind</p>}

    {peek && createPortal(<div ref={peekPanel} className="advis-weather-peek-bridge"
      onPointerOver={() => window.clearTimeout(peekTimer.current)} onPointerLeave={leavePeek}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(':hover')) clearPeek();
      }}>
      <div className={`advis-weather-peek${peek.day ? '' : ' advis-weather-outlook'}`}
        role={peek.day ? undefined : 'region'} aria-label={peek.day ? undefined : 'Weather outlook'}
        aria-hidden={peek.day ? true : undefined} data-weather-still={peek.still || undefined}>
      {peek.day ? <>
        <p className="advis-weather-peek-heading">{longDay.format(fromDay(peek.day.date))}</p>
        <DayDetails day={peek.day} />
      </> : <>
        <p className="advis-weather-peek-heading">Local weather</p>
        {current ? <p className="advis-weather-condition">
          <SummaryIcon size={22} aria-hidden="true" /><strong>{degrees(current.temperature)}</strong> {summary}
        </p> : <p className="advis-weather-muted">No local forecast loaded yet.</p>}
        <ul className="advis-weather-outlook-days" aria-label="Three-day outlook">
          {forecastCards.map(({ day, label }) => <li key={label}>
            <strong>{label}</strong>
            {day ? <DayDetails day={day} /> : <span className="advis-weather-muted">Not loaded</span>}
          </li>)}
        </ul>
        <button type="button" className="advis-weather-outlook-action" onClick={() => openDetails(null, peek.anchor)}>
          {state.snapshot ? 'Open full forecast' : 'Open location options'} <ChevronRight size={16} aria-hidden="true" />
        </button>
      </>}
      </div>
    </div>, document.body)}

    <dialog id={id + '-dialog'} ref={dialog} className="advis-weather-dialog" aria-labelledby={id + '-title'}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); closeDetails(); }}>
      {view && <div className="advis-weather-detail">
        <header>
          <h3 id={id + '-title'}>{selected ? longDay.format(fromDay(selected.date)) : 'Local weather'}</h3>
          <button ref={closeButton} type="button" onClick={closeDetails} aria-label="Close weather details" className="advis-weather-close">
            <X size={21} aria-hidden="true" />
          </button>
        </header>
        {selected && <DayDetails day={selected} />}
        {view.date && !selected && <p>No forecast data is available for that day.</p>}
        {!view.date && (current ? <>
          <p className="advis-weather-condition"><SummaryIcon size={26} aria-hidden="true" /><strong>{degrees(current.temperature)}</strong>{summary}
            {current.wind !== null && <span>· {Math.round(current.wind)} km/h wind</span>}</p>
          {current.at && <p className="advis-weather-muted">Current data time: <time dateTime={current.at}>{current.at.replace('T', ' ')}</time> (forecast location)</p>}
        </> : <p>Current conditions are unavailable.</p>)}
        {!view.date && (days.length > 0 || instrument ? <ul className="advis-weather-detail-list" aria-label="Local weather forecast">
          {forecastCards.map(({ label, day }) => <li key={label}>
            <div><strong>{label}</strong>{day && <time className="block" dateTime={day.date}>{longDay.format(fromDay(day.date))}</time>}</div>
            {day ? <DayDetails day={day} /> : <span className="advis-weather-muted">Not available</span>}
          </li>)}
        </ul> : <p>No forecast data has been loaded.</p>)}
        {pending && <p role="status">{state.stage === 'locating' ? 'Waiting for a device location…' : 'Loading Open-Meteo weather…'}</p>}
        {state.message && <p role="alert">{state.message}{state.snapshot ? ' The previously loaded weather is still shown.' : ''}</p>}
        {!view.date && <div className="advis-weather-actions">
          <button type="button" onClick={requestLocationWeather} disabled={pending}>
            <MapPin size={16} aria-hidden="true" /> {state.snapshot ? 'Refresh with device location' : 'Use device location'}
          </button>
          <p className="advis-weather-muted">Only after you choose this, an approximate device location is sent to Open-Meteo.</p>
        </div>}
        {state.snapshot && <p className="advis-weather-source">Weather data: <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>.</p>}
      </div>}
    </dialog>
  </div>;
}
