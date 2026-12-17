const GOMEL_LAT = 52.4345;
const GOMEL_LON = 30.9754;
const TIMEZONE = 'Europe/Minsk';
const MET_NO_URL = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${GOMEL_LAT}&lon=${GOMEL_LON}`;
const USER_AGENT = 'NavalivayCRM/1.0 (https://navalivay.store; admin@navalivay.store)';

const CACHE_TTL_MS = 20 * 60 * 1000; // 20 минут
const STALE_TTL_MS = 3 * 60 * 60 * 1000; // 3 часа fallback при временной недоступности
const FETCH_TIMEOUT_MS = 8000;

let cachedPayload = null;
let cachedAt = 0;
let pendingRequest = null;

const minskDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const minskHourFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIMEZONE,
  hour: '2-digit',
  hour12: false,
});

const minskTimeLabelFormatter = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
});

function getMinskDateStr(date) {
  return minskDateFormatter.format(date);
}

function getMinskHour(date) {
  const parsed = Number.parseInt(minskHourFormatter.format(date), 10);
  return Number.isFinite(parsed) ? parsed % 24 : 12;
}

function addCalendarDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  const yy = next.getUTCFullYear();
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(next.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function calculateFeelsLike(tempC, windMs, humidityPct) {
  if (!Number.isFinite(tempC)) return null;
  const wind = Number.isFinite(windMs) ? Math.max(0, windMs) : 0;
  const rh = Number.isFinite(humidityPct) ? Math.min(100, Math.max(0, humidityPct)) : 65;

  if (tempC <= 10 && wind > 1.3) {
    const windKmh = wind * 3.6;
    const wc =
      13.12 +
      0.6215 * tempC -
      11.37 * Math.pow(windKmh, 0.16) +
      0.3965 * tempC * Math.pow(windKmh, 0.16);
    return Math.round(wc);
  }

  const e = (rh / 100) * 6.105 * Math.exp((17.27 * tempC) / (237.7 + tempC));
  const apparent = tempC + 0.33 * e - 0.7 * wind - 4.0;
  return Math.round(apparent);
}

function describeSymbol(symbolCode = '') {
  const raw = String(symbolCode || '').trim().toLowerCase();
  const isNight = raw.endsWith('_night');
  const base = raw.replace(/_(day|night|polartwilight)$/, '');

  if (base.includes('thunder')) {
    return { label: 'Гроза', icon: 'thunder' };
  }
  if (base.includes('sleet')) {
    return { label: 'Дождь со снегом', icon: 'sleet' };
  }
  if (base.startsWith('heavysnow')) {
    return { label: 'Сильный снег', icon: 'snow' };
  }
  if (base.startsWith('lightsnow')) {
    return { label: 'Небольшой снег', icon: 'snow' };
  }
  if (base.includes('snow')) {
    return { label: 'Снег', icon: 'snow' };
  }
  if (base.startsWith('heavyrain')) {
    return { label: 'Сильный дождь', icon: 'heavy-rain' };
  }
  if (base.startsWith('lightrain')) {
    return { label: 'Небольшой дождь', icon: 'rain' };
  }
  if (base.includes('rain')) {
    return { label: 'Дождь', icon: 'rain' };
  }
  if (base === 'fog') {
    return { label: 'Туман', icon: 'fog' };
  }
  if (base === 'cloudy') {
    return { label: 'Пасмурно', icon: 'cloudy' };
  }
  if (base === 'partlycloudy') {
    return {
      label: 'Переменная облачность',
      icon: isNight ? 'partly-cloudy-night' : 'partly-cloudy-day',
    };
  }
  if (base === 'fair') {
    return {
      label: 'Малооблачно',
      icon: isNight ? 'partly-cloudy-night' : 'partly-cloudy-day',
    };
  }
  if (base === 'clearsky') {
    return {
      label: 'Ясно',
      icon: isNight ? 'moon' : 'sun',
    };
  }

  return {
    label: 'Облачно',
    icon: 'cloudy',
  };
}

function getEntrySymbol(entry) {
  return (
    entry?.data?.next_1_hours?.summary?.symbol_code ||
    entry?.data?.next_6_hours?.summary?.symbol_code ||
    entry?.data?.next_12_hours?.summary?.symbol_code ||
    'cloudy'
  );
}

function getEntryPrecipitation(entry) {
  const p1 = entry?.data?.next_1_hours?.details?.precipitation_amount;
  if (Number.isFinite(p1)) return p1;
  const p6 = entry?.data?.next_6_hours?.details?.precipitation_amount;
  if (Number.isFinite(p6)) return p6 / 6;
  return 0;
}

export function transformMetNoForecast(rawJson, now = new Date()) {
  const timeseries = rawJson?.properties?.timeseries;
  if (!Array.isArray(timeseries) || timeseries.length === 0) {
    throw new Error('Empty MET Norway timeseries');
  }

  const nowMs = now.getTime();
  // Выбираем ближайший к текущему моменту таймслот (не старше 90 минут в прошлом)
  let currentEntry = timeseries[0];
  let bestDiff = Infinity;
  for (const entry of timeseries) {
    const t = Date.parse(entry.time);
    if (!Number.isFinite(t)) continue;
    const diff = Math.abs(t - nowMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      currentEntry = entry;
    }
  }

  const instant = currentEntry?.data?.instant?.details || {};
  const temp = Number.isFinite(instant.air_temperature) ? Math.round(instant.air_temperature) : null;
  const windSpeed = Number.isFinite(instant.wind_speed) ? Math.round(instant.wind_speed * 10) / 10 : null;
  const humidity = Number.isFinite(instant.relative_humidity) ? Math.round(instant.relative_humidity) : null;
  const pressureMmHg = Number.isFinite(instant.air_pressure_at_sea_level)
    ? Math.round(instant.air_pressure_at_sea_level * 0.750062)
    : null;
  const currentSymbol = getEntrySymbol(currentEntry);
  const currentDesc = describeSymbol(currentSymbol);
  const currentPrecip = Math.round(getEntryPrecipitation(currentEntry) * 10) / 10;

  // Ближайшие интервалы (+3ч, +6ч, +9ч, +12ч)
  const targetOffsetsHours = [3, 6, 9, 12];
  const nextHours = [];
  for (const offsetH of targetOffsetsHours) {
    const targetMs = nowMs + offsetH * 3600 * 1000;
    let closest = null;
    let minDiff = Infinity;
    for (const entry of timeseries) {
      const t = Date.parse(entry.time);
      if (!Number.isFinite(t)) continue;
      const d = Math.abs(t - targetMs);
      if (d < minDiff) {
        minDiff = d;
        closest = entry;
      }
    }
    if (closest && minDiff <= 2 * 3600 * 1000) {
      const cInst = closest.data?.instant?.details || {};
      const sym = getEntrySymbol(closest);
      const desc = describeSymbol(sym);
      nextHours.push({
        time: minskTimeLabelFormatter.format(new Date(closest.time)),
        temp: Number.isFinite(cInst.air_temperature) ? Math.round(cInst.air_temperature) : null,
        icon: desc.icon,
        condition: desc.label,
        precip: Math.round(getEntryPrecipitation(closest) * 10) / 10,
      });
    }
  }

  // Прогноз на завтра по времени Минска (Europe/Minsk)
  const todayStr = getMinskDateStr(now);
  const tomorrowStr = addCalendarDay(todayStr);

  const tomorrowEntries = timeseries.filter((entry) => {
    const d = new Date(entry.time);
    return Number.isFinite(d.getTime()) && getMinskDateStr(d) === tomorrowStr;
  });

  let tomorrow = null;
  if (tomorrowEntries.length > 0) {
    let tempMin = Infinity;
    let tempMax = -Infinity;
    let windMax = 0;
    let precipSum = 0;
    let dayPick = tomorrowEntries[0];
    let dayPickDiff = Infinity;

    for (const entry of tomorrowEntries) {
      const details = entry?.data?.instant?.details || {};
      if (Number.isFinite(details.air_temperature)) {
        if (details.air_temperature < tempMin) tempMin = details.air_temperature;
        if (details.air_temperature > tempMax) tempMax = details.air_temperature;
      }
      if (Number.isFinite(details.wind_speed) && details.wind_speed > windMax) {
        windMax = details.wind_speed;
      }
      precipSum += getEntryPrecipitation(entry);

      const hour = getMinskHour(new Date(entry.time));
      const diffFrom14 = Math.abs(hour - 14);
      if (diffFrom14 < dayPickDiff) {
        dayPickDiff = diffFrom14;
        dayPick = entry;
      }
    }

    const daySymbol = getEntrySymbol(dayPick);
    const dayDesc = describeSymbol(daySymbol);

    tomorrow = {
      date: tomorrowStr,
      tempMin: Number.isFinite(tempMin) ? Math.round(tempMin) : null,
      tempMax: Number.isFinite(tempMax) ? Math.round(tempMax) : null,
      windMax: Math.round(windMax * 10) / 10,
      precipitationSum: Math.round(precipSum * 10) / 10,
      symbolCode: daySymbol,
      icon: dayDesc.icon,
      condition: dayDesc.label,
    };
  }

  return {
    location: 'Гомель',
    source: 'MET Norway',
    updatedAt: now.toISOString(),
    modelUpdatedAt: rawJson?.properties?.meta?.updated_at || null,
    current: {
      temp,
      feelsLike: calculateFeelsLike(instant.air_temperature, instant.wind_speed, instant.relative_humidity),
      windSpeed,
      humidity,
      pressureMmHg,
      precipitation: currentPrecip,
      symbolCode: currentSymbol,
      icon: currentDesc.icon,
      condition: currentDesc.label,
    },
    tomorrow,
    nextHours,
  };
}

export async function getGomelWeather({ forceRefresh = false } = {}) {
  const nowMs = Date.now();

  if (!forceRefresh && cachedPayload && nowMs - cachedAt < CACHE_TTL_MS) {
    return { ...cachedPayload, cached: true };
  }

  if (pendingRequest) {
    return pendingRequest;
  }

  pendingRequest = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(MET_NO_URL, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`MET Norway HTTP ${response.status}`);
      }

      const rawJson = await response.json();
      const payload = transformMetNoForecast(rawJson, new Date());
      cachedPayload = payload;
      cachedAt = Date.now();
      return { ...payload, cached: false };
    } catch (error) {
      if (cachedPayload && Date.now() - cachedAt < STALE_TTL_MS) {
        return { ...cachedPayload, cached: true, stale: true };
      }
      throw error;
    } finally {
      clearTimeout(timer);
      pendingRequest = null;
    }
  })();

  return pendingRequest;
}
