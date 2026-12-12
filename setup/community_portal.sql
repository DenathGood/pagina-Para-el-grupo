alter table public.profiles
  add column if not exists is_admin boolean not null default false,
  add column if not exists roblox_username text,
  add column if not exists donation_game_url text,
  add column if not exists avatar_path text,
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

end;
$$;

alter table public.profiles
  drop constraint if exists profiles_donation_game_url_format;
alter table public.profiles
  add constraint profiles_donation_game_url_format
  check (
    donation_game_url is null
    or donation_game_url ~* '^https://(www\.)?roblox\.com/[^[:space:]]+$'
  );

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

create or replace view public.community_profiles
with (security_barrier = true)
as
select id, username, avatar_path, roblox_username, member_code, donation_game_url
from public.profiles;

revoke all on public.community_profiles from public, anon;
grant select on public.community_profiles to authenticated;

grant select on public.profiles to authenticated;
grant update (roblox_username, donation_game_url, avatar_path)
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
  delivery_note text check (delivery_note is null or char_length(delivery_note) <= 500),
  delivery_evidence_path text,
  paid_at timestamptz,
  paid_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  constraint robux_requests_paid_requires_evidence
    check (
      paid_at is null
      or (
        status = 'approved'
        and delivery_evidence_path is not null
      )
    )
);

alter table public.robux_requests
  add column if not exists delivery_note text
    check (delivery_note is null or char_length(delivery_note) <= 500),
  add column if not exists delivery_evidence_path text,
  add column if not exists paid_at timestamptz,
  add column if not exists paid_by uuid references public.profiles (id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.robux_requests'::regclass
      and conname = 'robux_requests_paid_requires_evidence'
  ) then
    alter table public.robux_requests
      add constraint robux_requests_paid_requires_evidence
      check (
        paid_at is null
        or (
          status = 'approved'
          and delivery_evidence_path is not null
        )
      );
  end if;
end;
$$;

create index if not exists robux_requests_profile_created_idx
  on public.robux_requests (profile_id, created_at desc);
create index if not exists robux_requests_created_idx
  on public.robux_requests (created_at desc);

alter table public.robux_requests enable row level security;

revoke all on public.robux_requests from anon, authenticated;
grant select on public.robux_requests to authenticated;
grant insert (profile_id, amount, evidence_path, message)
  on public.robux_requests to authenticated;
grant update (
  status, admin_note, reviewed_at, reviewed_by,
  delivery_note, delivery_evidence_path, paid_at, paid_by
)
  on public.robux_requests to authenticated;

drop policy if exists "Members and admins can read requests" on public.robux_requests;
drop policy if exists "Members can read their own requests" on public.robux_requests;
drop policy if exists "Admins can read all requests" on public.robux_requests;
create policy "Admins can read all requests"
  on public.robux_requests
  for select
  to authenticated
  using ((select public.is_portal_admin()));

create policy "Members can read their own requests"
  on public.robux_requests
  for select
  to authenticated
  using (profile_id = (select auth.uid()));

drop policy if exists "Members can submit their own requests" on public.robux_requests;
create policy "Members can submit their own requests"
  on public.robux_requests
  for insert
  to authenticated
  with check (
    profile_id = (select auth.uid())
    and not (select public.is_portal_admin())
  );

drop policy if exists "Admins can review requests" on public.robux_requests;
create policy "Admins can review requests"
  on public.robux_requests
  for update
  to authenticated
  using ((select public.is_portal_admin()))
  with check ((select public.is_portal_admin()));

grant delete on public.robux_requests to authenticated;
drop policy if exists "Admins can delete requests" on public.robux_requests;
create policy "Admins can delete requests"
  on public.robux_requests
  for delete
  to authenticated
  using ((select public.is_portal_admin()));

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  content text not null default '' check (char_length(content) <= 2000),
  image_path text,
  created_at timestamptz not null default now(),
  constraint community_posts_content_or_image
    check (char_length(btrim(content)) > 0 or image_path is not null)
);

create index if not exists community_posts_created_idx
  on public.community_posts (created_at desc);

alter table public.community_posts enable row level security;
revoke all on public.community_posts from anon, authenticated;
grant select, delete on public.community_posts to authenticated;
grant insert (profile_id, content, image_path)
  on public.community_posts to authenticated;

drop policy if exists "Members read community posts" on public.community_posts;
create policy "Members read community posts"
  on public.community_posts
  for select
  to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "Members create their own community posts" on public.community_posts;
create policy "Members create their own community posts"
  on public.community_posts
  for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

drop policy if exists "Members and admins delete community posts" on public.community_posts;
create policy "Members and admins delete community posts"
  on public.community_posts
  for delete
  to authenticated
  using (
    profile_id = (select auth.uid())
    or (select public.is_portal_admin())
  );

create table if not exists public.community_post_likes (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, profile_id)
);

create index if not exists community_post_likes_profile_idx
  on public.community_post_likes (profile_id);

alter table public.community_post_likes enable row level security;
revoke all on public.community_post_likes from anon, authenticated;
grant select, delete on public.community_post_likes to authenticated;
grant insert (post_id, profile_id)
  on public.community_post_likes to authenticated;

