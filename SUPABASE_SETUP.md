# Neon Snake: Supabase setup

The browser uses only the Supabase project URL and its `sb_publishable_` key. Those values are public by design. Never put a `sb_secret_` key, service-role key, database password, or personal access token in `index.html` or any GitHub Pages file.

## Project configuration

The game expects project ref `ztilaryxrbyoihkyckrd`. In Supabase:

1. Enable **Authentication → Sign In / Providers → Allow anonymous sign-ins**.
2. Keep the **Postgres** database type and enable RLS by default for new tables.
3. Before opening online features to the public, configure CAPTCHA for anonymous sign-ins and review Supabase Auth rate limits. The game client does not yet send a CAPTCHA token, so do not enable Supabase CAPTCHA until the widget and its public site key are added in a follow-up change.

The public leaderboard exposes only guest labels and aggregated game statistics. It does not expose auth user IDs, emails, run inputs, or database credentials. Online run scores and XP are calculated by Edge Functions after replaying the submitted direction log. Local play and local history still work if Supabase is unavailable.

The public game keeps online sign-in disabled until the database, Edge Functions, and CAPTCHA integration are ready. This prevents guest accounts from being created before abuse protection is configured.

## Deploy the database and Edge Functions

Install the Supabase CLI, then run these commands from the repository directory:

```sh
supabase login
supabase link --project-ref ztilaryxrbyoihkyckrd
supabase db push
supabase functions deploy start-run
supabase functions deploy submit-run
supabase functions deploy leaderboard
```

The CLI will request the database password when needed. Enter it locally; never send it in chat or commit it. The Edge Functions use Supabase's server-side `SUPABASE_SERVICE_ROLE_KEY` environment variable and it must never be copied into the browser.

Only after the migration, all three Edge Functions, and CAPTCHA are configured, set `ONLINE_FEATURES_ENABLED` to `true` in `index.html` and publish the client update. Then open the Pages game, expand **PROGRES**, and confirm the online status changes to **Guest siap**. If it stays offline, inspect the Supabase Edge Function logs and browser console; local gameplay remains available.
