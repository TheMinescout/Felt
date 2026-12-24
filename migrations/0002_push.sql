-- Web Push subscriptions and their reminder schedule.
--
-- One row per browser/device. Felt has no accounts, so the endpoint is the key:
-- the browser rotates it, and a 404/410 from the push service deletes the row.
-- `*_sent_on` is the local date a slot last fired, which is what keeps the cron
-- idempotent when it runs every ten minutes.

create table if not exists push_subscriptions (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  time_zone text not null default 'UTC',
  morning_on boolean not null default true,
  morning_time text not null default '07:30',
  evening_on boolean not null default true,
  evening_time text not null default '21:00',
  morning_sent_on date,
  evening_sent_on date,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_updated_idx on push_subscriptions (updated_at);
