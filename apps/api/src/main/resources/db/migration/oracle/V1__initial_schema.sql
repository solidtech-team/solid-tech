-- V1: initial schema (Oracle 23ai).
-- Source: docs/database/solid-tech-store.dbml.
-- Twin of db/migration/postgresql/V1__initial_schema.sql: same tables, columns, constraint
-- and index names. Never edit after it has run anywhere; add a V2 instead.

create table staff (
  id number(19) generated always as identity not null,
  full_name varchar2(100 char) not null,
  username varchar2(50 char) not null,
  password_hash varchar2(255 char) not null,
  role varchar2(30 char) not null,
  is_active boolean default true not null,
  created_at timestamp with time zone default current_timestamp not null,
  constraint staff_pkey primary key (id),
  constraint staff_username_key unique (username),
  constraint staff_role_check check (role in ('admin', 'employee'))
);

create table customers (
  id number(19) generated always as identity not null,
  phone varchar2(20 char) not null,  -- Normalised, e.g. 0978704822 -> +855978704822
  name varchar2(100 char),
  telegram_username varchar2(64 char),
  note clob,
  created_at timestamp with time zone default current_timestamp not null,
  constraint customers_pkey primary key (id),
  constraint customers_phone_key unique (phone)
);

create table categories (
  id number(19) generated always as identity not null,
  parent_id number(19),  -- Optional sub-categories
  name varchar2(100 char) not null,
  slug varchar2(120 char) not null,
  constraint categories_pkey primary key (id),
  constraint categories_slug_key unique (slug)
);

create table product_groups (
  id number(19) generated always as identity not null,
  name varchar2(100 char) not null,  -- e.g. "Smallwolf mouse" links Normal + Pro products
  constraint product_groups_pkey primary key (id)
);

create table suppliers (
  id number(19) generated always as identity not null,
  name varchar2(100 char) not null,
  phone varchar2(20 char),
  telegram varchar2(64 char),
  note clob,
  constraint suppliers_pkey primary key (id)
);

create table products (
  id number(19) generated always as identity not null,
  category_id number(19) not null,
  product_group_id number(19),
  default_supplier_id number(19),  -- Pre-fills receipts; real supplier per batch is on the receipt line
  thumbnail_image_id number(19),  -- Main listing photo
  name varchar2(150 char) not null,
  slug varchar2(170 char) not null,
  description clob,
  warranty_days number(10) default 0 not null,
  flat_delivery_fee number(10,2),  -- e.g. arms = 2$ anywhere; null = use delivery method fee
  is_active boolean default true not null,  -- "Remove" = archive, never delete
  created_at timestamp with time zone default current_timestamp not null,
  updated_at timestamp with time zone default current_timestamp not null,
  constraint products_pkey primary key (id),
  constraint products_slug_key unique (slug)
);

create table product_images (
  id number(19) generated always as identity not null,
  product_id number(19) not null,
  url varchar2(500 char) not null,
  alt_text varchar2(200 char),
  created_at timestamp with time zone default current_timestamp not null,
  constraint product_images_pkey primary key (id)
);

create table product_options (
  id number(19) generated always as identity not null,
  product_id number(19) not null,
  name varchar2(50 char) not null,  -- Color, Size, Length
  position number(10) default 0 not null,
  constraint product_options_pkey primary key (id),
  constraint product_options_product_id_name_key unique (product_id, name)
);

create table option_values (
  id number(19) generated always as identity not null,
  option_id number(19) not null,
  value varchar2(50 char) not null,  -- Black, 1m, 0.8m
  position number(10) default 0 not null,
  constraint option_values_pkey primary key (id),
  constraint option_values_option_id_value_key unique (option_id, value)
);

create table product_variants (
  id number(19) generated always as identity not null,
  product_id number(19) not null,
  sku varchar2(50 char) not null,
  barcode varchar2(50 char),  -- Manufacturer EAN/UPC if the box has one
  price number(10,2) not null,
  avg_cost number(10,2) default 0 not null,  -- Weighted average landed cost (admin only)
  stock_on_hand number(10) default 0 not null,  -- Cached; always = sum of stock_movements
  is_active boolean default true not null,
  created_at timestamp with time zone default current_timestamp not null,
  constraint product_variants_pkey primary key (id),
  constraint product_variants_sku_key unique (sku),
  constraint product_variants_barcode_key unique (barcode)
);

