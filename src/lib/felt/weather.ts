import type { HourlyPoint, Units, Weather } from "./types.ts";
import { cToF, fToC, hpaToInHg, inHgToHpa, inToMm, kmhToMph, mmToIn, mphToKmh } from "./units.ts";

export type PlaceHit = {
  id: number;
  label: string;
  latitude: number;
  longitude: number;
};

export const CONDITIONS = [
  "Clear",
  "Mainly clear",
  "Partly cloudy",
  "Overcast",
  "Fog",
  "Drizzle",
  "Rain",
  "Showers",
  "Snow",
  "Thunderstorm",
  "Windy",
] as const;

export const DIR_OPTIONS = [
  { deg: 0, label: "N" },
  { deg: 45, label: "NE" },
  { deg: 90, label: "E" },
  { deg: 135, label: "SE" },
  { deg: 180, label: "S" },
  { deg: 225, label: "SW" },
  { deg: 270, label: "W" },
  { deg: 315, label: "NW" },
] as const;

export type ManualInput = {
  place: string;
  condition: string;
  temp: string;
  feels: string;
  wind: string;
  gust: string;
  windDeg: string;
  humidity: string;
  uv: string;
  uvMax: string;
  precip: string;
  precipChance: string;
  cloud: string;
  dew: string;
  pressure: string;
  tempMin: string;
  tempMax: string;
};

export function emptyManual(): ManualInput {
  return {
    place: "",
    condition: "",
    temp: "",
    feels: "",
    wind: "",
    gust: "",
    windDeg: "",
    humidity: "",
    uv: "",
    uvMax: "",
    precip: "",
    precipChance: "",
    cloud: "",
    dew: "",
    pressure: "",
    tempMin: "",
    tempMax: "",
  };
}

export function conditionFromCode(code: number): string {
  if (code === 0) return "Clear";
  if (code === 1) return "Mainly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Showers";
  if (code >= 85 && code <= 86) return "Snow";
  if (code >= 95) return "Thunderstorm";
  return "Mixed";
}

export function likelyWet(weather: Weather): boolean {
  if ((weather.precipMm ?? 0) >= 0.3) return true;
  if ((weather.precipChance ?? 0) >= 55) return true;
  return /rain|snow|thunder|drizzle|shower/i.test(weather.condition);
}

export function readPosition(): Promise<{ lat: number; lon: number }> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.reject(new Error("Location is not available in this browser."));
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lon: position.coords.longitude }),
      (err) => {
        if (err.code === 1) {
          reject(new Error("Location is blocked. Search a city or enter the numbers."));
        } else if (err.code === 3) {
          reject(new Error("Location timed out. Search a city or enter the numbers."));
        } else {
          reject(new Error("Could not read your location. Search a city or enter the numbers."));
        }
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 600000 },
    );
  });
}

export async function placeName(lat: number, lon: number): Promise<string> {
  const url = new URL("https://api.bigdatacloud.net/data/reverse-geocode-client");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("localityLanguage", "en");
  const res = await fetch(url);
  if (!res.ok) throw new Error("no place");
  const data = (await res.json()) as {
    city?: string;
    locality?: string;
    principalSubdivision?: string;
  };
  const city = data.city || data.locality || "";
  const region = data.principalSubdivision || "";
  if (city && region && city !== region) return `${city}, ${region}`;
  if (city) return city;
  if (region) return region;
  throw new Error("no place");
}

export async function searchPlaces(query: string): Promise<PlaceHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", q);
  url.searchParams.set("count", "5");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new Error("Could not search just now.");
  }
  if (!res.ok) throw new Error("Could not search just now.");
  const data = (await res.json()) as {
    results?: {
      id: number;
      name: string;
      admin1?: string;
      country?: string;
      latitude: number;
      longitude: number;
    }[];
  };
  return (data.results ?? []).map((r) => ({
    id: r.id,
    label: [r.name, r.admin1, r.country].filter(Boolean).join(", "),
    latitude: r.latitude,
    longitude: r.longitude,
  }));
}

