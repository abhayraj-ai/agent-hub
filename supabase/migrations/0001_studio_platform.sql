-- Agent Studio multi-user platform.
-- All access goes through the Next.js server with the Supabase secret key, which
-- checks the Clerk user on every request. RLS is enabled with no policies, so the
-- publishable/anon key can read or write nothing in these tables.
--
-- Rollback: drop function studio_take_quota; drop table studio_usage;
--           drop table studio_provider_keys; drop table studio_agents;

create extension if not exists pgcrypto;

create table if not exists studio_agents (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  kind text not null check (kind in ('mcp', 'subagent', 'skill', 'plugin')),
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$'),
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 600),
  endpoint text check (endpoint is null or endpoint like 'https://%'),
  protocol text check (protocol is null or protocol in ('mcp', 'a2a')),
  auth_header text check (auth_header is null or auth_header ~ '^[A-Za-z0-9-]{1,64}$'),
  auth_secret jsonb,
  auth_last4 text,
  skill_markdown text check (skill_markdown is null or char_length(skill_markdown) <= 60000),
  tools jsonb not null default '[]'::jsonb,
  card jsonb,
  plugin_id uuid references studio_agents (id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  status text not null default 'ok' check (status in ('ok', 'error')),
  status_detail text,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, slug)
);

create index if not exists studio_agents_owner on studio_agents (owner_id, created_at desc);
create index if not exists studio_agents_public on studio_agents (created_at desc) where visibility = 'public';

create table if not exists studio_provider_keys (
  owner_id text not null,
  provider text not null check (provider in ('openai', 'anthropic', 'google', 'deepseek', 'langsmith')),
  secret jsonb not null,
  last4 text not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, provider)
);

create table if not exists studio_usage (
  owner_id text not null,
  day date not null,
  kind text not null,
  count integer not null default 0,
  primary key (owner_id, day, kind)
);

-- Atomically takes one unit of a daily quota. Returns false when the limit is reached.
create or replace function studio_take_quota(p_owner text, p_kind text, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  used integer;
begin
  insert into studio_usage (owner_id, day, kind, count)
  values (p_owner, current_date, p_kind, 1)
  on conflict (owner_id, day, kind) do update set count = studio_usage.count + 1
  where studio_usage.count < p_limit
  returning count into used;
  return used is not null;
end;
$$;

revoke all on function studio_take_quota(text, text, integer) from public, anon, authenticated;

alter table studio_agents enable row level security;
alter table studio_provider_keys enable row level security;
alter table studio_usage enable row level security;
