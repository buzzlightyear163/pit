-- PIT database. Run once in a fresh Supabase project.
-- Everyone signs in anonymously (Auth > Anonymous sign-ins must be ON).
-- All writes go through the 'api' Edge Function with the service role,
-- so filters, call stamping and rate limits can't be skipped from a browser.

create extension if not exists pgcrypto;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  payout_wallet text,
  muted_until timestamptz,
  last_msg_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_name_lower on public.profiles (lower(name));
alter table public.profiles enable row level security;
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated using (auth.uid() = id);

-- ---------- public room messages (floor + coin pits) ----------
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  room text not null,
  user_id uuid not null,
  name text not null,
  body text,
  kind text not null default 'msg' check (kind in ('msg','call')),
  call_id bigint,
  call_mcap numeric,
  call_symbol text,
  created_at timestamptz not null default now()
);
create index if not exists messages_room_time on public.messages (room, created_at desc);
create index if not exists messages_time on public.messages (created_at desc);
alter table public.messages enable row level security;
drop policy if exists "anyone reads rooms" on public.messages;
create policy "anyone reads rooms" on public.messages for select to anon, authenticated using (true);

-- ---------- calls ----------
create table if not exists public.calls (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  name text not null,
  mint text not null,
  symbol text,
  coin_name text,
  image text,
  mcap_at_call numeric not null,
  price_at_call numeric,
  week_start date not null,
  created_at timestamptz not null default now(),
  unique (user_id, mint, week_start)
);
create index if not exists calls_week on public.calls (week_start, created_at desc);
alter table public.calls enable row level security;
drop policy if exists "anyone reads calls" on public.calls;
create policy "anyone reads calls" on public.calls for select to anon, authenticated using (true);

-- ---------- weekly results + payouts ----------
create table if not exists public.weekly_results (
  week_start date not null,
  rank int not null,
  user_id uuid not null,
  name text not null,
  mint text not null,
  symbol text,
  mcap_at_call numeric not null,
  mcap_end numeric not null,
  multiple numeric not null,
  created_at timestamptz not null default now(),
  primary key (week_start, rank)
);
alter table public.weekly_results enable row level security;
drop policy if exists "anyone reads results" on public.weekly_results;
create policy "anyone reads results" on public.weekly_results for select to anon, authenticated using (true);

create table if not exists public.payouts (
  id bigint generated always as identity primary key,
  week_start date not null,
  rank int not null,
  name text not null,
  amount text,
  tx text not null,
  created_at timestamptz not null default now(),
  unique (week_start, rank)
);
alter table public.payouts enable row level security;
drop policy if exists "anyone reads payouts" on public.payouts;
create policy "anyone reads payouts" on public.payouts for select to anon, authenticated using (true);

-- ---------- 1-on-1 matching ----------
create table if not exists public.match_queue (
  user_id uuid primary key,
  name text not null,
  mode text not null check (mode in ('coin','any')),
  mint text,
  seen_at timestamptz not null default now()
);
alter table public.match_queue enable row level security; -- no policies: server only

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  a uuid not null, a_name text not null,
  b uuid not null, b_name text not null,
  mint text,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid
);
create index if not exists matches_a on public.matches (a, created_at desc);
create index if not exists matches_b on public.matches (b, created_at desc);
alter table public.matches enable row level security;
drop policy if exists "participants read match" on public.matches;
create policy "participants read match" on public.matches for select to authenticated using (auth.uid() = a or auth.uid() = b);

