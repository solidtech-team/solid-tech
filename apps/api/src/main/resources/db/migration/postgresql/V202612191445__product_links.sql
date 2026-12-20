-- RCV-1 (#78): drop the V1 suppliers/receipts tables and columns, and add product_links.
alter table stock_movements drop constraint stock_movements_receipt_item_id_fkey;
drop index stock_movements_receipt_item_id_idx;
alter table stock_movements drop column receipt_item_id;

alter table products drop constraint products_default_supplier_id_fkey;
drop index products_default_supplier_id_idx;
alter table products drop column default_supplier_id;

drop table stock_receipt_items;
drop table stock_receipts;
drop table suppliers;

create table product_links (
  id              bigint generated always as identity,
  product_id      bigint not null,
  variant_id      bigint,
  platform        varchar(30) not null,
  url             varchar(1000) not null,
  is_current      boolean default true not null,
  replaced_at     timestamptz,
  replaced_by     bigint,
  replaced_reason varchar(200),
  note            text,
  created_by      bigint not null,
  created_at      timestamptz default now() not null,
  constraint product_links_pkey primary key (id),
  constraint product_links_product_id_fkey foreign key (product_id) references products (id),
  constraint product_links_variant_id_fkey foreign key (variant_id) references product_variants (id),
  constraint product_links_replaced_by_fkey foreign key (replaced_by) references staff (id),
  constraint product_links_created_by_fkey foreign key (created_by) references staff (id),
  constraint product_links_platform_check check (platform in ('pinduoduo', 'taobao', 'alibaba_1688')),
  constraint product_links_replaced_check check (
    (is_current = true and replaced_at is null and replaced_by is null and replaced_reason is null)
    or (is_current = false and replaced_at is not null and replaced_by is not null and replaced_reason is not null)
  )
);

create index product_links_product_id_idx on product_links (product_id);
create index product_links_variant_id_idx on product_links (variant_id);
create index product_links_replaced_by_idx on product_links (replaced_by);
create index product_links_created_by_idx on product_links (created_by);