create table variant_option_values (
  variant_id number(19) not null,
  option_id number(19) not null,
  option_value_id number(19) not null,
  constraint variant_option_values_pkey primary key (variant_id, option_value_id),
  constraint variant_option_values_variant_id_option_id_key unique (variant_id, option_id)
);

create table variant_images (
  variant_id number(19) not null,
  image_id number(19) not null,
  position number(10) default 0 not null,
  constraint variant_images_pkey primary key (variant_id, image_id)
);

create table bundles (
  id number(19) generated always as identity not null,
  name varchar2(150 char) not null,
  slug varchar2(170 char) not null,
  description clob,
  image_url varchar2(500 char),
  bundle_price number(10,2) not null,  -- Free gift = bundle priced at the main item price
  is_active boolean default true not null,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone,
  constraint bundles_pkey primary key (id),
  constraint bundles_slug_key unique (slug)
);

create table bundle_items (
  id number(19) generated always as identity not null,
  bundle_id number(19) not null,
  product_id number(19) not null,
  variant_id number(19),  -- Null = customer picks the variant (e.g. any color)
  quantity number(10) default 1 not null,
  constraint bundle_items_pkey primary key (id)
);

create table stock_receipts (
  id number(19) generated always as identity not null,
  receipt_code varchar2(30 char) not null,
  status varchar2(30 char) default 'pending_cost' not null,
  received_by number(19) not null,
  received_at timestamp with time zone default current_timestamp not null,
  costed_by number(19),
  costed_at timestamp with time zone,
  note clob,
  constraint stock_receipts_pkey primary key (id),
  constraint stock_receipts_receipt_code_key unique (receipt_code),
  constraint stock_receipts_status_check check (status in ('pending_cost', 'costed'))
);

create table stock_receipt_items (
  id number(19) generated always as identity not null,
  receipt_id number(19) not null,
  variant_id number(19) not null,
  supplier_id number(19),
  quantity number(10) not null,
  unit_cost number(10,2),  -- Null until costed
  delivery_cost number(10,2),  -- Delivery cost for this whole batch line
  landed_unit_cost number(10,2),  -- unit_cost + delivery_cost / quantity
  stock_before number(10) not null,  -- Captured at receive time for the weighted average
  avg_cost_before number(10,2) not null,  -- Captured at receive time for the weighted average
  note clob,
  constraint stock_receipt_items_pkey primary key (id)
);

create table stock_movements (
  id number(19) generated always as identity not null,
  variant_id number(19) not null,
  quantity_change number(10) not null,  -- + in, - out
  stock_after number(10) not null,
  reason varchar2(30 char) not null,
  order_item_id number(19),
  receipt_item_id number(19),
  warranty_claim_id number(19),
  note clob,  -- Required for count_correction / damaged
  created_by number(19),  -- Null = system (e.g. website order)
  created_at timestamp with time zone default current_timestamp not null,
  constraint stock_movements_pkey primary key (id),
  constraint stock_movements_reason_check check (reason in ('received', 'sale', 'sale_cancelled', 'return_restock', 'damaged', 'warranty_replacement', 'gift', 'count_correction'))
);

create table stock_reservations (
  id number(19) generated always as identity not null,
  order_id number(19) not null,
  variant_id number(19) not null,
  quantity number(10) not null,
  status varchar2(30 char) default 'active' not null,
  expires_at timestamp with time zone not null,  -- Counts as held only while > now()
  release_requested_by number(19),  -- Employee asks admin to free it for a walk-in
  release_requested_at timestamp with time zone,
  released_by number(19),
  released_at timestamp with time zone,
  created_at timestamp with time zone default current_timestamp not null,
  constraint stock_reservations_pkey primary key (id),
  constraint stock_reservations_status_check check (status in ('active', 'converted', 'released', 'expired'))
);

