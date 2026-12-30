# Prism · UK, TED and Russian legal projects

Apply only 007_ted_fl.sql over 006 after checking duplicate first lines in existing Contacts. The index prevents exact canonical first-line repeats per team. It does not alter existing records. A conflict stops migration. Keep the URL when editing notes. Deploy prism-prospects with existing JWT verification, then update static assets. Do not enable AI. To roll back restore the previous frontend and function, leave the index in place.

UK Find a Tender: one public page of 100 releases over seven days, Open Government Licence 3.0. TED: https://docs.ted.europa.eu/api/latest/search.html · ACTIVE standard notices, CPV 79100000 hierarchy, today and preceding 29 days, deadline from tomorrow. Up to 100 notices. Earliest upcoming lot deadline shown. Check the specific legal lot, its terms, fee and permitted response language in the original. Countries are buyer countries in this page of TED results, not exhaustive European national data.

FL.ru · https://www.fl.ru/rss/?subcategory=120&category=13 · public legal project RSS. Only review on FL.ru, no customer contact extraction. Budget, availability and deadline not guaranteed. No other job boards or forums connected. No outbound messages.

## РФ · ручная проверка / Manual verification

Загрузите JSON-массив (до 100 заказов). Подтвердите на FL.ru активность, разовый оплачиваемый характер работы и отсутствие депозита или платного доступа. Используйте точную ссылку, срок и короткую цитату без персональных данных. Не придумывайте отсутствующие сроки. Бюджет и валюту можно опустить. Пример структуры, не заявка:

    [{"url":"https://www.fl.ru/projects/123456/example.html","title":"Название","country":"RU","kind":"project","active":true,"date":"YYYY-MM-DDTHH:mm:ssZ","verifiedAt":"YYYY-MM-DDTHH:mm:ssZ","end":"YYYY-MM-DDTHH:mm:ssZ","evidence":"Цитата о найме и оплате","budget":1000,"currency":"RUB"}]

Manual import requires original URL, title, publication and deadline, verification within 24 hours, explicit hiring intent and payment evidence. Budget and currency optional. Only respond on FL.ru. Shortlist and skips are temporary. The hot count is for the reviewed import only.
