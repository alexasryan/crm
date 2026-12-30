# Staging · no automatic activation

Apply 008 only after 007 in staging. Personal subscriptions only. One public legal project feed from the FL.ru category selector. No authorized forum feed is configured. No outbound CRM data, bearer, token or callable HTTP worker. Only the DB job owner may call prism.watch_tick. Confirm public feed reuse and a five minute polling interval with FL.ru and verify free plan headroom first (288 requests/day total when enabled). Confirm pg_net and pg_cron installed, response schema, RLS, role grants and staging end-to-end delivery. With no permission or capacity leave disabled.

Operator activation only after approval (do not run on migration):

    begin;
    select cron.schedule('prism-fl-review','*/5 * * * *','select prism.watch_tick()');
    update prism.watch_source set approved=true where id='fl';
    commit;

To suspend, set approved=false and unschedule prism-fl-review. One pending request is read at the next tick, so results can lag 5–10 minutes. ETag when provided, canonical URL deduplication otherwise. 7 day transient cache, last 20 runs. Verify project, costs, response terms and deadline in the original before importing. No automatic contact or external notification. No Dot job changes. Set keyword groups while paused. User subscriptions never authorize a new URL.
