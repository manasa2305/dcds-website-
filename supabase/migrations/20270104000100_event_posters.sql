-- Posters organisers upload. A poster is made to be seen, also by visitors without an account, so this bucket is
-- public, unlike the ones for receipts and support files. Its files can be opened by address but not listed, and only
-- the server can add or remove them, after checking for an admin.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-posters', 'event-posters', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- An uploaded poster is kept as an address on the site itself, /posters/<event>/<file>, which next.config.ts leads to the bucket.
alter table public.event_portal_settings drop constraint event_portal_settings_banner_url_check,
  add constraint event_portal_settings_banner_url_check check (banner_url ~ '^(https://|/posters/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$)');
