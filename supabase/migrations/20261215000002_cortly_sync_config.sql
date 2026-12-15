-- Aplicada en Sobres. Los valores secretos se generan dentro de la base y viven en Vault.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cortly_export_token', 'Token para leer pagos de Cortly');
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'sync_secret', 'Header x-sync-secret para cortly-sync');
select vault.create_secret('https://gbxiuzoeiacabtygsqwi.supabase.co', 'cortly_url', 'URL de Cortly');
select vault.create_secret('sb_publishable_Pnzm-jsLueWf2nyrG8dE0Q_ZROnjRjv', 'cortly_publishable_key', 'Clave publica de Cortly');

create or replace function public.cortly_sync_config()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(name, decrypted_secret)
    from vault.decrypted_secrets
   where name in ('cortly_export_token','sync_secret','cortly_url','cortly_publishable_key');
$$;
revoke all on function public.cortly_sync_config() from public, anon, authenticated;
grant execute on function public.cortly_sync_config() to service_role;

-- Hash del token para registrarlo en Cortly (sobres_export.tokens).
create or replace function public.cortly_token_hash()
returns text language sql stable security definer set search_path = '' as $$
  select encode(extensions.digest(decrypted_secret, 'sha256'), 'hex')
    from vault.decrypted_secrets where name = 'cortly_export_token';
$$;
revoke all on function public.cortly_token_hash() from public, anon, authenticated;

select cron.schedule('cortly-sync', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://qsauayznayzxeaapstio.supabase.co/functions/v1/cortly-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sync_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$$);
