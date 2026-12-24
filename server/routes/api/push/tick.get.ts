/**
 * Cron entry point for scheduled reminders (`vercel.json` crons).
 *
 * Lives under `server/routes` so Nitro registers it as `/api/push/tick` in the
 * deployed build. `CRON_SECRET` gates it; without the variable the route is only
 * open on a local build (Vercel always sets `VERCEL`, so a deploy cannot be left
 * open by forgetting the secret).
 */
import { env } from "../../../../src/lib/env.server.ts";

type TickEvent = {
  req: { method: string; headers: Headers };
  url: URL;
};

function authorized(event: TickEvent): boolean {
  const secret = env("CRON_SECRET");
  if (secret) return (event.req.headers.get("authorization") ?? "") === `Bearer ${secret}`;
  return !process.env.VERCEL;
}

export default async function pushTick(event: TickEvent): Promise<Response> {
  if (!authorized(event)) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }

  // Read the variable rather than importing the db module: that module boots the
  // embedded PGlite at import time, and an in-memory database is invisible to the
  // next invocation anyway, so there is nothing to tick against.
  if (!env("DATABASE_URL")) {
    return json({
      skipped: "no-database",
      message:
        "Scheduled reminders need DATABASE_URL (Neon); the PGlite fallback cannot be shared across invocations.",
    });
  }

  try {
    const { runPushTick } = await import("../../../../src/lib/push/deliver.server.ts");
    return json(await runPushTick());
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
