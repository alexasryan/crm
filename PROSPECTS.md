# Prism · UK, TED and Russian legal projects

Apply only 007_ted_fl.sql over 006 after checking duplicate first lines in existing Contacts. The index prevents exact canonical first-line repeats per team. It does not alter existing records. A conflict stops migration. Keep the URL when editing notes. Deploy prism-prospects with existing JWT verification, then update static assets. Do not enable AI. To roll back restore the previous frontend and function, leave the index in place.

UK Find a Tender: one public page of 100 releases over seven days, Open Government Licence 3.0. TED: https://docs.ted.europa.eu/api/latest/search.html · ACTIVE standard notices, CPV 79100000 hierarchy, today and preceding 29 days, deadline from tomorrow. Up to 100 notices. Earliest upcoming lot deadline shown. Check the specific legal lot, its terms, fee and permitted response language in the original. Countries are buyer countries in this page of TED results, not exhaustive European national data.

FL.ru · https://www.fl.ru/rss/?subcategory=120&category=13 · public legal project RSS. Only review on FL.ru, no customer contact extraction. Budget, availability and deadline not guaranteed. No other job boards or forums connected. No outbound messages.

## РФ · ручная проверка / Manual verification

Загрузите JSON-массив (до 100 заказов). Подтвердите на FL.ru активность, разовый оплачиваемый характер работы и отсутствие депозита или платного доступа. Используйте точную ссылку, срок и короткую цитату без персональных данных. Не придумывайте отсутствующие сроки. Бюджет и валюту можно опустить. Пример структуры, не заявка:

    [{"url":"https://www.fl.ru/projects/123456/example.html","title":"Название","country":"RU","kind":"project","active":true,"date":"YYYY-MM-DDTHH:mm:ssZ","verifiedAt":"YYYY-MM-DDTHH:mm:ssZ","end":"YYYY-MM-DDTHH:mm:ssZ","evidence":"Цитата о найме и оплате","budget":1000,"currency":"RUB"}]

Manual import requires original URL, title, publication and deadline, verification within 24 hours, explicit hiring intent and payment evidence. Budget and currency optional. For FL.ru imports respond only on FL.ru. Shortlist and skips are temporary. The hot count is for the reviewed import only.


## International manual review (staging)
FL.ru, Jobicy, Freelancehunt RSS and Freelancer.com RSS support manual live searches. Upwork (OAuth), Freelancer authenticated API (permission required), Weblancer (feed unverified) and forums are disconnected. No automatic applications or polling. Only respond on the original platform.
For international imports use the JSON array above with country (two uppercase letters), budget > 0, currency USD/EUR/AMD/RUB, replyOnPlatform true and requiresLicense false. Use the original HTTPS www.upwork.com/jobs/<slug>, www.freelancer.com/projects/<category>/<slug> or www.weblancer.net/freelance/<category>/<slug>/ without query strings. Verify on site within 24h, publication within 7 days, future deadline. Checks rely on importer attestations; confirm eligibility, language and availability manually. Do not import personal details.
Leave PRISM_AI_FREE_APPROVED off pending independent account quota and price verification. This release has no AI review control. The separate staged assessment receives only service, match location, language, reply category, deadline bucket and budget presence. It cannot verify content, eligibility or payment.

## On-demand sources
Deploy both prism-prospects and prism-telegram with ../_shared/projects.mjs before Pages. No migration, new key or schedule. The default All request uses one existing reservation, up to four independent parallel public GETs, no provider credentials or CRM data. Browser session cache per mount, destination and feed for 60 seconds. A single-source request followed by another uncached source is still subject to the shared cooldown. Wait for the next manual attempt. No automatic retries. 429 backoff is per running Edge isolate, not global.
Jobicy https://jobicy.com/api/jobs (https://jobicy.com/jobs-rss-feed) public API, 30 requests/s/IP maximum; first page only, up to 100 relevance-ranked contract matches over seven days with a three-hour delay. Query https://jobicy.com/api/jobs?type=contract&tag=legal%2Cimmigration%2Ccitizenship%2Ccompliance%2Ccontract+drafting%2Clegal+research&count=100&order=match uses comma-separated OR alternatives, words within each alternative use AND. Reject elapsed expiryDate and check surviving IDs via one public /api/jobs/status batch, keeping active only. Status can lag by about ten minutes. Never use the commercial authorization header. Credit Jobicy and link directly. Only contract listings with explicit one-off language and a fixed budget pattern; eligibility and deadlines must be verified on the platform. No guaranteed country coverage. Telegram reports up to five links. FL.ru requires a hiring signal. Budget and availability remain unverified.
GetFreelancer is an aggregator. Its XML and authorization and Weblancer XML were not verified. No automated access. Upwork requires approved OAuth with search rights; Freelancer API requires explicit permission; Freelancehunt API requires personal access. No token-consuming adapter is enabled. Do not supply credentials until scope, owner authorization, and terms are checked.


### Public syndication, no credentials
- fh-rss: https://freelancehunt.com/en/projects.rss (footer on https://freelancehunt.com/en). Latest 50 observed, exact Legal Services category.
- freelancer-rss: https://www.freelancer.com/rss.xml (Latest Projects alternate on https://www.freelancer.com/jobs/legal-research/). Latest 20 observed across all skills. Require legal tags or explicit service match and a Budget marker.
Manual only, no scraping, no polling. Counts describe the observed feed windows, not coverage guarantees. Deduplicate by project ID or canonical link. Show normalized categories, not raw descriptions. Verify budget, current availability, deadline, geography, credentials and permitted response on the platform. No automatic CRM creation or messages.
