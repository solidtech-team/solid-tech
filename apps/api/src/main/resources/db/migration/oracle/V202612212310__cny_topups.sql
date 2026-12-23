-- RCV-4 (#126): add cny_topups and the single-row cny_balance_lock table.
create table cny_topups (
  id           number(19) generated always as identity,
  topped_up_on date not null,
  usd_amount   number(10,2) not null,
  cny_amount   number(12,2) not null,
  note         clob,
  created_by   number(19) not null,
  created_at   timestamp with time zone default current_timestamp not null,
  constraint cny_topups_pkey primary key (id),
  constraint cny_topups_created_by_fkey foreign key (created_by) references staff (id),
  constraint cny_topups_usd_amount_check check (usd_amount > 0),
  constraint cny_topups_cny_amount_check check (cny_amount > 0)
);

create index cny_topups_created_by_idx on cny_topups (created_by);
create index cny_topups_topped_up_on_idx on cny_topups (topped_up_on desc, id desc);

create table cny_balance_lock (
  id number(10) not null,
  constraint cny_balance_lock_pkey primary key (id),
  constraint cny_balance_lock_id_check check (id = 1)
);

insert into cny_balance_lock (id) values (1);
