-- 03_storage.sql: buckets and storage policies. Run after 02_policies.sql.
--
-- covers      public read  (book covers; 2 MB, images only)
-- avatars     public read  (profile and author photos; 1 MB, images only)
-- book-files  PRIVATE      (PDF/EPUB; 50 MB). Never readable by clients directly:
--                          the server hands out short-lived signed URLs after an entitlement check.
--
-- Every object path starts with the uploader's user id: "<uid>/<filename>".

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('covers',     'covers',     true,  2097152,  array['image/jpeg', 'image/png', 'image/webp']),
  ('avatars',    'avatars',    true,  1048576,  array['image/jpeg', 'image/png', 'image/webp']),
  ('book-files', 'book-files', false, 52428800, array['application/pdf', 'application/epub+zip'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- covers / avatars: anyone can view, owners manage their own folder.
create policy "public read covers"  on storage.objects for select to anon, authenticated
  using (bucket_id = 'covers');
create policy "public read avatars" on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars');

-- Covers and book files are written ONLY by the Express server (service role), which checks the real
-- file signature. There is deliberately no client insert/update policy for them; owners may delete.
create policy "owner delete covers" on storage.objects for delete to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "owner write avatars" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "owner update avatars" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "owner delete avatars" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- book-files: uploads go through the server only (no client insert policy); authors can read/delete their own files.
-- Everyone else (including subscribers) goes through the server's signed URLs.
create policy "owner read book files" on storage.objects for select to authenticated
  using (bucket_id = 'book-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "owner delete book files" on storage.objects for delete to authenticated
  using (bucket_id = 'book-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "admin read book files" on storage.objects for select to authenticated
  using (bucket_id = 'book-files' and public.is_admin());
