alter table employees add column job_title text not null default '';
insert into permissions values ('roles.manage');
insert into grants_map values ('Super Administrator','roles.manage');
create table access_state(singleton boolean primary key default true check(singleton),revision integer not null default 0);
insert into access_state default values;
create table access_history(
 revision integer primary key, actor integer not null references accounts,
 at timestamptz not null default clock_timestamp(), event text not null check(event in ('employee','role','revoke')),
 employee integer references employees,role_name text references roles,
 before_state jsonb, after_state jsonb not null, revoked integer not null check(revoked>=0),
 check((employee is null)<>(role_name is null))
);
create function immutable_access_event() returns trigger language plpgsql as $$ begin raise exception 'immutable access event'; end $$;
create trigger lock_access_events before update or delete on access_history for each row execute function immutable_access_event();
create index sessions_by_account on sessions(account);
create index memberships_by_role on memberships(role);
create unique index unique_role_label on roles(lower(name));
