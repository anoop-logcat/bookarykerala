-- Grant access to the app-assets bucket
grant all on storage.objects to authenticated;
grant all on storage.objects to service_role;
grant select on storage.objects to anon;

-- Allow public read of all objects in app-assets
create policy "Public Access to app-assets"
on storage.objects for select
to public
using (bucket_id = 'app-assets');

-- Allow authenticated users to upload (for admin tasks)
create policy "Authenticated upload to app-assets"
on storage.objects for insert
to authenticated
with check (bucket_id = 'app-assets');
