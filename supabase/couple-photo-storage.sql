-- Run this separately if you already created the Supabase tables using an older version of schema.sql.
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
