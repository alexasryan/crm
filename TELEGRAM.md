# Telegram staging checklist

Requires 008. Apply 009 only on isolated staging first. Deploy supabase/functions/prism-telegram with verify_jwt=false only for this function. Required server environment names: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (built-ins), PRISM_TELEGRAM_BOT_TOKEN. Keep Supabase, proxy and Telegram client request bodies, headers and URLs out of logs. Restrict access to Vault and net.http_request_queue. No browser credentials.

POST https://jyxbgmkuhcsjviqtuxom.supabase.co/functions/v1/prism-telegram
Reject missing or incorrect Telegram secret (403), non-POST (405), oversized authenticated input (400). Secret is lowercase hex HMAC-SHA256 keyed with the bot token on UTF-8 prism-telegram-webhook-v1. Calculate in trusted server memory only. No registration on deploy. Before switching, preserve a rollback path to the old webhook, test this endpoint, confirm the intake change and keep drop_pending_updates=false. This handler only processes private /start pairing commands. Other updates are acknowledged without CRM intake or response. If incoming applications must be retained, do not switch until that path is ready. Never publish the secret.

Owner: Settings → Notifications → Configure → Get one-time code. Send /start command only to @KonturTriadaBot within five minutes. Refresh status. Authorized binding queues a single test to the matched private chat. No messages to groups or applicants. Owner confirmation in the monitoring queue is required for each eligible request. Disabling stops pending work but cannot retract an in-flight message. Only verified 429 responses with short cooldowns are retried (3 attempts total). Ambiguous sends stay failed/sending for manual review, never automatic resend. No exactly-once claim.

After staging, approval and free-plan review only: provision a separate random dispatch secret (>=40 characters) in server secrets as PRISM_TELEGRAM_DISPATCH_SECRET and in Vault as prism_telegram_dispatch. Never put the bot token in the database. Test /dispatch refusal without this header, confirm pg_net/Vault access and timeout, then the database operator can schedule:

    select cron.schedule('prism-telegram-delivery','*/5 * * * *','select prism.tg_dispatch()');

No cron created by migration. Disable by unscheduling that job and disabling the linked notification preference. Keep the webhook owner and prior deployment in the rollback plan.