create table orders (
  id number(19) generated always as identity not null,
  order_code varchar2(30 char) not null,  -- Shown in Telegram message + receipt; used for warranty lookup
  channel varchar2(30 char) not null,
  status varchar2(30 char) not null,
  payment_status varchar2(30 char) default 'unpaid' not null,
  customer_id number(19),  -- Null allowed for anonymous walk-ins
  staff_id number(19),  -- Staff credited with the sale; null until a website order is handled
  business_date date not null,  -- Delivery orders after 19:30 roll to next day; walk-ins use calendar day
  subtotal number(10,2) default 0 not null,  -- Sum of order_items.line_total
  discount_total number(10,2) default 0 not null,
  delivery_fee number(10,2) default 0 not null,  -- Charged to customer
  total number(10,2) default 0 not null,
  exchange_rate number(10,2) not null,  -- KHR per USD at order time (setting, usually 4100)
  note clob,
  created_at timestamp with time zone default current_timestamp not null,
  confirmed_at timestamp with time zone,
  completed_at timestamp with time zone,
  cancelled_at timestamp with time zone,
  cancel_reason clob,
  constraint orders_pkey primary key (id),
  constraint orders_order_code_key unique (order_code),
  constraint orders_channel_check check (channel in ('website', 'walk_in', 'telegram')),
  constraint orders_status_check check (status in ('pending', 'acknowledged', 'confirmed', 'packed', 'out_for_delivery', 'completed', 'cancelled', 'expired')),
  constraint orders_payment_status_check check (payment_status in ('unpaid', 'partially_paid', 'paid', 'partially_refunded', 'refunded'))
);

create table order_bundles (
  id number(19) generated always as identity not null,
  order_id number(19) not null,
  bundle_id number(19) not null,
  bundle_name varchar2(150 char) not null,  -- Snapshot
  bundle_price number(10,2) not null,  -- Snapshot
  quantity number(10) default 1 not null,
  constraint order_bundles_pkey primary key (id)
);

create table order_items (
  id number(19) generated always as identity not null,
  order_id number(19) not null,
  variant_id number(19) not null,
  order_bundle_id number(19),
  product_name varchar2(150 char) not null,  -- Snapshot
  variant_label varchar2(150 char) not null,  -- Snapshot, e.g. "1m / Black"
  quantity number(10) not null,
  unit_price number(10,2) not null,  -- List price at sale time
  discount_amount number(10,2) default 0 not null,  -- Includes bundle share of discount
  line_total number(10,2) not null,  -- quantity * unit_price - discount_amount
  unit_cost number(10,2) not null,  -- avg_cost snapshot at sale time
  cost_is_provisional boolean default false not null,  -- Sold before its receipt was costed
  is_gift boolean default false not null,
  discount_reason varchar2(200 char),
  discount_approved_by number(19),  -- Required by API when discount > 0 outside a bundle
  warranty_until date,  -- Sale date + product.warranty_days
  constraint order_items_pkey primary key (id)
);

create table order_deliveries (
  id number(19) generated always as identity not null,
  order_id number(19) not null,
  delivery_method_id number(19) not null,
  recipient_name varchar2(100 char),
  recipient_phone varchar2(20 char) not null,
  address clob not null,
  fee_charged number(10,2) not null,  -- What the customer paid us for delivery
  cost_estimated number(10,2) not null,  -- Method default cost ("base price")
  cost_actual number(10,2),  -- From courier report later; null = not known yet
  cost_confirmed_at timestamp with time zone,
  status varchar2(30 char) default 'waiting' not null,
  handed_over_at timestamp with time zone,
  delivered_at timestamp with time zone,
  note clob,
  constraint order_deliveries_pkey primary key (id),
  constraint order_deliveries_order_id_key unique (order_id),
  constraint order_deliveries_status_check check (status in ('waiting', 'handed_to_courier', 'delivered', 'failed'))
);

