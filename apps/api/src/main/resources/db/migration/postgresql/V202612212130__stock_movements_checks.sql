-- INV-1 (#57): what every stock movement must satisfy, whoever writes it. No rows exist yet:
-- nothing could change stock before this story.
alter table stock_movements add constraint stock_movements_quantity_change_check check (quantity_change <> 0);
alter table stock_movements add constraint stock_movements_stock_after_check check (stock_after >= 0);
alter table stock_movements add constraint stock_movements_note_check check (note is not null or reason not in ('count_correction', 'damaged', 'gift'));
