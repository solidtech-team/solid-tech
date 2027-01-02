-- PAY-1 (#76): the three ways a customer can pay, and what every payment must satisfy, whoever
-- writes it. No old rows: nothing in the app could write this table before this story.
alter table payments drop constraint payments_method_check;
alter table payments add constraint payments_method_check check (method in ('cash', 'aba', 'exchange_credit'));
alter table payments add constraint payments_amount_check check (amount > 0 and amount_usd > 0);
alter table payments add constraint payments_exchange_rate_check check (exchange_rate > 0);
