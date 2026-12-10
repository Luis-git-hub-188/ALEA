-- Run once in the SQL editor after the Vault secrets exist.
-- Required secrets: cron_secret, project_url, publishable_key.
-- The same cron_secret must be set as Edge Function secret CRON_SECRET.
-- 05:15 UTC is still the same calendar day in Europe/Berlin.

select cron.schedule(
  'geschenk-manager-erinnerungen',
  '15 5 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'),
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'publishable_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  ) as request_id;
  $$
);
