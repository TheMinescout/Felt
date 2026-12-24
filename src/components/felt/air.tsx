import { useState } from "react";
import { useFelt } from "@/lib/felt/store";
import { fetchWeather, placeName, readPosition, type PlaceHit } from "@/lib/felt/weather";

export function useAir() {
  const setLastWeather = useFelt((s) => s.setLastWeather);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fromCoords(lat: number, lon: number, place: string, source: "location" | "city") {
    setBusy(true);
    setError(null);
    try {
      const weather = await fetchWeather(lat, lon, place, source);
      setLastWeather(weather);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the weather.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function fromDevice() {
    setBusy(true);
    setError(null);
    try {
      const pos = await readPosition();
      let place = "This location";
      try {
        place = await placeName(pos.lat, pos.lon);
      } catch {
        place = "This location";
      }
      const weather = await fetchWeather(pos.lat, pos.lon, place, "location");
      setLastWeather(weather);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the weather.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function fromCity(hit: PlaceHit) {
    return fromCoords(hit.latitude, hit.longitude, hit.label, "city");
  }

  return { busy, error, setError, fromDevice, fromCity };
}
