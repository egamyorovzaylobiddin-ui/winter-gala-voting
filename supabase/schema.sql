-- Run this in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  couple_number integer not null unique,
  name text not null,
  partner_one text not null,
  partner_two text not null,
  image_url text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  voter_id uuid not null unique references public.profiles(id) on delete restrict,
  couple_id uuid not null references public.couples(id) on delete restrict,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.couples enable row level security;
alter table public.votes enable row level security;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$ select coalesce((select is_admin from public.profiles where id=auth.uid()), false); $$;

create policy "profile owner can read own profile" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "profile owner can create own profile" on public.profiles for insert to authenticated with check (id = auth.uid() and is_admin = false);
create policy "profile owner can update own profile name" on public.profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid() and is_admin=false);
create policy "authenticated users can view active couples" on public.couples for select to authenticated using (active=true or public.is_admin());
create policy "admin can manage couples" on public.couples for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "voter can cast own vote once" on public.votes for insert to authenticated with check (voter_id=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid()) and exists(select 1 from public.couples c where c.id=couple_id and c.active=true));
create policy "voter can see own vote" on public.votes for select to authenticated using (voter_id=auth.uid() or public.is_admin());
-- The profile select policy above also permits administrators to inspect profiles.

-- Create/update a profile automatically after email OTP sign-in.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id, full_name, email)
  values(new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email)
  on conflict(id) do update set full_name=excluded.full_name, email=excluded.email;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert or update of email on auth.users for each row execute procedure public.handle_new_user();

-- Admin-only view. RLS on underlying tables protects it; view uses invoker rights.
create or replace view public.admin_vote_summary with (security_invoker=true) as
select c.id as couple_id, c.couple_number, c.name, c.partner_one, c.partner_two, count(v.id)::bigint as vote_count
from public.couples c left join public.votes v on v.couple_id=c.id
where c.active=true group by c.id, c.couple_number, c.name, c.partner_one, c.partner_two;

grant select on public.couples to authenticated;
grant select, insert on public.profiles to authenticated;
grant select, insert on public.votes to authenticated;
grant select on public.admin_vote_summary to authenticated;

-- Add 13 editable placeholder couples. Replace names and image URLs in Table Editor.
insert into public.couples(couple_number,name,partner_one,partner_two)
select n, 'Couple '||lpad(n::text,2,'0'), 'Participant name', 'Participant name'
from generate_series(1,13) n on conflict(couple_number) do nothing;

-- After your first verified login, promote the organizer account:
-- update public.profiles set is_admin=true where email='YOUR_ADMIN_EMAIL@newuu.uz';

-- Public photo bucket: visitors can display couple photos; only admins can upload/update/delete them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('couple-photos', 'couple-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true, file_size_limit=5242880, allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists "Anyone can view couple photos" on storage.objects;
create policy "Anyone can view couple photos" on storage.objects for select using (bucket_id='couple-photos');
drop policy if exists "Admins can upload couple photos" on storage.objects;
create policy "Admins can upload couple photos" on storage.objects for insert to authenticated with check (bucket_id='couple-photos' and public.is_admin());
drop policy if exists "Admins can update couple photos" on storage.objects;
create policy "Admins can update couple photos" on storage.objects for update to authenticated using (bucket_id='couple-photos' and public.is_admin()) with check (bucket_id='couple-photos' and public.is_admin());
drop policy if exists "Admins can delete couple photos" on storage.objects;
create policy "Admins can delete couple photos" on storage.objects for delete to authenticated using (bucket_id='couple-photos' and public.is_admin());
