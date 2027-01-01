-- SET-2 (#90): seed the 8 store settings with the defaults from docs/business-flow.md.
-- Each insert is guarded so re-running or starting from a database that already has a row keeps
-- the store's current value.
insert into settings (key, value, updated_by, updated_at)
select 'exchange_rate', '4100', null, current_timestamp
from dual
where not exists (select 1 from settings where key = 'exchange_rate');

insert into settings (key, value, updated_by, updated_at)
select 'reservation_minutes', '30', null, current_timestamp
from dual
where not exists (select 1 from settings where key = 'reservation_minutes');

insert into settings (key, value, updated_by, updated_at)
select 'acknowledged_hold_until', '19:30', null, current_timestamp
from dual
where not exists (select 1 from settings where key = 'acknowledged_hold_until');

insert into settings (key, value, updated_by, updated_at)
select 'business_day_cutoff', '19:30', null, current_timestamp
from dual
where not exists (select 1 from settings where key = 'business_day_cutoff');

insert into settings (key, value, updated_by, updated_at)
select 'courier_return_days', '7', null, current_timestamp
from dual
where not exists (select 1 from settings where key = 'courier_return_days');

insert into settings (key, value, updated_by, updated_at)
select 'change_of_mind_days', '3', null, current_timestamp
from dual
where not exists (select 1 from settings where key = 'change_of_mind_days');

insert into settings (key, value, updated_by, updated_at)
select 'exchange_fee', '2.00', null, current_timestamp
from dual
where not exists (select 1 from settings where key = 'exchange_fee');

insert into settings (key, value, updated_by, updated_at)
select 'low_stock_threshold', '3', null, current_timestamp
from dual
where not exists (select 1 from settings where key = 'low_stock_threshold');
