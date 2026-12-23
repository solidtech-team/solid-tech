-- RCV-5 (#127): add china_orders, china_order_items and china_tracking_numbers.
create table china_orders (
  id                 number(19) generated always as identity,
  platform           varchar2(30 char) not null,
  platform_order_no  varchar2(64 char) not null,
  status             varchar2(30 char) default 'ordered' not null,
  ordered_on         date not null,
  cny_per_usd        number(12,6) not null,
  china_shipping_cny number(10,2),
  note               clob,
  created_by         number(19) not null,
  created_at         timestamp with time zone default current_timestamp not null,
  constraint china_orders_pkey primary key (id),
  constraint china_orders_created_by_fkey foreign key (created_by) references staff (id),
  constraint china_orders_platform_check check (platform in ('pinduoduo', 'taobao', 'alibaba_1688')),
  constraint china_orders_status_check check (status in ('ordered', 'arrived', 'cancelled')),
  constraint china_orders_cny_per_usd_check check (cny_per_usd > 0),
  constraint china_orders_china_shipping_cny_check check (china_shipping_cny >= 0)
);

create unique index china_orders_platform_order_no_key on china_orders (
  case when status <> 'cancelled' then platform end,
  case when status <> 'cancelled' then platform_order_no end
);
create index china_orders_status_ordered_on_idx on china_orders (status, ordered_on);
create index china_orders_created_by_idx on china_orders (created_by);

create table china_tracking_numbers (
  id             number(19) generated always as identity,
  china_order_id number(19) not null,
  carrier        varchar2(50 char),
  tracking_no    varchar2(64 char) not null,
  created_at     timestamp with time zone default current_timestamp not null,
  constraint china_tracking_numbers_pkey primary key (id),
  constraint china_tracking_numbers_china_order_id_fkey foreign key (china_order_id) references china_orders (id),
  constraint china_tracking_numbers_china_order_id_tracking_no_key unique (china_order_id, tracking_no)
);

create index china_tracking_numbers_tracking_no_idx on china_tracking_numbers (tracking_no);

create table china_order_items (
  id              number(19) generated always as identity,
  china_order_id  number(19) not null,
  variant_id      number(19) not null,
  product_link_id number(19),
  quantity        number(10) not null,
  unit_price_cny  number(10,2) not null,
  constraint china_order_items_pkey primary key (id),
  constraint china_order_items_china_order_id_fkey foreign key (china_order_id) references china_orders (id),
  constraint china_order_items_variant_id_fkey foreign key (variant_id) references product_variants (id),
  constraint china_order_items_product_link_id_fkey foreign key (product_link_id) references product_links (id),
  constraint china_order_items_china_order_id_variant_id_key unique (china_order_id, variant_id),
  constraint china_order_items_quantity_check check (quantity > 0),
  constraint china_order_items_unit_price_cny_check check (unit_price_cny >= 0)
);

create index china_order_items_variant_id_idx on china_order_items (variant_id);
create index china_order_items_product_link_id_idx on china_order_items (product_link_id);
