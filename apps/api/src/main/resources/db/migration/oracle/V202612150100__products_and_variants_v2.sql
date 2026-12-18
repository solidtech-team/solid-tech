-- CAT-2 (#42): products CHECK constraints and product_variants v2 DBML shape
-- (drops V1 sku/barcode, widens avg_cost to 4 decimals, adds non-negative CHECKs).
alter table products add constraint products_warranty_days_check check (warranty_days >= 0);
alter table products add constraint products_flat_delivery_fee_check check (flat_delivery_fee >= 0);

alter table product_variants drop constraint product_variants_sku_key;
alter table product_variants drop constraint product_variants_barcode_key;
alter table product_variants drop (sku, barcode);
alter table product_variants modify (avg_cost number(12,4));
alter table product_variants add constraint product_variants_price_check check (price >= 0);
alter table product_variants add constraint product_variants_avg_cost_check check (avg_cost >= 0);
alter table product_variants add constraint product_variants_stock_on_hand_check check (stock_on_hand >= 0);
