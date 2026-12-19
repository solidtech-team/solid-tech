-- SET-1 (#89): password reset forces a new password at next login (v2 DBML, #113).
alter table staff add column must_change_password boolean not null default false;
