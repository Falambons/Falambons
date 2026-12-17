create table if not exists public.guest_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  guest_label text not null unique check (guest_label ~ '^Guest-[0-9]{4}$'),
  total_xp bigint not null default 0 check (total_xp >= 0),
  level smallint not null default 1 check (level between 1 and 100),
  best_score integer not null default 0 check (best_score >= 0),
  total_play_seconds bigint not null default 0 check (total_play_seconds >= 0),
  games_played integer not null default 0 check (games_played >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.run_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  seed bigint not null check (seed between 1 and 4294967295),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  submitted_at timestamptz
);

create index if not exists run_sessions_user_created_idx
  on public.run_sessions (user_id, created_at desc);

create table if not exists public.milestone_events (
  id uuid primary key default gen_random_uuid(),
  guest_label text not null check (guest_label ~ '^Guest-[0-9]{4}$'),
  level smallint not null default 50 check (level = 50),
  created_at timestamptz not null default now()
);

create table if not exists public.milestone_claims (
  user_id uuid primary key references auth.users (id) on delete cascade,
  event_id uuid unique references public.milestone_events (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.guest_profiles enable row level security;
alter table public.run_sessions enable row level security;
alter table public.milestone_events enable row level security;
alter table public.milestone_claims enable row level security;

revoke all on public.guest_profiles, public.run_sessions, public.milestone_events, public.milestone_claims
  from anon, authenticated;
grant all on public.guest_profiles, public.run_sessions, public.milestone_events, public.milestone_claims
  to service_role;
grant select on public.milestone_events to anon, authenticated;

drop policy if exists "Public can read milestone feed" on public.milestone_events;
create policy "Public can read milestone feed"
  on public.milestone_events for select to anon, authenticated using (true);

create or replace function public.record_verified_run(
  p_session_id uuid,
  p_user_id uuid,
  p_score integer,
  p_duration_seconds integer,
  p_xp integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.run_sessions%rowtype;
  v_profile public.guest_profiles%rowtype;
  v_expected_xp integer;
  v_claimed_user uuid;
  v_event_id uuid;
begin
  if p_score < 0 or p_score > 397
    or p_duration_seconds < 0 or p_duration_seconds > 3600 then
    raise exception 'Run statistics are out of range';
  end if;

  v_expected_xp := p_score * 10 + floor(p_duration_seconds / 60.0)::integer;
  if p_xp <> v_expected_xp then
    raise exception 'XP does not match verified run';
  end if;

  select * into v_session
  from public.run_sessions
  where id = p_session_id and user_id = p_user_id
  for update;

  if not found or v_session.submitted_at is not null or v_session.expires_at <= now() then
    raise exception 'Run session is invalid, expired, or already submitted';
  end if;

  update public.run_sessions
  set submitted_at = now()
  where id = p_session_id;

  update public.guest_profiles
  set total_xp = total_xp + p_xp,
      level = least(100, floor((total_xp + p_xp) / 100.0)::integer + 1),
      best_score = greatest(best_score, p_score),
      total_play_seconds = total_play_seconds + p_duration_seconds,
      games_played = games_played + 1,
      updated_at = now()
  where user_id = p_user_id
  returning * into v_profile;

  if not found then
    raise exception 'Guest profile is missing';
  end if;

  if v_profile.level >= 50 then
    insert into public.milestone_claims (user_id)
    values (p_user_id)
    on conflict (user_id) do nothing
    returning user_id into v_claimed_user;

    if found then
      insert into public.milestone_events (guest_label, level)
      values (v_profile.guest_label, 50)
      returning id into v_event_id;

      update public.milestone_claims
      set event_id = v_event_id
      where user_id = v_claimed_user;
    end if;
  end if;

  return jsonb_build_object(
    'guestLabel', v_profile.guest_label,
    'xp', v_profile.total_xp,
    'level', v_profile.level,
    'bestScore', v_profile.best_score,
    'playSeconds', v_profile.total_play_seconds,
    'gamesPlayed', v_profile.games_played
  );
end;
$$;

revoke all on function public.record_verified_run(uuid, uuid, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.record_verified_run(uuid, uuid, integer, integer, integer)
  to service_role;

create or replace function public.my_guest_profile()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'guestLabel', guest_label,
    'xp', total_xp,
    'level', level,
    'bestScore', best_score,
    'playSeconds', total_play_seconds,
    'gamesPlayed', games_played
  )
  from public.guest_profiles
  where user_id = auth.uid()
$$;

revoke all on function public.my_guest_profile() from public, anon;
grant execute on function public.my_guest_profile() to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'milestone_events'
  ) then
    alter publication supabase_realtime add table public.milestone_events;
  end if;
end;
$$;
