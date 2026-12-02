# Coach schedule, shift tracking, and weekly hours email

## Database and coach workflow

Apply `migrations/202612010001_add_coach_shift_tracking.sql` after adding these two Supabase Vault secrets (replace the examples with this project's values):

```sql
select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
select vault.create_secret('<long-random-secret>', 'weekly_report_secret');
```

Admins can publish the recurring roster from **Admin → Schedule → Publish to coaches**. Coaches then see their matching shifts in **Schedule**. The source workbook must be loaded in that screen first if the sample is not desired. The manager's per-date edits remain browser preview state and are not published.

Coaches can offer an upcoming shift for coverage; offers appear to all coaches with a mail link to contact the offering coach. Coaches can start a shift on its date and end it afterward. Hours are elapsed time between those timestamps; breaks are not deducted.

## Weekly email report

The `send-weekly-hours-report` Edge Function emails each coach the previous Monday–Sunday's completed shifts. Configure its secrets in the Supabase project:

```sh
supabase secrets set RESEND_API_KEY='<resend-key>' WEEKLY_REPORT_SECRET='<same-long-random-secret>'
supabase functions deploy send-weekly-hours-report --no-verify-jwt
```

The SQL migration schedules the function for Mondays at 16:00 UTC using the Vault values above. The sender address in the function must be verified in Resend.