create table delivery_methods (
  id number(19) generated always as identity not null,
  code varchar2(20 char) not null,  -- PICKUP, HOU, VET, JNT, GRAB_CUSTOMER, GRAB_SHOP
  name varchar2(100 char) not null,
  zone varchar2(30 char) not null,
  default_fee number(10,2) default 0 not null,
  default_cost number(10,2) default 0 not null,
  cost_paid_by varchar2(30 char) default 'shop' not null,
  is_active boolean default true not null,
  constraint delivery_methods_pkey primary key (id),
  constraint delivery_methods_code_key unique (code),
  constraint delivery_methods_zone_check check (zone in ('pickup', 'phnom_penh', 'province')),
  constraint delivery_methods_cost_paid_by_check check (cost_paid_by in ('shop', 'customer'))
);

create table payments (
  id number(19) generated always as identity not null,
  order_id number(19) not null,
  type varchar2(30 char) default 'payment' not null,
  method varchar2(30 char) not null,
  currency varchar2(30 char) default 'USD' not null,
  amount number(12,2) not null,  -- In the currency paid (e.g. 61500 KHR)
  exchange_rate number(10,2) not null,
  amount_usd number(10,2) not null,  -- Refunds stored as positive amount with type = refund
  received_by number(19),
  paid_at timestamp with time zone default current_timestamp not null,
  note clob,
  constraint payments_pkey primary key (id),
  constraint payments_type_check check (type in ('payment', 'refund')),
  constraint payments_method_check check (method in ('cash', 'aba', 'acleda', 'wing', 'khqr', 'warranty_credit', 'other')),
  constraint payments_currency_check check (currency in ('USD', 'KHR'))
);

create table order_events (
  id number(19) generated always as identity not null,
  order_id number(19) not null,
  staff_id number(19),  -- Null = system/customer
  event_type varchar2(50 char) not null,  -- created, acknowledged, item_added, discount_applied, cancelled, released...
  details json,  -- Before/after values
  created_at timestamp with time zone default current_timestamp not null,
  constraint order_events_pkey primary key (id)
);

create table warranty_claims (
  id number(19) generated always as identity not null,
  claim_code varchar2(30 char) not null,
  order_item_id number(19) not null,
  customer_id number(19),
  handled_by number(19) not null,
  issue clob not null,
  status varchar2(30 char) default 'open' not null,
  resolution varchar2(30 char),  -- Set when resolved
  refund_payment_id number(19),  -- If refunded
  exchange_order_id number(19),  -- If exchanged for another product
  reported_at timestamp with time zone default current_timestamp not null,
  resolved_at timestamp with time zone,
  note clob,
  constraint warranty_claims_pkey primary key (id),
  constraint warranty_claims_claim_code_key unique (claim_code),
  constraint warranty_claims_status_check check (status in ('open', 'rejected', 'resolved')),
  constraint warranty_claims_resolution_check check (resolution in ('replaced', 'refunded', 'exchanged'))
);

create table settings (
  key varchar2(50 char) not null,  -- exchange_rate, reservation_minutes, acknowledged_hold_until, business_day_cutoff
  value varchar2(255 char) not null,
  updated_by number(19),
  updated_at timestamp with time zone default current_timestamp not null,
  constraint settings_pkey primary key (key)
);

-- Foreign keys (after all tables: some tables reference each other).
alter table categories add constraint categories_parent_id_fkey
  foreign key (parent_id) references categories (id);
alter table products add constraint products_category_id_fkey
  foreign key (category_id) references categories (id);
alter table products add constraint products_product_group_id_fkey
  foreign key (product_group_id) references product_groups (id);
alter table products add constraint products_default_supplier_id_fkey
  foreign key (default_supplier_id) references suppliers (id);
alter table products add constraint products_thumbnail_image_id_fkey
  foreign key (thumbnail_image_id) references product_images (id);
alter table product_images add constraint product_images_product_id_fkey
  foreign key (product_id) references products (id);
alter table product_options add constraint product_options_product_id_fkey
  foreign key (product_id) references products (id);
alter table option_values add constraint option_values_option_id_fkey
  foreign key (option_id) references product_options (id);
alter table product_variants add constraint product_variants_product_id_fkey
  foreign key (product_id) references products (id);
alter table variant_option_values add constraint variant_option_values_variant_id_fkey
  foreign key (variant_id) references product_variants (id);