type Forecast = {
  current?: {
    temperature_2m?: number;
    relative_humidity_2m?: number;
    apparent_temperature?: number;
    precipitation?: number;
    weather_code?: number;
    cloud_cover?: number;
    pressure_msl?: number;
    wind_speed_10m?: number;
    wind_direction_10m?: number;
    wind_gusts_10m?: number;
    uv_index?: number;
    dew_point_2m?: number;
  };
  daily?: {
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    uv_index_max?: number[];
    precipitation_probability_max?: number[];
  };
  hourly?: {
    time?: number[];
    temperature_2m?: number[];
    apparent_temperature?: number[];
    relative_humidity_2m?: number[];
    precipitation_probability?: number[];
    precipitation?: number[];
    wind_speed_10m?: number[];
    wind_gusts_10m?: number[];
    uv_index?: number[];
    cloud_cover?: number[];
    weather_code?: number[];
  };
  timezone?: string;
};

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function fetchWeather(
  lat: number,
  lon: number,
  place: string,
  source: Weather["source"],
): Promise<Weather> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set(
    "current",
    [
      "temperature_2m",
      "relative_humidity_2m",
      "apparent_temperature",
      "precipitation",
      "weather_code",
      "cloud_cover",
      "pressure_msl",
      "wind_speed_10m",
      "wind_direction_10m",
      "wind_gusts_10m",
      "uv_index",
      "dew_point_2m",
    ].join(","),
  );
  url.searchParams.set(
    "daily",
    [
      "temperature_2m_max",
      "temperature_2m_min",
      "uv_index_max",
      "precipitation_probability_max",
    ].join(","),
  );
  // Hourly detail is what makes a window (morning, evening, all day) more than a
  // single timestamp. Unix times keep daylight-saving changes honest.
  url.searchParams.set(
    "hourly",
    [
      "temperature_2m",
      "apparent_temperature",
      "relative_humidity_2m",
      "precipitation_probability",
      "precipitation",
      "wind_speed_10m",
      "wind_gusts_10m",
      "uv_index",
      "cloud_cover",
      "weather_code",
    ].join(","),
  );
  url.searchParams.set("timeformat", "unixtime");
  url.searchParams.set("temperature_unit", "celsius");
  url.searchParams.set("wind_speed_unit", "kmh");
  url.searchParams.set("precipitation_unit", "mm");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", "1");

  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new Error("Could not reach the weather service.");
  }
  if (!res.ok) throw new Error("The weather service did not answer.");
  const data = (await res.json()) as Forecast;
  const current = data.current;
  const temp = num(current?.temperature_2m);
  const wind = num(current?.wind_speed_10m);
  const humidity = num(current?.relative_humidity_2m);
  const uv = num(current?.uv_index);
  if (temp == null || wind == null || humidity == null || uv == null) {
    throw new Error("The weather service left out a reading. Enter the numbers instead.");
  }
  const code = num(current?.weather_code);
  const daily = data.daily;
  return {
    source,
    place: place.trim(),
    observedAt: new Date().toISOString(),
    tempC: temp,
    feelsC: num(current?.apparent_temperature) ?? temp,
    humidity,
    windKmh: wind,
    gustKmh: num(current?.wind_gusts_10m),
    windDeg: num(current?.wind_direction_10m),
    uv,
    uvMax: num(daily?.uv_index_max?.[0]),
    precipMm: num(current?.precipitation),
    precipChance: num(daily?.precipitation_probability_max?.[0]),
    cloud: num(current?.cloud_cover),
    dewC: num(current?.dew_point_2m),
    pressureHpa: num(current?.pressure_msl),
    tempMinC: num(daily?.temperature_2m_min?.[0]),
    tempMaxC: num(daily?.temperature_2m_max?.[0]),
    code,
    condition: code == null ? "Unknown" : conditionFromCode(code),
    hourly: hourlyPoints(data.hourly),
    timezone: data.timezone ?? null,
  };
}

