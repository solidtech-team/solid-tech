-- SET-3 (#91): evolve delivery_methods to match v2 DBML (allows_pay_on_delivery, transit_days,
-- same_day_cutoff, CHECK constraints), remove JNT (province is VET only), and seed the 5 methods.
-- Nothing in the app writes to order_deliveries yet, so removing JNT is safe.

alter table delivery_methods add allows_pay_on_delivery boolean default false not null;
alter table delivery_methods add transit_days number(10);
alter table delivery_methods add same_day_cutoff varchar2(5 char);

alter table delivery_methods add constraint delivery_methods_money_check
  check (default_fee >= 0 and default_cost >= 0);
alter table delivery_methods add constraint delivery_methods_transit_days_check
  check (transit_days >= 0);

delete from delivery_methods where code = 'JNT';

insert into delivery_methods (code, name, zone, default_fee, default_cost, cost_paid_by, allows_pay_on_delivery, transit_days, same_day_cutoff, is_active)
select 'PICKUP', 'Pickup', 'pickup', 0.00, 0.00, 'shop', false, null, null, true from dual
where not exists (select 1 from delivery_methods where code = 'PICKUP');

insert into delivery_methods (code, name, zone, default_fee, default_cost, cost_paid_by, allows_pay_on_delivery, transit_days, same_day_cutoff, is_active)
select 'HOU', 'HOU', 'phnom_penh', 1.50, 1.50, 'shop', false, 1, '12:00', true from dual
where not exists (select 1 from delivery_methods where code = 'HOU');

insert into delivery_methods (code, name, zone, default_fee, default_cost, cost_paid_by, allows_pay_on_delivery, transit_days, same_day_cutoff, is_active)
select 'VET', 'VET', 'province', 2.00, 2.00, 'shop', false, 1, null, true from dual
where not exists (select 1 from delivery_methods where code = 'VET');

insert into delivery_methods (code, name, zone, default_fee, default_cost, cost_paid_by, allows_pay_on_delivery, transit_days, same_day_cutoff, is_active)
select 'GRAB_CUSTOMER', 'Grab (customer pays)', 'phnom_penh', 0.00, 0.00, 'customer', true, 0, null, true from dual
where not exists (select 1 from delivery_methods where code = 'GRAB_CUSTOMER');

insert into delivery_methods (code, name, zone, default_fee, default_cost, cost_paid_by, allows_pay_on_delivery, transit_days, same_day_cutoff, is_active)
select 'GRAB_SHOP', 'Grab (shop pays)', 'phnom_penh', 1.50, 1.50, 'shop', true, 0, null, true from dual
where not exists (select 1 from delivery_methods where code = 'GRAB_SHOP');