alter table variant_option_values add constraint variant_option_values_option_id_fkey
  foreign key (option_id) references product_options (id);
alter table variant_option_values add constraint variant_option_values_option_value_id_fkey
  foreign key (option_value_id) references option_values (id);
alter table variant_images add constraint variant_images_variant_id_fkey
  foreign key (variant_id) references product_variants (id);
alter table variant_images add constraint variant_images_image_id_fkey
  foreign key (image_id) references product_images (id);
alter table bundle_items add constraint bundle_items_bundle_id_fkey
  foreign key (bundle_id) references bundles (id);
alter table bundle_items add constraint bundle_items_product_id_fkey
  foreign key (product_id) references products (id);
alter table bundle_items add constraint bundle_items_variant_id_fkey
  foreign key (variant_id) references product_variants (id);
alter table stock_receipts add constraint stock_receipts_received_by_fkey
  foreign key (received_by) references staff (id);
alter table stock_receipts add constraint stock_receipts_costed_by_fkey
  foreign key (costed_by) references staff (id);
alter table stock_receipt_items add constraint stock_receipt_items_receipt_id_fkey
  foreign key (receipt_id) references stock_receipts (id);
alter table stock_receipt_items add constraint stock_receipt_items_variant_id_fkey
  foreign key (variant_id) references product_variants (id);
alter table stock_receipt_items add constraint stock_receipt_items_supplier_id_fkey
  foreign key (supplier_id) references suppliers (id);
alter table stock_movements add constraint stock_movements_variant_id_fkey
  foreign key (variant_id) references product_variants (id);
alter table stock_movements add constraint stock_movements_order_item_id_fkey
  foreign key (order_item_id) references order_items (id);
alter table stock_movements add constraint stock_movements_receipt_item_id_fkey
  foreign key (receipt_item_id) references stock_receipt_items (id);
alter table stock_movements add constraint stock_movements_warranty_claim_id_fkey
  foreign key (warranty_claim_id) references warranty_claims (id);
alter table stock_movements add constraint stock_movements_created_by_fkey
  foreign key (created_by) references staff (id);
alter table stock_reservations add constraint stock_reservations_order_id_fkey
  foreign key (order_id) references orders (id);
alter table stock_reservations add constraint stock_reservations_variant_id_fkey
  foreign key (variant_id) references product_variants (id);
alter table stock_reservations add constraint stock_reservations_release_requested_by_fkey
  foreign key (release_requested_by) references staff (id);
alter table stock_reservations add constraint stock_reservations_released_by_fkey
  foreign key (released_by) references staff (id);
alter table orders add constraint orders_customer_id_fkey
  foreign key (customer_id) references customers (id);
alter table orders add constraint orders_staff_id_fkey
  foreign key (staff_id) references staff (id);
alter table order_bundles add constraint order_bundles_order_id_fkey
  foreign key (order_id) references orders (id);
alter table order_bundles add constraint order_bundles_bundle_id_fkey
  foreign key (bundle_id) references bundles (id);
alter table order_items add constraint order_items_order_id_fkey
  foreign key (order_id) references orders (id);
alter table order_items add constraint order_items_variant_id_fkey
  foreign key (variant_id) references product_variants (id);
alter table order_items add constraint order_items_order_bundle_id_fkey
  foreign key (order_bundle_id) references order_bundles (id);
alter table order_items add constraint order_items_discount_approved_by_fkey
  foreign key (discount_approved_by) references staff (id);
alter table order_deliveries add constraint order_deliveries_order_id_fkey
  foreign key (order_id) references orders (id);
alter table order_deliveries add constraint order_deliveries_delivery_method_id_fkey
  foreign key (delivery_method_id) references delivery_methods (id);
alter table payments add constraint payments_order_id_fkey
  foreign key (order_id) references orders (id);
alter table payments add constraint payments_received_by_fkey
  foreign key (received_by) references staff (id);
alter table order_events add constraint order_events_order_id_fkey
  foreign key (order_id) references orders (id);
alter table order_events add constraint order_events_staff_id_fkey
  foreign key (staff_id) references staff (id);
alter table warranty_claims add constraint warranty_claims_order_item_id_fkey
  foreign key (order_item_id) references order_items (id);
