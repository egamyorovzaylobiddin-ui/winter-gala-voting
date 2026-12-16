-- Run this AFTER schema.sql in Supabase SQL Editor.
-- Guest voting is limited to one vote per persistent browser token.
-- This is a convenience anti-duplicate measure, NOT strong identity verification.
create table if not exists public.guest_votes (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  couple_id uuid not null references public.couples(id) on delete restrict,
  device_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table public.guest_votes enable row level security;
revoke all on public.guest_votes from anon, authenticated;

create or replace function public.get_guest_vote_status(p_device_token text)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare v record;
begin
  if p_device_token is null or length(p_device_token)<20 then raise exception 'Invalid browser token'; end if;
  select couple_id, created_at into v from public.guest_votes where device_hash=encode(digest(p_device_token,'sha256'),'hex');
  if not found then return jsonb_build_object('already_voted',false); end if;
  return jsonb_build_object('already_voted',true,'couple_id',v.couple_id,'created_at',v.created_at);
end; $$;

create or replace function public.cast_guest_vote(p_full_name text,p_couple_id uuid,p_device_token text)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare v_id uuid;
begin
  if p_device_token is null or length(p_device_token)<20 then raise exception 'Invalid browser token'; end if;
  if p_full_name is null or length(trim(p_full_name))<3 or length(trim(p_full_name))>100 then raise exception 'Enter a valid full name'; end if;
  if not exists(select 1 from public.couples where id=p_couple_id and active=true) then raise exception 'This couple is not available'; end if;
  insert into public.guest_votes(full_name,couple_id,device_hash)
  values(trim(p_full_name),p_couple_id,encode(digest(p_device_token,'sha256'),'hex'))
  returning id into v_id;
  return jsonb_build_object('success',true,'vote_id',v_id);
exception when unique_violation then raise exception 'This browser has already voted';
end; $$;
revoke all on function public.get_guest_vote_status(text) from public;
revoke all on function public.cast_guest_vote(text,uuid,text) from public;
grant execute on function public.get_guest_vote_status(text) to anon, authenticated;
grant execute on function public.cast_guest_vote(text,uuid,text) to anon, authenticated;

create or replace view public.admin_vote_summary with (security_invoker=false) as
select c.id as couple_id,c.couple_number,c.name,c.partner_one,c.partner_two,
       (count(distinct v.id)+count(distinct gv.id))::bigint as vote_count
from public.couples c
left join public.votes v on v.couple_id=c.id
left join public.guest_votes gv on gv.couple_id=c.id
where c.active=true
group by c.id,c.couple_number,c.name,c.partner_one,c.partner_two;

grant select on public.admin_vote_summary to authenticated;
-- Allow public visitors to see active nominees without signing in.
grant select on public.couples to anon;
drop policy if exists "Anyone can view active couples" on public.couples;
create policy "Anyone can view active couples" on public.couples for select to anon using (active=true);
