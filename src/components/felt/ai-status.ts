import { detectOnDeviceAi, type AiStatus } from "@/lib/ai/ondevice";

/** One detection per app session; the platform answer does not change while open. */
let cached: Promise<AiStatus> | null = null;

export function onDeviceAiStatus(refresh = false): Promise<AiStatus> {
  if (!cached || refresh) {
    cached = detectOnDeviceAi();
    if (refresh) {
      cached.catch(() => {
        cached = null;
      });
    }
  }
  return cached;
}

export function resetAiStatusCache(): void {
  cached = null;
}