/** Aligns each hourly value with its instant, dropping hours the service skipped. */
function hourlyPoints(hourly: Forecast["hourly"]): HourlyPoint[] {
  const times = hourly?.time ?? [];
  if (!times.length) return [];
  const at = (list: number[] | undefined, index: number): number | null => num(list?.[index]);
  return times.flatMap((time, index) => {
    if (typeof time !== "number" || !Number.isFinite(time)) return [];
    return [
      {
        at: new Date(time * 1000).toISOString(),
        tempC: at(hourly?.temperature_2m, index),
        feelsC: at(hourly?.apparent_temperature, index),
        humidity: at(hourly?.relative_humidity_2m, index),
        precipMm: at(hourly?.precipitation, index),
        precipChance: at(hourly?.precipitation_probability, index),
        windKmh: at(hourly?.wind_speed_10m, index),
        gustKmh: at(hourly?.wind_gusts_10m, index),
        uv: at(hourly?.uv_index, index),
        cloud: at(hourly?.cloud_cover, index),
        code: at(hourly?.weather_code, index),
      },
    ];
  });
}

function round1(n: number): string {
  return String(Math.round(n * 10) / 10);
}

export function weatherToManual(weather: Weather, units: Units): ManualInput {
  const temp = (c: number | null) => (c == null ? "" : round1(units === "imperial" ? cToF(c) : c));
  const speed = (k: number | null) => (k == null ? "" : round1(units === "imperial" ? kmhToMph(k) : k));
  const precip = (mm: number | null) => (mm == null ? "" : round1(units === "imperial" ? mmToIn(mm) : mm));
  const pressure = (hpa: number | null) =>
    hpa == null ? "" : String(Math.round((units === "imperial" ? hpaToInHg(hpa) : hpa) * 100) / 100);
  return {
    place: weather.place,
    condition: weather.condition === "Unknown" || weather.condition === "Not set" ? "" : weather.condition,
    temp: temp(weather.tempC),
    feels: temp(weather.feelsC),
    wind: speed(weather.windKmh),
    gust: speed(weather.gustKmh),
    windDeg: weather.windDeg == null ? "" : String(Math.round(weather.windDeg)),
    humidity: String(Math.round(weather.humidity)),
    uv: round1(weather.uv),
    uvMax: weather.uvMax == null ? "" : round1(weather.uvMax),
    precip: precip(weather.precipMm),
    precipChance: weather.precipChance == null ? "" : String(Math.round(weather.precipChance)),
    cloud: weather.cloud == null ? "" : String(Math.round(weather.cloud)),
    dew: temp(weather.dewC),
    pressure: pressure(weather.pressureHpa),
    tempMin: temp(weather.tempMinC),
    tempMax: temp(weather.tempMaxC),
  };
}

function parseLoose(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : Number.NaN;
}

function requiredNumber(raw: string, label: string): number | string {
  const n = parseLoose(raw);
  if (n == null) return `Add a ${label}.`;
  if (Number.isNaN(n)) return `${label[0]?.toUpperCase() ?? ""}${label.slice(1)} needs to be a number.`;
  return n;
}

function optionalNumber(raw: string, label: string): number | null | string {
  const n = parseLoose(raw);
  if (n == null) return null;
  if (Number.isNaN(n)) return `${label[0]?.toUpperCase() ?? ""}${label.slice(1)} needs to be a number.`;
  return n;
}

