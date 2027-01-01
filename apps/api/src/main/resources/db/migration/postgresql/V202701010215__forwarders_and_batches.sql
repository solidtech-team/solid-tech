-- RCV-6 (#128): add forwarders (seeded with LODA and CTT), batches and batch_parcels.
-- No existing rows: these tables are new in this story.
create table forwarders (
  id        bigint generated always as identity,
  name      varchar(50) not null,
  fee_basis varchar(30) not null,
  is_active boolean default true not null,
  note      text,
  constraint forwarders_pkey primary key (id),
  constraint forwarders_name_key unique (name),
  constraint forwarders_fee_basis_check check (fee_basis in ('weight', 'volume'))
);

insert into forwarders (name, fee_basis, is_active, note)
values
  ('LODA', 'weight', true, null),
  ('CTT', 'volume', true, null);

create table batches (
  id                 bigint generated always as identity,
  batch_code         varchar(20) not null,
  forwarder_id       bigint not null,
  fee_basis          varchar(30) not null,
  forwarder_tracking varchar(100),
  status             varchar(30) default 'collecting' not null,
  fee_usd            numeric(10,2),
  total_weight_kg    numeric(10,3),
  sent_on            date,
  arrived_on         date,
  costed_by          bigint,
  costed_at          timestamptz,
  note               text,
  created_by         bigint not null,
  created_at         timestamptz default now() not null,
  constraint batches_pkey primary key (id),
  constraint batches_batch_code_key unique (batch_code),
  constraint batches_forwarder_id_fkey foreign key (forwarder_id) references forwarders (id),
  constraint batches_costed_by_fkey foreign key (costed_by) references staff (id),
  constraint batches_created_by_fkey foreign key (created_by) references staff (id),
  constraint batches_fee_basis_check check (fee_basis in ('weight', 'volume')),
  constraint batches_status_check check (status in ('collecting', 'sent', 'receiving', 'costed')),
  constraint batches_fee_usd_check check (fee_usd >= 0),
  constraint batches_total_weight_kg_check check (total_weight_kg > 0),
  constraint batches_sent_on_check check (status = 'collecting' or sent_on is not null),
  constraint batches_arrived_on_check check (status not in ('receiving', 'costed') or arrived_on is not null),
  constraint batches_dates_check check (arrived_on is null or sent_on is null or arrived_on >= sent_on),
  constraint batches_costed_check check (status <> 'costed' or (fee_usd is not null and costed_by is not null and costed_at is not null))
);

create index batches_status_idx on batches (status);
create index batches_forwarder_id_idx on batches (forwarder_id);
create index batches_costed_by_idx on batches (costed_by);
create index batches_created_by_idx on batches (created_by);

create table batch_parcels (
  id             bigint generated always as identity,
  batch_id       bigint not null,
  china_order_id bigint not null,
  weight_kg      numeric(10,3),
  fee_share_usd  numeric(10,2),
  constraint batch_parcels_pkey primary key (id),
  constraint batch_parcels_batch_id_fkey foreign key (batch_id) references batches (id),
  constraint batch_parcels_china_order_id_fkey foreign key (china_order_id) references china_orders (id),
  constraint batch_parcels_batch_id_china_order_id_key unique (batch_id, china_order_id),
  constraint batch_parcels_weight_kg_check check (weight_kg > 0),
  constraint batch_parcels_fee_share_usd_check check (fee_share_usd >= 0)
);

create index batch_parcels_china_order_id_idx on batch_parcels (china_order_id);
