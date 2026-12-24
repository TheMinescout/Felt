import type webpush from "web-push";
import { getVapid } from "./vapid.server.ts";

type WebPush = typeof webpush;

/** `web-push` is CommonJS: the module namespace and its `default` differ by bundler. */
function interop(mod: unknown): WebPush {
  const candidate = (mod as { default?: WebPush }).default ?? (mod as WebPush);
  if (typeof candidate?.sendNotification !== "function") {
    throw new Error("web-push did not load correctly.");
  }
  return candidate;
}

/** The push client, with this deployment's VAPID identity applied. */
export async function webPush(): Promise<WebPush> {
  const client = interop(await import("web-push"));
  const vapid = await getVapid();
  client.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  return client;
}