alter table warranty_claims add constraint warranty_claims_customer_id_fkey
  foreign key (customer_id) references customers (id);
alter table warranty_claims add constraint warranty_claims_handled_by_fkey
  foreign key (handled_by) references staff (id);
alter table warranty_claims add constraint warranty_claims_refund_payment_id_fkey
  foreign key (refund_payment_id) references payments (id);
alter table warranty_claims add constraint warranty_claims_exchange_order_id_fkey
  foreign key (exchange_order_id) references orders (id);
alter table settings add constraint settings_updated_by_fkey
  foreign key (updated_by) references staff (id);

-- Indexes: every foreign key column not already the leading column of a key,
-- plus the query indexes from the DBML.
create index categories_parent_id_idx on categories (parent_id);
create index products_category_id_idx on products (category_id);
create index products_product_group_id_idx on products (product_group_id);
create index products_default_supplier_id_idx on products (default_supplier_id);
create index products_thumbnail_image_id_idx on products (thumbnail_image_id);
create index product_images_product_id_idx on product_images (product_id);
create index product_variants_product_id_idx on product_variants (product_id);
create index variant_option_values_option_id_idx on variant_option_values (option_id);
create index variant_option_values_option_value_id_idx on variant_option_values (option_value_id);
create index variant_images_image_id_idx on variant_images (image_id);
create index bundle_items_bundle_id_idx on bundle_items (bundle_id);
create index bundle_items_product_id_idx on bundle_items (product_id);
create index bundle_items_variant_id_idx on bundle_items (variant_id);
create index stock_receipts_received_by_idx on stock_receipts (received_by);
create index stock_receipts_costed_by_idx on stock_receipts (costed_by);
create index stock_receipt_items_receipt_id_idx on stock_receipt_items (receipt_id);
create index stock_receipt_items_variant_id_idx on stock_receipt_items (variant_id);
create index stock_receipt_items_supplier_id_idx on stock_receipt_items (supplier_id);
create index stock_movements_variant_id_created_at_idx on stock_movements (variant_id, created_at);
create index stock_movements_order_item_id_idx on stock_movements (order_item_id);
create index stock_movements_receipt_item_id_idx on stock_movements (receipt_item_id);
create index stock_movements_warranty_claim_id_idx on stock_movements (warranty_claim_id);
create index stock_movements_created_by_idx on stock_movements (created_by);
create index stock_reservations_variant_id_status_expires_at_idx on stock_reservations (variant_id, status, expires_at);
create index stock_reservations_order_id_idx on stock_reservations (order_id);
create index stock_reservations_release_requested_by_idx on stock_reservations (release_requested_by);
create index stock_reservations_released_by_idx on stock_reservations (released_by);
create index orders_business_date_idx on orders (business_date);
create index orders_status_idx on orders (status);
create index orders_customer_id_idx on orders (customer_id);
create index orders_staff_id_idx on orders (staff_id);
create index order_bundles_order_id_idx on order_bundles (order_id);
create index order_bundles_bundle_id_idx on order_bundles (bundle_id);
create index order_items_order_id_idx on order_items (order_id);
create index order_items_variant_id_idx on order_items (variant_id);
create index order_items_order_bundle_id_idx on order_items (order_bundle_id);
create index order_items_discount_approved_by_idx on order_items (discount_approved_by);
create index order_deliveries_delivery_method_id_idx on order_deliveries (delivery_method_id);
create index payments_order_id_idx on payments (order_id);
create index payments_received_by_idx on payments (received_by);
create index order_events_order_id_idx on order_events (order_id);
create index order_events_staff_id_idx on order_events (staff_id);
create index warranty_claims_order_item_id_idx on warranty_claims (order_item_id);
create index warranty_claims_customer_id_idx on warranty_claims (customer_id);
create index warranty_claims_handled_by_idx on warranty_claims (handled_by);
create index warranty_claims_refund_payment_id_idx on warranty_claims (refund_payment_id);
create index warranty_claims_exchange_order_id_idx on warranty_claims (exchange_order_id);
create index settings_updated_by_idx on settings (updated_by);
