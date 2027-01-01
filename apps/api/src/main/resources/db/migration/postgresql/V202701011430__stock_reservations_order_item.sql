-- INV-3 (#59): each reservation names the order line it holds stock for, and the expiry job finds the
-- holds that have ended. No old rows: nothing in the app could write this table before this story.
alter table stock_reservations add column order_item_id bigint not null;
alter table stock_reservations add constraint stock_reservations_quantity_check check (quantity > 0);
alter table stock_reservations add constraint stock_reservations_order_item_id_fkey foreign key (order_item_id) references order_items (id);
create index stock_reservations_order_item_id_idx on stock_reservations (order_item_id);
create index stock_reservations_status_expires_at_idx on stock_reservations (status, expires_at);
