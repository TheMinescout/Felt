import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "@/lib/env.server";

export type Vapid = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

const DEV_KEYS_PATH = join(process.cwd(), ".data", "vapid.json");
const DEFAULT_SUBJECT = "mailto:hello@felt.app";

let cached: Promise<Vapid> | null = null;

/**
 * VAPID identity for Web Push.
 *
 * Production reads `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (and optional
 * `VAPID_SUBJECT`) from the environment — a keypair per deployment, never
 * regenerated, or every existing subscription starts failing.
 *
 * A workspace with no env vars generates one into `.data/vapid.json` (gitignored)
 * so the preview can subscribe and send without setup. That fallback is refused
 * on a serverless host: `/tmp` is per-instance, so a keypair that changes on
 * every cold start would silently invalidate subscriptions.
 */
export function getVapid(): Promise<Vapid> {
  cached ??= resolveVapid().catch((err) => {
    cached = null;
    throw err;
  });
  return cached;
}

async function resolveVapid(): Promise<Vapid> {
  const subject = env("VAPID_SUBJECT") ?? DEFAULT_SUBJECT;
  const publicKey = env("VAPID_PUBLIC_KEY");
  const privateKey = env("VAPID_PRIVATE_KEY");
  if (publicKey && privateKey) return { publicKey, privateKey, subject };
  if (publicKey || privateKey) {
    throw new Error(
      "Push is half-configured: set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither.",
    );
  }
  if (process.env.VERCEL) {
    throw new Error(
      "Push needs VAPID keys in this deployment. Run `node scripts/push-keys.mjs` and add " +
        "VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT to the project's environment.",
    );
  }
  const existing = await readDevKeys();
  if (existing) return { ...existing, subject };
  const generated = await writeDevKeys();
  return { ...generated, subject };
}

async function readDevKeys(): Promise<{ publicKey: string; privateKey: string } | null> {
  try {
    const parsed = JSON.parse(await readFile(DEV_KEYS_PATH, "utf8")) as {
      publicKey?: string;
      privateKey?: string;
    };
    if (parsed.publicKey && parsed.privateKey) {
      return { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
    }
  } catch {
    // Missing or unreadable: fall through and generate.
  }
  return null;
}

async function writeDevKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const mod = await import("web-push");
  const webpush = (mod as { default?: typeof import("web-push") }).default ?? mod;
  const keys = webpush.generateVAPIDKeys();
  await mkdir(join(process.cwd(), ".data"), { recursive: true });
  await writeFile(DEV_KEYS_PATH, JSON.stringify(keys, null, 2), { mode: 0o600 });
  return keys;
}
