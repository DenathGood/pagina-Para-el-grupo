alter table public.profiles
  add column if not exists is_admin boolean not null default false,
  add column if not exists roblox_username text,
  add column if not exists donation_game_url text,
  add column if not exists member_code text generated always as (
    'RR-' || upper(replace(id::text, '-', ''))
  ) stored;

create unique index if not exists profiles_member_code_key
  on public.profiles (member_code);

alter table public.profiles enable row level security;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_roblox_username_format'
  ) then
    alter table public.profiles
      add constraint profiles_roblox_username_format
      check (roblox_username is null or roblox_username ~ '^[A-Za-z0-9_]{3,20}$');
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_donation_game_url_format'
  ) then
    alter table public.profiles
      add constraint profiles_donation_game_url_format
      check (
        donation_game_url is null
        or donation_game_url ~ '^https://(www\.)?roblox\.com/games/[0-9]+(/[^[:space:]]*)?$'
      );
  end if;
end;
$$;

create or replace function public.is_portal_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and is_admin
  );
$$;

revoke all on function public.is_portal_admin() from public;
grant execute on function public.is_portal_admin() to authenticated;

grant select on public.profiles to authenticated;
grant update (roblox_username, donation_game_url)
  on public.profiles to authenticated;

drop policy if exists "Admins can read all profiles" on public.profiles;
create policy "Admins can read all profiles"
  on public.profiles
  for select
  to authenticated
  using ((select public.is_portal_admin()));

drop policy if exists "Members can update their profile details" on public.profiles;
create policy "Members can update their profile details"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create table if not exists public.robux_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  amount integer not null check (amount > 0),
  evidence_path text not null,
  message text check (message is null or char_length(message) <= 500),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 500),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null
);

create index if not exists robux_requests_profile_created_idx
  on public.robux_requests (profile_id, created_at desc);
create index if not exists robux_requests_created_idx
  on public.robux_requests (created_at desc);

alter table public.robux_requests enable row level security;

revoke all on public.robux_requests from anon, authenticated;
grant select on public.robux_requests to authenticated;
grant insert (profile_id, amount, evidence_path, message)
  on public.robux_requests to authenticated;
grant update (status, admin_note, reviewed_at, reviewed_by)
  on public.robux_requests to authenticated;

drop policy if exists "Members and admins can read requests" on public.robux_requests;
create policy "Members and admins can read requests"
  on public.robux_requests
  for select
  to authenticated
  using (
    profile_id = (select auth.uid())
    or (select public.is_portal_admin())
  );

drop policy if exists "Members can submit their own requests" on public.robux_requests;
create policy "Members can submit their own requests"
  on public.robux_requests
  for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

drop policy if exists "Admins can review requests" on public.robux_requests;
create policy "Admins can review requests"
  on public.robux_requests
  for update
  to authenticated
  using ((select public.is_portal_admin()))
  with check ((select public.is_portal_admin()));

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'robux-event-proofs',
  'robux-event-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Members upload their own event proof" on storage.objects;
create policy "Members upload their own event proof"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'robux-event-proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Members and admins read event proofs" on storage.objects;
create policy "Members and admins read event proofs"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'robux-event-proofs'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_portal_admin())
    )
  );

drop policy if exists "Members delete their own event proofs" on storage.objects;
create policy "Members delete their own event proofs"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'robux-event-proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- After registering the ADMIN account, promote it from the SQL Editor.
-- Verify the account first, then replace the name below if needed:
-- update public.profiles
-- set is_admin = true
-- where username_key = lower('ADMIN');
