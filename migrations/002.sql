insert into permissions(code) values('settings.manage');
insert into grants_map values('Super Administrator','settings.manage');
create table clinic_settings (
 singleton boolean primary key default true check(singleton),
 revision integer not null default 0,
 config jsonb not null default '{}',
 logo_png bytea,
 changed_by integer references accounts,
 changed_at timestamptz not null default now()
);
insert into clinic_settings(singleton) values(true);
