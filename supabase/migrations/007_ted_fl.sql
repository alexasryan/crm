-- Keep the existing UK index. Only exact canonical first lines participate.
create unique index prism_team_ted_fl_once on prism.items(team,(split_part(note,E'\n',1)))
where kind='Contacts' and not removed and
split_part(note,E'\n',1) ~ '^https://(ted[.]europa[.]eu/en/notice/-/detail/[0-9]{1,8}-[0-9]{4}|www[.]fl[.]ru/projects/[0-9]{5,10}/[a-z0-9_-]+[.]html)$';
