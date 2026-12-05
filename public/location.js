// Approximate network location only; never persist IP addresses or coordinates.
export function normalizeLocation(data) {
  if (data?.success !== true) return null;
  const clean = value => typeof value === 'string' ? value.trim().slice(0, 80) : '';
  const region = clean(data.region), country = clean(data.country_code);
  if (!region || !/^[A-Z]{2}$/.test(country)) return null;
  return { region, country };
}

function roundTemp(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

// Measured weather metrics used by the ambient effects to scale their
// intensity. Values are clamped to a sane range and rounded to one decimal.
function metric(value, max) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(Math.min(n, max) * 10) / 10;
}

const METRICS = [
  ['precip', 30, ['precip', 'precipitation', 'rain']],
  ['snow', 20, ['snow', 'snowfall']],
  ['wind', 120, ['wind', 'wind_speed_10m']],
  ['cloud', 100, ['cloud', 'cloud_cover']]
];

function pickMetrics(data) {
  const result = {};
  for (const [key, max, sources] of METRICS) {
    let value = null;
    for (const source of sources) {
      if (data?.[source] !== undefined && data?.[source] !== null) { value = data[source]; break; }
    }
    const clean = metric(value, max);
    if (clean !== null) result[key] = clean;
  }
  return result;
}

export function normalizeWeatherCode(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 99 ? Math.round(n) : null;
}

export function normalizeWeatherLocation(data) {
  const location = normalizeLocation(data);
  if (!location) return null;
  const temp = roundTemp(data?.temp);
  if (temp === null) return null;
  const code = normalizeWeatherCode(data?.code ?? data?.weather_code);
  return { ...location, temp, ...(code === null ? {} : { code }), ...pickMetrics(data) };
}

async function fetchWeather(latitude, longitude) {
  const lat = Number(latitude), lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,weather_code,precipitation,snowfall,wind_speed_10m,cloud_cover&temperature_unit=celsius`;
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(5000) });
  if (!response.ok) return null;
  const data = await response.json();
  const temp = roundTemp(data?.current?.temperature_2m);
  if (temp === null) return null;
  const code = normalizeWeatherCode(data?.current?.weather_code);
  const metrics = pickMetrics(data?.current);
  return { temp, ...(code === null ? {} : { code }), ...metrics };
}

let pending;
export function approximateLocation() {
  if (pending) return pending;
  pending = (async () => {
    try {
      const cached = JSON.parse(sessionStorage.getItem('bi-network-location') || 'null');
      if (cached && Date.now() - cached.at < 3600000) {
        const value = normalizeWeatherLocation({ success: true, ...cached.value, country_code: cached.value.country });
        if (value) return value;
      }
    } catch {}
    try {
      const response = await fetch('https://ipwho.is/?fields=success,region,country_code,latitude,longitude', { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(5000) });
      if (!response.ok) return null;
      const data = await response.json();
      const location = normalizeLocation(data);
      if (!location) return null;
      const weather = await fetchWeather(data.latitude, data.longitude);
      if (!weather) return null;
      const value = { ...location, ...weather };
      try { sessionStorage.setItem('bi-network-location', JSON.stringify({ at: Date.now(), value })); } catch {}
      return value;
    } catch { return null; }
  })();
  return pending;
}