create table if not exists public.dm_messages (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null,
  name text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists dm_match_time on public.dm_messages (match_id, created_at);
alter table public.dm_messages enable row level security;
drop policy if exists "participants read dm" on public.dm_messages;
create policy "participants read dm" on public.dm_messages for select to authenticated
  using (exists (select 1 from public.matches m where m.id = match_id and (auth.uid() = m.a or auth.uid() = m.b)));

-- ---------- reports ----------
create table if not exists public.reports (
  id bigint generated always as identity primary key,
  reporter uuid not null,
  target uuid not null,
  message_id bigint,
  created_at timestamptz not null default now(),
  unique (reporter, target)
);
alter table public.reports enable row level security; -- server only

-- ---------- matching: atomic pairing ----------
create or replace function public.pit_match(p_uid uuid, p_name text, p_mode text, p_mint text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare other record; open_match record; mid uuid;
begin
  select * into open_match from matches
   where (a = p_uid or b = p_uid) and ended_at is null
   order by created_at desc limit 1;
  if found then
    return jsonb_build_object('status','matched','match_id',open_match.id);
  end if;

  select * into other from match_queue q
   where q.user_id <> p_uid
     and q.seen_at > now() - interval '20 seconds'
     and q.mode = p_mode
     and (p_mode = 'any' or q.mint = p_mint)
   order by q.seen_at
   limit 1
   for update skip locked;

  if found then
    delete from match_queue where user_id in (other.user_id, p_uid);
    insert into matches (a, a_name, b, b_name, mint)
    values (other.user_id, other.name, p_uid, p_name, case when p_mode = 'coin' then p_mint end)
    returning id into mid;
    return jsonb_build_object('status','matched','match_id',mid);
  end if;

  insert into match_queue (user_id, name, mode, mint, seen_at)
  values (p_uid, p_name, p_mode, case when p_mode = 'coin' then p_mint end, now())
  on conflict (user_id) do update set name = excluded.name, mode = excluded.mode, mint = excluded.mint, seen_at = now();
  return jsonb_build_object('status','waiting');
end $$;
revoke all on function public.pit_match(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.pit_match(uuid, text, text, text) to service_role;

-- one message per ~second per person
create or replace function public.pit_touch(p_uid uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update profiles set last_msg_at = now()
   where id = p_uid and (last_msg_at is null or last_msg_at < now() - interval '900 milliseconds');
  return found;
end $$;
revoke all on function public.pit_touch(uuid) from public, anon, authenticated;
grant execute on function public.pit_touch(uuid) to service_role;

-- ---------- public numbers for the banner ----------
create or replace function public.pit_stats()
returns jsonb language sql security definer set search_path = public stable as $$
  select jsonb_build_object(
    'pits_24h', (select count(distinct room) from messages where room <> 'floor' and created_at > now() - interval '24 hours'),
    'calls_today', (select count(*) from calls where created_at > date_trunc('day', now())),
    'calls_week', (select count(*) from calls where week_start = (date_trunc('week', now() at time zone 'utc'))::date),
    'msgs_today', (select count(*) from messages where created_at > date_trunc('day', now())),
    'visitors_today', (select count(*) from online where seen_at > date_trunc('day', now())),
    'waiting', (select count(*) from match_queue where seen_at > now() - interval '20 seconds')
  );
$$;
grant execute on function public.pit_stats() to anon, authenticated;

-- recent activity per room, for Hot pits
create or replace function public.pit_hot(p_minutes int default 30)
returns table (room text, msgs bigint, last_at timestamptz)
language sql security definer set search_path = public stable as $$
  select room, count(*) as msgs, max(created_at) as last_at
  from messages
  where room <> 'floor' and created_at > now() - make_interval(mins => least(greatest(p_minutes, 5), 1440))
  group by room
  order by count(*) desc
  limit 20;
$$;
grant execute on function public.pit_hot(int) to anon, authenticated;

-- ---------- who is online, per room (heartbeat every ~25s) ----------
create table if not exists public.online (
  user_id uuid primary key,
  room text not null,
  seen_at timestamptz not null default now()
);
create index if not exists online_seen on public.online (seen_at desc);
alter table public.online enable row level security; -- read through functions only

create or replace function public.pit_here(p_room text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if p_room is null or length(p_room) > 60 then p_room := 'floor'; end if;
  insert into online (user_id, room, seen_at) values (auth.uid(), p_room, now())
  on conflict (user_id) do update set room = excluded.room, seen_at = now();
end $$;
revoke all on function public.pit_here(text) from public, anon;
grant execute on function public.pit_here(text) to authenticated;

create or replace function public.pit_live()
returns jsonb language sql security definer set search_path = public stable as $$
  with fresh as (select room from online where seen_at > now() - interval '70 seconds')
  select jsonb_build_object(
    'total', (select count(*) from fresh),
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('room', room, 'n', n) order by n desc)
                       from (select room, count(*) n from fresh group by room order by n desc limit 30) r), '[]'::jsonb)
  );
$$;
grant execute on function public.pit_live() to anon, authenticated;

-- ---------- privileges (new tables are not exposed automatically in this project) ----------
grant usage on schema public to anon, authenticated, service_role;
grant select on public.messages, public.calls, public.weekly_results, public.payouts to anon, authenticated;
grant select on public.matches, public.dm_messages, public.profiles to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------- realtime ----------
do $$ begin
  begin alter publication supabase_realtime add table public.messages; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.matches; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.dm_messages; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.calls; exception when duplicate_object then null; end;
end $$;
