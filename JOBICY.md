# Owner-only Jobicy cycle

Release order: apply 015 and 016 after reviewing the diff and backup. Migration 016 alone starts nothing. Deploy prism-prospects and prism-telegram with both shared modules, then deploy prism-jobicy (index.ts, handler.mjs, ../_shared/projects.mjs and ../_shared/public-ai.mjs). Only prism-jobicy uses the new signed text request with gateway verify_jwt=false. Keep existing auth settings elsewhere. Do not schedule old tg_dispatch or use pg_net.

Prerequisites for the trusted database operator:
- Verify pg_cron, http and pgcrypto (http_post and hmac in extensions), Vault access and role privileges. Check owner consent, linked chat, direct intake and automatic alerts. Confirm hosting/free limits and stop if unavailable.
- Vault prism_telegram_dispatch must already match PRISM_TELEGRAM_DISPATCH_SECRET. Do not read values out. Reuse PRISM_TELEGRAM_BOT_TOKEN, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Set PRISM_AI_OWNER_ID to the same verified owner UUID as the bot. PRISM_AI_FREE_APPROVED=yes and PRISM_AI_API_KEY control AI separately. PRISM_JOBICY_ENABLED=yes controls this worker. Never log request bodies or secrets.
- Verify unsigned POST is denied. The database signs a timestamp and nonce in memory for the fixed production URL. The worker checks freshness and HMAC. A database reservation prevents duplicate fetches and overlapping runs. Only numeric project IDs and bookkeeping persist. Do not test the fixed endpoint from a development database.
- After owner approval and confirmation that the account is the intended recipient, the trusted operator can run the following manually, in separate transactions. Check that exactly one owner row was provisioned. Do not hold the provisioning transaction open while calling HTTP.

```sql
insert into prism.jobicy_cycle(person,enabled)
select prism.bot_owner(),true where prism.bot_owner() is not null
on conflict(person) do update set enabled=true;
```

Run the first test away from minute 00. It seeds the seen set without delivery.

```sql
select prism.jobicy_tick();
select outcome,started,finished,due from prism.jobicy_cycle;
```

Require 204 and seeded before scheduling. A disabled or not-yet-due tick also returns 204. Confirm actual http extension timeouts and no queued credentials. The cron text contains no authorization material.

```sql
select cron.schedule('prism-jobicy-owner','3-59/5 * * * *','select prism.jobicy_tick()');
```

The private check runs every five minutes. External Jobicy discovery starts no more frequently than hourly and backs off on Retry-After. An eligible run can include one batch status check, one AI pricing check and at most one inference. Only first-page active paid one-off requests with explicit payment intent, an upcoming dated deadline, age up to 48 hours, and Armenian citizenship or a deadline within 48 hours qualify for an owner summary. At most five links, no external applicants contacted. Results are for review. No inference is required to send a deterministic alert. No blind retries on ambiguous sends. Inspect outcome for source_failed, sending or send_failed. This prioritizes duplicate prevention over guaranteed delivery. An unexpected crash can leave an alert undelivered. Other sources are strictly manual.

To pause, switch off Telegram automatic alerts or disable the cycle with the operator commands below. Keep seen history.

```sql
update prism.jobicy_cycle set enabled=false where person=prism.bot_owner();
select cron.unschedule('prism-jobicy-owner');
```

References: https://jobicy.com/jobs-rss-feed (hourly automated pass and status limits), https://supabase.com/docs/guides/database/extensions/http, https://supabase.com/docs/guides/cron, https://supabase.com/docs/guides/database/vault
