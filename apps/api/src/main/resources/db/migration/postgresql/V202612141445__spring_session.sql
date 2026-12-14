-- PLT-1 (#34): staff sessions are stored in the database (Spring Session JDBC), so restarting
-- the API signs no one out and a staff member's sessions can be found and ended.
-- Spring Session's own schema (schema-postgresql.sql in spring-session-jdbc 4.2.0), renamed to our
-- conventions. Its queries use these exact column names and store times as epoch milliseconds
-- (bigint), which is why there is no timestamptz here. Rows are written and cleaned up (every
-- minute, once expired) by Spring Session only.

create table spring_session (
  primary_id varchar(36) not null,
  session_id varchar(36) not null,
  creation_time bigint not null,
  last_access_time bigint not null,
  max_inactive_interval integer not null,
  expiry_time bigint not null,
  principal_name varchar(100),
  constraint spring_session_pkey primary key (primary_id),
  constraint spring_session_session_id_key unique (session_id)
);

-- The cleanup job deletes by expiry_time; ending a staff member's sessions finds them by name.
create index spring_session_expiry_time_idx on spring_session (expiry_time);
create index spring_session_principal_name_idx on spring_session (principal_name);

-- The primary key starts with session_primary_id, so it also indexes the foreign key.
create table spring_session_attributes (
  session_primary_id varchar(36) not null,
  attribute_name varchar(200) not null,
  attribute_bytes bytea not null,
  constraint spring_session_attributes_pkey primary key (session_primary_id, attribute_name),
  constraint spring_session_attributes_session_primary_id_fkey foreign key (session_primary_id)
    references spring_session (primary_id) on delete cascade
);
