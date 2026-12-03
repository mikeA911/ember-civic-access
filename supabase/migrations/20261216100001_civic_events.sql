-- Ember Civic Access: what the agent records (ADR-0013 in the Ember
-- repository). Runs in the client's own Ember database, in the app's own
-- `civic` schema. Safe to re-run.
--
-- The app connects as `civic_app`, a database role that can reach the civic
-- schema and nothing else: Ember's own tables stay out of its reach, and it
-- talks to Ember only through the API. Set its password once, in the SQL
-- Editor, and never commit it:
--
--   alter role civic_app with password '<long random password>';
--
-- Then CIVIC_DATABASE_URL is the Session or Transaction pooler URI with
-- user `civic_app.<project ref>` and that password.

create schema if not exists civic;
revoke all on schema civic from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'civic_app') then
    create role civic_app login noinherit;
  end if;
end;
$$;
grant usage on schema civic to civic_app;

-- One row per thing the agent records: a classification, an emergency
-- report, a hand-off to a human. `conversation` is Ember's conversation id
-- (chat) or the call's id (voice), so a call's events read together.
-- Emergency locations and notes are personal data: retention is agreed with
-- the institution's data protection officer before a pilot.
create table if not exists civic.events (
  id bigserial primary key,
  kind text not null check (kind in ('classification', 'emergency', 'handoff')),
  agent text not null check (length(agent) <= 64),
  agent_version text not null check (length(agent_version) <= 80),
  channel text not null check (channel in ('telnyx', 'telegram', 'web')),
  conversation text check (conversation is null or length(conversation) <= 200),
  data jsonb not null default '{}'::jsonb,
  -- Ember may retry a slow call: the same request recorded twice is one event.
  dedupe_key text not null unique,
  at timestamptz not null default now()
);
create index if not exists events_at_idx on civic.events (at desc);
create index if not exists events_conversation_idx on civic.events (conversation, at);

alter table civic.events enable row level security;
revoke all on civic.events from public, anon, authenticated;
grant select, insert on civic.events to civic_app;
grant usage on sequence civic.events_id_seq to civic_app;
drop policy if exists events_app on civic.events;
create policy events_app on civic.events for all to civic_app using (true) with check (true);
