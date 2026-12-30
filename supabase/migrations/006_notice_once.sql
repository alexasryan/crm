-- Dedupe new public tender contacts within each team, including concurrent accepts.
create unique index prism_team_notice_once on prism.items(team, (split_part(note,E'\n',1)))
where kind='Contacts' and not removed
  and split_part(note,E'\n',1) ~ '^https://www[.]find-tender[.]service[.]gov[.]uk/Notice/[0-9]{6}-[0-9]{4}$';
