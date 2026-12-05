type Rect = { left: number; top: number; width: number; height: number };
type Size = { width: number; height: number };
export type WeatherDay = { date: string; code: number; high: number; low: number };
export type WeatherCurrent = { at: string | null; temperature: number; code: number | null; wind: number | null };
export type WeatherSnapshot = { current: WeatherCurrent | null; days: WeatherDay[]; forecastStart: string | null };

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const numeric = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const codeNumber = (value: unknown): value is number => numeric(value) && Number.isInteger(value) && value >= 0 && value <= 99;
const validDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const validTime = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value) && validDay(value.slice(0, 10));

export function parseWeatherSnapshot(value: unknown): WeatherSnapshot | null {
  const payload = record(value);
  const currentPayload = record(payload.current ?? payload.current_weather);
  const temperature = currentPayload.temperature_2m ?? currentPayload.temperature;
  const currentCode = currentPayload.weather_code ?? currentPayload.weathercode;
  const currentWind = currentPayload.wind_speed_10m ?? currentPayload.windspeed;
  const current = numeric(temperature) ? {
    temperature,
    code: codeNumber(currentCode) ? currentCode : null,
    wind: numeric(currentWind) && currentWind >= 0 ? currentWind : null,
    at: validTime(currentPayload.time) ? currentPayload.time : null,
  } : null;

  const daily = record(payload.daily);
  const codes = array(daily.weather_code ?? daily.weathercode);
  const highs = array(daily.temperature_2m_max);
  const lows = array(daily.temperature_2m_min);
  const dates = array(daily.time);
  const seen = new Set<string>();
  const days: WeatherDay[] = [];
  for (let i = 0; i < Math.min(dates.length, 4); i++) {
    const date = dates[i], code = codes[i], high = highs[i], low = lows[i];
    if (!validDay(date) || seen.has(date) || !codeNumber(code) || !numeric(high) || !numeric(low) || high < low) continue;
    seen.add(date);
    days.push({ date, code, high, low });
  }
  const forecastStart = validTime(currentPayload.time) ? currentPayload.time.slice(0, 10)
    : validDay(dates[0]) ? dates[0] : null;
  return current || days.length ? { current, days, forecastStart } : null;
}

export const dashboardForecastLabels = ['Today', 'Tomorrow', 'Day after'] as const;

/** Keep calendar slots fixed when the feed omits an individual day. */
export function dashboardForecast(snapshot?: WeatherSnapshot) {
  const firstDay = snapshot?.forecastStart;
  return dashboardForecastLabels.map((label, offset) => {
    if (!firstDay) return { label, day: undefined };
    const date = new Date(firstDay + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + offset);
    const iso = date.toISOString().slice(0, 10);
    return { label, day: snapshot?.days.find(day => day.date === iso) };
  });
}

export function weatherForecastUrl(latitude: number, longitude: number) {
  if (!numeric(latitude) || !numeric(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error('A valid location is required.');
  }
  const query = new URLSearchParams({
    latitude: latitude.toFixed(2), longitude: longitude.toFixed(2),
    current: 'temperature_2m,weather_code,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min',
    temperature_unit: 'celsius', wind_speed_unit: 'kmh', forecast_days: '3', timezone: 'auto',
  });
  return 'https://api.open-meteo.com/v1/forecast?' + query;
}

export function originTransform(source: Rect, destination: Rect) {
  if (source.width <= 0 || source.height <= 0 || destination.width <= 0 || destination.height <= 0) return null;
  return {
    x: source.left + source.width / 2 - destination.left - destination.width / 2,
    y: source.top + source.height / 2 - destination.top - destination.height / 2,
    scaleX: source.width / destination.width,
    scaleY: source.height / destination.height,
  };
}

export function anchoredPreview(anchor: Rect, viewport: Size, card: Size, gap = 8) {
  const margin = 10;
  const right = anchor.left + anchor.width + gap;
  const left = right + card.width <= viewport.width - margin ? right : anchor.left - card.width - gap;
  const clamp = (value: number, maximum: number) => Math.max(margin, Math.min(value, maximum));
  return {
    left: clamp(left, viewport.width - card.width - margin),
    top: clamp(anchor.top, viewport.height - card.height - margin),
  };
}
