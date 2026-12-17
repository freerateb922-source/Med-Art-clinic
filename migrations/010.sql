insert into permissions values ('backup.view'),('backup.run');
insert into grants_map values ('Super Administrator','backup.view'),('Super Administrator','backup.run');
create table recovery_runs(
 id int generated always as identity primary key,
 actor integer references accounts, started timestamptz not null default now(), finished timestamptz,
 state text not null check(state in ('running','verified','failed','interrupted')),
 archive text unique, bytes bigint, counts jsonb,
 check((state='running')=(finished is null))
);