export function manualToWeather(
  input: ManualInput,
  units: Units,
): { ok: true; weather: Weather } | { ok: false; error: string } {
  const temp = requiredNumber(input.temp, "temperature");
  if (typeof temp === "string") return { ok: false, error: temp };
  const wind = requiredNumber(input.wind, "wind speed");
  if (typeof wind === "string") return { ok: false, error: wind };
  const humidity = requiredNumber(input.humidity, "humidity");
  if (typeof humidity === "string") return { ok: false, error: humidity };
  const uv = requiredNumber(input.uv, "UV");
  if (typeof uv === "string") return { ok: false, error: uv };
  if (wind < 0) return { ok: false, error: "Wind speed cannot be negative." };
  if (humidity < 0 || humidity > 100) return { ok: false, error: "Humidity should be between 0 and 100." };
  if (uv < 0 || uv > 20) return { ok: false, error: "UV should be between 0 and 20." };

  const feels = optionalNumber(input.feels, "feels like");
  if (typeof feels === "string") return { ok: false, error: feels };
  const gust = optionalNumber(input.gust, "gust");
  if (typeof gust === "string") return { ok: false, error: gust };
  const windDeg = optionalNumber(input.windDeg, "wind direction");
  if (typeof windDeg === "string") return { ok: false, error: windDeg };
  const uvMax = optionalNumber(input.uvMax, "UV high");
  if (typeof uvMax === "string") return { ok: false, error: uvMax };
  const precip = optionalNumber(input.precip, "rain");
  if (typeof precip === "string") return { ok: false, error: precip };
  const precipChance = optionalNumber(input.precipChance, "chance of rain");
  if (typeof precipChance === "string") return { ok: false, error: precipChance };
  const cloud = optionalNumber(input.cloud, "cloud cover");
  if (typeof cloud === "string") return { ok: false, error: cloud };
  const dew = optionalNumber(input.dew, "dew point");
  if (typeof dew === "string") return { ok: false, error: dew };
  const pressure = optionalNumber(input.pressure, "pressure");
  if (typeof pressure === "string") return { ok: false, error: pressure };
  const tempMin = optionalNumber(input.tempMin, "low");
  if (typeof tempMin === "string") return { ok: false, error: tempMin };
  const tempMax = optionalNumber(input.tempMax, "high");
  if (typeof tempMax === "string") return { ok: false, error: tempMax };

  if (gust != null && gust < 0) return { ok: false, error: "Gust cannot be negative." };
  if (precip != null && precip < 0) return { ok: false, error: "Rain cannot be negative." };
  if (cloud != null && (cloud < 0 || cloud > 100)) return { ok: false, error: "Cloud cover should be between 0 and 100." };
  if (precipChance != null && (precipChance < 0 || precipChance > 100)) {
    return { ok: false, error: "Chance of rain should be between 0 and 100." };
  }
  if (uvMax != null && (uvMax < 0 || uvMax > 20)) return { ok: false, error: "UV high should be between 0 and 20." };
  if (windDeg != null && (windDeg < 0 || windDeg > 360)) {
    return { ok: false, error: "Wind direction should be between 0 and 360." };
  }

  const toC = (v: number) => (units === "imperial" ? fToC(v) : v);
  const toKmh = (v: number) => (units === "imperial" ? mphToKmh(v) : v);
  const tempC = toC(temp);

  return {
    ok: true,
    weather: {
      source: "manual",
      place: input.place.trim(),
      observedAt: new Date().toISOString(),
      tempC,
      feelsC: feels == null ? tempC : toC(feels),
      humidity,
      windKmh: toKmh(wind),
      gustKmh: gust == null ? null : toKmh(gust),
      windDeg,
      uv,
      uvMax,
      precipMm: precip == null ? null : units === "imperial" ? inToMm(precip) : precip,
      precipChance,
      cloud,
      dewC: dew == null ? null : toC(dew),
      pressureHpa: pressure == null ? null : units === "imperial" ? inHgToHpa(pressure) : pressure,
      tempMinC: tempMin == null ? null : toC(tempMin),
      tempMaxC: tempMax == null ? null : toC(tempMax),
      code: null,
      condition: input.condition.trim() || "Not set",
    },
  };
}
