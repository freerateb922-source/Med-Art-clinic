insert into permissions values ('finance.invoice'),('finance.collect'),('finance.refund'),('finance.methods'),('finance.print');
insert into grants_map values ('Accountant','finance.invoice'),('Accountant','finance.collect'),('Accountant','finance.print');
create table payment_methods(id int generated always as identity primary key, en text not null unique, ar text not null unique, active boolean not null default true);
insert into payment_methods(en,ar) values ('Cash','نقداً'),('Card','بطاقة'),('Bank transfer','تحويل مصرفي');
create table invoices(
 id int generated always as identity primary key,visit int not null unique references visits,
 patient int not null references patients, name text not null,doctor text not null,service text not null,
 agreed bigint not null check(agreed between 0 and 9999999999),discount bigint not null check(discount between 0 and agreed),
 actor int not null references accounts, issued timestamptz not null default now());
create table transactions(
 id int generated always as identity primary key, invoice int not null references invoices,
 kind text not null check(kind in ('payment','deposit','refund')), amount bigint not null check(amount between 1 and 9999999999),
 method int not null references payment_methods, original int references transactions,actor int not null references accounts,
 posted timestamptz not null default clock_timestamp(),check((kind='refund')=(original is not null)));
create index tx_invoice on transactions(invoice,id);
create index tx_original on transactions(original);
create function finance_guard() returns trigger language plpgsql as $$
declare due bigint;
begin
 if not exists(select from effective_permissions where id=new.actor and permission=case when new.kind='refund' then 'finance.refund' else 'finance.collect' end) then raise exception 'permission'; end if;
 select agreed-discount into due from invoices where id=new.invoice for update;
 if new.kind='refund' then
 if not exists(select from transactions t where t.id=new.original and t.invoice=new.invoice and t.method=new.method and t.kind!='refund' and t.amount>=new.amount+coalesce((select sum(amount) from transactions where original=t.id),0)) then raise exception 'refund'; end if;
 elsif new.amount+coalesce((select sum(case when kind='refund' then -amount else amount end) from transactions where invoice=new.invoice),0)>due then raise exception 'overpayment'; end if;
 return new;
end $$;
create trigger check_transaction before insert on transactions for each row execute function finance_guard();
create function immutable_finance() returns trigger language plpgsql as $$ begin raise exception 'immutable financial entry'; end $$;
create trigger lock_invoice before update or delete on invoices for each row execute function immutable_finance();
create trigger lock_transaction before update or delete on transactions for each row execute function immutable_finance();