drop policy if exists "Members read community likes" on public.community_post_likes;
create policy "Members read community likes"
  on public.community_post_likes
  for select
  to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "Members like posts as themselves" on public.community_post_likes;
create policy "Members like posts as themselves"
  on public.community_post_likes
  for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

drop policy if exists "Members remove their own likes" on public.community_post_likes;
create policy "Members remove their own likes"
  on public.community_post_likes
  for delete
  to authenticated
  using (profile_id = (select auth.uid()));

create table if not exists public.community_post_reactions (
  post_id uuid not null references public.community_posts (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  reaction_type text not null check (reaction_type in ('like', 'love', 'laugh', 'angry')),
  created_at timestamptz not null default now(),
  primary key (post_id, profile_id)
);

alter table public.community_post_reactions enable row level security;
revoke all on public.community_post_reactions from public, anon, authenticated;
grant select, delete on public.community_post_reactions to authenticated;
grant insert (post_id, profile_id, reaction_type)
  on public.community_post_reactions to authenticated;
grant update (post_id, profile_id, reaction_type)
  on public.community_post_reactions to authenticated;

drop policy if exists "Members read community reactions" on public.community_post_reactions;
create policy "Members read community reactions"
  on public.community_post_reactions
  for select
  to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "Members add their own reactions" on public.community_post_reactions;
create policy "Members add their own reactions"
  on public.community_post_reactions
  for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

drop policy if exists "Members update their own reactions" on public.community_post_reactions;
create policy "Members update their own reactions"
  on public.community_post_reactions
  for update
  to authenticated
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));

drop policy if exists "Members remove their own reactions" on public.community_post_reactions;
create policy "Members remove their own reactions"
  on public.community_post_reactions
  for delete
  to authenticated
  using (profile_id = (select auth.uid()));

insert into public.community_post_reactions (post_id, profile_id, reaction_type)
select post_id, profile_id, 'like'
from public.community_post_likes
on conflict (post_id, profile_id) do nothing;

delete from public.community_post_likes;

create table if not exists public.community_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  content text not null check (
    char_length(btrim(content)) between 1 and 500
  ),
  created_at timestamptz not null default now()
);

create index if not exists community_post_comments_post_created_idx
  on public.community_post_comments (post_id, created_at);

alter table public.community_post_comments enable row level security;
revoke all on public.community_post_comments from anon, authenticated;
grant select on public.community_post_comments to authenticated;
grant insert (post_id, profile_id, content)
  on public.community_post_comments to authenticated;
grant delete on public.community_post_comments to authenticated;

drop policy if exists "Members read community comments" on public.community_post_comments;
create policy "Members read community comments"
  on public.community_post_comments
  for select
  to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "Members comment as themselves" on public.community_post_comments;
create policy "Members comment as themselves"
  on public.community_post_comments
  for insert
  to authenticated
  with check (profile_id = (select auth.uid()));

drop policy if exists "Members and admins delete community comments" on public.community_post_comments;
create policy "Members and admins delete community comments"
  on public.community_post_comments
  for delete
  to authenticated
  using (
    profile_id = (select auth.uid())
    or (select public.is_portal_admin())
  );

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

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'community-media',
  'community-media',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Members read referenced community media" on storage.objects;
drop policy if exists "Members read community media" on storage.objects;
create policy "Members read community media"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'community-media'
    and (select auth.uid()) is not null
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or
      exists (
        select 1
        from public.community_posts
        where image_path = storage.objects.name
      )
      or exists (
        select 1
        from public.community_profiles
        where avatar_path = storage.objects.name
      )
    )
  );

drop policy if exists "Members upload their own community media" on storage.objects;
create policy "Members upload their own community media"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'community-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Members update their own community media" on storage.objects;
create policy "Members update their own community media"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'community-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'community-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Members delete their own community media" on storage.objects;
create policy "Members delete their own community media"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'community-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Admins delete community media" on storage.objects;
create policy "Admins delete community media"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'community-media'
    and (select public.is_portal_admin())
  );

drop policy if exists "Members upload their own event proof" on storage.objects;
create policy "Members upload their own event proof"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'robux-event-proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not (select public.is_portal_admin())
  );

drop policy if exists "Members and admins read event proofs" on storage.objects;
drop policy if exists "Admins read event proofs" on storage.objects;
create policy "Admins read event proofs"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'robux-event-proofs'
    and (select public.is_portal_admin())
  );

drop policy if exists "Admins upload delivery proofs" on storage.objects;
create policy "Admins upload delivery proofs"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'robux-event-proofs'
    and (select public.is_portal_admin())
  );

drop policy if exists "Members read their delivery proofs" on storage.objects;
create policy "Members read their delivery proofs"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'robux-event-proofs'
    and exists (
      select 1
      from public.robux_requests
      where profile_id = (select auth.uid())
        and paid_at is not null
        and delivery_evidence_path = storage.objects.name
    )
  );

drop policy if exists "Members delete their own event proofs" on storage.objects;
drop policy if exists "Admins delete event proofs" on storage.objects;
create policy "Admins delete event proofs"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'robux-event-proofs'
    and (select public.is_portal_admin())
  );

-- After registering the ADMIN account, promote it from the SQL Editor.
-- Verify the account first, then replace the name below if needed:
-- update public.profiles
-- set is_admin = true
-- where username_key = lower('ADMIN');
