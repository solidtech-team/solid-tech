-- CAT-1 (#41): categories are archived instead of deleted (v2 DBML, #113).
alter table categories add column is_active boolean not null default true;
