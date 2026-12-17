insert into permissions values ('report.view'),('report.contacts');
insert into grants_map values ('Operations Manager','report.view'),('Accountant','report.view');
create table export_logs(id bigint generated always as identity primary key, actor int not null references accounts, created timestamptz not null default now(),report text not null,filters jsonb not null, rows_count integer not null check(rows_count>=0));
create function immutable_export() returns trigger language plpgsql as $$ begin raise exception 'immutable export log'; end $$;
create trigger lock_exports before update or delete on export_logs for each row execute function immutable_export();
create index invoices_by_date on invoices(issued);
create index transactions_by_date on transactions(posted);
create index visits_by_creation on visits(created);
create index registrations_by_date on patients(registered);
