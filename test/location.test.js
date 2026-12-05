import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLocation, normalizeWeatherLocation, normalizeWeatherCode, approximateLocation } from '../public/location.js';
test('network location retains only province and country, rejecting failures', () => {
  assert.deepEqual(normalizeLocation({ success: true, region: ' Istanbul ', country_code: 'TR', ip: '192.0.2.1', latitude: 40 }), { region: 'Istanbul', country: 'TR' });
  for (const data of [null, {}, { success: false }, { success: true, region: 'Test', country_code: 'wrong' }]) assert.equal(normalizeLocation(data), null);
});
test('weather location keeps only temperature and a valid WMO code', () => {
  assert.deepEqual(
    normalizeWeatherLocation({ success: true, region: 'Istanbul', country_code: 'TR', temp: -20.4, code: 73, latitude: 40 }),
    { region: 'Istanbul', country: 'TR', temp: -20, code: 73 }
  );
  assert.deepEqual(
    normalizeWeatherLocation({ success: true, region: 'Istanbul', country_code: 'TR', temp: 12, weather_code: 61 }),
    { region: 'Istanbul', country: 'TR', temp: 12, code: 61 }
  );
  assert.deepEqual(
    normalizeWeatherLocation({ success: true, region: 'Istanbul', country_code: 'TR', temp: 12, code: 999 }),
    { region: 'Istanbul', country: 'TR', temp: 12 }
  );
  assert.equal(normalizeWeatherLocation({ success: true, region: 'Istanbul', country_code: 'TR' }), null);
  assert.equal(normalizeWeatherCode(61), 61);
  assert.equal(normalizeWeatherCode(999), null);
  assert.equal(normalizeWeatherCode(null), null);
  assert.equal(normalizeWeatherCode('  '), null);
});
test('weather location keeps measured precipitation, wind and cloud cover', () => {
  assert.deepEqual(
    normalizeWeatherLocation({
      success: true, region: 'Istanbul', country_code: 'TR', temp: 12, code: 63,
      precipitation: 4.26, snowfall: 0, wind_speed_10m: 18.44, cloud_cover: 88, latitude: 40
    }),
    { region: 'Istanbul', country: 'TR', temp: 12, code: 63, precip: 4.3, snow: 0, wind: 18.4, cloud: 88 }
  );
  // Aliases used by Open-Meteo are understood too.
  assert.deepEqual(
    normalizeWeatherLocation({ success: true, region: 'Ankara', country_code: 'TR', temp: 3, weather_code: 71, rain: 1.25, snow: 2.5 }),
    { region: 'Ankara', country: 'TR', temp: 3, code: 71, precip: 1.3, snow: 2.5 }
  );
  // Negative and malformed metrics are discarded instead of poisoning the effects.
  assert.deepEqual(
    normalizeWeatherLocation({
      success: true, region: 'Izmir', country_code: 'TR', temp: 21, code: 61,
      precipitation: -3, wind_speed_10m: 'gusty', cloud_cover: 40
    }),
    { region: 'Izmir', country: 'TR', temp: 21, code: 61, cloud: 40 }
  );
  // Metrics are bounded so a broken feed cannot wreck the animation budget.
  const extreme = normalizeWeatherLocation({
    success: true, region: 'Izmir', country_code: 'TR', temp: 21, code: 99,
    precipitation: 900, snowfall: 900, wind_speed_10m: 900, cloud_cover: 900
  });
  assert.equal(extreme.precip, 30);
  assert.equal(extreme.snow, 20);
  assert.equal(extreme.wind, 120);
  assert.equal(extreme.cloud, 100);
});
test('unavailable location service never blocks participation', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Offline'); };
  try { assert.equal(await approximateLocation(), null); } finally { globalThis.fetch = original; }
});
