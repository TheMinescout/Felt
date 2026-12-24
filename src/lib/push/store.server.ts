import { getSql } from "@/lib/db";
import type { SubscriptionSchedule } from "./schedule.ts";

export type StoredSubscription = SubscriptionSchedule & {
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type NewSubscription = Omit<SubscriptionSchedule, "morningSentOn" | "eveningSentOn"> & {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
};

type Row = {
  endpoint: string;
  p256dh: string;
  auth: string;
  time_zone: string;
  morning_on: boolean;
  morning_time: string;
  evening_on: boolean;
  evening_time: string;
  morning_sent_on: string | null;
  evening_sent_on: string | null;
};

const toStored = (row: Row): StoredSubscription => ({
  endpoint: row.endpoint,
  p256dh: row.p256dh,
  auth: row.auth,
  timeZone: row.time_zone,
  morningOn: row.morning_on,
  morningTime: row.morning_time,
  eveningOn: row.evening_on,
  eveningTime: row.evening_time,
  morningSentOn: row.morning_sent_on,
  eveningSentOn: row.evening_sent_on,
});

/** A device that is already subscribed keeps its sent marks: re-saving settings
 *  must not re-fire a reminder that already went out today. */
export async function saveSubscription(sub: NewSubscription): Promise<void> {
  const sql = await getSql();
  await sql.query(
    `insert into push_subscriptions
       (endpoint, p256dh, auth, time_zone, morning_on, morning_time, evening_on, evening_time, user_agent)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     on conflict (endpoint) do update set
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       time_zone = excluded.time_zone,
       morning_on = excluded.morning_on,
       morning_time = excluded.morning_time,
       evening_on = excluded.evening_on,
       evening_time = excluded.evening_time,
       user_agent = excluded.user_agent,
       updated_at = now()`,
    [
      sub.endpoint,
      sub.p256dh,
      sub.auth,
      sub.timeZone,
      sub.morningOn,
      sub.morningTime,
      sub.eveningOn,
      sub.eveningTime,
      sub.userAgent,
    ],
  );
}

export async function removeSubscription(endpoint: string): Promise<void> {
  const sql = await getSql();
  await sql.query("delete from push_subscriptions where endpoint = $1", [endpoint]);
}

export async function listSubscriptions(): Promise<StoredSubscription[]> {
  const sql = await getSql();
  const rows = await sql.query<Row>("select * from push_subscriptions order by created_at");
  return rows.map(toStored);
}

export async function markSent(
  endpoint: string,
  slot: "morning" | "evening",
  localDate: string,
): Promise<void> {
  const sql = await getSql();
  const column = slot === "morning" ? "morning_sent_on" : "evening_sent_on";
  await sql.query(
    `update push_subscriptions set ${column} = $2, updated_at = now() where endpoint = $1`,
    [endpoint, localDate],
  );
}

export async function findSubscription(endpoint: string): Promise<StoredSubscription | null> {
  const sql = await getSql();
  const rows = await sql.query<Row>("select * from push_subscriptions where endpoint = $1", [
    endpoint,
  ]);
  const row = rows[0];
  return row ? toStored(row) : null;
}
